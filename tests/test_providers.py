"""Provider-boundary tests. HTTP doubles are confined to the external services."""
import json
import os
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
from fastapi.testclient import TestClient
from tests.support import app


class ProviderTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app.app)
        self.addCleanup(self.client.close)
        self.image = (Path(__file__).resolve().parents[1] / "samples/synthetic-label-650mg.png").read_bytes()

    def cloud_response(self, draft):
        response = httpx.Response(200, request=httpx.Request("POST", "https://example.invalid"),
                                  json={"candidates": [{"content": {"parts": [{"text": draft}]}}]})
        with patch.dict(os.environ, GEMINI_API_KEY="fixture"), patch.object(
                app.httpx.AsyncClient, "post", new=AsyncMock(return_value=response)):
            return self.client.post("/api/read-label?cloud=true", content=self.image)

    def test_confidence_stays_attached_to_original_line(self):
        entries = [{"text": "Paracetamol 650 mg", "confidence": "high"},
                   {"text": "Metformin SR", "confidence": "medium"},
                   {"text": "Xalatan 0.005%", "confidence": "low"},
                   {"text": "Unknown ? mg", "confidence": "high"}]
        result = self.cloud_response(json.dumps(entries))
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()["lines"], entries[:3] + [dict(entries[3], confidence="low")])
        self.assertEqual(result.json()["text"].splitlines(), [row["text"] for row in entries])

    def test_malformed_and_empty_provider_results(self):
        for draft, status in [('[]', 422), ('not JSON', 503), ('{}', 503),
                              ('[{"text":"A","confidence":"certain"}]', 503),
                              ('[{"confidence":"high"}]', 503)]:
            with self.subTest(draft=draft):
                result = self.cloud_response(draft)
                self.assertEqual(result.status_code, status)
                self.assertNotIn("lines", result.json())

    def test_unconfigured_cloud(self):
        with patch.dict(os.environ, GEMINI_API_KEY=""), patch.object(app.httpx.AsyncClient, "post") as outbound:
            self.assertFalse(self.client.get("/api/capabilities").json()["gemini_configured"])
            self.assertEqual(self.client.post("/api/read-label?cloud=true", content=self.image).status_code, 503)
            outbound.assert_not_called()

    def test_handset_adapter_and_delivery_failure(self):
        settings = dict(WA_NUMBER_ID="id", WA_TEST_RECIPIENT="fixture", WA_TEMPLATE="stock",
                        WA_TEMPLATE_LANG="en_US", WA_GRAPH_VERSION="v30.0", WA_REHEARSAL_KEY="test",
                        WA_ACCESS_TOKEN="fixture", WA_APP_SECRET="fixture", WA_VERIFY_TOKEN="verify")
        with patch.dict(os.environ, settings), patch("messaging.httpx.post") as outbound:
            verification = self.client.get("/api/v1/webhooks/wa", params={
                "hub.mode": "subscribe", "hub.verify_token": "verify", "hub.challenge": "42"})
            self.assertEqual(verification.text, "42")
            room = self.client.post("/api/rooms").json()
            url = "/api/" + room["room"] + "/checks"
            body = dict(shop=0, product=0, units=11)
            self.assertEqual(self.client.post(url, json=body, headers={"X-Rehearsal-Key":"wrong"}).status_code, 403)
            outbound.assert_not_called()
            headers = {"X-Rehearsal-Key":"test"}
            result = self.client.post(url, json=body, headers=headers)
            self.assertEqual(result.json()["channel"], "whatsapp")
            payload = outbound.call_args.kwargs["json"]
            self.assertEqual(payload["to"], "fixture")
            components = payload["template"]["components"]
            self.assertEqual(components[0]["parameters"][1]["text"], "11")
            self.assertTrue(components[1]["parameters"][0]["payload"].endswith(".yes"))
            self.assertTrue(components[2]["parameters"][0]["payload"].endswith(".no"))
            outbound.side_effect = httpx.ConnectError("fixture")
            fallback = self.client.post(url, json=dict(body, product=1), headers=headers).json()
            self.assertEqual(fallback, {"sent": True, "channel": "desk", "delivery_failed": True})
