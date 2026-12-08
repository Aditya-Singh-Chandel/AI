"""Aggregate public reporting coverage without exposing individual enquiries."""
from collections import Counter, defaultdict
from contextlib import closing
from functools import lru_cache
from statistics import median
import time

from fastapi import HTTPException

from catalogue import LEGACY, district_for
from presentations import product
from references import CENTRES, DISTRICTS


@lru_cache(maxsize=1)
def district_points():
    points = defaultdict(list)
    for centre in CENTRES:
        if centre.get("point"):
            points[centre["district"]].append(centre["point"])
    return {name: [round(median(axis), 4) for axis in zip(*locations)] for name, locations in points.items()}


def reporting_period(hours):
    if not 1 <= hours <= 168:
        raise HTTPException(422, "Choose a 1–168 hour reporting period")
    now = time.time()
    return now, now - hours * 3600


def observations(db, since, now):
    # Translate the older inventory format only for known catalogue presentations and pack sizes.
    legacy = ",".join("(?,?,?)" for _ in LEGACY)
    keys = [v for key, (product_id, pack) in LEGACY.items() for v in (product_id, pack, key)]
    return db.execute(f"""WITH legacy(product,pack,code) AS (VALUES {legacy}),
        observed_rows AS (
            SELECT c.shop,c.code,c.packs>0 AS available,c.observed,1 AS priority FROM catalogue_stock c
            WHERE c.observed BETWEEN ? AND ?
            UNION ALL SELECT s.shop,CAST(l.code AS TEXT),s.packs>0,s.observed,0 FROM partner_stock s
            JOIN legacy l ON s.product=CAST(l.product AS INTEGER) AND s.pack=CAST(l.pack AS INTEGER)
            WHERE s.observed BETWEEN ? AND ?
            UNION ALL SELECT shop,key,available<>0,answered,2 FROM partner_stock_reports
            WHERE answered BETWEEN ? AND ?),
        ordered AS (SELECT *,row_number() OVER(PARTITION BY shop,code ORDER BY observed DESC,priority DESC) AS recency
                    FROM observed_rows)
        SELECT shop,code,available,observed FROM ordered WHERE recency=1""", (*keys, since,now,since,now,since,now))


def reporting_shops(db):
    shops = {}
    for row in db.execute("""SELECT p.id,p.district,p.pin,p.facility_kind,l.tehsil FROM partners p
                            LEFT JOIN partner_locality l ON l.shop=p.id WHERE p.active=1"""):
        district = row["district"] or district_for(row["pin"])
        if district in DISTRICTS:
            shops[row["id"]] = (district, row["facility_kind"], row["tehsil"] or "")
    return shops


def statewide_coverage(connect, window_hours):
    now, since = reporting_period(window_hours)
    with closing(connect()) as db:
        shops = reporting_shops(db)
        participating = Counter(district for district, _, _ in shops.values())
        responders = defaultdict(set)
        sold_out = Counter()
        for r in observations(db, since, now):
            if r["shop"] in shops:
                district = shops[r["shop"]][0]
                responders[district].add(r["shop"])
                if not r["available"]:
                    sold_out[district] += 1
        searches = {r["district"]: r for r in db.execute("""SELECT district,sum(count) AS searches,
            sum(missing*count) AS missing FROM district_searches WHERE hour BETWEEN ? AND ? GROUP BY district""",
            (int(since//3600),int(now//3600)))}
    districts = []
    for name in DISTRICTS:
        district_searches = searches.get(name)
        districts.append(dict(district=name, point=district_points().get(name), participating=participating[name],
                              responding=len(responders[name]), sold_out=sold_out[name] if responders[name] else None,
                              search_lines=district_searches["searches"] if district_searches else 0,
                              without_confirmed_offer=district_searches["missing"] if district_searches else 0))
    return dict(as_of=now, window_hours=window_hours, districts=districts)


def live_report(connect, district, window_hours, tehsil=""):
    district = next((d for d in DISTRICTS if d.casefold()==district.casefold()), None)
    if not district:
        raise HTTPException(422, "Choose a UP district")
    now, since = reporting_period(window_hours)
    with closing(connect()) as db:
        district_shops = {sid: row for sid, row in reporting_shops(db).items() if row[0]==district}
        tehsils = sorted({area for _, _, area in district_shops.values() if area}, key=str.casefold)
        if tehsil and tehsil not in tehsils:
            raise HTTPException(422, "Choose a listed tehsil")
        shops = {sid: kind for sid, (_, kind, area) in district_shops.items() if not tehsil or area==tehsil}
        latest = [r for r in observations(db, since, now) if r["shop"] in shops]
        searches = db.execute("""SELECT coalesce(sum(count),0) AS total,coalesce(sum(missing*count),0) AS missing
            FROM district_searches WHERE district=? AND hour BETWEEN ? AND ?""",
            (district,int(since//3600),int(now//3600))).fetchone()
    coverage = Counter(shops.values())
    groups = defaultdict(list)
    for r in latest:
        groups[shops[r["shop"]], r["code"]].append(r)
    rows = []
    for (kind,key), values in sorted(groups.items()):
        name = (product(key) or {}).get("name",key)
        rows.append(dict(name=name,hi=name,strength="",facility_type=kind,product=key,tehsil=tehsil,
                         participating=coverage[kind],responding=len(values),
                         sold_out=sum(not v["available"] for v in values),last_reply=max(v["observed"] for v in values)))
    return dict(district=district,source="participating pharmacy reports",window_hours=window_hours,as_of=now,
                tehsil=tehsil,tehsils=tehsils,participating=len(shops),responding=len({r["shop"] for r in latest}),rows=rows,
                coverage=dict(coverage),search_lines=searches["total"],without_confirmed_offer=searches["missing"])
