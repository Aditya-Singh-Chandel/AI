"""Verify the written prescription and the reference query as separate public contracts."""
import unittest

from fastapi.testclient import TestClient

from tests.support import app


class PrescriptionNotationTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app.app)
        self.addCleanup(self.client.close)

    def test_concentration_and_dispensed_volume_survive_review(self):
        for written in ("125 mg/5 ml", "125 mg per 5 ml", "125 mg per 0.5 ml"):
            with self.subTest(written=written):
                label = f"Amoxicillin {written} oral suspension"
                result = self.client.post("/api/prescription-lines", content=label + " Qty 30 ml")
                result.raise_for_status()
                self.assertEqual(result.json()["lines"], [{"text": label + " Qty 30 ml", "confidence": "unrated"}])
        label = "Amoxicillin 125 mg per 5 ml oral suspension"
        for quantity, expected in (("30mL", "30 mL"), ("३० मिलीलीटर", "३० मिलीलीटर"), ("3 drops", "3 drops")):
            response = self.client.post("/api/prescription-lines", content=f"{label} Qty {quantity}")
            response.raise_for_status()
            self.assertEqual(response.json()["text"], f"{label} Qty {expected}")

    def test_volume_per_dose_is_not_a_dispensing_count(self):
        label = "Amoxicillin 125 mg per 5 ml oral suspension"
        for directions in ("Qty 2 ml per dose", "Qty 2 ml/dose", "Qty 2mL at bedtime",
                           "Qty 1 drop each morning", "Qty 3 units daily", "Qty २ मिलीलीटर प्रति खुराक"):
            with self.subTest(directions=directions):
                result = self.client.post("/api/prescription-lines", content=label + " " + directions)
                result.raise_for_status()
                self.assertEqual(result.json()["text"], label)

    def test_combination_keeps_both_components_and_separate_strengths(self):
        for connector in ("+", "and", "और"):
            with self.subTest(connector=connector):
                label = f"Amoxicillin 125 mg {connector} clavulanic acid 31.25 mg tablets"
                result = self.client.post("/api/prescription-lines", content=label + " BD")
                result.raise_for_status()
                self.assertEqual(result.json()["lines"], [
                    {"text": label, "confidence": "unrated", "schedule": ["BD"]}])
        incomplete = "Amoxicillin 125 mg and clavulanic acid"
        self.assertEqual(self.client.post("/api/prescription-lines", content=incomplete).json()["text"], incomplete)

    def test_decimal_comma_reaches_the_same_references_without_changing_the_draft(self):
        def references(query):
            response = self.client.get("/citizen-api/references", params={"q": query})
            response.raise_for_status()
            return [row["reference"] for row in response.json()["matches"]]

        half = references("Clonazepam 0.5 mg")
        five = references("Clonazepam 5 mg")
        self.assertTrue(half and five)
        self.assertTrue(set(half).isdisjoint(five))
        for label in ("Clonazepam 0,5 mg", "Clonazepam ०,५ मिलीग्राम"):
            with self.subTest(label=label):
                self.assertEqual(self.client.post("/api/prescription-lines", content=label).json()["text"], label)
                self.assertEqual(references(label), half)

