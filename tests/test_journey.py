import unittest
from uuid import uuid4

from fastapi.testclient import TestClient

from tests.support import app
from rx_lines import medicine_lines


class CitizenJourneyTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app.app)
        self.addCleanup(self.client.close)

    def test_sample_stock_is_repeatable_and_never_counts_as_live_supply(self):
        items = [{"key": "23", "units": 1, "whole_packs": True}, {"key": "240", "units": 2, "whole_packs": True}]
        report = "/api/v1/govt/shortages?district=Lucknow"
        before = self.client.get(report).json()["search_lines"]
        for pin in ("226001", "221001", "247001", "211001", "273001", "282001"):
            with self.subTest(pin=pin):
                basket = {"pin": pin, "items": items}
                first = self.client.post("/citizen-api/sample-basket", json=basket)
                self.assertEqual(first.status_code, 200, first.text)
                result = first.json()
                self.assertEqual(result["source"], "sample")
                self.assertEqual(len(result["stores"]), 3)
                self.assertTrue(all(s["id"] < 0 and s["sample"] and not s["phone"] and s["km"]>0 for s in result["stores"]))
                for plan in result["frontier"]:
                    self.assertEqual(plan["total"], sum(result["stores"][store]["lines"][i]["amount"] for i,store in enumerate(plan["allocation"])))
                self.assertTrue(result["frontier"])
                self.assertEqual(self.client.post("/citizen-api/sample-basket",json=basket).json()["frontier"],result["frontier"])
                self.assertEqual(self.client.post("/citizen-api/check",json={"shop":result["stores"][0]["id"],"key":"23","units":1}).status_code,422)
        self.assertEqual(self.client.get(report).json()["search_lines"], before)
        live = self.client.post("/citizen-api/basket", json=basket).json()
        self.assertEqual(live["source"], "partners")
        self.assertTrue(all(s["id"]>0 for s in live["stores"]))
        for bad in ({"pin":"000000","items":items}, {"pin":"999999","items":items}, {"pin":"226001","items":[items[0],items[0]]}):
            self.assertEqual(self.client.post("/citizen-api/sample-basket",json=bad).status_code,422)

    def test_refill_count_updates_one_line_and_rejects_an_old_revision(self):
        path="/citizen-api/records"
        self.assertEqual(self.client.get(path+"/refills").status_code,401)
        user="journey-"+uuid4().hex
        self.client.post("/citizen-api/register",json={"username":user,"password":uuid4().hex}).raise_for_status()
        rid=str(uuid4())
        self.client.post(path,json={"id":rid,"medicines":[{"name":"Synthetic A"},{"name":"Synthetic B"}]}).raise_for_status()
        update={"stock_units":12,"daily_use":2,"unit":"tablet","revision":1}
        line=path+"/"+rid+"/refills/1"
        self.assertEqual(self.client.patch(line,json=update).json()["estimate"]["days_left"],6)
        self.assertEqual(self.client.patch(line,json=update).status_code,409)
        self.assertEqual(self.client.patch(line,json={**update,"revision":2,"stock_units":-1}).status_code,422)
        self.assertEqual(self.client.patch(line,json={**update,"revision":2},headers={"X-Record-Account":"another-login"}).status_code,401)
        rows=self.client.get(path+"/refills")
        self.assertIn("no-store",rows.headers["Cache-Control"])
        self.assertIsNone(rows.json()[0]["stock_units"])
        self.assertEqual(rows.json()[1]["revision"],2)
        self.assertEqual(self.client.get(path+"/"+rid).json()["medicines"][1]["stock_units"],12)
        with TestClient(app.app) as other:
            other.post("/citizen-api/register",json={"username":"other-"+uuid4().hex,"password":uuid4().hex}).raise_for_status()
            self.assertEqual(other.get(path+"/refills").json(),[])
            self.assertEqual(other.patch(line,json={**update,"revision":2}).status_code,404)

    def test_local_reader_only_recovers_a_separately_printed_quantity(self):
        def read(text,local=True):
            return "\n".join(line["text"] for line in medicine_lines([{"text":text,"confidence":"unrated"}],local_ocr=local))
        prefix="Ibuprofen 200 mg tablets"
        self.assertEqual(read(prefix+" Oty: 18"),prefix+" Qty 18")
        for ending in (" Oty 1 daily"," Oty 1/2"," Oty 1.5"," Oty 12x"," Oty ?"," Oty 14 mg"):
            self.assertNotIn("Qty",read(prefix+ending))
        self.assertNotIn("Qty",read(prefix+" Oty 18",False))

    def test_deep_links_render_the_citizen_app(self):
        for page in ("/","/plan?example=1","/account","/refills","/illness","/directory","/records","/medicines"):
            result=self.client.get(page)
            self.assertEqual(result.status_code,200)
            self.assertIn('id="finderRoot"',result.text)
        self.assertNotIn('id="finderRoot"',self.client.get("/?example=1").text)
