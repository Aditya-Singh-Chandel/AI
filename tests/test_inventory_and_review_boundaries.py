"""Exercise stock eligibility and expiring reviews with a fresh operational database."""
import itertools
import math
import os
import sqlite3
import tempfile
import time
import unittest
from contextlib import closing
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, call, patch
from uuid import uuid4

from fastapi.testclient import TestClient

import review_objects
from partners import invite
from tests.support import app


class StockAndReviewBoundaries(unittest.TestCase):
    def setUp(self):
        directory = self.enterContext(tempfile.TemporaryDirectory())
        target = Path(directory, "test.sqlite3")
        with closing(app.connect()) as source, closing(sqlite3.connect(target)) as db:
            for row in source.execute("""SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL
                    AND name NOT LIKE 'sqlite_%' ORDER BY type='table' DESC"""):
                db.execute(row[0])
        self.enterContext(patch.object(app, "DB", target))
        self.enterContext(patch.dict(os.environ, {"DAWAGHAR_REDIS_URL": "", "DAWAGHAR_OSRM_URL": "",
                                                 "DAWAGHAR_REVIEW_BUCKET": ""}))
        self.client = TestClient(app.app)
        self.addCleanup(self.client.close)

    def shop(self, name, pin="226001", km=0, kind="Private"):
        # On a meridian, arc length = radius × latitude change in radians.
        latitude = 26.85 + math.degrees(km / 6371)
        headers = {"X-Partner": invite(app.connect)}
        profile = {"name": name, "address": "Synthetic test lane", "phone": "+919000000016",
                   "pin": pin, "latitude": latitude, "longitude": 80.93, "opted_in": True, "facility_kind": kind}
        self.client.post("/partner-api/profile", headers=headers, json=profile).raise_for_status()
        return headers

    def test_radius_is_measured_before_rounding_and_same_pin_remains_eligible(self):
        for name, pin, km in (("Just inside", "226002", 24.999), ("Just outside", "226002", 25.003),
                              ("Same PIN", "226001", 28)):
            self.shop(name, pin, km)
        area = {"pin": "226001", "latitude": 26.85, "longitude": 80.93}
        result = self.client.get("/citizen-api/nearby", params={**area, "code": "23"})
        result.raise_for_status()
        self.assertEqual({s["name"]: s["km"] for s in result.json()}, {"Just inside": 25.0, "Same PIN": 28.0})
        basket = self.client.post("/citizen-api/basket/refresh",
                                  json={**area, "items": [{"key": "23", "units": 1}]})
        basket.raise_for_status()
        self.assertEqual([s["name"] for s in basket.json()["stores"]], ["Just inside", "Same PIN"])

    def test_withdrawn_catalogue_reference_cannot_publish_stock_or_request_a_hold(self):
        headers = self.shop("Boundary counter")
        retired = "in:32"  # Marked as withdrawn in the dated Indian public dataset.
        saved = self.client.post("/citizen-api/stock", headers=headers,
                                 json={"reference": retired, "revision": 0, "price": 100, "packs": 1})
        self.assertEqual(saved.status_code, 422)
        csv = "code,tablets_per_pack,packs_available,pack_price_inr\n23,10,1,1.00\nin:32,10,1,1.00"
        uploaded = self.client.post("/partner-api/inventory", headers=headers, json={"revision": 0, "csv_text": csv})
        self.assertEqual(uploaded.status_code, 422)
        profile = self.client.get("/partner-api/account", headers=headers).json()
        self.assertEqual((profile["revision"], profile["catalogue_stock"]), (0, []))
        shop = self.client.get("/citizen-api/nearby", params={"pin": "226001"}).json()[0]["id"]
        for hold in (False, True):
            result = self.client.post("/citizen-api/check", json={"shop": shop, "key": retired, "units": 1, "hold": hold})
            self.assertEqual(result.status_code, 422)
        self.assertEqual(self.client.get("/partner-api/inbox", headers=headers).json(), [])
        valid = self.client.post("/citizen-api/check", json={"shop": shop, "key": "23", "units": 1, "hold": True})
        valid.raise_for_status()
        self.assertEqual(self.client.get("/partner-api/inbox", headers=headers).json()[0]["kind"], "hold")

    def test_correction_after_a_retired_choice_preserves_the_review_until_accepted(self):
        headers = self.shop("Review counter")
        shop = self.client.get("/citizen-api/nearby", params={"pin": "226001"}).json()[0]["id"]
        photo = (app.ROOT / "samples/synthetic-label-500mg.png").read_bytes()
        sent = self.client.post(f"/citizen-api/pharmacist-review/{shop}", content=photo)
        sent.raise_for_status()
        ticket = {"X-Ticket": sent.json()["ticket"]}
        number = self.client.get("/partner-api/inbox", headers=headers).json()[0]["id"]
        inbox = f"/partner-api/inbox/{number}"
        self.assertEqual(self.client.post(inbox, headers=headers, json={"available": True, "key": "in:32"}).status_code, 422)
        self.assertEqual(self.client.get("/citizen-api/ticket", headers=ticket).json()["state"], "pending")
        self.assertEqual(self.client.get(inbox + "/image", headers=headers).status_code, 200)
        self.client.post(inbox, headers=headers, json={"available": True, "key": "23"}).raise_for_status()
        after = self.client.get("/citizen-api/ticket", headers=ticket).json()
        self.assertEqual((after["state"], after["medicine"]["code"]), ("reviewed", "23"))
        self.assertEqual(self.client.get(inbox + "/image", headers=headers).status_code, 404)

    def test_pending_mrp_needs_an_independent_price_before_entering_a_trip(self):
        headers = self.shop("Unpriced counter")
        item = {"key": "701", "units": 2, "whole_packs": True}
        area = {"pin": "226001", "latitude": 26.85, "longitude": 80.93}
        def quote():
            result = self.client.post("/citizen-api/basket/refresh", json={**area, "items": [item]})
            result.raise_for_status()
            return result.json()
        initial = quote()
        self.assertIsNone(initial["trips"]["generic_lines"][0]["catalogue"])
        self.assertIsNone(initial["public_options"][0]["pm_pack"])
        self.assertEqual(initial["trips"]["counters"], [])
        sent = self.client.post("/citizen-api/check-nearby", json={**area, **item})
        sent.raise_for_status()
        self.assertEqual(len(sent.json()["tickets"]), 1)
        message = self.client.get("/partner-api/inbox", headers=headers).json()[0]
        self.assertIsNone(message["offered_price"])
        reply = f"/partner-api/inbox/{message['id']}"
        self.assertEqual(self.client.post(reply, headers=headers,
                                         json={"available": True, "confirm_price": True}).status_code, 422)
        self.client.post(reply, headers=headers, json={"available": True}).raise_for_status()
        unpriced = quote()
        self.assertEqual(unpriced["stores"][0]["lines"][0]["status"], "reported")
        self.assertEqual(unpriced["trips"]["options"], [])
        watch = self.client.post("/citizen-api/stock", headers=headers,
                                 json={"revision": 0, "code": "701", "packs": 2, "price": 375})
        watch.raise_for_status()
        self.assertIsNone(watch.json()["reference_mrp"])
        self.assertFalse(watch.json()["above_published_mrp"])
        priced = quote()["trips"]
        self.assertEqual(priced["options"][0]["total"], 750)
        self.assertIsNone(priced["generic_lines"][0]["catalogue"])
        nearby = self.client.get("/citizen-api/nearby", params={**area, "code": "701"}).json()[0]
        self.assertEqual((nearby["price"], nearby["above_published_mrp"]), (375, False))
        upload = self.client.post("/partner-api/inventory", headers=headers, json={"revision": 1,
            "csv_text": "code,tablets_per_pack,packs_available,pack_price_inr\n701,1,2,4.25"})
        upload.raise_for_status()
        self.assertEqual(quote()["trips"]["options"][0]["total"], 850)

    def test_public_facility_can_confirm_free_supply_with_a_pending_catalogue_price(self):
        headers = self.shop("Synthetic public primary centre", kind="PHC")
        item = {"key": "2401", "units": 2, "whole_packs": True}
        area = {"pin": "226001", "latitude": 26.85, "longitude": 80.93}
        basket = {**area, "items": [item], "fare_per_km": 0}
        before = self.client.post("/citizen-api/basket/refresh", json=basket)
        before.raise_for_status()
        self.assertEqual(before.json()["trips"]["options"], [])
        sent = self.client.post("/citizen-api/check-nearby", json={**area, **item})
        sent.raise_for_status()
        message = self.client.get("/partner-api/inbox", headers=headers).json()[0]
        self.assertEqual(message["offered_price"], 0)
        self.client.post(f"/partner-api/inbox/{message['id']}", headers=headers,
                         json={"available": True, "confirm_price": True}).raise_for_status()
        after = self.client.post("/citizen-api/basket/refresh", json=basket)
        after.raise_for_status()
        self.assertEqual(after.json()["stores"][0]["lines"][0]["price"], 0)
        self.assertEqual(after.json()["trips"]["options"][0]["total"], 0)

    def test_replaying_a_review_answer_changes_the_room_only_once(self):
        room = self.client.post("/api/rooms").json()
        key = room["room"]
        path = f"/api/{key}/line-review/{uuid4()}"
        photo = (app.ROOT / "samples/synthetic-label-500mg.png").read_bytes()
        self.client.post(path, content=photo).raise_for_status()
        headers = {"X-Operator": room["operator"]}
        def revision():
            with closing(app.connect()) as db:
                return db.execute("SELECT revision FROM rooms WHERE id=?", (key,)).fetchone()[0]
        before = revision()
        body = {"product": 0, "units": 11}
        first = self.client.post(path + "/answer", headers=headers, json=body)
        first.raise_for_status()
        replay = self.client.post(path + "/answer", headers=headers, json=body)
        replay.raise_for_status()
        self.assertEqual(first.json(), replay.json())
        conflict = self.client.post(path + "/answer", headers=headers, json={**body, "units": 12})
        self.assertEqual(conflict.status_code, 409)
        self.assertEqual(revision(), before + 1)
        self.assertEqual(self.client.get(path + "/image", headers=headers).status_code, 410)

    def test_review_image_retries_survive_a_lost_upload_or_deletion_acknowledgement(self):
        from botocore.exceptions import EndpointConnectionError
        headers = self.shop("Review counter")
        shop = self.client.get("/citizen-api/nearby", params={"pin": "226001"}).json()[0]["id"]
        path = f"/citizen-api/pharmacist-review/{shop}"
        photo = (app.ROOT / "samples/synthetic-label-500mg.png").read_bytes()
        bucket = "synthetic-acknowledgement-test"
        backend = Mock()
        backend.get_bucket_versioning.return_value = {}
        lost = EndpointConnectionError(endpoint_url="https://storage.example.invalid")
        backend.put_object.side_effect = [lost, {}]
        backend.delete_object.side_effect = [lost, {}]
        self.enterContext(patch.dict(os.environ, DAWAGHAR_REVIEW_BUCKET=bucket))
        self.enterContext(patch.object(review_objects, "client", return_value=backend))
        self.addCleanup(review_objects.check_bucket.cache_clear)
        expired = time.time() - review_objects.REVIEW_SECS - 1
        with patch.object(review_objects, "time", SimpleNamespace(time=lambda: expired)):
            self.assertEqual(self.client.post(path, content=photo).status_code, 503)
        self.assertEqual(self.client.get("/partner-api/inbox", headers=headers).json(), [])
        self.client.post(path, content=photo).raise_for_status()
        self.assertEqual(len(self.client.get("/partner-api/inbox", headers=headers).json()), 1)
        old, active = [attempt.kwargs["Key"] for attempt in backend.put_object.call_args_list]
        self.assertNotEqual(old, active)
        for expected in ({old, active}, {active}):
            app.cleanup()
            with closing(app.connect()) as db:
                self.assertEqual({row[0] for row in db.execute("SELECT object_key FROM review_objects")}, expected)
        self.assertEqual(backend.delete_object.call_args_list, [call(Bucket=bucket, Key=old)] * 2)

    def test_cleanup_crossing_room_expiry_keeps_room_and_related_rows_consistent(self):
        room = self.client.post("/api/rooms").json()["room"]
        cutoff = time.time()
        with closing(app.connect()) as db, db:
            db.execute("UPDATE rooms SET expires=? WHERE id=?", (cutoff + .5, room))
        ticks = itertools.chain([cutoff, cutoff], itertools.repeat(cutoff + 1))
        with patch.object(app, "time", SimpleNamespace(time=lambda: next(ticks))):
            app.cleanup()
        with closing(app.connect()) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM rooms WHERE id=?", (room,)).fetchone()[0], 1)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM stock WHERE room=?", (room,)).fetchone()[0], 18)
        with patch.object(app, "time", SimpleNamespace(time=lambda: cutoff + 1)):
            app.cleanup()
        with closing(app.connect()) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM rooms WHERE id=?", (room,)).fetchone()[0], 0)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM stock WHERE room=?", (room,)).fetchone()[0], 0)

