import unittest
from uuid import uuid4

from fastapi.testclient import TestClient

from tests.support import app


class EmailAccountTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app.app)
        self.addCleanup(self.client.close)
        self.password = "  synthetic passphrase  "

    def submit(self, action, identifier, password=None):
        return self.client.post("/citizen-api/" + action, json={
            "username": identifier, "password": self.password if password is None else password,
        })

    def test_email_session_retains_saved_medicine_and_rejects_duplicate(self):
        email = "citizen." + uuid4().hex + "+refills@example.org"
        response = self.submit("register", "  " + email.upper() + "  ")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["username"], email)
        saved = self.client.post("/citizen-api/medicines", headers={"X-Record-Account": email},
                                 json={"name": "Synthetic saved medicine"})
        self.assertEqual(saved.status_code, 200)
        self.client.post("/citizen-api/logout").raise_for_status()
        self.assertEqual(self.submit("register", email).status_code, 409)
        self.assertEqual(self.submit("login", email, self.password.strip()).status_code, 401)
        self.assertIsNone(self.client.get("/citizen-api/me").json()["username"])
        response = self.submit("login", email.swapcase())
        self.assertEqual(response.status_code, 200)
        self.assertEqual([m["name"] for m in response.json()["medicines"]], ["Synthetic saved medicine"])

    def test_legacy_ids_and_distinct_email_spellings(self):
        legacy = "Care._-" + uuid4().hex
        self.assertEqual(self.submit("register", legacy).status_code, 201)
        self.client.post("/citizen-api/logout").raise_for_status()
        response = self.submit("login", legacy.upper())
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["username"], legacy.lower())
        stem = uuid4().hex
        for local in (stem, stem + "+refill", stem[:5] + "." + stem[5:]):
            name = local + "@example.org"
            with self.subTest(name=name):
                response = self.submit("register", name)
                self.assertEqual(response.status_code, 201)
                self.assertEqual(response.json()["username"], name)

    def test_invalid_credentials_show_only_the_field_and_keep_visitor_signed_out(self):
        for action in ("register", "login"):
            for name in ("incomplete@", "a@b@c.org", "invalid id", "x" * 49, "x" * 255 + "@example.org"):
                with self.subTest(action=action, name=name):
                    response = self.submit(action, name)
                    self.assertEqual(response.status_code, 422)
                    self.assertEqual(response.json(), {"detail": "Invalid account identifier"})
            for password in ("short", "x" * 129):
                response = self.submit(action, "synthetic@example.org", password)
                self.assertEqual(response.status_code, 422)
                self.assertEqual(response.json(), {"detail": "Invalid password"})
        self.assertIsNone(self.client.get("/citizen-api/me").json()["username"])
