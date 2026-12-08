"""Personal records, attachment consent, stock arithmetic and owner-scoped recall."""
import io
import os
import sqlite3
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

from fastapi.testclient import TestClient
from PIL import Image

from tests.support import app


BASE = "/citizen-api/records"


class PatientRecords(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        target = Path(tmp.name) / "records.db"
        with closing(app.connect()) as source, closing(sqlite3.connect(target)) as db:
            source.backup(db)
        switch = patch.object(app, "DB", target)
        switch.start()
        self.addCleanup(switch.stop)
        self.alice = self.client("record-alice")
        self.today = datetime.now(timezone(timedelta(hours=5, minutes=30))).date()
        self.body = {"id": str(uuid4()), "age_band": "18_to_65_years", "problem": "बुखार",
                     "medicines": [{"name": "Syntheline A"}, {"name": "Syntheline B"}]}
        self.url = BASE + "/" + self.body["id"]

    def client(self, name=None):
        client = TestClient(app.app)
        self.addCleanup(client.close)
        if name:
            result = client.post("/citizen-api/register", json={"username": name, "password": "synthetic-credential"})
            self.assertEqual(result.status_code, 201)
        return client

    def test_stock_estimate_uses_entered_rate_count_and_indian_date(self):
        counted = self.today - timedelta(days=2)
        self.body["medicines"] = [{"name": "One", "stock_units": 13.5, "daily_use": 1.5,
                                   "unit": "tablet", "counted_on": counted.isoformat()},
                                  {"name": "Two", "stock_units": 0, "unit": "pack"},
                                  {"name": "Three", "stock_units": 0, "daily_use": 1, "unit": "capsule"}]
        response = self.alice.post(BASE, json=self.body)
        self.assertEqual(response.status_code, 201)
        one, two, three = response.json()["medicines"]
        self.assertEqual(one["estimate"], {"remaining_units": 10.5, "days_left": 7,
                         "refill_by": (counted + timedelta(days=9)).isoformat(), "as_of": self.today.isoformat()})
        self.assertIsNone(two["estimate"])
        self.assertEqual(two["counted_on"], self.today.isoformat())
        self.assertEqual(three["estimate"]["days_left"], 0)
        self.assertIn("no-store", response.headers["cache-control"])
        self.assertEqual(self.alice.post(BASE, json=self.body).status_code, 200)
        self.assertEqual(len(self.alice.get(BASE).json()["records"]), 1)
        self.assertEqual(self.alice.post(BASE, json=self.body | {"problem": "different"}).status_code, 409)
        self.alice.post("/citizen-api/logout")
        self.assertEqual(self.alice.get(self.url).status_code, 401)
        self.alice.post("/citizen-api/login", json={"username": "record-alice", "password": "synthetic-credential"})
        self.assertEqual(self.alice.get(self.url).json()["medicines"], [one, two, three])

    def test_invalid_data_does_not_leave_partial_rows(self):
        tomorrow = (self.today + timedelta(days=1)).isoformat()
        for override in [{"age_band": "25"}, {"prescribed_on": tomorrow}, {"medicines": []},
                         {"medicines": [{"name": "  "}]}, {"medicines": [{"name": "One", "daily_use": 3}]},
                         {"medicines": [{"name": "One", "unit": "tablet", "stock_units": 2, "daily_use": 0}]},
                         {"medicines": [{"name": "One", "unit": "ml", "stock_units": 0.00001}]},
                         {"medicines": [{"name": "One", "unit": "ml", "stock_units": 0, "counted_on": tomorrow}]},
                         {"medicines": [{"name": "One"}, {"name": "Bad token", "reference": "in:99999999999999"}]}]:
            with self.subTest(override=override):
                self.assertEqual(self.alice.post(BASE, json=self.body | override).status_code, 422)
        self.assertEqual(self.alice.get(BASE).json()["records"], [])

    def test_private_recall_matches_bilingual_chunks_then_respects_edits_and_deletions(self):
        self.alice.post(BASE, json=self.body).raise_for_status()
        bob = self.client("record-bob")
        response = self.alice.post(BASE+"/search", json={"query": "fever", "age_band": "18_to_65_years"})
        self.assertEqual({(r["record_id"], r["medicine_index"]) for r in response.json()["matches"]},
                         {(self.body["id"], 0), (self.body["id"], 1)})
        for client, band in [(self.alice, "65_plus"), (bob, "18_to_65_years")]:
            self.assertEqual(client.post(BASE+"/search", json={"query": "fever", "age_band": band}).json()["matches"], [])
        updated = self.body | {"age_band": "65_plus", "revision": 1, "problem": "testword-zqx",
                                "medicines": [{"name": "Qzxrhythm"}]}
        self.assertEqual(self.alice.put(self.url, json=updated).json()["revision"], 2)
        self.assertEqual(self.alice.post(BASE+"/search", json={"query": "fever"}).json()["matches"], [])
        hit, = self.alice.post(BASE+"/search", json={"query": "Qzxrhythm", "age_band": "65_plus"}).json()["matches"]
        self.assertEqual(hit["name"], "Qzxrhythm")
        self.assertNotIn("vector", hit)
        self.assertEqual(self.alice.delete(self.url+"?revision=2").status_code, 200)
        self.assertEqual(self.alice.post(BASE+"/search", json={"query": "Qzxrhythm"}).json()["matches"], [])

    def test_photos_require_consent_owner_revision_and_valid_bytes(self):
        self.alice.post(BASE, json=self.body).raise_for_status()
        bob = self.client("record-bob")
        photo = io.BytesIO()
        exif = Image.Exif()
        exif[315] = "synthetic-private-tag"
        Image.new("RGB", (18, 12), "white").save(photo, "JPEG", exif=exif)
        path = self.url+"/image"
        initial = path+"?revision=1&consent=true"
        self.assertEqual(self.alice.put(path+"?revision=1", content=photo.getvalue()).status_code, 422)
        self.assertEqual(self.alice.put(initial, content=b"unreadable").status_code, 422)
        self.assertEqual(self.alice.put(initial, content=b"0"*5_000_001).status_code, 413)
        self.assertEqual(bob.put(initial, content=photo.getvalue()).status_code, 404)
        self.assertEqual(self.alice.put(initial, content=photo.getvalue()).json()["revision"], 2)
        result = self.alice.get(path)
        self.assertIn("no-store", result.headers["cache-control"])
        self.assertEqual(result.headers["content-type"], "image/jpeg")
        self.assertEqual(len(Image.open(io.BytesIO(result.content)).getexif()), 0)
        self.assertEqual(bob.get(self.url).status_code, 404)
        self.assertEqual(bob.get(path).status_code, 404)
        self.assertEqual(bob.delete(self.url+"?revision=2").status_code, 404)
        self.assertEqual(self.alice.delete(path+"?revision=1").status_code, 409)
        self.assertFalse(self.alice.delete(path+"?revision=2").json()["has_image"])
        self.assertEqual(self.alice.get(path).status_code, 404)
        self.assertTrue(self.alice.put(path+"?revision=3&consent=true", content=photo.getvalue()).json()["has_image"])
        self.alice.delete(self.url+"?revision=4").raise_for_status()
        self.assertEqual(self.alice.get(path).status_code, 404)

    def test_concurrent_edits_keep_one_complete_revision(self):
        self.alice.post(BASE, json=self.body).raise_for_status()
        second = self.client()
        second.post("/citizen-api/login", json={"username": "record-alice", "password": "synthetic-credential"})
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = [pool.submit(c.put, self.url, json=self.body | {"revision": 1, "problem": name,
                       "medicines": [{"name": name}]}) for c, name in [(self.alice, "Alpha"), (second, "Beta")]]
        self.assertEqual(sorted(r.result().status_code for r in results), [200, 409])
        saved = self.alice.get(self.url).json()
        self.assertEqual(saved["problem"], saved["medicines"][0]["name"])
        self.assertEqual(saved["revision"], 2)

    def test_guest_demo_and_changed_accounts_cannot_save(self):
        guest = self.client()
        self.assertEqual(guest.get(BASE).status_code, 401)
        self.assertEqual(guest.post(BASE, json=self.body).status_code, 401)
        with patch.dict(os.environ, {"DAWAGHAR_DEMO_ID": "shared-demo", "DAWAGHAR_DEMO_PASSWORD": "shared-password"}):
            guest.post("/citizen-api/login", json={"username": "shared-demo", "password": "shared-password"}).raise_for_status()
            self.assertEqual(guest.post(BASE, json=self.body).status_code, 403)
        self.assertEqual(self.alice.post(BASE, headers={"X-Record-Account": "record-bob"},
                                         json=self.body).status_code, 401)
        self.assertEqual(self.alice.get(BASE).json()["records"], [])
