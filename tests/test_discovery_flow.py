import io
import json
import os
import sqlite3
import tempfile
import time
import unittest
import wave
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
import httpx

from fastapi.testclient import TestClient

from partners import invite
from tests.support import app


class DiscoveryFlowTests(unittest.TestCase):
    def setUp(self):
        temp = self.enterContext(tempfile.TemporaryDirectory())
        path = Path(temp) / "journey.sqlite3"
        with closing(app.connect()) as src, closing(sqlite3.connect(path)) as dst:
            for statement, in src.execute("""SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL
                            AND name NOT LIKE 'sqlite_%' ORDER BY type='table' DESC"""):
                dst.execute(statement)
        self.enterContext(patch.object(app, "DB", path))
        self.enterContext(patch.dict(os.environ, DAWAGHAR_REDIS_URL="", WA_ACCESS_TOKEN="", DAWAGHAR_REVIEW_BUCKET=""))
        self.client = TestClient(app.app)
        self.addCleanup(self.client.close)
        self.item = dict(key="23", units=15)
        self.request = dict(**self.item, pin="226001", latitude=26.85, longitude=80.93)

    def partner(self, label, offset=0, active=True, kind="Private", area="Sadar"):
        auth = {"X-Partner": invite(app.connect)}
        data = dict(name=label, address="Synthetic counter", phone="+919000000000", pin="226001",
                    latitude=26.85+offset, longitude=80.93, opted_in=active, facility_kind=kind,
                    tehsil=area, district="Lucknow", discount=10)
        self.client.post("/partner-api/profile", headers=auth, json=data).raise_for_status()
        return auth

    def discover(self, log=False):
        route = "/citizen-api/basket" if log else "/citizen-api/basket/refresh"
        r = self.client.post(route,json=dict(pin="226001",latitude=26.85,longitude=80.93,items=[self.item]))
        r.raise_for_status()
        return r.json()

    def check(self, **changes):
        r = self.client.post("/citizen-api/check-nearby",json={**self.request,**changes})
        r.raise_for_status()
        return r.json()

    def inbox(self, auth):
        return self.client.get("/partner-api/inbox",headers=auth).json()

    def answer(self, auth, **answer):
        return self.client.post("/partner-api/inbox/"+str(self.inbox(auth)[0]["id"]),headers=auth,json=answer)

    def test_discovery_then_opt_in_radius_and_formulation_cooldown(self):
        shops = [self.partner(f"Counter {i}", i*.002) for i in range(7)]
        far = self.partner("Far counter", .0272)
        self.partner("Withdrawn", active=False)
        self.client.post("/partner-api/inventory", headers=shops[6], json=dict(revision=0,
            csv_text="code,tablets_per_pack,packs_available,pack_price_inr\n23,10,3,5.00")).raise_for_status()
        public = self.discover(log=True)["public_options"][0]
        self.assertEqual((public["pm_pack"]["code"],public["pm_pack"]["mrp"]),("23",656))
        self.assertTrue(all(self.inbox(h)==[] for h in shops+[far]))
        first = self.check()
        self.assertEqual((first["participants"],first["fresh"],len(first["tickets"])),(7,1,5))
        self.assertEqual([r["name"] for r in first["tickets"]],[f"Counter {i}" for i in range(5)])
        self.assertEqual(self.inbox(far),[])
        second = self.check(units=16)
        self.assertEqual([r["name"] for r in second["tickets"]],["Counter 5"])
        brand = self.client.get("/citizen-api/alternatives",params={"key":"23"}).json()["brands"][0]["reference"]
        also = self.check(key=brand)
        self.assertEqual([r["name"] for r in also["tickets"]],["Counter 6"])
        self.assertEqual(also["cooldown"],6)
        self.assertFalse(self.check(pin="999999",latitude=None,longitude=None)["location_known"])
        self.assertEqual(self.client.post("/citizen-api/check-nearby",json={**self.request,"latitude":None}).status_code,422)

    def test_priced_free_unpriced_and_negative_evidence(self):
        auth = [self.partner(n,kind=k,area=a) for n,k,a in
                [("Quoted","Private","Sadar"),("Free","PHC","Sadar"),("Ask price","Private","East"),("Sold out","CHC","East")]]
        self.discover(log=True)
        tickets = self.check()["tickets"]
        for i, h in enumerate(auth):
            self.answer(h,available=i!=3,confirm_price=i<2).raise_for_status()
        result = self.discover()
        lines = {s["name"]:s["lines"][0] for s in result["stores"]}
        self.assertEqual((lines["Quoted"]["packs"],lines["Quoted"]["amount"]),(2,1180))
        self.assertEqual((lines["Free"]["status"],lines["Free"]["amount"]),("confirmed",0))
        self.assertEqual((lines["Ask price"]["status"],lines["Ask price"]["amount"]),("reported",None))
        self.assertEqual((lines["Sold out"]["status"],lines["Sold out"]["amount"]),("declined",None))
        self.assertEqual(self.client.get("/citizen-api/ticket").status_code,404)
        for ticket in tickets:
            r = self.client.get("/citizen-api/ticket/events",headers={"X-Ticket":ticket["ticket"]})
            self.assertIn("text/event-stream",r.headers["content-type"])
            self.assertIn("no-store",r.headers["cache-control"])
            self.assertNotIn('"state": "pending"',r.text)
        statewide = self.client.get("/api/v1/govt/coverage").json()["districts"]
        self.assertEqual(len(statewide),75)
        lucknow = next(d for d in statewide if d["district"]=="Lucknow")
        self.assertEqual((lucknow["responding"],lucknow["sold_out"],lucknow["search_lines"]),(4,1,1))
        self.assertIsNone(next(d for d in statewide if d["district"]=="Agra")["sold_out"])
        detail = self.client.get("/api/v1/govt/shortages",params={"district":"Lucknow","tehsil":"East"}).json()
        self.assertEqual(detail["tehsils"],["East","Sadar"])
        self.assertEqual(detail["responding"],2)
        self.assertEqual(self.client.get("/api/v1/govt/coverage?window_hours=0").status_code,422)
        with closing(app.connect()) as db, db:
            db.execute("UPDATE partner_stock_reports SET answered=?",(time.time()-7*3600,))
        older = {s["name"]:s["lines"][0] for s in self.discover()["stores"]}
        self.assertEqual(older["Sold out"]["status"],"stale")
        self.assertEqual(older["Quoted"]["amount"],1180)
        with closing(app.connect()) as db, db:
            db.execute("UPDATE partner_stock_reports SET answered=?",(time.time()-13*3600,))
        self.assertTrue(all(s["lines"][0]["amount"] is None for s in self.discover()["stores"]))

    def test_scheme_constraints_and_multi_line_strip(self):
        path = "/citizen-api/scheme-question"
        params = dict(query="Ayushman Vaya Vandana",care="hospital",age="70plus")
        guides = self.client.get(path,params=params).json()["guides"]
        self.assertEqual(guides[0]["id"],"vaya")
        self.assertTrue(guides[0]["url"].startswith("https://"))
        other = self.client.get(path,params={**params,"age":"under70"}).json()["guides"]
        self.assertNotIn("vaya",[r["id"] for r in other])
        self.assertEqual(self.client.get(path,params={"query":"zxqyyyzz"}).json()["guides"],[])
        self.assertEqual(self.client.get(path,params={"query":"free","age":"invalid"}).status_code,422)
        strip = self.client.post("/citizen-api/compare-strip?observed=23",json=[self.item,{"key":"240","units":1}])
        self.assertEqual([r["status"] for r in strip.json()],["same_pack","different"])

    def test_voice_errors_leave_search_available(self):
        endpoint = "/api/voice/transcribe?language=hi"
        for raw in (b"broken",b""):
            self.assertIn(self.client.post(endpoint,content=raw).status_code,(400,422))
        clip = io.BytesIO()
        with wave.open(clip,"wb") as out:
            out.setparams((1,2,16000,0,"NONE",""));out.writeframes(b"\0"*3200)
        self.assertEqual(self.client.post(endpoint,content=clip.getvalue()).status_code,422)
        self.assertEqual(self.client.post("/api/voice/transcribe?language=other",content=clip.getvalue()).status_code,422)
        self.assertTrue(self.client.get("/citizen-api/references",params={"q":"paracetamol"}).json()["matches"])

    def test_gemini_temporary_outage_retries_once_within_the_consented_read(self):
        request = httpx.Request("POST","https://example.invalid/read")
        entries = [{"text":"Paracetamol 500 mg tablets","confidence":"high"}]
        success = httpx.Response(200,request=request,json={"candidates":[{"content":{"parts":[{"text":json.dumps(entries)}]}}]})
        busy = httpx.Response(503,headers={"Retry-After":"0"},request=request)
        quota = httpx.Response(429,request=request)
        later = httpx.Response(503,headers={"Retry-After":"90"},request=request)
        image = (Path(__file__).resolve().parents[1]/"samples/synthetic-label-500mg.png").read_bytes()
        with patch.dict(os.environ,GEMINI_API_KEY="synthetic"):
            for answers,expected in (([busy,success],200),([busy,busy],503),([quota],429),([later],503)):
                with self.subTest(status=expected), patch.object(app.httpx.AsyncClient,"post",side_effect=answers) as send:
                    read = self.client.post("/api/read-label?cloud=true",content=image)
                    self.assertEqual(read.status_code,expected)
                    self.assertEqual(send.await_count,len(answers))
                    if expected==200:
                        self.assertEqual(read.json()["lines"][0]["text"],entries[0]["text"])

    def test_resumed_logout_only_revokes_the_session_that_requested_it(self):
        guest = self.client.get("/citizen-api/me").json()
        for name in ("earlier","later"):
            res = self.client.post("/citizen-api/register",json={"username":name,"password":"synthetic-password"})
            res.raise_for_status()
            if name=="earlier":
                old_scope = res.json()["session_scope"]
                self.client.post("/citizen-api/logout",headers={"X-Logout-Scope":old_scope}).raise_for_status()
                self.assertEqual(self.client.get("/citizen-api/me").json(),guest)
        new_scope = res.json()["session_scope"]
        self.assertNotEqual(old_scope,new_scope)
        late = self.client.post("/citizen-api/logout",headers={"X-Logout-Scope":old_scope})
        self.assertNotIn("set-cookie",late.headers)
        self.assertEqual(self.client.get("/citizen-api/me").json()["username"],"later")
        self.client.post("/citizen-api/logout",headers={"X-Logout-Scope":new_scope}).raise_for_status()
        self.assertEqual(self.client.get("/citizen-api/me").json(),guest)

    def test_optional_private_review_object_lifecycle(self):
        from unittest.mock import Mock
        import review_objects
        backend = Mock()
        backend.get_bucket_versioning.return_value = {}
        backend.get_object.return_value = {"Body":io.BytesIO(b"synthetic JPEG bytes")}
        self.enterContext(patch.dict(os.environ, DAWAGHAR_REVIEW_BUCKET="testing-crops"))
        self.enterContext(patch.object(review_objects,"client",return_value=backend))
        review_objects.check_bucket.cache_clear()
        self.addCleanup(review_objects.check_bucket.cache_clear)
        auth = self.partner("Invited reviewer")
        sid = self.check()["tickets"][0]["shop"]
        data = (Path(__file__).resolve().parents[1]/"samples/synthetic-label-500mg.png").read_bytes()
        self.client.post(f"/citizen-api/pharmacist-review/{sid}",content=data).raise_for_status()
        url = "/partner-api/inbox/"+str(self.inbox(auth)[0]["id"])+"/image"
        self.assertEqual(self.client.get(url).status_code,403)
        self.assertEqual(self.client.get(url,headers=auth).content,b"synthetic JPEG bytes")
        self.answer(auth,available=False).raise_for_status()
        self.assertEqual(self.client.get(url,headers=auth).status_code,404)
        app.cleanup()
        key = backend.put_object.call_args.kwargs["Key"]
        backend.delete_object.assert_called_once_with(Bucket="testing-crops",Key=key)
