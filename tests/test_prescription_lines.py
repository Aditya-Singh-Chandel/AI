"""A prescription page must yield individual medicine candidates before catalogue lookup."""
import io
import json
import os
from pathlib import Path
import unittest
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient
import httpx
from PIL import Image, ImageDraw, ImageFont

from tests.support import app


PAGE = [
    "FICTITIOUS CLINIC",
    "Patient: Example Person    Age: 34",
    "Mobile: 9870000000",
    "Diagnosis: seasonal symptoms",
    "Rx:",
    "1. Paracetamol 500 mg tablets Qty 12",
    "2. Cetirizine 10 mg tablets BD",
    "Follow up after 5 days",
    "Dr. Example, Signature",
]
EXPECTED = ["Paracetamol 500 mg tablets Qty 12", "Cetirizine 10 mg tablets"]


def printed_page():
    image = Image.new("RGB", (1100, len(PAGE)*65+30), "white")
    draw = ImageDraw.Draw(image)
    font = ImageFont.load_default(size=38)
    for i, row in enumerate(PAGE):
        draw.text((24, i*65+10), row, fill="black", font=font)
    blob = io.BytesIO()
    image.save(blob, "PNG")
    return blob.getvalue()


class PrescriptionReadingTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app.app)
        self.addCleanup(self.client.close)

    def assert_page(self, response, confidence):
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {
            "text": "\n".join(EXPECTED),
            "lines": [
                {"text": EXPECTED[0], "confidence": confidence},
                {"text": EXPECTED[1], "confidence": confidence, "schedule": ["BD"]},
            ],
        })

    def test_paste_filters_full_document(self):
        result = self.client.post("/api/prescription-lines", content="\n".join(PAGE))
        self.assert_page(result, "unrated")

    def test_native_ocr_filters_full_document(self):
        result = self.client.post("/api/read-label?enhance=true", content=printed_page())
        self.assert_page(result, "unrated")

    def test_provider_overtranscription_cannot_bypass_filter(self):
        entries = [{"text": row, "confidence": "high"} for row in PAGE]
        provider = httpx.Response(200, request=httpx.Request("POST", "https://example.invalid/"),
                                  json={"candidates": [{"content": {"parts": [{"text": json.dumps(entries)}]}}]})
        with patch.dict(os.environ, GEMINI_API_KEY="synthetic"), patch.object(
                app.httpx.AsyncClient, "post", AsyncMock(return_value=provider)):
            result = self.client.post("/api/read-label?cloud=true", content=printed_page())
        self.assert_page(result, "high")

    def test_clinical_notes_and_identifiers_are_never_returned_as_candidates(self):
        notes = "Patient: Example\nBlood glucose 115 mg/dL\nFollow up in 5 days\nTake one tablet daily\nएक गोली सुबह"
        result = self.client.post("/api/prescription-lines", content=notes)
        self.assertEqual(result.status_code, 422)
        self.assertNotIn("Example", result.text)
        self.assertNotIn("text", result.json())
        # No patient document or identifier is retained in the application's SQLite records.
        sentinel = "syntheticRxIdentifier89232"
        self.client.post("/api/prescription-lines", content="UHID: "+sentinel+"\nMetformin SR")
        for path in Path(app.DB).parent.glob(Path(app.DB).name+"*"):
            self.assertNotIn(sentinel.encode(), path.read_bytes())

    def test_catalogue_word_in_heading_or_identifier_field_is_removed(self):
        for header in ["Synthetic Clinic\nRx:", "Patient Name:\nAspirin", "Aspirin\nExample Clinic\nRx:"]:
            with self.subTest(header=header):
                result = self.client.post("/api/prescription-lines", content=header+"\nMetformin SR")
                self.assertEqual(result.status_code, 200)
                self.assertEqual(result.json()["text"], "Metformin SR")

    def test_script_release_combinations_and_explicit_quantity(self):
        rows = ["रोगी का नाम: उदाहरण", "१. गोली पैरासिटामोल ५०० मिलीग्राम BD",
                "२. मेटफॉर्मिन ५०० मिग्रा (SR) भोजन के बाद", "3. Xalatan .005% HS",
                "4. Amoxicillin 500 mg + Clavulanic Acid 125 mg tablets",
                "5. Paracetamol 500 mg Qty 1 tablet daily"]
        result = self.client.post("/api/prescription-lines", content="\n".join(rows))
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(result.json()["text"].splitlines(), [
            "गोली पैरासिटामोल ५०० मिलीग्राम", "मेटफॉर्मिन ५०० मिग्रा (SR)", "Xalatan .005%",
            "Amoxicillin 500 mg + Clavulanic Acid 125 mg tablets", "Paracetamol 500 mg"])
        self.assertEqual(result.json()["lines"][2]["schedule"], ["HS"])

    def test_paste_size_and_encoding(self):
        for value, status in [(b"\xff", 422), ("x"*8001, 413), ("ग"*11000, 413)]:
            with self.subTest(status=status):
                self.assertEqual(self.client.post("/api/prescription-lines", content=value).status_code, status)
