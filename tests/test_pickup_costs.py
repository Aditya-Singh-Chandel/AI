import os
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlsplit

import httpx
from fastapi.testclient import TestClient

from partners import invite
from tests.support import app


class PickupCostTests(unittest.TestCase):
    def setUp(self):
        folder = self.enterContext(tempfile.TemporaryDirectory())
        db_file = Path(folder, "observations.db")
        with closing(app.connect()) as source, closing(sqlite3.connect(db_file)) as db:
            for definition, in source.execute("""SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL
                AND name NOT LIKE 'sqlite_%' ORDER BY type='table' DESC"""):
                db.execute(definition)
        self.enterContext(patch.object(app, "DB", db_file))
        self.enterContext(patch.dict(os.environ, {"DAWAGHAR_REDIS_URL":"", "DAWAGHAR_OSRM_URL":""}))
        self.client = TestClient(app.app)
        self.addCleanup(self.client.close)

    def publish(self, name, lon, lines):
        headers = {"X-Partner":invite(app.connect)}
        profile = {"name":name,"address":"Synthetic test lane","pin":"226001","phone":"+919000000049",
                   "latitude":26.85,"longitude":lon,"opted_in":True}
        self.client.post("/partner-api/profile",headers=headers,json=profile).raise_for_status()
        self.client.post("/partner-api/inventory",headers=headers,json={"revision":0,
            "csv_text":"code,tablets_per_pack,packs_available,pack_price_inr\n"+lines}).raise_for_status()
        return headers

    def quote(self, items, path="basket/refresh", **extra):
        r = self.client.post("/citizen-api/"+path,json={"pin":"226001","items":items,**extra})
        r.raise_for_status()
        return r.json()

    def router(self, disconnected=False, isolated_lons=()):
        self.enterContext(patch.dict(os.environ, {"DAWAGHAR_OSRM_URL":"http://local-router.invalid"}))
        def matrix(url, **kwargs):
            self.assertEqual(kwargs["params"]["annotations"],"distance")
            points = [list(map(float,p.split(","))) for p in urlsplit(url).path.rsplit("/",1)[-1].split(";")]
            def meters(p,q):
                if p==q:
                    return 0
                if disconnected or p[0] in isolated_lons or q[0] in isolated_lons:
                    return None
                # Synthetic one-way detour: the return costs twice the outward journey.
                return round(abs(p[0]-q[0])*100_000)*(1 if p[0]<q[0] else 2)
            content = {"code":"Ok","distances":[[meters(p,q) for q in points] for p in points],
                       "sources":[{"distance":0} for _ in points]}
            return httpx.Response(200,json=content,request=httpx.Request("GET",url))
        self.enterContext(patch("trip_distances.httpx.get",side_effect=matrix))

    def test_cheapest_reported_generic_and_lowest_return_trip_can_be_different(self):
        self.router()
        self.publish("Near counter",80.94,"in:58235,15,3,24.00\n511,15,3,14.00")
        self.publish("Far counter",80.98,"511,15,3,9.00")
        items = [{"key":"in:58235","units":16}]
        origin = {"latitude":26.85,"longitude":80.93}
        original = self.quote(items,**origin)
        g = original["trips"]["generic_lines"][0]
        self.assertEqual((g["as_written"]["amount"],g["confirmed"]["amount"],g["confirmed"]["packs"]),(4800,1800,2))
        self.assertEqual(original["stores"][g["confirmed"]["shop"]]["name"],"Far counter")
        self.assertEqual(original["trips"]["options"][0]["medicines"],4800)
        opted = self.quote(items,substitutes=True,**origin)
        choice = opted["trips"]["options"][0]
        self.assertEqual((choice["medicines"],choice["travel"],choice["total"]),(2800,1500,4300))
        self.assertEqual((choice["distance_method"],choice["legs_m"],choice["distance_m"]),("road",[1000,2000],3000))
        self.assertEqual(opted["stores"][choice["stops"][0]]["name"],"Near counter")
        walk = self.quote(items,substitutes=True,fare_per_km=0,**origin)["trips"]["options"][0]
        self.assertEqual((walk["total"],walk["travel"]),(1800,0))
        self.assertEqual(self.client.get("/citizen-api/alternatives",params={"key":"in:58235"}).json()["generic_reference"]["code"],"511")
        with closing(app.connect()) as db:
            self.assertEqual(db.execute("SELECT SUM(packs) FROM catalogue_stock").fetchone()[0],9)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM district_searches").fetchone()[0],0)

    def test_split_allocation_rounds_travel_once_and_uncertain_line_stays_excluded(self):
        self.router()
        self.publish("First counter",80.94,"23,10,4,5.00")
        self.publish("Second counter",80.95,"240,10,3,4.00")
        items = [{"key":k,"units":1} for k in ("23","240","511")]
        data = self.quote(items,latitude=26.85,longitude=80.93,fare_per_km=325)
        self.assertEqual(data["trips"]["covered"],[0,1])
        plan = data["trips"]["options"][0]
        self.assertEqual(plan["allocation"],[0,1,None])
        self.assertEqual(set(plan["stops"]),{0,1})
        self.assertEqual(len(plan["legs_m"]),3)
        self.assertEqual((plan["distance_m"],plan["travel"],plan["total"]),(6000,1950,2850))
        self.assertEqual(data["next_step"],"verify_stock")

    def test_listing_is_quantity_priced_without_claiming_stock(self):
        items = [{"key":"23","units":12},{"key":"in:199522","units":1}]
        q = self.quote(items)
        trips = q["trips"]
        self.assertEqual((trips["options"],trips["covered"],trips["catalogue_lines"]),([],[],[0]))
        self.assertEqual(trips["origin_source"],"pin")
        self.assertIsNone(trips["generic_lines"][1]["confirmed"])
        self.assertIsNone(trips["generic_lines"][1]["catalogue"])
        self.assertTrue(trips["counters"])
        for counter in trips["counters"]:
            self.assertEqual(counter["medicines"],1312)
            self.assertEqual(counter["distance_method"],"estimate")
            self.assertEqual(counter["travel"],(sum(counter["legs_m"])*500+500)//1000)
            self.assertEqual(counter["total"],counter["travel"]+1312)
        empty = self.quote(items,pin="999999")["trips"]
        self.assertEqual((empty["origin_source"],empty["counters"]),("unknown",[]))

    def test_unreachable_road_and_failed_router_are_distinct(self):
        self.router(disconnected=True)
        self.publish("One pharmacy",80.94,"23,10,1,4.00")
        items = [{"key":"23","units":1}]
        origin = {"latitude":26.85,"longitude":80.93}
        q = self.quote(items,**origin)
        route = q["trips"]["options"][0]
        self.assertEqual((route["distance_method"],route["total"],q["next_step"]),("unreachable",None,"verify_stock"))
        no_route = httpx.Response(400,json={"code":"NoTable"},request=httpx.Request("GET","http://local-router.invalid"))
        with patch("trip_distances.httpx.get",return_value=no_route):
            self.assertIsNone(self.quote(items,**origin)["trips"]["options"][0]["total"])
        with patch("trip_distances.httpx.get",side_effect=httpx.ConnectError("offline")):
            route = self.quote(items,**origin)["trips"]["options"][0]
        self.assertEqual(route["distance_method"],"estimate")
        self.assertGreater(route["total"],route["medicines"])

    def test_pack_size_change_requires_an_equal_unit_comparison(self):
        self.publish("Generic counter",80.94,"23,10,2,5.00")
        q = self.quote([{"key":"in:58333","units":1,"whole_packs":True}],substitutes=True)
        line = q["trips"]["generic_lines"][0]
        self.assertEqual((line["catalogue"],line["confirmed"],q["trips"]["options"]),(None,None,[]))
        self.assertEqual((line["unit_count"],line["unit_option"]["packs"],line["unit_option"]["amount"]),(15,2,1312))
        q = self.quote([{"key":"in:58333","units":15}],substitutes=True)
        self.assertEqual(q["trips"]["generic_lines"][0]["confirmed"]["amount"],1000)
        nti = self.quote([{"key":"in:72331","units":1}],substitutes=True)["trips"]
        self.assertTrue(nti["generic_lines"][0]["pharmacist_review"])
        self.assertEqual((nti["covered"],nti["catalogue_lines"]),([],[]))

    def test_a_disconnected_counter_does_not_erase_a_reachable_partial_trip(self):
        self.router(isolated_lons={80.98})
        self.publish("Reachable counter",80.94,"23,10,1,5.00")
        self.publish("Disconnected counter",80.98,"240,10,1,4.00")
        items = [{"key":"23","units":1},{"key":"240","units":1}]
        origin = {"latitude":26.85,"longitude":80.93}
        self.assertEqual(self.quote(items,**origin)["frontier"],[])
        q = self.quote(items+[{"key":"511","units":1}],**origin)
        trips = q["trips"]
        self.assertEqual((trips["covered"],trips["unroutable_lines"]),([0],[1]))
        first = trips["options"][0]
        self.assertEqual((first["allocation"],first["medicines"],first["travel"],first["total"]),([0,None,None],500,1500,2000))

    def test_nine_lines_share_one_trip_and_invalid_rate_has_no_side_effects(self):
        codes = ("23","240","511","145","264","16","72","505","2060")
        from references import PACKS
        from presentations import pack_size
        lines = [f"{code},{pack_size(PACKS[code]) or 1},2,0.50" for code in codes]
        self.publish("One-stop pharmacy",80.94,"\n".join(lines))
        items = [{"key":c,"units":1,"whole_packs":True} for c in codes]
        invalid = self.client.post("/citizen-api/basket",json={"pin":"226001","items":items,"fare_per_km":-1})
        self.assertEqual(invalid.status_code,422)
        q = self.quote(items,latitude=26.85,longitude=80.94)
        plan = q["trips"]["options"][0]
        self.assertEqual((plan["travel"],plan["total"],len(plan["allocation"])),(0,450,9))
        self.assertEqual(q["next_step"],"pickup")
        with closing(app.connect()) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM district_searches").fetchone()[0],0)
