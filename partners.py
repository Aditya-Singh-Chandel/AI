"""Shared partner inventory. Independent of each citizen's synthetic rehearsal."""
import csv
import hashlib
import hmac
import io
import math
import secrets
import time
from contextlib import closing
from decimal import Decimal, InvalidOperation
from typing import Annotated

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, Field, StringConstraints


class Pharmacy(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
    address: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=240)]
    pin: str = Field(pattern=r"^[1-9][0-9]{5}$")
    phone: str = Field(pattern=r"^\+91[6-9][0-9]{9}$")
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    opted_in: bool
    district: str | None = Field(None,max_length=60)
    tehsil: str | None = Field(None,max_length=80)
    whatsapp: bool = False
    discount: int = Field(default=0,ge=0,le=99)
    facility_kind: str = Field(default='Private',pattern=r'^(Private|Jan Aushadhi|PHC|CHC|DH)$')


class Upload(BaseModel):
    csv_text: str = Field(min_length=1, max_length=32000)
    revision: int = Field(ge=0)


class RequestedItem(BaseModel):
    product: int | str
    whole_packs: bool = False
    units: int = Field(ge=1, le=999)


class Trip(BaseModel):
    include_call_list: bool = False
    pin: str = Field(pattern=r"^[1-9][0-9]{5}$")
    items: list[RequestedItem] = Field(min_length=1, max_length=40)
    substitutes: bool = False
    latitude: float | None = Field(None,ge=-90,le=90)
    longitude: float | None = Field(None,ge=-180,le=180)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def discounted_price(price, discount):
    return max(1, (price * (100 - discount) + 50) // 100)


from storage import begin_write, postgres_url


def setup(connect):
    if postgres_url():
        return
    with closing(connect()) as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS partners(
          id INTEGER PRIMARY KEY, secret TEXT UNIQUE, name TEXT, address TEXT, pin TEXT,
          phone TEXT, latitude REAL, longitude REAL, active INTEGER DEFAULT 0, revision INTEGER DEFAULT 0);
        CREATE TABLE IF NOT EXISTS partner_stock(
          shop INTEGER, product INTEGER, pack INTEGER, packs INTEGER, price INTEGER, observed REAL,
          PRIMARY KEY(shop,product));
        """)


def invite(connect):
    token = secrets.token_urlsafe(32)
    with closing(connect()) as db, db:
        db.execute("INSERT INTO partners(secret) VALUES(?)", (digest(token),))
    return token


def account(db, token):
    row = db.execute("SELECT * FROM partners WHERE secret=?", (digest(token),)).fetchone()
    if not row or not hmac.compare_digest(row["secret"], digest(token)):
        raise HTTPException(403, "A pharmacy invitation is required")
    return row


def parse_inventory(value, catalog):
    reader = csv.DictReader(io.StringIO(value.strip()))
    fields = ["product_id", "tablets_per_pack", "packs_available", "pack_price_inr"]
    if reader.fieldnames != fields:
        raise HTTPException(422, "Use the columns from the CSV template in the same order")
    updates = {}
    for line, row in enumerate(reader, 2):
        try:
            product, pack, packs = (int(row[k]) for k in fields[:3])
            amount = Decimal(row[fields[3]]) * 100
            if (None in row or product in updates or not 0 <= product < len(catalog)
                    or not 1 <= pack <= 999 or not 0 <= packs <= 100000 or not amount.is_finite()
                    or not 0 < amount <= 10000000 or amount != int(amount)):
                raise ValueError()
            updates[product] = (product, pack, packs, int(amount))
        except (ValueError, TypeError, InvalidOperation):
            raise HTTPException(422, f"Check product, quantity and price on row {line}")
    if not updates:
        raise HTTPException(422, "Add at least one stock row")
    return updates.values()


def partner_rows(connect, pin):
    with closing(connect()) as db:
        return db.execute("""SELECT p.id,p.name,p.address,p.phone,p.latitude,p.longitude,
                                  s.product,s.pack,s.packs,(CASE WHEN (s.price*(100-p.discount)+50)/100<1 THEN 1 ELSE (s.price*(100-p.discount)+50)/100 END) AS price,s.observed
                           FROM partners p LEFT JOIN partner_stock s ON s.shop=p.id
                           WHERE p.pin=? AND p.active=1 ORDER BY p.id""",(pin,)).fetchall()


def required_packs(item, pack):
    return item.units if getattr(item, "whole_packs", False) else math.ceil(item.units / pack)


def price_shops(rows, items, now):
    products = [item.product for item in items]
    shops={}
    for row in rows:
        if row["product"] not in products or now-row["observed"]>=43200: continue
        index=products.index(row["product"])
        packs=required_packs(items[index], row["pack"])
        if packs>row["packs"]: continue
        shop=shops.setdefault(row["id"],{"name":row["name"],"phone":row["phone"],"address":row["address"],
                                        "latitude":row["latitude"],"longitude":row["longitude"],"lines":{}})
        shop["lines"][index]={"product":row["product"],"packs":packs,"pack":row["pack"],"amount":packs*row["price"],"observed":row["observed"]}
    return shops


def solve_basket(shops, size, cost_first, extra_fare=0):
    full = (1 << size) - 1
    # One state per covered subset. Each shop contributes at most one stop.
    best={0:(0,[])}
    def rank(cost, count):
        return (cost + count * extra_fare, count) if cost_first else (count, cost)
    for shop in shops.values():
        available=sum(1<<i for i in shop["lines"])
        prices={0:0}
        for index,line in shop["lines"].items():
            prices.update({mask | (1<<index):amount+line["amount"] for mask,amount in prices.items()})
        for covered,(cost,stops) in list(best.items()):
            remaining=available & ~covered
            subset=remaining
            while subset:
                total=cost+prices[subset]
                prior=best.get(covered|subset)
                new_count=len(stops)+1
                score=rank(total,new_count)
                if prior is None or score < rank(prior[0],len(prior[1])):
                    chosen=[line for i,line in shop["lines"].items() if subset & (1<<i)]
                    best[covered|subset]=(total,stops+[{**shop,"lines":chosen}])
                subset=(subset-1)&remaining
    if full in best:
        amount,stops=best[full]
        return {"amount":amount,"stops":stops}


def call_list(rows, items, now):
    shops = {}
    for row in rows:
        shop = shops.setdefault(row["id"], {
            "name": row["name"], "phone": row["phone"], "address": row["address"], "stock": {}
        })
        shop["stock"][row["product"]] = row

    calls = []
    for shop in shops.values():
        observations = shop.pop("stock")
        lines = []
        for item in items:
            row = observations.get(item.product)
            status = "unknown"
            observed = None
            if row is not None:
                observed = row["observed"]
                if now - observed >= (21600 if row["packs"] == 0 else 43200):
                    status = "stale"
                elif row["packs"] < required_packs(item, row["pack"]):
                    status = "insufficient"
                else:
                    status = "confirmed"
            lines.append({"product": item.product, "units": item.units, "status": status, "observed": observed})
        calls.append({**shop, "lines": lines, "confirmed": sum(line["status"] == "confirmed" for line in lines)})
    return sorted(calls, key=lambda shop: (-shop["confirmed"], shop["name"]))


def routes(connect, catalog):
    setup(connect)
    router = APIRouter(prefix="/partner-api")

    @router.get("/account")
    def profile(x_partner: str = Header(default="")):
        with closing(connect()) as db:
            row = account(db, x_partner)
            result={k: row[k] for k in ("name","address","pin","phone","latitude","longitude","active","revision","discount","facility_kind","whatsapp","district")}
            locality=db.execute("SELECT tehsil FROM partner_locality WHERE shop=?",(row["id"],)).fetchone()
            result["tehsil"]=locality["tehsil"] if locality else ""
            result["inventory"]=[dict(r) for r in db.execute(
                "SELECT product,pack,packs,price,observed FROM partner_stock WHERE shop=? ORDER BY product",(row["id"],))]
            from presentations import product
            result["catalogue_stock"] = [{**dict(r),"name":(product(r["code"]) or {}).get("name",r["code"])} for r in db.execute(
                "SELECT code,pack,packs,price,observed FROM catalogue_stock WHERE shop=? ORDER BY code",(row["id"],))]
            return result

    @router.post("/profile")
    def save_profile(profile: Pharmacy, x_partner: str = Header(default="")):
        from references import DISTRICTS
        if profile.district and profile.district not in DISTRICTS:
            raise HTTPException(422,"Unknown UP district")
        with closing(connect()) as db, db:
            row = account(db, x_partner)
            if profile.tehsil is not None:
                db.execute("""INSERT INTO partner_locality VALUES(?,?) ON CONFLICT(shop) DO UPDATE SET tehsil=excluded.tehsil""",
                           (row["id"]," ".join(profile.tehsil.split())))
            db.execute("""UPDATE partners SET name=?,address=?,pin=?,phone=?,latitude=?,longitude=?,active=?,discount=?,facility_kind=?,whatsapp=?,district=?
                          WHERE id=?""",(profile.name.strip(),profile.address.strip(),profile.pin,profile.phone,
                                         profile.latitude,profile.longitude,int(profile.opted_in),profile.discount,profile.facility_kind,int(profile.whatsapp),profile.district or None,row["id"]))
        return {"saved": True}

    @router.post("/inventory")
    def inventory(upload: Upload, x_partner: str = Header(default="")):
        with closing(connect()) as db, db:
            begin_write(db, "partner:"+digest(x_partner))
            row = account(db, x_partner)
            if not row["active"]: raise HTTPException(409,"Publish your pharmacy profile first")
            if row["revision"] != upload.revision: raise HTTPException(409,"Inventory changed. Reopen the desk before confirming.")
            if upload.csv_text.lstrip().startswith("code,"):
                from catalogue import publish_csv
                count = publish_csv(db,row["id"],upload.csv_text)
                db.execute("UPDATE partners SET revision=revision+1 WHERE id=?", (row["id"],))
                return {"saved":count,"revision":upload.revision+1}
            rows = parse_inventory(upload.csv_text, catalog)
            now = time.time()
            db.executemany("INSERT INTO partner_stock VALUES(?,?,?,?,?,?) ON CONFLICT(shop,product) DO UPDATE SET pack=excluded.pack,packs=excluded.packs,price=excluded.price,observed=excluded.observed",
                           [(row["id"],*item,now) for item in rows])
            db.execute("UPDATE partners SET revision=revision+1 WHERE id=?", (row["id"],))
        return {"saved":len(rows), "revision":upload.revision+1}

    @router.get("/nearby")
    def nearby(product: int, units: int, pin: str, latitude: float | None=None, longitude: float | None=None):
        if not (0<=product<len(catalog) and 1<=units<=999 and len(pin)==6 and pin.isascii() and pin.isdigit() and pin[0]!="0"):
            raise HTTPException(422,"Check the PIN, medicine and quantity")
        if ((latitude is None)!=(longitude is None) or
                latitude is not None and not (-90<=latitude<=90 and -180<=longitude<=180)):
            raise HTTPException(422,"Invalid location")
        with closing(connect()) as db:
            rows=db.execute("""SELECT p.name,p.address,p.phone,p.latitude,p.longitude,
                                      s.pack,s.packs,CASE WHEN s.price IS NOT NULL THEN (CASE WHEN (s.price*(100-p.discount)+50)/100<1 THEN 1 ELSE (s.price*(100-p.discount)+50)/100 END) END AS price,s.observed FROM partners p
                               LEFT JOIN partner_stock s ON s.shop=p.id AND s.product=?
                               WHERE p.active=1 AND p.pin=?""",(product,pin)).fetchall()
        offers=[]
        for row in rows:
            offer=dict(row)
            offer["status"]="unknown"
            offer["total"]=None
            if row["observed"] is not None:
                age=time.time()-row["observed"]
                needed=math.ceil(units/row["pack"])
                if age >= (21600 if row["packs"]==0 else 43200): offer["status"]="stale"
                elif needed>row["packs"]: offer["status"]="insufficient"
                else:
                    offer.update(status="confirmed",total=needed*row["price"],needed=needed)
            offer.pop("packs")
            if latitude is not None:
                delta_lat=math.radians(row["latitude"]-latitude)
                delta_lon=math.radians(row["longitude"]-longitude)
                a=math.sin(delta_lat/2)**2+math.cos(math.radians(latitude))*math.cos(math.radians(row["latitude"]))*math.sin(delta_lon/2)**2
                offer["km"]=round(12742*math.asin(math.sqrt(min(1,a))),2)
            offers.append(offer)
        return sorted(offers,key=lambda o:(o["total"] is None,o["total"] or 0,o.get("km",0),o["name"]))

    @router.post("/trip")
    def trip(request: Trip):
        products = [item.product for item in request.items]
        if all(isinstance(p,str) for p in products):
            from catalogue import BasketRequest, Item, quote
            from pydantic import ValidationError
            try:
                body=BasketRequest(pin=request.pin,latitude=request.latitude,longitude=request.longitude,
                        substitutes=request.substitutes,items=[Item(key=i.product,units=i.units,whole_packs=i.whole_packs) for i in request.items])
            except ValidationError:
                raise HTTPException(422,"Check catalogue identifiers, coordinates and duplicate lines")
            with closing(connect()) as db, db:
                result=quote(db,body)
            plans=result["frontier"]
            return {**result,"fewest":plans[0] if plans else None,"cheapest":plans[-1] if plans else None}
        if (any(not isinstance(p,int) for p in products) or min(products)<0 or max(products)>=len(catalog)
                or len(products)!=len(set(products))):
            raise HTTPException(422,"Select distinct catalogue items")
        rows = partner_rows(connect, request.pin)
        now = time.time()
        shops = price_shops(rows, request.items, now)
        result = {"fewest": solve_basket(shops, len(products), False),
                  "cheapest": solve_basket(shops, len(products), True)}
        if request.include_call_list and result["fewest"] is None:
            result["calls"] = call_list(rows, request.items, now)
        return result

    return router
