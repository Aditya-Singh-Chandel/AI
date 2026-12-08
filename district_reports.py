"""Coverage of consenting facilities and aggregated unmet searches by UP district."""
import time
from collections import Counter, defaultdict
from contextlib import closing
from fastapi import HTTPException

from catalogue import district_for
from presentations import product
from references import DISTRICTS


def live_report(connect, district, window_hours):
    district = next((d for d in DISTRICTS if d.casefold()==district.casefold()),None)
    if not district or not 1<=window_hours<=168:
        raise HTTPException(422,"Choose a UP district and a 1–168 hour window")
    now=time.time()
    since=now-window_hours*3600
    with closing(connect()) as db:
        shops={r["id"]:r["facility_kind"] for r in db.execute("SELECT id,pin,facility_kind,district FROM partners WHERE active=1")
               if (r["district"] or district_for(r["pin"]))==district}
        rows=db.execute("""SELECT shop,code,CASE WHEN packs>0 THEN 1 ELSE 0 END AS available,observed FROM catalogue_stock WHERE observed>=?
            UNION ALL SELECT shop,key,available,answered FROM partner_stock_reports WHERE answered>=?
            ORDER BY observed""",(since,since))
        latest={(r["shop"],r["code"]):r for r in rows if r["shop"] in shops}
        searches=db.execute("""SELECT coalesce(sum(count),0) AS total,coalesce(sum(missing*count),0) AS missing
            FROM district_searches WHERE district=? AND hour>=?""",(district,int(since//3600))).fetchone()
    coverage=Counter(shops.values())
    groups=defaultdict(list)
    for (shop,key),r in latest.items():
        groups[shops[shop],key].append(r)
    rows=[]
    for (kind,key),values in groups.items():
        name=(product(key) or {}).get("name",key)
        rows.append(dict(name=name,hi=name,strength="",facility_type=kind,product=key,tehsil="",
                         participating=coverage[kind],responding=len(values),
                         sold_out=sum(not v["available"] for v in values),last_reply=max(v["observed"] for v in values)))
    return dict(district=district,source="participating pharmacy reports",window_hours=window_hours,as_of=now,
                participating=len(shops),responding=len({shop for shop,key in latest}),rows=rows,
                coverage=dict(coverage),search_lines=searches["total"],without_confirmed_offer=searches["missing"])
