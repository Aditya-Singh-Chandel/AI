"""Verify the installer delivered through the public FastAPI routes and its offline data."""
import io
import json
import unittest
import zipfile

from fastapi.testclient import TestClient
from tests.support import app


class MobileDistribution(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app.app)
        self.addCleanup(self.client.close)

    def test_download_contains_native_program_and_current_reference_data(self):
        response = self.client.get("/downloads/DawaGhar.apk")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["content-type"], "application/vnd.android.package-archive")
        self.assertEqual(self.client.head("/downloads/DawaGhar.apk").headers["content-length"], str(len(response.content)))
        with zipfile.ZipFile(io.BytesIO(response.content)) as apk:
            self.assertIsNone(apk.testzip())
            self.assertTrue(apk.read("classes.dex").startswith(b"dex\n"))
            self.assertTrue(apk.read("AndroidManifest.xml"))
            abis = {entry.split("/")[1] for entry in apk.namelist()
                    if entry.startswith("lib/") and entry.endswith(".so")}
            self.assertEqual(abis, {"armeabi-v7a", "arm64-v8a", "x86", "x86_64"})
            for language in ("eng", "hin"):
                self.assertGreater(apk.getinfo(f"assets/tessdata/{language}.traineddata").file_size, 1_000_000)
            self.assertIn("Tesseract", apk.read("assets/notices/OCR.txt").decode())
            self.assertFalse(any(path.endswith((".jks", ".sqlite3", ".env")) for path in apk.namelist()))
            embedded = {name: json.loads(apk.read("assets/" + name + ".json"))
                        for name in ("medicine-knowledge", "knowledge-embeddings", "up-pins", "up-centres", "pack-prices")}
        for name in ("medicine-knowledge", "knowledge-embeddings"):
            self.assertEqual(embedded[name], self.client.get("/" + name + ".json").json())
        for name in ("up-pins", "up-centres"):
            self.assertEqual(embedded[name], self.client.get("/directory-data/" + name).json())
        listed = self.client.get("/citizen-api/packs").json()["products"]
        self.assertEqual({row["code"] for row in embedded["pack-prices"]}, {row["code"] for row in listed})

    def test_guide_and_cabinet_direct_entry_and_unknown_route(self):
        for url in ("/guide", "/records"):
            page = self.client.get(url)
            self.assertEqual(page.status_code, 200)
            self.assertIn("finder.js", page.text)
        self.assertEqual(self.client.get("/unknown-cabinet-page").status_code, 404)


if __name__ == "__main__":
    unittest.main()
