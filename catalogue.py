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
from pickup_trips import catalogue_generic, comparable_pack, live_generic, shopping_options
from trip_distances import DEFAULT_RATE
from presentations import (alternatives, composition_match, fields, pack_size, product, related_packs,
                           scheme_matches, signature, strict_brand_peers)
from references import AS_OF, CENTRES, DISTRICTS, PACKS, PINS, distance
from infrastructure import cached, operational_namespace

PIN_DISTRICTS = defaultdict(set)
for centre in CENTRES:
    PIN_DISTRICTS[centre["pin"]].add(centre["district"])
LEGACY = {"23": (0,10), "240": (1,10), "511": (2,15), "145": (3,10), "264": (5,10)}
INVENTORY_FRESH_SECONDS = 12 * 3600
REPLY_FRESH_SECONDS = 2 * 3600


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
    fare_per_km: int = Field(DEFAULT_RATE, ge=0, le=100000, strict=True)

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
    if not entry or entry.get("retired"):
        raise HTTPException(422, "Unknown or discontinued catalogue identifier")
    expected = pack_size(entry)
    if count and expected and count != expected:
        raise HTTPException(422, f"Pack size conflicts with the catalogue for {key}")
    if entry.get("mrp") is not None and price > entry["mrp"] and (not observation or price >= 10*entry["mrp"]):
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
    from public_catalogue import spatial_rows
    rows = spatial_rows(db,pin,origin) if origin else None
    if origin and rows is None:
        lat, lon = origin
        delta_lon = min(180, 0.25/max(.01, math.cos(math.radians(lat))))
        rows = db.execute("""SELECT * FROM partners WHERE active=1 AND
            (pin=? OR (latitude BETWEEN ? AND ? AND longitude BETWEEN ? AND ?))""",
            (pin,lat-.25,lat+.25,lon-delta_lon,lon+delta_lon))
    elif not origin:
        rows = db.execute("SELECT * FROM partners WHERE active=1 AND pin=?", (pin,))
    shops=[]
    for row in rows:
        point = [row["latitude"],row["longitude"]]
        km = distance(origin,point) if origin else None
        if row["pin"]==pin or km is not None and km<=25:
            shops.append({**{k:row[k] for k in ("id","name","phone","address","pin","discount","facility_kind","revision")},
                          "point":point,"km":round(km,2) if km is not None else None})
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


def active_brand_stock(db, shops):
    if not shops:
        return []
    ids = [s["id"] for s in shops]
    marks = ",".join("?" for _ in ids)
    rows = db.execute(f"""SELECT DISTINCT code FROM catalogue_stock WHERE shop IN ({marks})
                         AND code LIKE 'in:%' AND packs>0 AND observed>?""", (*ids, time.time()-43200))
    return [p for row in rows if (p := product(row["code"])) and not p.get("retired")]


def stock_replies(db, shops, keys, now):
    if not shops or not keys:
        return {}
    ids = [s["id"] for s in shops]
    places = ",".join("?" for _ in ids)
    codes = ",".join("?" for _ in keys)
    rows = db.execute(f"""SELECT r.shop,r.key,q.units,q.whole_packs,r.answered,n.pack,n.accepted_price,
        CASE WHEN r.answered<=CASE WHEN n.request_id IS NULL THEN ? WHEN r.available=1 THEN ? ELSE ? END
        THEN 'stale' WHEN r.available=1 AND n.accepted_price IS NOT NULL THEN 'confirmed'
        WHEN r.available=1 THEN 'reported' ELSE 'declined' END AS status
        FROM partner_stock_reports r JOIN partner_requests q ON q.id=r.request_id
        LEFT JOIN nearby_checks n ON n.request_id=r.request_id
        WHERE r.shop IN ({places}) AND r.key IN ({codes}) AND r.answered>?
        ORDER BY r.answered,r.request_id""", (now-REPLY_FRESH_SECONDS,now-INVENTORY_FRESH_SECONDS,now-21600,
                                              *ids,*keys,now-INVENTORY_FRESH_SECONDS))
    return {(r["shop"],r["key"],r["units"],bool(r["whole_packs"])): dict(r) for r in rows}


def evidence(item, key, p, shop, row, now, reply=None):
    name = p["name"]
    result = {"key":key,"presentation":name,"presentation_hi":name,"units":item.units,"status":"unknown",
              "observed":None,"amount":None,"age":None,"packs":None,"pack":None,"price":None,"whole_packs":item.whole_packs,
              "reported_packs":None}
    if reply and (not row or reply["answered"] > row["observed"]):
        if reply["status"]=="confirmed":
            packs = item.units if item.whole_packs else math.ceil(item.units/reply["pack"])
            result.update(pack=reply["pack"],packs=packs,price=reply["accepted_price"],amount=packs*reply["accepted_price"])
        return {**result, "status":reply["status"],
                "observed":reply["answered"], "age":int(now-reply["answered"])}
    if not row:
        return result
    size = row["pack"] or pack_size(p)
    needed = item.units if item.whole_packs else (math.ceil(item.units/size) if size else None)
    price = discounted_price(row["price"],shop["discount"])
    age = max(0,int(now-row["observed"]))
    if age >= (INVENTORY_FRESH_SECONDS if row["packs"] else 21600):
        status = "stale"
    elif needed is None:
        status = "unknown"
    elif needed > row["packs"]:
        status = "insufficient"
    else:
        status = "confirmed"
    result.update(status=status,observed=row["observed"],age=age,packs=needed,pack=size,reported_packs=row["packs"],
                  amount=price*needed if status=="confirmed" else None,price=None if status=="stale" else price)
    return result


def frontier(stores, items, excluded=()):
    # Keep the least cost at each coverage mask and stop count. One presentation per shop per line.
    if len(items)>8:
        return []
    full = (1<<len(items))-1
    states = {(0,0):(0,[-1]*len(items))}
    for index, store in enumerate(stores):
        if index in excluded:
            continue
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
    generics, generic_keys = [], []
    products = {}
    stores = [] if sample else area_shops(db,body.pin,origin)
    local_brands = defaultdict(list)
    if body.substitutes and not sample:
        for brand in active_brand_stock(db, stores):
            if (sig := signature(brand)):
                local_brands[sig].append(brand)
    for item in body.items:
        p = product(item.key)
        if not p or p.get("retired"):
            raise HTTPException(422, "Unknown or discontinued product "+item.key)
        products[item.key] = p
        keys = [item.key]
        alt = alternatives(item.key)
        packs = ([p] if item.key in PACKS else []) + alt["packs"]
        unit_count = item.units * (pack_size(p) or 0) if item.whole_packs else 0
        unit_option = catalogue_generic(Item(key=item.key,units=unit_count),p,packs) if 0 < unit_count <= 99999 else None
        generics.append({"key":item.key,"pharmacist_review":alt["pharmacist_review"],
                         "catalogue":catalogue_generic(item,p,packs),"confirmed":None,"as_written":None,
                         "unit_option":unit_option, "unit_count":unit_count})
        eligible = [other for other in packs if comparable_pack(item,p,other)
                    and (other["code"]==item.key or not alt["pharmacist_review"])]
        generic_keys.append([other["code"] for other in eligible])
        for other in eligible:
            products[other["code"]] = other
        if body.substitutes and not alt["pharmacist_review"]:
            for other in [*eligible, *local_brands.get(signature(p), ())]:
                candidate = other.get("reference") or other["code"]
                if candidate not in keys and comparable_pack(item,p,other):
                    products[candidate] = other
                    keys.append(candidate)
        choices.append(keys)
    # A substitute shared by two requested lines needs a pharmacist's allocation of that stock.
    usage = Counter(k for keys in choices for k in keys)
    choices = [[k for k in keys if k==item.key or usage[k]==1] for item,keys in zip(body.items,choices)]
    if sample:
        from sample_pharmacies import sample_inventory
        stores, stock = sample_inventory(body.pin, origin, products, now)
        replies = {}
    else:
        if stores:
            version = repr((sorted((s["id"],s["revision"]) for s in stores),sorted(products)))
            raw = cached(operational_namespace()+"-stock-v1",version,
                         lambda:list(stock_rows(db,stores,products).values()),INVENTORY_FRESH_SECONDS)
            stock = {(row["shop"],row["code"]):row for row in raw}
        else:
            stock = {}
        replies = stock_replies(db,stores,products,now)
    priced_generics = [[] for _ in body.items]
    priced_originals = [[] for _ in body.items]
    for shop_index,shop in enumerate(stores):
        lines = []
        for i,(item,keys) in enumerate(zip(body.items,choices)):
            all_offers = {k:evidence(item,k,products[k],shop,stock.get((shop["id"],k)),now,
                                    replies.get((shop["id"],k,item.units,item.whole_packs)))
                          for k in dict.fromkeys([*keys,*generic_keys[i]])}
            priced_generics[i].extend((shop_index,all_offers[k]) for k in generic_keys[i]
                                      if all_offers[k]["status"]=="confirmed")
            if all_offers[item.key]["status"]=="confirmed":
                priced_originals[i].append((shop_index,all_offers[item.key]))
            offers = [all_offers[k] for k in keys]
            confirmed = [o for o in offers if o["status"]=="confirmed"]
            lines.append(min(confirmed,key=lambda o:o["amount"]) if confirmed else
                         next((o for o in offers if o["status"]=="reported"),offers[0]))
        shop.update(lines=lines,complete=all(x["status"]=="confirmed" for x in lines))
    for i,g in enumerate(generics):
        g["confirmed"],g["as_written"] = live_generic(priced_generics[i]),live_generic(priced_originals[i])
    trips = shopping_options(body,stores,origin,generics,sample)
    plans = frontier(stores,body.items,trips["unroutable_stores"])
    district = district_for(body.pin)
    if log and district and not sample:
        hour = int(now//3600)
        db.executemany("""INSERT INTO district_searches VALUES(?,?,?,?,1) ON CONFLICT(district,hour,key,missing)
                          DO UPDATE SET count=district_searches.count+1""",[(district,hour,item.key,int(not any(
                   s["lines"][i]["status"] in ("confirmed","reported") for s in stores))) for i,item in enumerate(body.items)])
        db.execute("DELETE FROM district_searches WHERE hour<?",(hour-168,))
    return {"source":"sample" if sample else "partners","quoted_at":now,"origin":origin,"stores":stores,"frontier":plans,"trips":trips,
            "optimizer_limit":8,"items":[{"key":i.key,"name":products[i.key]["name"]} for i in body.items]}


def routes(connect):
    router = APIRouter(prefix="/citizen-api")
    with closing(connect()) as db, db:
        setup(db)

    @router.post("/basket")
    def basket(body: BasketRequest):
        from citizen_workflow import run
        with closing(connect()) as db, db:
            return run("discover",{},db=db,basket=body,log=True)

    @router.post("/basket/refresh")
    def refresh_basket(body: BasketRequest):
        from citizen_workflow import run
        with closing(connect()) as db:
            return run("discover",{},db=db,basket=body,log=False)

    @router.post("/sample-basket")
    def sample_basket(body: BasketRequest):
        return quote(None, body, log=False, sample=True)

    @router.post("/compare-strip")
    def compare_strip(expected: list[Item], observed: str=Query(max_length=32)):
        from citizen_workflow import run
        return run("strip",{"observed":observed},items=expected)["lines"]

    @router.get("/scheme-question")
    def scheme_question(query:str=Query(min_length=1,max_length=240),care:str=Query("medicine",pattern="^(medicine|hospital|mother)$"),
                        age:str=Query("unsure",pattern="^(unsure|under70|70plus)$"),
                        cover:str=Query("none",pattern="^(none|PM-JAY|CGHS|ECHS|ESIC)$")):
        from citizen_workflow import run
        with closing(connect()) as db:
            return run("schemes",{"query":query,"care":care,"age":age,"cover":cover},db=db)

    @router.get("/alternatives")
    def resolve(key: str=Query(max_length=32), pin: str=Query(default="",pattern=r"^(?:[1-9][0-9]{5})?$")):
        p = product(key)
        if not p:
            raise HTTPException(404,"Unknown catalogue identifier")
        alt = alternatives(key)
        sig = signature(p)
        reference_units = pack_size(p)
        reference_packs = ([p] if key in PACKS else []) + alt["packs"]
        price_reference = catalogue_generic(Item(key=key,units=reference_units or 1,whole_packs=not reference_units),
                                           p,reference_packs)
        peers = cached("peers-v3-"+AS_OF,key,lambda:strict_brand_peers(key))
        offers = {}
        related = {r["product"]["code"]: r for r in related_packs(key)}
        if pin and sig:
            with closing(connect()) as db:
                from public_catalogue import matching_brands
                indexed = matching_brands(db,p)
                if indexed is not None:
                    peers = indexed
                shops = area_shops(db,pin,PINS.get(pin,{}).get("point"))
                active = []
                for brand in active_brand_stock(db,shops):
                    match = composition_match(sig, signature(brand))
                    if not match:
                        continue
                    if match["kind"] == "exact":
                        active.append(brand)
                    else:
                        related[brand["reference"]] = {"product":brand, **match}
                entries = {r.get("reference") or r["code"]: r for r in [p,*alt["packs"],*active]}
                entries.update({k:r["product"] for k,r in related.items()})
                observed = stock_rows(db,shops,entries)
                now = time.time()
                replies = stock_replies(db,shops,entries,now)
                for shop in shops:
                    for k,entry in entries.items():
                        offer = evidence(Item(key=k,units=1,whole_packs=True),k,entry,shop,observed.get((shop["id"],k)),now,
                                         replies.get((shop["id"],k,1,True)))
                        if offer["status"]=="confirmed" and offer["pack"]:
                            prev = offers.get(k)
                            if prev is None or offer["price"]*prev["units"] < prev["price"]*offer["pack"]:
                                offers[k] = {"product":entry,"price":offer["price"],"units":offer["pack"],
                                             "shop":shop["name"],"pin":shop["pin"],"phone":shop["phone"],"observed":offer["observed"]}
        base = offers.get(key)
        local = sorted((o for k,o in offers.items() if k not in related), key=lambda o:Decimal(o["price"])/o["units"])
        for offer in local:
            offer["cheaper"] = bool(base and offer["price"]*base["units"] < base["price"]*offer["units"])
        related_groups = defaultdict(list)
        for k,row in related.items():
            related_groups[row["kind"]].append({**row,"offer":offers.get(k)})
        suggestions = []
        for kind in ("salt_label","different_strength","strength_and_salt_label","partial"):
            ranked = sorted(related_groups[kind], key=lambda r:not bool(r["offer"]))
            suggestions.extend(ranked[:6])
        return {**alt,"brands":peers,"cheaper_brands":[o["product"] for o in local if o["cheaper"] and o["product"].get("reference")],
                "as_of":AS_OF,"components":fields(sig),"form":sig[1] if sig else None,
                "release":list(sig[2]) if sig else None, "composition":p.get("composition") or p["name"],
                "composition_source":p.get("composition_source"),"reference_mrp":p.get("reference_mrp"),"price_source":p.get("price_source"),
                "reference_units":pack_size(p), "exact_match":composition_match(sig,sig),"related":suggestions,"edl":scheme_matches(sig,p),
                "generic_reference":price_reference,"local_offers":local}
    return router
