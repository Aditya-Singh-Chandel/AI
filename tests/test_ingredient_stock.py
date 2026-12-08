import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from partners import invite
from tests.support import app


class IngredientStockTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        path = Path(temp.name) / "stock.sqlite3"
        with closing(app.connect()) as source, closing(sqlite3.connect(path)) as target:
            schema = source.execute("""SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL
                AND name NOT LIKE 'sqlite_%' ORDER BY type='table' DESC""")
            for definition, in schema:
                target.execute(definition)
            target.commit()
        self.enterContext(patch.object(app, "DB", path))
        self.client = TestClient(app.app)
        self.addCleanup(self.client.close)
        self.pin = "226001"

    def pharmacy(self):
        headers = {"X-Partner": invite(app.connect)}
        profile = {"name":"Synthetic neighbour", "address":"QA lane", "pin":"226002", "latitude":26.85,
                   "longitude":80.93, "phone":"+919000000009", "opted_in":True}
        self.client.post("/partner-api/profile", headers=headers, json=profile).raise_for_status()
        return headers

    def publish(self, headers, csv):
        self.client.post("/partner-api/inventory", headers=headers, json={"revision":0,
                         "csv_text":"code,tablets_per_pack,packs_available,pack_price_inr\n" + csv}).raise_for_status()

    def compare(self, key):
        response = self.client.get("/citizen-api/alternatives", params={"key":key,"pin":self.pin})
        response.raise_for_status()
        return response.json()

    def basket(self, key, units=1, whole=True, substitutes=False):
        data = {"pin": self.pin, "items":[{"key":key,"units":units,"whole_packs":whole}], "substitutes":substitutes}
        response = self.client.post("/citizen-api/basket/refresh", json=data)
        response.raise_for_status()
        return response.json()

    def test_complete_tablet_and_distinct_related_strengths(self):
        rows = self.client.get("/citizen-api/references",params={"q":"Solvin Cold"}).json()["matches"]
        tablet = next(p for p in rows if p["name"]=="Solvin Cold Tablet")
        self.assertIn("Phenylephrine Hydrochloride (10mg)",tablet["composition"])
        data = self.compare(tablet["reference"])
        self.assertEqual({(c["salt"],c["amount"],c["unit"]) for c in data["components"]},
                         {("paracetamol","500","mg"),("phenylephrine hydrochloride","10","mg"),("chlorpheniramine maleate","2","mg")})
        self.assertEqual(data["exact_match"]["score"],5)
        self.assertTrue(any(x["reference"]=="in:199518" for x in data["brands"]))
        peer = next(x for x in data["related"] if x["product"]["code"]=="1753")
        self.assertEqual((peer["kind"],peer["score"],peer["offer"]),("salt_label",4,None))
        self.assertNotIn("1753",[p["code"] for p in data["packs"]])
        self.assertTrue(data["edl"] and all(not row["exact"] for row in data["edl"]))
        self.assertTrue(any(x["exact"] and x["strength"]=="500 mg" for x in self.compare("23")["edl"]))
        syrup = next(p for p in rows if p["name"]=="Solvin Cold Syrup")
        self.assertIsNone(self.compare(syrup["reference"])["exact_match"])

    def test_related_stock_never_fills_original_and_uses_current_local_unit_price(self):
        self.publish(self.pharmacy(),"in:199522,10,3,65.00\nin:199518,15,4,75.00\n23,10,4,4.00\n1753,10,5,10.00\n72,3,2,20.00")
        data = self.compare("in:199522")
        self.assertEqual([(o["product"]["reference"],o["price"],o["units"]) for o in data["local_offers"] if o["cheaper"]],
                         [("in:199518",7500,15)])
        related = next(x for x in self.compare("2060")["related"] if x["product"]["code"]=="23")
        self.assertEqual((related["kind"],related["score"],related["offer"]["price"]),("different_strength",4,400))
        reverse = next(x for x in self.compare("23")["related"] if x["product"]["code"]=="2060")
        self.assertEqual(reverse["kind"],"different_strength")
        self.assertFalse(self.basket("2060",substitutes=True)["frontier"])
        self.assertFalse(self.basket("in:2",whole=True,substitutes=True)["frontier"])  # five vs three per pack
        self.assertTrue(self.basket("in:2",units=3,whole=False,substitutes=True)["frontier"])
        self.assertNotIn("145",[x["product"]["code"] for x in self.compare("144")["related"]])
        self.assertEqual(self.client.get("/citizen-api/alternatives",params={"key":"invalid","pin":"bad"}).status_code,422)

    def test_live_neighbour_and_reply_are_scoped_to_quantity_and_persist(self):
        headers = self.pharmacy()
        params = {"pin":self.pin,"code":"2060","nearby_pins":"true"}
        shop = next(s for s in self.client.get("/citizen-api/nearby",params=params).json()
                    if s["name"]=="Synthetic neighbour")
        self.assertNotEqual(shop["pin"],self.pin)
        self.assertEqual(shop["status"],"unconfirmed")
        self.assertGreaterEqual(shop["km"],0)
        self.assertLessEqual(shop["km"],25)
        stats = "/api/v1/govt/shortages?district=Lucknow"
        searches = self.client.get(stats).json()["search_lines"]
        for quantity,available in [(1,True),(2,False)]:
            request = {"shop":shop["id"],"key":"2060","units":quantity,"whole_packs":True}
            ticket = self.client.post("/citizen-api/check",json=request)
            self.assertEqual(ticket.status_code,200)
            inbox = self.client.get("/partner-api/inbox",headers=headers).json()
            self.client.post("/partner-api/inbox/"+str(inbox[0]["id"]),headers=headers,json={"available":available}).raise_for_status()
            line = self.basket("2060",units=quantity)["stores"][0]["lines"][0]
            self.assertEqual(line["status"],"reported" if available else "declined")
            self.assertIsNone(line["price"])
            self.assertIsNone(line["amount"])
        self.assertEqual(self.basket("2060",units=3)["stores"][0]["lines"][0]["status"],"unknown")
        self.assertFalse(self.basket("2060",units=1)["frontier"])
        self.assertEqual(self.client.get(stats).json()["search_lines"],searches)
        self.assertEqual(self.client.get("/citizen-api/nearby",params=params).json()[0]["status"],"available")

    def test_commercial_brand_replacement_requires_opt_in_and_matching_pack_count(self):
        self.publish(self.pharmacy(),"in:84037,15,2,60.00")
        self.assertFalse(self.basket("in:199518")["frontier"])
        chosen = self.basket("in:199518",substitutes=True)
        self.assertEqual(chosen["stores"][0]["lines"][0]["key"],"in:84037")
        self.assertEqual(chosen["frontier"][0]["total"],6000)
        self.assertFalse(self.basket("in:199522",substitutes=True)["frontier"])
