"""Check fixture provenance and handwriting scoring independently of OCR engine output."""
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import handwriting_check as evidence


class HandwritingEvidenceTests(unittest.TestCase):
    def test_first_download_is_verified_and_cached_for_offline_use(self):
        with tempfile.TemporaryDirectory() as temp:
            folder = Path(temp)
            fixture = folder / "published.pdf"
            fixture.write_bytes(b"synthetic edition for cache verification")
            digest = hashlib.sha256(fixture.read_bytes()).hexdigest()
            manifest = folder / "references.json"
            manifest.write_text(json.dumps({"sources":{"sample.pdf":fixture.as_uri()}}))
            with patch.object(evidence,"REFERENCE",manifest), patch.dict(evidence.SOURCES,{"sample.pdf":digest},clear=True):
                cache = folder / "papers"
                evidence.fetch_missing_papers(cache)
                self.assertEqual((cache / "sample.pdf").read_bytes(), fixture.read_bytes())
                fixture.write_bytes(b"different edition")
                with self.assertRaisesRegex(ValueError,"Unexpected edition"):
                    evidence.fetch_missing_papers(folder / "other-cache")
                self.assertEqual(list((folder / "other-cache").iterdir()),[])
                fixture.unlink()
                evidence.fetch_missing_papers(cache)
                (cache / "sample.pdf").write_bytes(b"damaged cache")
                with self.assertRaisesRegex(ValueError,"Unexpected edition"):
                    next(evidence.source_crops(cache))

    def test_name_strength_and_form_must_match_on_one_line(self):
        case = {"fields":{"name":["Example"],"strength":"0.25 mg","form":["tablet"]},
                "conflicting_strengths":["25 mg"]}
        self.assertTrue(evidence.score_draft("Example .25 mg Tablet",case)["all_reference_fields_on_one_line"])
        for text in ("Example 0.25 mcg tablet", "Example 25 mg tablet", "Example tablet\nOther 0.25 mg", ""):
            with self.subTest(text=text):
                self.assertFalse(evidence.score_draft(text,case)["all_reference_fields_on_one_line"])
