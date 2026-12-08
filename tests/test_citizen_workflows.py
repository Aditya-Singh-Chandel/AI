"""Public-contract regressions. Quantities, prices and operator records are synthetic."""
import io
import os
import subprocess
import sys
import time
import sqlite3
import tempfile
import unittest
import wave
import httpx
from contextlib import closing
from pathlib import Path
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
from PIL import Image

from partners import invite
from tests.support import app

HEADER = "code,tablets_per_pack,packs_available,pack_price_inr\n"


class CitizenWorkflows(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        path = Path(temp.name) / "records.sqlite3"
        with closing(app.connect()) as source, closing(sqlite3.connect(path)) as target:
            source.backup(target)
        switch = patch.object(app, "DB", path)
        switch.start()
        self.addCleanup(switch.stop)
        self.client = TestClient(app.app)
        self.addCleanup(self.client.close)
        self.pin = "221001"

    def shop(self, name="Shelf A", longitude=83.0, **options):
        headers = {"X-Partner": invite(app.connect)}
        profile = dict(name=name, address="Synthetic lane", pin=self.pin,
                       latitude=25.3, longitude=longitude, opted_in=True,phone="+919000000003",**options)
        self.client.post("/partner-api/profile", headers=headers, json=profile).raise_for_status()
        return headers

    def publish(self, header, rows, revision=0):
        return self.client.post("/partner-api/inventory", headers=header,
                                json={"csv_text":HEADER+rows, "revision":revision})

    def basket(self, items, **options):
        return self.client.post("/citizen-api/basket",json=dict(pin=self.pin,items=items,**options))

    def test_split_trip_discount_distance_partial_and_duplicates(self):
        a=self.shop(discount=10)
        b=self.shop("Shelf B",83.01)
        self.publish(a,"23,10,2,5.25").raise_for_status()
        self.publish(b,"72,3,5,12.00").raise_for_status()
        lines=[dict(key="23",units=11),dict(key="72",units=3)]
        plan=self.basket(lines,latitude=25.3,longitude=83).json()
        self.assertEqual(plan["frontier"][0]["total"],2146)  # two packs at 473 paise plus 1200
        self.assertAlmostEqual(plan["frontier"][0]["legs_km"][0],1.01,delta=.05)
        self.assertEqual(len(plan["frontier"][0]["stops"]),2)
        self.assertFalse(self.basket([*lines,dict(key="16",units=100)]).json()["frontier"])
        self.assertEqual(self.basket(lines+[lines[0]]).status_code,422)
        self.assertEqual(self.basket(lines,latitude=25).status_code,422)
        legacy=self.client.post("/partner-api/trip",json={"pin":self.pin,"items":[{"product":"23","units":11}]})
        self.assertEqual(legacy.json()["cheapest"]["total"],946)

    def test_photo_csv_guardrails_and_revision_are_atomic(self):
        shop=self.shop()
        self.assertEqual(self.publish(shop,"23,10,3,4.00\n72,3,6,1800").status_code,422)
        self.assertEqual(self.publish(shop,"23,10,3,4.00\n23,10,0,4.00").status_code,422)
        self.assertEqual(self.publish(shop,"23,1,3,4.00").status_code,422)
        self.assertEqual(self.publish(shop,"23,10,3,4.00\n72,3,0,10.00").json()["saved"],2)
        self.assertEqual(self.publish(shop,"23,10,9,4.00").status_code,409)
        data=self.client.get("/partner-api/account",headers=shop).json()
        self.assertEqual([(x["code"],x["packs"]) for x in data["catalogue_stock"]],[("23",3),("72",0)])
        self.assertEqual(self.client.post("/partner-api/read-card",content=b"invalid").status_code,403)
        self.assertEqual(self.client.post("/partner-api/read-card",headers=shop,content=b"invalid").status_code,422)

    def test_brand_and_strip_compare_require_exact_presentation(self):
        result=self.client.get("/citizen-api/alternatives?key=in:2").json()
        self.assertIn("72",[p["code"] for p in result["packs"]])
        self.assertNotIn("18",[p["code"] for p in result["packs"]]) # same medicine, half the strength
        shop=self.shop()
        self.publish(shop,"72,3,1,20.00").raise_for_status()
        lines=[dict(key="in:2",units=3)]
        self.assertFalse(self.basket(lines).json()["frontier"])
        self.assertEqual(self.basket(lines,substitutes=True).json()["frontier"][0]["total"],2000)
        self.assertFalse(self.basket([*lines,dict(key="72",units=3)],substitutes=True).json()["frontier"])
        r=self.client.post("/citizen-api/compare-strip?observed=72",json=[*lines,dict(key="18",units=1)])
        self.assertEqual([x["status"] for x in r.json()],["same_presentation","different"])
        self.assertEqual(self.client.get("/citizen-api/alternatives?key=in:999999999").status_code,404)
        for word in ("अज़िथ्रोमाइसिन","azithromicin","cetrizin","amoxcillin"):
            matches=self.client.get("/citizen-api/references",params={"q":word}).json()
            self.assertTrue(matches["matches"] or matches["similar"],word)
        available=self.client.get("/citizen-api/references",params={"q":"digoxin tablet"}).json()["matches"]
        nti=next(p["reference"] for p in available if p["reference"].startswith("in:"))
        self.assertTrue(self.client.get("/citizen-api/alternatives",params={"key":nti}).json()["pharmacist_review"])

    def test_private_hold_and_crop_review(self):
        staff=self.shop()
        other=self.shop("Other")
        shop_id=next(s["id"] for s in self.client.get("/citizen-api/nearby",params={"pin":self.pin}).json() if s["name"]=="Shelf A")
        body=dict(shop=shop_id,key="23",units=5,hold=True)
        first=self.client.post("/citizen-api/check",json=body).json()["ticket"]
        self.assertEqual(self.client.post("/citizen-api/check",json=body).status_code,429)
        entry=self.client.get("/partner-api/inbox",headers=staff).json()[0]
        url="/partner-api/inbox/"+str(entry["id"])
        self.assertEqual(self.client.post(url,headers=other,json={"available":True}).status_code,404)
        self.assertTrue(self.client.post(url,headers=staff,json={"available":True,"hold":True}).json()["applied"])
        self.assertFalse(self.client.post(url,headers=staff,json={"available":False}).json()["applied"])
        ticket=self.client.get("/citizen-api/ticket",headers={"X-Ticket":first}).json()
        self.assertEqual(ticket["state"],"held")
        self.assertEqual(len(ticket["hold_code"]),8)
        self.assertEqual(self.client.get("/citizen-api/ticket").status_code,404)
        img=io.BytesIO()
        Image.new("RGB",(30,40),"white").save(img,"PNG")
        answer=self.client.post(f"/citizen-api/pharmacist-review/{shop_id}?top=10&bottom=80",content=img.getvalue()).json()
        entry=self.client.get("/partner-api/inbox",headers=staff).json()[0]
        url="/partner-api/inbox/"+str(entry["id"])
        self.assertEqual(self.client.get(url+"/image",headers=other).status_code,404)
        self.assertEqual(self.client.get(url+"/image",headers=staff).status_code,200)
        self.assertEqual(self.client.post(url,headers=staff,json={"available":True,"key":"9999999"}).status_code,422)
        self.client.post(url,headers=staff,json={"available":True,"key":"in:2"}).raise_for_status()
        self.assertEqual(self.client.get(url+"/image",headers=staff).status_code,404)
        self.assertEqual(self.client.get("/citizen-api/ticket",headers={"X-Ticket":answer["ticket"]}).json()["medicine"]["name"],"Azithral 500 Tablet")

    def test_district_coverage_anonymity_and_stale_reports(self):
        staff=self.shop(facility_kind="PHC")
        self.publish(staff,"72,3,0,12.00").raise_for_status()
        self.basket([dict(key="72",units=1)]).raise_for_status()
        r=self.client.get("/api/v1/govt/shortages?district=Varanasi").json()
        self.assertGreaterEqual(r["without_confirmed_offer"],1)
        self.assertTrue(any(x["facility_type"]=="PHC" and x["sold_out"] for x in r["rows"]))
        self.assertNotIn("Synthetic lane",str(r))
        self.assertNotIn("+919",str(r))
        self.assertEqual(self.client.get("/api/v1/govt/shortages?district=Unknown").status_code,422)
        self.assertEqual(len(self.client.get("/citizen-api/districts").json()),75)
        self.assertGreater(len(self.client.get("/up-edl.json").json()),700)
        for url in ("/plan","/programmes","/directory","/medicines"):
            self.assertIn("finderRoot",self.client.get(url).text)

    def test_pharmacy_can_confirm_its_district_on_a_shared_pin(self):
        shop=self.shop(district="Ballia",facility_kind="CHC")
        self.publish(shop,"23,10,0,4.00").raise_for_status()
        stats=self.client.get("/api/v1/govt/shortages?district=Ballia").json()
        self.assertTrue(any(r["product"]=="23" and r["facility_type"]=="CHC" for r in stats["rows"]))
        profile={"name":"Shelf A","address":"Synthetic training address","pin":self.pin,"phone":"+919000000003",
                 "latitude":25.3,"longitude":83.0,"opted_in":True,"district":"Unknown district"}
        self.assertEqual(self.client.post("/partner-api/profile",headers=shop,json=profile).status_code,422)
        self.assertEqual(self.client.get("/partner-api/account",headers=shop).json()["district"],"Ballia")

    def test_operator_recovery_revocation_and_room_expiry(self):
        owner=self.shop()
        shop_id=next(s["id"] for s in self.client.get("/citizen-api/nearby",params={"pin":self.pin}).json() if s["name"]=="Shelf A")
        env={**os.environ,"DAWAGHAR_DB":str(app.DB),"PYTHON_DOTENV_DISABLED":"1"}
        command=[sys.executable,str(Path(__file__).resolve().parents[1]/"invite_partner.py")]
        result=subprocess.check_output([*command,"--recover",str(shop_id)],env=env,text=True)
        replacement={"X-Partner":result.strip().split("#")[-1]}
        self.assertEqual(self.client.get("/partner-api/account",headers=owner).status_code,403)
        self.assertEqual(self.client.get("/partner-api/account",headers=replacement).json()["name"],"Shelf A")
        subprocess.run([*command,"--revoke",str(shop_id)],env=env,check=True,capture_output=True)
        self.assertEqual(self.client.get("/partner-api/account",headers=replacement).status_code,403)
        with patch("time.time",return_value=time.time()-90000):
            room=self.client.post("/api/rooms").json()["room"]
        self.client.post("/api/rooms").raise_for_status()
        self.assertEqual(self.client.post("/api/"+room+"/quote",json={"lines":[{"product":0,"units":1}]}).status_code,404)

    def test_partner_whatsapp_quick_reply_is_scoped_to_sender_and_stock_request(self):
        import hashlib
        import hmac
        import json
        shop=self.shop(whatsapp=True)
        self.publish(shop,"72,3,0,12.00").raise_for_status()
        shop_id=next(s["id"] for s in self.client.get("/citizen-api/nearby",params={"pin":self.pin}).json() if s["name"]=="Shelf A")
        with patch.dict(os.environ,WA_NUMBER_ID="business",WA_APP_SECRET="synthetic-secret",WA_TEMPLATE="stock",
                        WA_GRAPH_VERSION="v30.0",WA_VERIFY_TOKEN="verify",WA_ACCESS_TOKEN="synthetic"),patch("messaging.httpx.post") as provider:
            ticket=self.client.post("/citizen-api/check",json={"shop":shop_id,"key":"72","units":3}).json()
            self.assertEqual(ticket["channel"],"whatsapp")
            outbound=provider.call_args.kwargs["json"]
            self.assertEqual(outbound["to"],"+919000000003")
            payload=outbound["template"]["components"][1]["parameters"][0]["payload"]
            def callback(sender):
                raw=json.dumps({"entry":[{"changes":[{"value":{"metadata":{"phone_number_id":"business"},"messages":[
                    {"from":sender,"button":{"payload":payload}}]}}]}]}).encode()
                signature=hmac.new(b"synthetic-secret",raw,hashlib.sha256).hexdigest()
                self.client.post("/api/v1/webhooks/wa",content=raw,headers={"X-Hub-Signature-256":"sha256="+signature}).raise_for_status()
            headers={"X-Ticket":ticket["ticket"]}
            callback("919000000004")
            self.assertEqual(self.client.get("/citizen-api/ticket",headers=headers).json()["state"],"pending")
            callback("919000000003")
            callback("919000000003")
            self.assertEqual(self.client.get("/citizen-api/ticket",headers=headers).json()["state"],"available")

    def test_hindi_asr_requires_configuration_and_verified_wav(self):
        audio=io.BytesIO()
        with wave.open(audio,"wb") as out:
            out.setparams((1,2,16000,0,"NONE","not compressed"))
            out.writeframes(bytes(3200))
        with patch.dict(os.environ,BHASHINI_INFERENCE_KEY="",BHASHINI_HINDI_ASR_SERVICE=""):
            self.assertEqual(self.client.post("/api/read-hindi-voice",content=audio.getvalue()).status_code,503)
        with patch.dict(os.environ,BHASHINI_INFERENCE_KEY="fixture",BHASHINI_HINDI_ASR_SERVICE="test-hindi"):
            self.assertEqual(self.client.post("/api/read-hindi-voice",content=b"invalid").status_code,422)
            response=httpx.Response(200,request=httpx.Request("POST","https://example.invalid"),
                                    json={"pipelineResponse":[{"output":[{"source":"मेटफॉर्मिन"}]}]})
            with patch.object(app.httpx.AsyncClient,"post",new=AsyncMock(return_value=response)) as provider:
                r=self.client.post("/api/read-hindi-voice",content=audio.getvalue())
                self.assertEqual(r.json()["text"],"मेटफॉर्मिन")
                self.assertEqual(provider.call_args.kwargs["json"]["pipelineTasks"][0]["config"]["samplingRate"],16000)

    def test_release_unit_and_route_guards(self):
        from presentations import signature
        def entry(name,comp):
            return signature({"name":name,"composition":comp})
        regular=entry("Verification Tablet","Example (50mg)")
        self.assertIsNotNone(regular)
        self.assertNotEqual(regular,entry("Verification Tablet","Example (50mcg)"))
        self.assertNotEqual(regular,entry("Verification Tablet SR","Example (50mg)"))
        self.assertNotEqual(regular,entry("Verification Tablet","Example SR (50mg)"))
        self.assertNotEqual(regular,entry("Verification Capsule","Example (50mg)"))
        self.assertIsNone(entry("Verification Vaginal Tablet","Example (50mg)"))
        self.assertIsNone(entry("Verification ER Tablet","Example (50mg) + Other (5mg)"))

    def test_shared_cache_fallback_and_quota(self):
        with patch.dict(os.environ,DAWAGHAR_REDIS_URL="redis://127.0.0.1:1"):
            self.assertTrue(self.client.get("/citizen-api/references?q=metformin").json()["matches"])
        self.client.get("/api/capabilities")
        with patch.dict(os.environ,DAWAGHAR_OCR_HOURLY_LIMIT="1"):
            self.client.post("/api/read-label?cloud=true",content=b"not an image")
            self.assertEqual(self.client.post("/api/read-label?cloud=true",content=b"not an image").status_code,429)
