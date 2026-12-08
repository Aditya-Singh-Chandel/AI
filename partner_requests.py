"""Pharmacist inbox for exact stock checks, voluntary pickup holds and cropped-line review."""
import asyncio
import json
import secrets
import time
from contextlib import closing

from fastapi import APIRouter, Header, HTTPException, Request, Response
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from infrastructure import listen, quota, wake
from storage import begin_write, postgres_url
from partners import account, digest, discounted_price
from catalogue import stock_rows
from presentations import pack_size, product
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


def apply_reply(db, row, answer):
    now=time.time()
    if row["expires"]<=now:
        raise HTTPException(409,"Request expired")
    if row["state"]!="pending":
        return False
    if row["kind"]=="review" and answer.available and not product(answer.key or ""):
        raise HTTPException(422,"Choose an exact catalogue identifier")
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

    @router.post("/citizen-api/check")
    def check(body: Check, request: Request):
        quota(connect,request,"stock-check",40)
        p=product(body.key)
        if not p:
            raise HTTPException(422,"Unknown presentation")
        with closing(connect()) as db, db:
            begin_write(db, f"shop:{body.shop}")
            shop=active(db,body.shop)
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

    @router.get("/citizen-api/ticket")
    def ticket(response: Response,x_ticket: str=Header("")):
        response.headers["Cache-Control"]="no-store"
        with closing(connect()) as db:
            row=db.execute("""SELECT state,answer_key,hold_code,expires FROM partner_requests r WHERE secret=?
                    AND expires>? AND EXISTS(SELECT 1 FROM partners p WHERE p.id=r.shop AND active=1)""",
                    (digest(x_ticket),time.time())).fetchone()
        if not row:
            raise HTTPException(404,"Request expired")
        answer=dict(row)
        answer["medicine"]=product(row["answer_key"]) if row["answer_key"] else None
        return answer

    @router.post("/citizen-api/pharmacist-review/{shop}")
    async def crop(shop: int, request:Request, top:int=0,bottom:int=100):
        quota(connect,request,"crop",20)
        if not 0<=top<bottom<=100:
            raise HTTPException(422,"Invalid crop")
        with closing(connect()) as db:
            active(db,shop)
        image=prepare_image(await read_bytes(request,5_000_000),top,bottom,True,1100)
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
            rows=db.execute("""SELECT id,kind,key,units,whole_packs,state,hold_code,expires FROM partner_requests
                            WHERE shop=? AND expires>? ORDER BY id DESC""",(shop["id"],time.time()))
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
            row=db.execute("SELECT image FROM partner_requests WHERE shop=? AND id=? AND expires>?",
                           (shop["id"],number,time.time())).fetchone()
            if not row or not row[0]:
                raise HTTPException(404)
            return Response(row[0],media_type="image/jpeg",headers={"Cache-Control":"no-store"})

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
            apply_reply(db,row,Reply(available=available))
            shop=row["shop"]
        else:
            return
    wake(("shop",shop))
