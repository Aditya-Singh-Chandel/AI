"""Citizen-facing medicine reference coverage, isolation, age boundaries and source integrity."""

from contextlib import closing
from hashlib import sha256
import unittest

from fastapi.testclient import TestClient

from tests.support import app


class MedicineKnowledgeTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app.app)
        self.addCleanup(self.client.close)

    def search(self, medicine, age="unknown", question=""):
        response = self.client.post("/citizen-api/knowledge/search",
                                    json={"medicine": medicine, "age_range": age, "question": question})
        response.raise_for_status()
        return response.json()

    def test_age_filter_precedes_ranking_and_carries_source_qualifiers(self):
        items = self.search("23", "2_to_3_months", "weight")["chunks"]
        self.assertEqual(len(items), 1)
        self.assertIn("4 kg", items[0]["text"]["en"])
        self.assertIn("37", items[0]["text"]["hi"])
        self.assertEqual(items[0]["source"]["url"], "https://www.nhs.uk/medicines/paracetamol-for-children/")
        for band in ("unknown", "under_2_months", "3_to_6_months", "65_plus"):
            with self.subTest(band=band):
                passages = self.search("paracetamol", band)["chunks"]
                self.assertFalse(any("37" in item["text"]["en"] for item in passages))

    def test_hindi_query_brand_code_and_composition_boundaries(self):
        response = self.search("in:1255", "2_to_3_months", "वजन")
        self.assertEqual(response["medicine"]["id"], "paracetamol")
        self.assertTrue(response["chunks"])
        # PMBI 1 includes aceclofenac, outside the reviewed two-component guides.
        for name in ("1", "chest infection", "azithromycin plus another ingredient"):
            with self.subTest(name=name):
                response = self.search(name)
                self.assertEqual(response["status"], "uncovered")
                self.assertEqual(response["chunks"] + response["differences"], [])

    def test_documented_differences_keep_distinct_ingredients_and_release_types(self):
        combination = self.search("39", question="combination")
        self.assertEqual(combination["medicine"]["id"], "co-amoxiclav")
        self.assertTrue(any("clavulanic acid" in item["text"]["en"] for item in combination["differences"]))
        slow = self.search("pack:145", "18_to_65_years", "रिलीज़")
        self.assertTrue(any("extended-release" in item["text"]["en"] for item in slow["differences"]))
        other = self.search("cetirizine", question="molecule")
        self.assertTrue(any(item["source"]["url"].startswith("https://dailymed.nlm.nih.gov/")
                            for item in other["differences"]))

    def test_model_and_offline_source_snapshot_have_matching_versions(self):
        public = self.client.get("/medicine-knowledge.json")
        self.assertEqual(public.status_code, 200)
        model = self.client.get("/knowledge-embeddings.json").json()
        self.assertEqual(model["corpus_sha256"], sha256(public.content.replace(b"\r\n", b"\n")).hexdigest())
        directory = self.client.get("/citizen-api/knowledge").json()
        self.assertIn("antibiotics", {entry["id"] for entry in directory["categories"]})
        for medicine in public.json()["medicines"]:
            for item in medicine["chunks"] + medicine["differences"]:
                self.assertTrue(item["text"]["hi"] and item["text"]["en"])
                self.assertTrue(directory["sources"][item["source_id"]]["url"].startswith("https://"))

    def test_invalid_or_unsupported_questions_create_no_patient_record(self):
        with closing(app.connect()) as observer:
            before = observer.execute("PRAGMA data_version").fetchone()[0]
            for fields in [{"medicine": "metformin", "age_range": "adult-ish"},
                           {"medicine": "", "question": "pain"},
                           {"medicine": "metformin", "question": "x" * 241}]:
                self.assertEqual(self.client.post("/citizen-api/knowledge/search", json=fields).status_code, 422)
            answer = self.search("metformin", "65_plus", "metformin used for scurvy")
            self.assertEqual(answer["status"], "no_evidence")
            self.assertEqual(answer["chunks"] + answer["differences"], [])
            self.assertEqual(observer.execute("PRAGMA data_version").fetchone()[0], before)

    def test_local_embedding_ranking_crosses_wording_and_script(self):
        from medicine_knowledge import rank_texts
        relevant, unrelated = rank_texts("बीपी", ["hypertension", "penicillin"])
        self.assertGreater(relevant, unrelated)
        hits = rank_texts("RareInventoryWord", ["RareInventoryWord", "UnknownClinicWord"])
        self.assertEqual(hits, [1.0, 0.0])


if __name__ == "__main__":
    unittest.main()
