"""Quotes and inventory for publicly identified packs, using consenting pharmacy observations."""
import csv
import io
import math
import re
import time
from collections import Counter, defaultdict
from contextlib import closing
from decimal import Decimal, InvalidOperation

from fastapi import APIRouter, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field, model_validator

from partners import discounted_price
from presentations import alternatives, pack_size, product, signature, strict_brand_peers
from references import AS_OF, CENTRES, DISTRICTS, PACKS, PINS, distance
from infrastructure import cached

PIN_DISTRICTS = defaultdict(set)
for centre in CENTRES:
    PIN_DISTRICTS[centre["pin"]].add(centre["district"])
LEGACY = {"23": (0,10), "240": (1,10), "511": (2,15), "145": (3,10), "264": (5,10)}


def district_for(pin):
    listed = PIN_DISTRICTS.get(pin,set())
    if len(listed)==1:
        return next(iter(listed))
    district = PINS.get(pin, {}).get("district", "")
    aliases = {"raebareli":"rae bareli","bagpat":"baghpat","allahabad":"prayagraj","faizabad":"ayodhya","barabanki":"bara banki","sant ravidas nagar":"bhadohi",
               "jyotiba phule nagar":"amroha","mahamaya nagar":"hathras","chhatrapati shahuji maharaj nagar":"amethi"}
    name = aliases.get(district.lower(), district.lower())
    return next((d for d in DISTRICTS if d.lower()==name), None)


class Item(BaseModel):
    key: str = Field(pattern=r"^(?:[0-9]{1,8}|in:[0-9]{1,9})$")
    units: int = Field(ge=1, le=99999, strict=True)
    whole_packs: bool = False


class BasketRequest(BaseModel):
    items: list[Item] = Field(min_length=1,max_length=40)
    pin: str = Field(pattern=r"^[1-9][0-9]{5}$")
    latitude: float | None = Field(None,ge=-90,le=90)
    longitude: float | None = Field(None,ge=-180,le=180)
    substitutes: bool = False

    @model_validator(mode="after")
    def validate_items(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Enter both coordinates")
        if len({item.key for item in self.items}) != len(self.items):
            raise ValueError("Combine duplicate presentations")
        return self


from storage import postgres_url


def setup(db):
    if postgres_url():
        return
    def column(table, name, declaration):
        if name not in {r[1] for r in db.execute(f"PRAGMA table_info({table})")}:
            db.execute(f"ALTER TABLE {table} ADD COLUMN {name} {declaration}")
    db.execute("BEGIN IMMEDIATE")
    column("partners","discount","INTEGER NOT NULL DEFAULT 0")
    column("partners","district","TEXT")
    column("partners","facility_kind","TEXT NOT NULL DEFAULT 'Private'")
    column("catalogue_stock","pack","INTEGER")
    db.executescript("""
        CREATE INDEX IF NOT EXISTS active_partner_area ON partners(active,latitude,longitude);
        CREATE INDEX IF NOT EXISTS active_partner_pin ON partners(pin,active);
        CREATE INDEX IF NOT EXISTS catalogue_code ON catalogue_stock(code,shop);
        CREATE TABLE IF NOT EXISTS district_searches(
            district TEXT, hour INTEGER, key TEXT, missing INTEGER, count INTEGER DEFAULT 0,
            PRIMARY KEY(district,hour,key,missing));
        CREATE INDEX IF NOT EXISTS search_window ON district_searches(district,hour);
    """)


def validate_price(key, price, count=None, observation=False):
    entry = product(key)
    if not entry:
        raise HTTPException(422, "Unknown catalogue identifier")
    expected = pack_size(entry)
    if count and expected and count != expected:
        raise HTTPException(422, f"Pack size conflicts with the catalogue for {key}")
    if key in PACKS and price > entry["mrp"] and (not observation or price >= 10*entry["mrp"]):
        raise HTTPException(422, f"Check the decimal and pack size for {key}. Published MRP ₹{entry['mrp']/100:.2f}")
    return expected


def publish_csv(db, shop, value):
    reader = csv.DictReader(io.StringIO(value.strip()))
    if reader.fieldnames != ["code","tablets_per_pack","packs_available","pack_price_inr"]:
        raise HTTPException(422, "Use code,tablets_per_pack,packs_available,pack_price_inr")
    seen = set()
    rows = []
    for number, row in enumerate(reader,2):
        try:
            key = row["code"].strip()
            pack = int(row["tablets_per_pack"])
            packs = int(row["packs_available"])
            price = Decimal(row["pack_price_inr"])*100
            if (None in row or key in seen or not 1<=pack<=9999 or not 0<=packs<=100000
                    or not price.is_finite() or not 0<price<=10000000 or price!=int(price)):
                raise ValueError()
            validate_price(key,int(price),pack)
            rows.append((shop,key,packs,int(price),time.time(),pack))
            seen.add(key)
        except (ValueError,TypeError,AttributeError,InvalidOperation):
            raise HTTPException(422, f"Check code, duplicate, count and decimal price in row {number}")
    if not rows:
        raise HTTPException(422, "Add at least one row")
    db.executemany("INSERT INTO catalogue_stock(shop,code,packs,price,observed,pack) VALUES(?,?,?,?,?,?) ON CONFLICT(shop,code) DO UPDATE SET packs=excluded.packs,price=excluded.price,observed=excluded.observed,pack=excluded.pack",rows)
    return len(rows)


def area_shops(db, pin, origin):
    if origin:
        lat, lon = origin
        delta_lon = min(180, 0.25/max(.01, math.cos(math.radians(lat))))
        rows = db.execute("""SELECT * FROM partners WHERE active=1 AND
            (pin=? OR (latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ?))""",
            (pin,lat-.25,lat+.25,lon-delta_lon,lon+delta_lon))
    else:
        rows = db.execute("SELECT * FROM partners WHERE active=1 AND pin=?", (pin,))
    shops=[]
    for row in rows:
        point = [row["latitude"],row["longitude"]]
        km = round(distance(origin,point),2) if origin else None
        if row["pin"]==pin or km is not None and km<=25:
            shops.append({**{k:row[k] for k in ("id","name","phone","address","pin","discount","facility_kind")}, "point":point,"km":km})
    return sorted(shops,key=lambda s:(s["km"] is None,s["km"] or 0,s["id"]))


def stock_rows(db, shops, keys):
    rows = {}
    if not shops or not keys:
        return rows
    ids = [s["id"] for s in shops]
    marks = ",".join("?" for _ in ids)
    # Fetch only rows from participating shops in the search area.
    codes = list(keys)
    code_marks = ",".join("?" for _ in codes)
    for row in db.execute(f"SELECT * FROM catalogue_stock WHERE shop IN ({marks}) AND code IN ({code_marks})",(*ids,*codes)):
        rows[row["shop"],row["code"]] = dict(row)
    legacy_keys = {v:k for k,v in LEGACY.items() if k in keys}
    if legacy_keys:
        for row in db.execute(f"SELECT * FROM partner_stock WHERE shop IN ({marks})",ids):
            key = legacy_keys.get((row["product"],row["pack"]))
            if key and row["observed"] > rows.get((row["shop"],key),{}).get("observed",0):
                rows[row["shop"],key] = {**dict(row),"code":key}
    return rows


def evidence(item, key, p, shop, row, now):
    name = p["name"]
    result = {"key":key,"presentation":name,"presentation_hi":name,"units":item.units,"status":"unknown",
              "observed":None,"amount":None,"age":None,"packs":None,"pack":None,"price":None,"whole_packs":item.whole_packs}
    if not row:
        return result
    size = row["pack"] or pack_size(p)
    needed = item.units if item.whole_packs else (math.ceil(item.units/size) if size else None)
    price = discounted_price(row["price"],shop["discount"])
    age = max(0,int(now-row["observed"]))
    if age >= (43200 if row["packs"] else 21600):
        status = "stale"
    elif needed is None:
        status = "unknown"
    elif needed > row["packs"]:
        status = "insufficient"
    else:
        status = "confirmed"
    result.update(status=status,observed=row["observed"],age=age,packs=needed,pack=size,
                  amount=price*needed if status=="confirmed" else None,price=price)
    return result


def frontier(stores, items):
    # Keep the least cost at each coverage mask and stop count. One presentation per shop per line.
    if len(items)>8:
        return []
    full = (1<<len(items))-1
    states = {(0,0):(0,[-1]*len(items))}
    for index, store in enumerate(stores):
        prices = {0:0}
        for i,line in enumerate(store["lines"]):
            if line["status"]=="confirmed":
                prices.update({mask|(1<<i):cost+line["amount"] for mask,cost in prices.items()})
        available = max(prices)
        if not available:
            continue
        for (mask,count),(cost,assignment) in list(states.items()):
            remaining = available & ~mask
            subset = remaining
            while subset:
                state = (mask|subset,count+1)
                amount = cost+prices[subset]
                if state not in states or states[state][0]>amount:
                    states[state] = amount,[index if subset & (1<<i) else s for i,s in enumerate(assignment)]
                subset = (subset-1)&remaining
    plans = []
    for count in range(1,len(items)+1):
        entry = states.get((full,count))
        if entry and (not plans or entry[0]<plans[-1]["total"]):
            amount, allocation = entry
            stops = sorted(set(allocation))
            legs = [round(distance(stores[a]["point"],stores[b]["point"]),2) for a,b in zip(stops,stops[1:])]
            plans.append({"total":amount,"stops":stops,"allocation":allocation,"legs_km":legs})
    return plans


def quote(db, body, log=True, *, sample=False):
    now = time.time()
    origin = [body.latitude,body.longitude] if body.latitude is not None else PINS.get(body.pin,{}).get("point")
    choices = []
    products = {}
    for item in body.items:
        p = product(item.key)
        if not p or p.get("retired"):
            raise HTTPException(422, "Unknown or discontinued product "+item.key)
        products[item.key] = p
        keys = [item.key]
        if body.substitutes and not item.whole_packs:
            alt = alternatives(item.key)
            if not alt["pharmacist_review"]:
                for other in alt["packs"]:
                    products[other["code"]] = other
                    keys.append(other["code"])
        choices.append(keys)
    # A substitute shared by two requested lines needs a pharmacist's allocation of that stock.
    usage = Counter(k for keys in choices for k in keys)
    choices = [[k for k in keys if k==item.key or usage[k]==1] for item,keys in zip(body.items,choices)]
    if sample:
        from sample_pharmacies import sample_inventory
        stores, stock = sample_inventory(body.pin, origin, products, now)
    else:
        stores = area_shops(db,body.pin,origin)
        stock = stock_rows(db,stores,products)
    for shop in stores:
        lines = []
        for item,keys in zip(body.items,choices):
            offers = [evidence(item,key,products[key],shop,stock.get((shop["id"],key)),now) for key in keys]
            confirmed = [o for o in offers if o["status"]=="confirmed"]
            lines.append(min(confirmed,key=lambda o:o["amount"]) if confirmed else offers[0])
        shop.update(lines=lines,complete=all(x["status"]=="confirmed" for x in lines))
    plans = frontier(stores,body.items)
    district = district_for(body.pin)
    if log and district and not sample:
        hour = int(now//3600)
        db.executemany("""INSERT INTO district_searches VALUES(?,?,?,?,1) ON CONFLICT(district,hour,key,missing)
                          DO UPDATE SET count=district_searches.count+1""",[(district,hour,item.key,int(not any(
                   s["lines"][i]["status"]=="confirmed" for s in stores))) for i,item in enumerate(body.items)])
        db.execute("DELETE FROM district_searches WHERE hour<?",(hour-168,))
    return {"source":"sample" if sample else "partners","quoted_at":now,"origin":origin,"stores":stores,"frontier":plans,
            "optimizer_limit":8,"items":[{"key":i.key,"name":products[i.key]["name"]} for i in body.items]}


def routes(connect):
    router = APIRouter(prefix="/citizen-api")
    with closing(connect()) as db, db:
        setup(db)

    @router.post("/basket")
    def basket(body: BasketRequest):
        with closing(connect()) as db, db:
            return quote(db,body)

    @router.post("/sample-basket")
    def sample_basket(body: BasketRequest):
        return quote(None, body, log=False, sample=True)

    @router.post("/compare-strip")
    def compare_strip(expected: list[Item], observed: str=Query(max_length=32)):
        if not 1<=len(expected)<=40 or not product(observed):
            raise HTTPException(422,"Check the confirmed presentations")
        seen=product(observed)
        result=[]
        for item in expected:
            original=product(item.key)
            if not original:
                raise HTTPException(422,"Unknown prescription item")
            a,b=signature(original),signature(seen)
            status="same_pack" if item.key==observed else "unverified" if not a or not b else "same_presentation" if a==b else "different"
            result.append({"key":item.key,"status":status,"pharmacist_review":alternatives(item.key)["pharmacist_review"]})
        return result

    @router.get("/alternatives")
    def resolve(key: str=Query(max_length=32), pin: str=Query(default="",pattern=r"^(?:[1-9][0-9]{5})?$")):
        p = product(key)
        if not p:
            raise HTTPException(404,"Unknown catalogue identifier")
        alt = alternatives(key)
        peers = cached("peers-"+AS_OF,key,lambda:strict_brand_peers(key))
        cheaper = []
        if pin and signature(p) and pack_size(p):
            with closing(connect()) as db:
                shops = area_shops(db,pin,PINS.get(pin,{}).get("point"))
                by_shop = {s["id"]:s for s in shops}
                active = []
                if shops:
                    marks = ",".join("?" for _ in shops)
                    for row in db.execute(f"SELECT DISTINCT code FROM catalogue_stock WHERE shop IN ({marks}) AND code LIKE 'in:%' AND packs>0 AND observed>?",(*by_shop,time.time()-43200)):
                        candidate=product(row["code"])
                        if row["code"]!=key and candidate and signature(candidate)==signature(p):
                            active.append(candidate)
                observed = stock_rows(db,shops,{key,*(r["reference"] for r in active)})
                unit_prices = {}
                for shop in shops:
                    for k,entry in [(key,p),*((r["reference"],r) for r in active)]:
                        if not pack_size(entry):
                            continue
                        offer = evidence(Item(key=k,units=1),k,entry,shop,observed.get((shop["id"],k)),time.time())
                        if offer["status"]=="confirmed":
                            unit = Decimal(offer["price"])/offer["pack"]
                            if k not in unit_prices or unit < unit_prices[k]:
                                unit_prices[k]=unit
                if key in unit_prices:
                    cheaper = [r for r in active if unit_prices.get(r["reference"],Decimal("Infinity"))<unit_prices[key]]
        return {**alt,"brands":peers,"cheaper_brands":cheaper,"as_of":AS_OF}
    return router
