"""Serve the first real basket once a fresh process has reported healthy."""
import os
import tempfile
import unittest
from pathlib import Path

import httpx

from tests.verify import server


class DiscoveryReadiness(unittest.TestCase):
    def test_first_basket_with_a_default_http_client(self):
        with tempfile.TemporaryDirectory() as directory:
            env = {k: v for k, v in os.environ.items() if not k.startswith(("DAWAGHAR_", "GEMINI_", "WA_"))}
            env.update(PYTHON_DOTENV_DISABLED="1", DAWAGHAR_DB=str(Path(directory) / "first.sqlite3"),
                       DAWAGHAR_HOST="127.0.0.1", PORT="0")
            with server(directory, env) as base, httpx.Client(base_url=base, trust_env=False) as client:
                response = client.post("/citizen-api/basket/refresh", json={
                    "pin": "226001", "items": [{"key": "23", "units": 12}]
                })
                response.raise_for_status()
                estimate = response.json()["trips"]["generic_lines"][0]["catalogue"]
                self.assertEqual((estimate["code"], estimate["packs"], estimate["amount"]), ("23", 2, 1312))

