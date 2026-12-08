"""Exercise stock updates, ticket lifetimes and labelled strengths at the public API."""
import os
import sqlite3
import tempfile
import time
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from partners import invite
from tests.support import app


class StockAndSearchTests(unittest.TestCase):
    def setUp(self):
        self.folder = self.enterContext(tempfile.TemporaryDirectory())
        db_path = Path(self.folder) / "stock.sqlite3"
        with closing(app.connect()) as source, closing(sqlite3.connect(db_path)) as target:
            source.backup(target)
        self.enterContext(patch.object(app, "DB", db_path))
        self.client = TestClient(app.app)
        self.addCleanup(self.client.close)
        self.headers = {"X-Partner": invite(app.connect)}
        self.profile = dict(name="Regression counter", address="Synthetic test lane", pin="999789",
                            phone="+919000000004", latitude=25.3, longitude=83, opted_in=True,
                            whatsapp=True, discount=10, district="Lucknow")
        self.client.post("/partner-api/profile", headers=self.headers, json=self.profile).raise_for_status()
        shops = self.client.get("/citizen-api/nearby", params={"pin": self.profile["pin"]}).json()
        self.shop = next(s["id"] for s in shops if s["name"] == self.profile["name"])

    def publish(self, data, revision=0, legacy=False):
        column = "product_id" if legacy else "code"
        return self.client.post("/partner-api/inventory", headers=self.headers, json={
            "revision": revision, "csv_text": f"{column},tablets_per_pack,packs_available,pack_price_inr\n{data}"})

    def ticket(self, units):
        response = self.client.post("/citizen-api/check", json={"shop": self.shop, "key": "23", "units": units})
        response.raise_for_status()
        return response.json()

    def test_whole_packs_and_unit_requests_have_distinct_stock_boundaries(self):
        self.publish("0,10,3,10.00", legacy=True).raise_for_status()
        for units, whole, total in [(3, True, 2700), (4, True, None), (3, False, 900),
                                    (30, False, 2700), (31, False, None)]:
            with self.subTest(units=units, whole=whole):
                response = self.client.post("/partner-api/trip", json={"pin": self.profile["pin"],
                    "include_call_list": True, "items": [{"product": 0, "units": units, "whole_packs": whole}]})
                response.raise_for_status()
                quote = response.json()
                if total is None:
                    self.assertIsNone(quote["fewest"])
                    self.assertIsNone(quote["cheapest"])
                    self.assertEqual(quote["calls"][0]["lines"][0]["status"], "insufficient")
                else:
                    self.assertEqual([quote[k]["amount"] for k in ("cheapest","fewest")], [total,total])

    def test_manual_observation_preserves_pack_and_rejects_stale_revision(self):
        self.publish("115,12,4,15.00").raise_for_status()
        observation = {"revision": 1, "code": "115", "price": 1000, "packs": 3}
        self.client.post("/citizen-api/stock", headers=self.headers, json=observation).raise_for_status()
        rejected = self.client.post("/citizen-api/stock", headers=self.headers, json={**observation,"packs": 0})
        self.assertEqual(rejected.status_code, 409)
        account = self.client.get("/partner-api/account", headers=self.headers).json()
        row, = account["catalogue_stock"]
        self.assertEqual((account["revision"],row["pack"],row["packs"],row["price"]), (2,12,3,1000))
        offer = self.client.post("/citizen-api/basket", json={"pin": self.profile["pin"],
            "items": [{"key": "115", "units": 13}]}).json()["stores"][0]["lines"][0]
        self.assertEqual((offer["packs"], offer["amount"], offer["status"]), (2,1800,"confirmed"))

    def test_bottle_count_agrees_between_catalogue_and_inventory_validation(self):
        packs = {p["code"]:p for p in self.client.get("/citizen-api/packs").json()["products"]}
        self.assertEqual(packs["327"]["units_per_pack"], 100)
        self.assertIsNone(packs["115"]["units_per_pack"])  # The label gives a volume.
        self.assertEqual(self.publish("327,10,1,5.00").status_code, 422)
        self.publish("327,100,1,5.00").raise_for_status()
        account = self.client.get("/partner-api/account", headers=self.headers).json()
        self.assertEqual((account["revision"],account["catalogue_stock"][0]["pack"]), (1,100))

    def test_rejected_listing_edit_preserves_published_details(self):
        for field, value in [("name","   "), ("address","   x   ")]:
            rejected = self.client.post("/partner-api/profile", headers=self.headers, json={**self.profile,field:value})
            self.assertEqual(rejected.status_code, 422)
        current = self.client.get("/partner-api/account", headers=self.headers).json()
        self.assertEqual((current["name"],current["address"]), (self.profile["name"],self.profile["address"]))
        response = self.client.get("/partner-api/nearby", params={"pin":"000001","product":0,"units":1})
        self.assertEqual(response.status_code, 422)

    def test_message_uses_latest_discounted_price_in_both_stock_formats(self):
        self.publish("23,10,2,5.00").raise_for_status()
        with patch.dict(os.environ, WA_ACCESS_TOKEN="fixture", WA_NUMBER_ID="fixture", WA_TEMPLATE="fixture",
                        WA_VERIFY_TOKEN="fixture", WA_APP_SECRET="fixture", WA_GRAPH_VERSION="v30.0"), \
                patch("messaging.httpx.post") as send:
            for units, price in [(9, "4.50"), (11, "4.10")]:
                if units == 11:
                    self.publish("0,10,3,4.55", 1, legacy=True).raise_for_status()
                self.assertEqual(self.ticket(units)["channel"], "whatsapp")
                template = send.call_args.kwargs["json"]["template"]["components"]
                self.assertEqual(template[0]["parameters"][2]["text"], f"INR {price} per 10 tablets")

    def test_new_reply_after_cleanup_preserves_earlier_district_report(self):
        with patch.dict(os.environ, WA_ACCESS_TOKEN=""):
            original = self.ticket(1)["ticket"]
            def answer(available):
                record, = self.client.get("/partner-api/inbox", headers=self.headers).json()
                url = f"/partner-api/inbox/{record['id']}"
                first = self.client.post(url, headers=self.headers, json={"available":available})
                first.raise_for_status()
                self.assertTrue(first.json()["applied"])
                self.assertFalse(self.client.post(url, headers=self.headers, json={"available":available}).json()["applied"])
                return record["id"]
            first_id = answer(True)
            with patch("time.time", return_value=time.time()+7201):
                app.cleanup()
                self.assertEqual(self.client.get("/citizen-api/ticket", headers={"X-Ticket":original}).status_code, 404)
                second = self.ticket(2)["ticket"]
                self.assertGreater(answer(False), first_id)
                self.assertEqual(self.client.get("/citizen-api/ticket", headers={"X-Ticket":second}).json()["state"],"sold_out")
                with closing(app.connect()) as db:
                    reports = db.execute("SELECT available FROM partner_stock_reports WHERE shop=? ORDER BY answered",
                                         (self.shop,)).fetchall()
                self.assertEqual([r[0] for r in reports],[1,0])

    def test_reference_strength_belongs_to_the_named_component(self):
        url = "/citizen-api/references"
        query = self.client.get(url, params={"q":"Paracetamol 500 mg","limit":20}).json()
        self.assertTrue(any(r["composition"]=="Paracetamol (500mg)" for r in query["matches"]))
        self.assertFalse(any("Paracetamol (325mg)" in r["composition"] for r in query["matches"]))
        self.assertFalse(any("Paracetamol 500mg/50mg/325mg" in r["name"] for r in query["matches"]))
        brand = self.client.get(url, params={"q":"Combigan 2 mg"}).json()
        self.assertTrue(any(r["name"]=="Combigan Ophthalmic Solution" for r in brand["matches"]))
