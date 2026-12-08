"""Pharmacist inbox for exact stock checks, voluntary pickup holds and cropped-line review."""
import asyncio
import hashlib
import json
import secrets
import time
from contextlib import closing

from fastapi import APIRouter, BackgroundTasks, Header, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, model_validator

from infrastructure import cached_cooldowns, listen, quota, remember_cooldowns, wake
from storage import LOCALITY_SCHEMA, NEARBY_SCHEMA, OBJECT_SCHEMA, begin_write, postgres_url
import review_objects
from partners import account, digest, discounted_price
from catalogue import Item, area_shops, evidence, stock_replies, stock_rows
from presentations import pack_size, product, scheme_matches, signature
from references import PINS, distance
import messaging


class Check(BaseModel):
    shop: int = Field(gt=0)
    key: str = Field(max_length=32)
    units: int = Field(ge=1,le=99999)
    hold: bool = False
    whole_packs: bool = False


class Reply(BaseModel):
    available: bool
    hold: bool = False
    key: str | None = Field(None,max_length=32)
    confirm_price: bool = False


class NearbyCheck(Item):
    pin: str = Field(pattern=r"^[1-9][0-9]{5}$")
    latitude: float | None = Field(default=None,ge=-90,le=90)
    longitude: float | None = Field(default=None,ge=-180,le=180)

    @model_validator(mode="after")
    def check_location(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Enter both coordinates")
        return self


def formulation_key(p):
    sig = signature(p)
    identity = p.get("reference") or p.get("code")
    if sig:
        identity = [[(s,format(v.normalize(),"f"),u) for s,v,u in sig[0]],sig[1],sig[2]]
    return hashlib.sha256(json.dumps(identity,ensure_ascii=True).encode()).hexdigest()


def apply_reply(db, row, answer):
    now=time.time()
    if row["expires"]<=now:
        raise HTTPException(409,"Request expired")
    if row["state"]!="pending":
        return False
    if answer.confirm_price:
        terms = db.execute("SELECT offered_price FROM nearby_checks WHERE request_id=?",(row["id"],)).fetchone()
        if not answer.available or not terms or terms["offered_price"] is None:
            raise HTTPException(422,"No quoted pack price to confirm")
        db.execute("UPDATE nearby_checks SET accepted_price=offered_price WHERE request_id=?",(row["id"],))
    if row["kind"]=="review":
        if answer.available:
            entry = product(answer.key or "")
            if not entry or entry.get("retired"):
                raise HTTPException(422,"Choose a current catalogue presentation")
        review_objects.release(db,row["image"])
    hold = answer.available and answer.hold and row["kind"]=="hold"
    state = ("reviewed" if answer.available else "clarify") if row["kind"]=="review" else (
        "held" if hold else "available" if answer.available else "sold_out")
    db.execute("""UPDATE partner_requests SET state=?,answer_key=?,image=NULL,hold_code=?,expires=? WHERE id=?""",
        (state,answer.key if row["kind"]=="review" else None,
         secrets.token_hex(4).upper() if hold else None,now+5400 if hold else row["expires"],row["id"]))
    if row["kind"]=="stock" or (row["kind"]=="hold" and not answer.available):
        db.execute("INSERT INTO partner_stock_reports VALUES(?,?,?,?,?)",(row["id"],row["shop"],row["key"],int(answer.available),now))
    return True


def routes(connect, read_bytes, prepare_image, transcribe):
    router = APIRouter()
    if not postgres_url():
        with closing(connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            create_requests = """CREATE TABLE IF NOT EXISTS partner_requests(
                id INTEGER PRIMARY KEY AUTOINCREMENT, shop INTEGER, kind TEXT, key TEXT, units INTEGER, whole_packs INTEGER,
                created REAL, expires REAL, secret TEXT UNIQUE, state TEXT, image BLOB, answer_key TEXT, hold_code TEXT)"""
            db.execute(create_requests)
            db.execute("""CREATE TABLE IF NOT EXISTS partner_stock_reports(
                request_id INTEGER PRIMARY KEY,shop INTEGER,key TEXT,available INTEGER,answered REAL)""")
            schema = db.execute("SELECT sql FROM sqlite_schema WHERE name='partner_requests'").fetchone()[0]
            if "AUTOINCREMENT" not in schema.upper():
                # Reports can outlive their tickets. Preserve both live IDs and the highest retained report ID.
                db.execute("ALTER TABLE partner_requests RENAME TO old_partner_requests")
                db.execute(create_requests)
                columns = "id,shop,kind,key,units,whole_packs,created,expires,secret,state,image,answer_key,hold_code"
                db.execute(f"INSERT INTO partner_requests({columns}) SELECT {columns} FROM old_partner_requests")
                db.execute("""UPDATE sqlite_sequence SET seq=MAX(seq, (SELECT COALESCE(MAX(request_id),0)
                              FROM partner_stock_reports)) WHERE name='partner_requests'""")
                db.execute("DROP TABLE old_partner_requests")
            db.execute("CREATE INDEX IF NOT EXISTS reports_answered ON partner_stock_reports(answered)")
            db.execute("CREATE INDEX IF NOT EXISTS partner_inbox ON partner_requests(shop,expires)")
            db.execute("CREATE INDEX IF NOT EXISTS partner_dedup ON partner_requests(shop,key,created)")
            if "whatsapp" not in {r[1] for r in db.execute("PRAGMA table_info(partners)")}:
                db.execute("ALTER TABLE partners ADD COLUMN whatsapp INTEGER DEFAULT 0")
            db.executescript(NEARBY_SCHEMA)
            db.execute(LOCALITY_SCHEMA)
            db.executescript(OBJECT_SCHEMA)

    def active(db, shop):
        row = db.execute("SELECT * FROM partners WHERE id=? AND active=1",(shop,)).fetchone()
        if not row:
            raise HTTPException(404,"Pharmacy listing unavailable")
        return row

    def insert(db,shop,kind,key,units,whole,image=None):
        token = secrets.token_urlsafe(24)
        now=time.time()
        cursor=db.execute("""INSERT INTO partner_requests(shop,kind,key,units,whole_packs,created,expires,secret,state,image)
                         VALUES(?,?,?,?,?,?,?,?,'pending',?) RETURNING id""",
                   (shop,kind,key,units,int(whole),now,now+(900 if image else 7200),digest(token),image))
        return cursor.fetchone()[0], token

    def deliver_nearby(number):
        with closing(connect()) as db:
            row = db.execute("""SELECT r.key,r.units,r.whole_packs,p.phone,n.pack,n.offered_price FROM partner_requests r
                JOIN partners p ON p.id=r.shop JOIN nearby_checks n ON n.request_id=r.id
                WHERE r.id=? AND r.state='pending' AND r.expires>? AND p.active=1 AND p.whatsapp=1""",
                (number,time.time())).fetchone()
        if not row or not messaging.partner_configured():
            return
        try:
            messaging.send_nearby(number,product(row["key"])["name"],row)
        except (ValueError,messaging.httpx.HTTPError):
            return  # The committed request is already available at the partner desk.
        with closing(connect()) as db, db:
            db.execute("UPDATE nearby_checks SET delivery='whatsapp' WHERE request_id=?",(number,))

    @router.post("/citizen-api/check-nearby")
    def check_nearby(body:NearbyCheck, request:Request, background:BackgroundTasks, response:Response):
        response.headers["Cache-Control"]="no-store"
        p = product(body.key)
        if not p or p.get("retired"):
            raise HTTPException(422,"Choose a current presentation")
        origin = [body.latitude,body.longitude] if body.latitude is not None else PINS.get(body.pin,{}).get("point")
        result = {"radius_km":3,"tickets":[],"fresh":0,"cooldown":0,"participants":0,"location_known":bool(origin)}
        if not origin:
            return result
        quota(connect,request,"nearby-enquiry",30)
        formulation = formulation_key(p)
        created = []
        with closing(connect()) as db, db:
            begin_write(db,"nearby:"+formulation)
            now = time.time()
            shops = [s for s in area_shops(db,body.pin,origin) if distance(origin,s["point"])<=3]
            result["participants"] = len(shops)
            stocks = stock_rows(db,shops,{body.key})
            replies = stock_replies(db,shops,{body.key},now)
            recent = {r["shop"] for r in db.execute("SELECT shop FROM nearby_checks WHERE formulation=? AND created>?",
                                                     (formulation,now-7200))}
            recent |= cached_cooldowns([s["id"] for s in shops],formulation)
            if shops:
                ids = [s["id"] for s in shops]
                marks = ",".join("?" for _ in ids)
                for r in db.execute(f"""SELECT DISTINCT shop,key FROM partner_requests WHERE kind='stock'
                        AND created>? AND shop IN ({marks})""",(now-7200,*ids)):
                    other = product(r["key"])
                    if other and formulation_key(other)==formulation:
                        recent.add(r["shop"])
            for shop in shops:
                sid = shop["id"]
                stock = stocks.get((sid,body.key))
                line = evidence(body,body.key,p,shop,stock,now,replies.get((sid,body.key,body.units,body.whole_packs)))
                if line["status"] not in ("unknown","stale"):
                    result["fresh"] += 1
                    continue
                if sid in recent:
                    result["cooldown"] += 1
                    continue
                if len(created)>=5:
                    continue
                pack = pack_size(p) or (stock["pack"] if stock else None)
                price = p.get("mrp")
                if shop["facility_kind"] in ("PHC","CHC","DH") and any(e["exact"] for e in scheme_matches(signature(p),p)):
                    price = 0
                offer = None
                if price is not None and (body.whole_packs or pack):
                    offer = discounted_price(price,shop["discount"]) if price else 0
                number, token = insert(db,sid,"stock",body.key,body.units,body.whole_packs)
                db.execute("""INSERT INTO nearby_checks(request_id,shop,formulation,created,pack,offered_price)
                                 VALUES(?,?,?,?,?,?)""",(number,sid,formulation,now,pack,offer))
                created.append((sid,number))
                result["tickets"].append({"ticket":token,"shop":sid,"name":shop["name"],"km":shop["km"]})
        remember_cooldowns([sid for sid,_ in created],formulation,now+7200)
        for sid, number in created:
            wake(("shop",sid))
            if messaging.partner_configured():
                background.add_task(deliver_nearby,number)
        return result

    @router.post("/citizen-api/check")
    def check(body: Check, request: Request):
        quota(connect,request,"stock-check",40)
        p=product(body.key)
        if not p or p.get("retired"):
            raise HTTPException(422,"Choose a current presentation")
        with closing(connect()) as db, db:
            begin_write(db, f"shop:{body.shop}" if body.hold else "nearby:"+formulation_key(p))
            shop=active(db,body.shop)
            if not body.hold and db.execute("SELECT 1 FROM nearby_checks WHERE shop=? AND formulation=? AND created>?",
                    (body.shop,formulation_key(p),time.time()-7200)).fetchone():
                raise HTTPException(429,"This pharmacy has recently received this stock enquiry.")
            existing=db.execute("""SELECT id FROM partner_requests WHERE shop=? AND key=? AND units=? AND whole_packs=?
                AND kind=? AND created>? AND expires>? LIMIT 1""",
                (body.shop,body.key,body.units,int(body.whole_packs),"hold" if body.hold else "stock",time.time()-600,time.time())).fetchone()
            if existing:
                raise HTTPException(429,"A matching request was recently sent. Call the pharmacy or try again later.")
            number, token=insert(db,body.shop,"hold" if body.hold else "stock",body.key,body.units,body.whole_packs)
            stock=stock_rows(db,[shop],{body.key}).get((body.shop,body.key))
        wake(("shop",body.shop))
        channel="desk"
        if shop["whatsapp"] and messaging.partner_configured() and not body.hold and stock and not body.whole_packs:
            size=stock["pack"] or pack_size(p)
            if size:
                try:
                    price = discounted_price(stock["price"],shop["discount"])
                    messaging.send_request(number,p["name"],body.units,size,price,shop["phone"],"dp")
                    channel="whatsapp"
                except (ValueError,messaging.httpx.HTTPError):
                    pass
        return {"ticket":token,"channel":channel}

    def ticket_snapshot(token):
        with closing(connect()) as db:
            row=db.execute("""SELECT shop,state,answer_key,hold_code,expires FROM partner_requests r WHERE secret=?
                    AND expires>? AND EXISTS(SELECT 1 FROM partners p WHERE p.id=r.shop AND active=1)""",
                    (digest(token),time.time())).fetchone()
        if not row:
            raise HTTPException(404,"Request expired")
        answer=dict(row)
        answer["medicine"]=product(row["answer_key"]) if row["answer_key"] else None
        return answer

    @router.get("/citizen-api/ticket")
    def ticket(response: Response,x_ticket: str=Header("")):
        response.headers["Cache-Control"]="no-store"
        return ticket_snapshot(x_ticket)

    @router.get("/citizen-api/ticket/events")
    async def ticket_events(request: Request,x_ticket: str=Header("")):
        initial = await asyncio.to_thread(ticket_snapshot,x_ticket)
        async def stream():
            async with listen(("shop",initial["shop"])) as event:
                while not await request.is_disconnected():
                    event.clear()
                    try:
                        latest = await asyncio.to_thread(ticket_snapshot,x_ticket)
                    except HTTPException:
                        yield 'data: {"state":"expired"}\n\n'
                        return
                    yield "data: "+json.dumps(latest,ensure_ascii=False)+"\n\n"
                    if latest["state"]!="pending":
                        return
                    try:
                        await asyncio.wait_for(event.wait(),max(.05,min(15,latest["expires"]-time.time())))
                    except TimeoutError:
                        pass
        return StreamingResponse(stream(),media_type="text/event-stream",headers={"Cache-Control":"no-store","X-Accel-Buffering":"no"})

    @router.post("/citizen-api/pharmacist-review/{shop}")
    async def crop(shop: int, request:Request, top:int=0,bottom:int=100):
        quota(connect,request,"crop",20)
        if not 0<=top<bottom<=100:
            raise HTTPException(422,"Invalid crop")
        with closing(connect()) as db:
            active(db,shop)
        image=prepare_image(await read_bytes(request,5_000_000),top,bottom,True,1100)
        image=await asyncio.to_thread(review_objects.store,connect,image)
        with closing(connect()) as db, db:
            active(db,shop)
            _, token=insert(db,shop,"review",None,None,False,image)
        wake(("shop",shop))
        return {"ticket":token}

    @router.post("/partner-api/read-card")
    async def card(request:Request,cloud:bool=False,x_partner:str=Header("")):
        with closing(connect()) as db:
            account(db,x_partner)
        return await transcribe(request,cloud,enhance=True,shelf=True)

    @router.get("/partner-api/inbox")
    def inbox(x_partner:str=Header("")):
        with closing(connect()) as db:
            shop=account(db,x_partner)
            rows=db.execute("""SELECT r.id,r.kind,r.key,r.units,r.whole_packs,r.state,r.hold_code,r.expires,
                            n.pack AS price_pack,n.offered_price,n.delivery FROM partner_requests r
                            LEFT JOIN nearby_checks n ON n.request_id=r.id WHERE r.shop=? AND r.expires>? ORDER BY r.id DESC""",(shop["id"],time.time()))
            return [{**dict(r),"medicine":(product(r["key"]) or {}).get("name") if r["key"] else None} for r in rows]

    @router.get("/partner-api/events")
    async def events(request:Request,x_partner:str=Header("")):
        with closing(connect()) as db:
            shop=account(db,x_partner)["id"]
        async def stream():
            async with listen(("shop",shop)) as event:
                while not await request.is_disconnected():
                    event.clear()
                    with closing(connect()) as db:
                        account(db,x_partner)
                    yield "data: refresh\n\n"
                    try:
                        await asyncio.wait_for(event.wait(),15)
                    except TimeoutError:
                        pass
        return StreamingResponse(stream(),media_type="text/event-stream",headers={"Cache-Control":"no-store"})

    @router.get("/partner-api/inbox/{number}/image")
    def image(number:int,x_partner:str=Header("")):
        with closing(connect()) as db:
            shop=account(db,x_partner)
            active(db,shop["id"])
            row=db.execute("SELECT image FROM partner_requests WHERE shop=? AND id=? AND expires>?",
                           (shop["id"],number,time.time())).fetchone()
            if not row or not row[0]:
                raise HTTPException(404)
            return Response(review_objects.read(db,row[0]),media_type="image/jpeg",headers={"Cache-Control":"no-store"})

    @router.post("/partner-api/inbox/{number}")
    def reply(number:int,answer:Reply,x_partner:str=Header("")):
        with closing(connect()) as db, db:
            begin_write(db, f"ticket:{number}")
            shop=account(db,x_partner)
            active(db, shop["id"])
            row=db.execute("SELECT * FROM partner_requests WHERE id=? AND shop=?",(number,shop["id"])).fetchone()
            if not row:
                raise HTTPException(404)
            applied=apply_reply(db,row,answer)
        wake(("shop",shop["id"]))
        return {"applied":applied}

    return router


def webhook_reply(connect, number, sender, available):
    with closing(connect()) as db, db:
        begin_write(db, f"ticket:{number}")
        row=db.execute("""SELECT r.* FROM partner_requests r JOIN partners p ON p.id=r.shop
                WHERE r.id=? AND r.kind='stock' AND p.active=1 AND p.whatsapp=1 AND p.phone=?""",
                (number,"+"+sender)).fetchone()
        if row and row["expires"]>time.time():
            terms = db.execute("SELECT offered_price FROM nearby_checks WHERE request_id=?",(number,)).fetchone()
            apply_reply(db,row,Reply(available=available,confirm_price=bool(available and terms and terms["offered_price"] is not None)))
            shop=row["shop"]
        else:
            return
    wake(("shop",shop))
