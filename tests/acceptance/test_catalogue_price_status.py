"""Compare every public pack with the frozen source, including prices still under process."""
import json
import os
import unittest
from pathlib import Path

import httpx


class CataloguePriceStatus(unittest.TestCase):
    def test_every_pack_preserves_its_identity_and_price_status(self):
        root = Path(__file__).resolve().parents[2]
        source = json.loads((root / "data/pack-prices.json").read_bytes())
        with httpx.Client(base_url=os.environ["DAWAGHAR_URL"], trust_env=False) as client:
            response = client.get("/citizen-api/packs")
            response.raise_for_status()
        packs = response.json()["products"]
        self.assertEqual(len(source), len(packs))
        actual = {p["code"]: (p["name"], p["pack"], p["mrp"]) for p in packs}
        expected = {p["code"]: (p["name"], p["pack"], p["mrp"] if p["mrp"] > 0 else None) for p in source}
        self.assertEqual(len(actual), len(source))
        self.assertEqual(actual, expected)
        self.assertIsNone(actual["701"][2])
        self.assertEqual(actual["23"][2], 656)

