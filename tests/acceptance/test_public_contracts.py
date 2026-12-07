"""Checks against a running service, using public inputs and independently known answers."""
import os
import unittest
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[2]


class PublicContracts(unittest.TestCase):
    def setUp(self):
        self.client = httpx.Client(base_url=os.environ["DAWAGHAR_URL"], timeout=30, trust_env=False)
        self.addCleanup(self.client.close)

    def test_published_pack(self):
        # PIB annexure PRID 2224371, row 22.
        catalogue = self.client.get("/pmbjp.json").json()
        rows = [p for p in catalogue["products"] if p["code"] == "23"]
        self.assertEqual([(p["name"], p["pack"]) for p in rows],
                         [("Paracetamol Tablets IP 500 mg", "10's")])

    def test_real_local_ocr_distinguishes_strengths(self):
        for strength, other in [(500, 650), (650, 500)]:
            with self.subTest(strength=strength):
                image = ROOT / "samples" / f"synthetic-label-{strength}mg.png"
                sample = self.client.get("/" + image.name)
                sample.raise_for_status()
                self.assertEqual(sample.content, image.read_bytes())
                response = self.client.post("/api/read-label", content=sample.content)
                response.raise_for_status()
                text = response.json()["text"].lower()
                self.assertIn("paracetamol", text)
                self.assertRegex(text, rf"\b{strength}\s*mg\b")
                self.assertNotRegex(text, rf"\b{other}\s*mg\b")

    def test_private_files_stay_outside_static_site(self):
        for path in ("/.env", "/pilot.sqlite3", "/data/medicine-index.db.gz", "/tests/verify.py"):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 404)
