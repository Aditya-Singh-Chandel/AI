import os
import unittest
from pathlib import Path

import httpx


class PrintedLabelFields(unittest.TestCase):
    def test_printed_name_strength_and_dosage_form(self):
        samples = Path(__file__).resolve().parents[2] / "samples"
        with httpx.Client(base_url=os.environ["DAWAGHAR_URL"], timeout=30, trust_env=False) as client:
            for strength in (500,650):
                with self.subTest(label=strength):
                    result = client.post("/api/read-label",content=(samples / f"synthetic-label-{strength}mg.png").read_bytes())
                    result.raise_for_status()
                    text = result.json()["text"].casefold()
                    self.assertRegex(text,r"\bparacetamol\b")
                    self.assertRegex(text,rf"\b{strength}\s*mg\b")
                    self.assertRegex(text,r"\btablets?\b")
