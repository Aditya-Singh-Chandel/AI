import hashlib
import hmac
import os
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from tests.support import app

class PilotTests(unittest.TestCase):
    def test_partner_listing_and_shared_basket(self):
        from partners import invite
        token=invite(app.connect)
        headers={"X-Partner":token}
        profile=dict(name="Fixture",address="Test address",pin="226010",phone="+919000000000",
                     latitude=26.85,longitude=81.01,opted_in=True)
        path="/partner-api"
        self.assertEqual(self.client.post(path+"/profile",json=profile).status_code,403)
        self.client.post(path+"/profile",json=profile,headers=headers).raise_for_status()
        columns="product_id,tablets_per_pack,packs_available,pack_price_inr\n"
        def upload(data,revision=0):
            return self.client.post(path+"/inventory",json={"csv_text":columns+data,"revision":revision},headers=headers)
        self.assertEqual(upload("0,10,2,18\n0,10,2,3").status_code,422)
        self.assertEqual(upload("0,10,2,18\n1,10,1,20").json()["saved"],2)
        self.assertEqual(upload("0,10,0,18").status_code,409)
        query=dict(product=0,units=15,pin="226010")
        self.assertEqual(self.client.get(path+"/nearby",params=query).json()[0]["total"],3600)
        trip=dict(pin="226010",items=self.lines)
        self.assertEqual(self.client.post(path+"/trip",json=trip).json()["fewest"]["amount"],5600)
        second={"X-Partner":invite(app.connect)}
        self.client.post(path+"/profile",json={**profile,"name":"Second fixture"},headers=second).raise_for_status()
        self.client.post(path+"/inventory",json={"csv_text":columns+"1,10,1,8","revision":0},headers=second).raise_for_status()
        plans=self.client.post(path+"/trip",json=trip).json()
        self.assertEqual(plans["cheapest"]["amount"],4400)
        self.assertEqual(len(plans["cheapest"]["stops"]),2)
        self.assertEqual(len(plans["fewest"]["stops"]),1)
        self.client.post(path+"/profile",json={**profile,"opted_in":False},headers=headers).raise_for_status()
        self.assertIsNone(self.client.post(path+"/trip",json=trip).json()["fewest"])
        visible=self.client.get(path+"/nearby",params=query).json()
        self.assertEqual([r["name"] for r in visible],["Second fixture"])
        self.assertEqual(visible[0]["status"],"unknown")
    def test_personal_medicine_lists_and_logout(self):
        other = TestClient(app.app)
        path = "/citizen-api"
        credentials = {"username": "account-a", "password": "fixture-password"}
        self.assertEqual(self.client.post(path+"/register", json=credentials).status_code, 201)
        first = self.client.post(path+"/medicines", json={"code":"266","name":"ignored"}).json()["medicines"][0]
        self.assertEqual(first["name"], "Atorvastatin Tablets IP 10mg")
        raw = {"name":"Example pack as written"}
        self.client.post(path+"/medicines", json=raw).raise_for_status()
        self.assertEqual(len(self.client.post(path+"/medicines",json=raw).json()["medicines"]),2)
        self.assertEqual(other.post(path+"/medicines",json=raw).status_code,401)
        other.post(path+"/register",json={**credentials,"username":"account-b"}).raise_for_status()
        self.assertEqual(other.delete(path+f"/medicines/{first['id']}").json()["medicines"],[])
        cookie = self.client.cookies.get("dg_session")
        self.client.post(path+"/logout").raise_for_status()
        self.assertIsNone(self.client.get(path+"/me",headers={"Cookie":"dg_session="+cookie}).json()["username"])
        self.assertEqual(len(self.client.post(path+"/login",json=credentials).json()["medicines"]),2)
        self.assertEqual(other.get(path+"/me").json()["medicines"],[])

    def test_dummy_login_separates_visitors(self):
        with patch.dict(os.environ, {"DAWAGHAR_DEMO_ID":"judge","DAWAGHAR_DEMO_PASSWORD":"example-password"}):
            login = {"username":"judge","password":"example-password"}
            first = self.client.post("/citizen-api/login", json=login)
            self.assertIn("HttpOnly",first.headers["set-cookie"])
            self.assertTrue(first.json()["demo"])
            params = {"sample":"true","pin":"226010","code":"266"}
            demo_stock = self.client.get("/citizen-api/nearby",params=params).json()
            self.assertEqual(demo_stock,TestClient(app.app).get("/citizen-api/nearby",params=params).json())
            self.assertTrue(all(not s.get("sample") for s in demo_stock))
            self.assertEqual(first.json()["medicines"],[])
            self.client.post("/citizen-api/medicines",json={"code":"266","name":"as written"}).raise_for_status()
            second = TestClient(app.app)
            self.assertEqual(second.post("/citizen-api/login",json=login).json()["medicines"],[])
            self.assertEqual(len(self.client.get("/citizen-api/me").json()["medicines"]),1)
            self.assertEqual(second.post("/citizen-api/login",json={**login,"password":"bad-password"}).status_code,401)

    def test_prescription_brand_and_strength_lookup(self):
        def search(q):
            return self.client.get("/citizen-api/references",params={"q":q}).json()
        azopt = search("G. Azopt 5 mg")
        self.assertFalse(azopt["matches"])
        self.assertTrue(any("Azopt" in r["name"] for r in azopt["name_only"]))
        self.assertTrue(any("Combigan" in r["name"] for r in search("G. Combigan 2 mg")["matches"]))
        xalatan = search("G. Xalatan 0.005%")["matches"][0]
        self.assertIn("0.005%",xalatan["composition"])
        self.assertEqual(search("Xalatan 0.005 mg")["matches"],[])
        self.assertFalse(search("G. Azort 5")["matches"])
        self.assertFalse(search("G. Azort 5")["name_only"])
        self.assertIn("Xalatan Eye Drop", [r["name"] for r in search("Xalatan eye drops")["matches"]])
        self.assertTrue(all("dolo " in r["name"].lower() for r in search("Dolo 650")["matches"]))
        self.client.post("/citizen-api/register",json={"username":"rx-citizen","password":"example-password"}).raise_for_status()
        saved = self.client.post("/citizen-api/medicines",json=xalatan).json()["medicines"]
        self.assertEqual(saved[0]["reference"],xalatan["reference"])
        self.assertEqual(saved[0]["composition"],xalatan["composition"])

    def test_up_directory_and_official_prices(self):
        from references import CENTRES, PINS
        self.assertEqual(len(self.client.get("/citizen-api/districts").json()),75)
        self.assertGreaterEqual(len(CENTRES),4585)
        self.assertGreaterEqual(len(self.client.get("/citizen-api/districts/Lucknow").json()["centres"]),397)
        for pin in ("226010","226002","221001"):
            data=self.client.get("/citizen-api/directory/"+pin).json()
            self.assertGreater(data["same_pin"],0)
            self.assertEqual(data["centres"][0]["pin"],pin)
            self.assertNotIn("status",data["centres"][0])
        exact={r["pin"] for r in CENTRES}
        pin=next(p for p,v in PINS.items() if p not in exact and v["point"])
        nearby=self.client.get("/citizen-api/directory/"+pin).json()
        self.assertEqual(nearby["same_pin"],0)
        self.assertTrue(nearby["centres"])
        self.assertTrue(all(c["km"] is not None and c["pin"]!=pin for c in nearby["centres"]))
        self.assertFalse(self.client.get("/citizen-api/directory/110001").json()["known"])
        self.assertEqual(self.client.get("/citizen-api/directory/123").status_code,422)
        packs=self.client.get("/citizen-api/packs").json()["products"]
        self.assertGreaterEqual(len(packs),2453)
        self.assertEqual(next(p for p in packs if p["code"]=="266")["mrp"],908)
        req=dict(pin="226002",lines=[dict(product=1,units=15,supplied=8)],counter_charge=10000,
                 first_fare=0,extra_fare=0,counter_fare=2000)
        ref=self.client.post("/api/counter-plan",json=req).json()["reference"]
        self.assertEqual(ref["all"]["amount"],1136)
        self.assertEqual(ref["remaining"]["amount"],568)

    def test_catalogue_pack_observations(self):
        from partners import invite
        headers = {"X-Partner": invite(app.connect)}
        profile = dict(name="Pack fixture",address="Example lane",pin="226011",phone="+919001112222",
                       latitude=26.8,longitude=81.0,opted_in=True)
        self.client.post("/partner-api/profile",json=profile,headers=headers).raise_for_status()
        observation = {"code":"266","packs":5,"price":1650,"revision":0}
        params = {"pin":profile["pin"],"code":"266"}
        def lookup():
            return self.client.get("/citizen-api/nearby",params=params).json()
        self.assertEqual(lookup()[0]["status"],"unconfirmed")
        self.assertEqual(self.client.post("/citizen-api/stock",json=observation).status_code,403)
        self.client.post("/citizen-api/stock",json=observation,headers=headers).raise_for_status()
        self.assertEqual(lookup()[0]["price"],1650)
        self.assertEqual(self.client.post("/citizen-api/stock",json=observation,headers=headers).status_code,409)
        with closing(app.connect()) as db, db:
            db.execute("UPDATE catalogue_stock SET observed=0 WHERE code='266'")
        self.assertIsNone(lookup()[0]["price"])
        self.client.post("/citizen-api/stock",json={**observation,"packs":0,"revision":1},headers=headers).raise_for_status()
        self.assertEqual(lookup()[0]["status"],"sold_out")
        self.client.post("/partner-api/profile",json={**profile,"opted_in":False},headers=headers).raise_for_status()
        self.assertEqual(lookup(),[])

    def setUp(self):
        self.client = TestClient(app.app)
        self.session = self.client.post("/api/rooms").json()
        self.base = "/api/" + self.session["room"]
        self.headers = {"x-operator":self.session["operator"]}
        self.lines = [{"product":0,"units":15},{"product":1,"units":10}]

    def quote(self):
        return self.client.post(self.base+"/quote",json={"lines":self.lines}).json()

    def ask(self):
        result=self.client.post(self.base+"/checks",json={"shop":0,"product":1,"units":10})
        return result.json()["sent"]

    def test_complete_and_split_baskets(self):
        quote=self.quote()
        self.assertEqual(quote["fewest"]["total"],7600)
        self.assertEqual(quote["cheapest"]["total"],4800)
        self.assertEqual(quote["cheapest"]["allocation"],[0,1])
        self.assertFalse(quote["stores"][0]["complete"])

    def test_quote_slip_has_time_and_localised_presentations(self):
        quote = self.quote()
        self.assertGreater(quote["quoted_at"], 0)
        self.assertEqual(quote["stores"][0]["lines"][0]["presentation_hi"], "पैरासिटामोल 500 mg")

    def test_counter_trip_pack_threshold_and_fares(self):
        data = dict(room=self.session["room"], first_fare=1600, extra_fare=1200,
                    counter_charge=0, counter_fare=800,
                    lines=[dict(product=0, units=15, supplied=4), dict(product=1, units=10, supplied=0)])
        def compare():
            response = self.client.post("/api/counter-plan", json=data)
            response.raise_for_status()
            return response.json()
        initial = compare()
        self.assertEqual(initial["pharmacy"]["total"], 7600)
        self.assertEqual(initial["combined"]["total"], 8400)
        data["lines"][0]["supplied"] = 5
        result = compare()
        self.assertEqual(result["combined"]["total"], 6600)
        self.assertEqual(result["remaining"][0]["units"], 10)
        data["counter_charge"] = 75
        data["lines"][0]["supplied"] = 15
        data["lines"][1]["supplied"] = 10
        complete = compare()["combined"]
        self.assertEqual((complete["total"], complete["stops"]), (875, []))
        data["lines"][0]["supplied"] = 16
        self.assertEqual(self.client.post("/api/counter-plan", json=data).status_code, 422)
        data["lines"][0]["supplied"] = 0
        data["pin"] = "226010"
        self.assertEqual(self.client.post("/api/counter-plan", json=data).status_code, 422)
        del data["room"]
        self.assertIsNone(compare()["combined"])

    def test_partner_counter_and_call_list_use_shared_reports_only(self):
        from partners import invite
        from time import time
        headers = {"X-Partner": invite(app.connect)}
        profile = dict(name="Shared fixture", address="Example street", pin="226010", phone="+919000000000",
                       latitude=26.85, longitude=81.01, opted_in=True)
        self.client.post("/partner-api/profile", json=profile, headers=headers).raise_for_status()
        content = "product_id,tablets_per_pack,packs_available,pack_price_inr\n0,10,1,18.75"
        self.client.post("/partner-api/inventory", json=dict(csv_text=content,revision=0), headers=headers).raise_for_status()
        query = dict(pin="226010", items=self.lines, include_call_list=True)
        def calls():
            return self.client.post("/partner-api/trip", json=query).json()["calls"]
        self.assertEqual([line["status"] for line in calls()[0]["lines"]], ["insufficient", "unknown"])
        req = dict(pin="226010", first_fare=100, extra_fare=500, counter_fare=250, counter_charge=99,
                   lines=[dict(product=0,units=15,supplied=5),dict(product=1,units=10,supplied=10)])
        def compare():
            return self.client.post("/api/counter-plan", json=req).json()
        result = compare()
        self.assertIsNone(result["pharmacy"])
        self.assertEqual(result["combined"]["total"], 2324)
        with closing(app.connect()) as db, db:
            db.execute("UPDATE partner_stock SET observed=? WHERE shop=(SELECT id FROM partners WHERE name=?)",
                       (time()-43201,profile["name"]))
        self.assertIsNone(compare()["combined"])
        self.assertEqual(calls()[0]["lines"][0]["status"], "stale")
        self.client.post("/partner-api/profile", json={**profile,"opted_in":False}, headers=headers).raise_for_status()
        self.assertEqual(calls(), [])

    def test_trip_options_keep_intermediate_stop_counts(self):
        import time
        with closing(app.connect()) as db, db:
            for shop in range(3):
                for product in range(3):
                    db.execute("UPDATE stock SET price=?,observed=? WHERE room=? AND shop=? AND product=?",
                               (100 if shop==product else 500,time.time(),self.session["room"],shop,product))
        self.lines=[{"product":i,"units":1} for i in range(3)]
        options=self.quote()["frontier"]
        self.assertEqual([(len(p["stops"]),p["total"]) for p in options],[(1,1100),(2,700),(3,300)])
        self.lines[0]["units"]=81
        self.assertEqual(self.quote()["frontier"],[])

    def test_reply_cooldown_and_replay(self):
        self.assertTrue(self.ask())
        self.assertFalse(self.ask())
        item=self.client.get(self.base+"/desk",headers=self.headers).json()[0]
        path=self.base+"/reply/"+str(item["id"])
        self.assertEqual(self.client.post(path,json={"available":True}).status_code,403)
        self.assertTrue(self.client.post(path,json={"available":True},headers=self.headers).json()["applied"])
        self.assertFalse(self.client.post(path,json={"available":False},headers=self.headers).json()["applied"])
        self.assertEqual(self.quote()["fewest"]["total"],5600)
        self.lines[1]["units"]=11
        self.assertFalse(self.quote()["stores"][0]["complete"])

    def test_expiry_and_unknown_room(self):
        with closing(app.connect()) as db,db:
            db.execute("UPDATE stock SET observed=0 WHERE room=?",(self.session["room"],))
        self.assertIsNone(self.quote()["fewest"])
        self.assertEqual(self.client.post("/api/absent/quote",json={"lines":self.lines}).status_code,404)

    def test_validation(self):
        for lines in ([],[self.lines[0]]*2,[{"product":0,"units":0}],[{"product":10,"units":1}]):
            self.assertEqual(self.client.post(self.base+"/quote",json={"lines":lines}).status_code,422)
        self.assertEqual(self.client.post("/api/read-label",content=b"invalid image").status_code,422)

    def test_ocr_uses_upright_selected_region_and_removes_metadata(self):
        import base64
        import io
        from types import SimpleNamespace
        from unittest.mock import AsyncMock
        from PIL import Image

        # Orientation 6 rotates the stored left half into the displayed top half.
        source = Image.new("RGB", (60, 100), (230, 230, 230))
        source.paste((90, 90, 90), (0, 0, 30, 100))
        source.paste((125, 125, 125), (0, 50, 30, 100))
        exif = Image.Exif()
        exif[274] = 6
        exif[315] = "fixture metadata"
        buf = io.BytesIO()
        source.save(buf, format="PNG", exif=exif)
        raw = buf.getvalue()
        for query in ("top=60&bottom=60", "top=-1", "bottom=101"):
            self.assertEqual(self.client.post("/api/read-label?"+query, content=raw).status_code, 422)
        model = SimpleNamespace(raise_for_status=lambda: None, json=lambda: {
            "candidates": [{"content": {"parts": [{"text": '[{"text":"?","confidence":"high"}]'}]}}]})
        post = AsyncMock(return_value=model)
        with patch.dict(os.environ, GEMINI_API_KEY="fixture"), patch("app.httpx.AsyncClient.post", post):
            result = self.client.post("/api/read-label?cloud=true&top=0&bottom=50&enhance=true", content=raw)
        self.assertEqual(result.json(), {"text": "?", "lines":[{"text":"?","confidence":"low"}]})
        parts = post.await_args.kwargs["json"]["contents"][0]["parts"]
        jpeg = base64.b64decode(parts[1]["inline_data"]["data"])
        with Image.open(io.BytesIO(jpeg)) as prepared:
            self.assertEqual(prepared.size, (100, 30))
            self.assertFalse(prepared.getexif())
            self.assertGreater(prepared.getpixel((10, 15))[0], 245)
            self.assertLess(prepared.getpixel((90, 15))[0], 10)

    def test_district_reports_count_replies_in_window(self):
        url="/api/v1/govt/shortages"
        params={"room":self.session["room"]}
        def summary(**extra): return self.client.get(url,params={**params,**extra}).json()
        self.ask()
        self.assertEqual(summary()["responding"],0)
        check=self.client.get(self.base+"/desk",headers=self.headers).json()[0]["id"]
        for _ in range(2):
            self.client.post(self.base+"/reply/"+str(check),headers=self.headers,json={"available":False}).raise_for_status()
        report=summary()
        self.assertEqual(report["responding"],1)
        row=next(r for r in report["rows"] if r["product"]==1 and r["facility_type"]=="Private")
        self.assertEqual((row["sold_out"],row["responding"],row["participating"]),(1,1,2))
        other=self.client.post("/api/rooms").json()["room"]
        self.assertEqual(summary(room=other)["responding"],0)
        with closing(app.connect()) as db,db:
            db.execute("UPDATE stock_reports SET answered=answered-4000 WHERE check_id=?",(check,))
        self.assertEqual(summary(window_hours=1)["responding"],0)
        self.assertEqual(summary(window_hours=24)["responding"],1)

    def test_signed_webhook(self):
        import json
        self.ask()
        check=self.client.get(self.base+"/desk",headers=self.headers).json()[0]["id"]
        data={"metadata":{"phone_number_id":"demo"},"messages":[{"from":"test","button":{"payload":f"dg.{check}.no"}}]}
        raw=json.dumps({"entry":[{"changes":[{"value":data}]}]}).encode()
        endpoint="/api/v1/webhooks/wa"
        with patch.dict(os.environ,WA_APP_SECRET="fixture",WA_NUMBER_ID="demo",WA_TEST_RECIPIENT="test"):
            self.assertEqual(self.client.post(endpoint,content=raw).status_code,403)
            signature=hmac.new(b"fixture",raw,hashlib.sha256).hexdigest()
            self.assertEqual(self.client.post(endpoint,content=raw,headers={"X-Hub-Signature-256":"sha256="+signature}).status_code,200)
        self.assertEqual(self.quote()["stores"][0]["lines"][1]["status"],"insufficient")

    def test_handwriting_review_scope_answer_and_expiry(self):
        from uuid import uuid4
        import reviews
        base = self.base + "/line-review"
        path = base + "/" + str(uuid4())
        image = (Path(__file__).resolve().parents[1] / "samples" / "synthetic-label-500mg.png").read_bytes()
        self.assertIsNone(self.client.get(base).json())
        pending = self.client.post(path, content=image).json()
        self.assertEqual(pending["status"], "pending")
        self.assertEqual(self.client.post(path, content=image).json(), pending)
        self.assertEqual(self.client.post(base + "/" + str(uuid4()), content=image).status_code, 409)
        self.assertEqual(self.client.get(path + "/image").status_code, 403)
        preview = self.client.get(path + "/image", headers=self.headers)
        self.assertEqual(preview.status_code, 200)
        self.assertEqual(preview.headers["cache-control"], "no-store")
        other = self.client.post("/api/rooms").json()
        self.assertIsNone(self.client.get("/api/"+other["room"]+"/line-review").json())
        self.assertEqual(self.client.post(path + "/answer", json={}, headers={"X-Operator":other["operator"]}).status_code, 403)
        for invalid in ({"product":0}, {"units":5}, {"product":6,"units":1}, {"product":0,"units":0}):
            self.assertEqual(self.client.post(path + "/answer", json=invalid, headers=self.headers).status_code, 422)
        reviewed = self.client.post(path + "/answer", json={"product":0,"units":7}, headers=self.headers).json()
        self.assertEqual((reviewed["status"], reviewed["units"]), ("reviewed",7))
        self.assertEqual(self.client.get(path + "/image", headers=self.headers).status_code, 410)
        self.assertEqual(self.client.post(path + "/answer", json={}, headers=self.headers).status_code, 409)
        self.assertTrue(self.client.delete(path).json()["removed"])
        path = base + "/" + str(uuid4())
        pending = self.client.post(path, content=image).json()
        result = self.client.post(path + "/answer", json={}, headers=self.headers).json()
        self.assertEqual((result["status"],result["product"],result["units"]), ("clarify",None,None))
        self.client.delete(path).raise_for_status()
        path = base + "/" + str(uuid4())
        expires = self.client.post(path, content=image).json()["expires"]
        with patch.object(reviews.time, "time", return_value=expires + 1):
            self.assertIsNone(self.client.get(base).json())
            self.assertEqual(self.client.get(path + "/image",headers=self.headers).status_code, 404)

if __name__=="__main__":
    unittest.main()
