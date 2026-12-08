"""Independent readers should agree when they use the same public catalogue at once."""
import os
import unittest
from concurrent.futures import ThreadPoolExecutor

import httpx


class SimultaneousLookups(unittest.TestCase):
    def test_parallel_comparisons_and_prescription_lookups_match_sequential_answers(self):
        base = os.environ["DAWAGHAR_URL"]
        requests = [("GET", "/citizen-api/alternatives", {"key": key})
                    for key in ("in:58235", "in:58333", "in:72331", "23", "240", "511")]
        labels = ("Paracetamol 500 mg tablets", "Cetirizine 10 mg tablets", "Metformin 500 mg tablets")
        requests += [("POST", "/api/prescription-lines", label) for label in labels]
        with httpx.Client(base_url=base, timeout=40, trust_env=False) as client:
            def lookup(request):
                method, path, value = request
                if method == "POST":
                    response = client.post(path, content=value)
                    response.raise_for_status()
                    self.assertEqual(response.json()["text"], value)
                else:
                    response = client.get(path, params=value)
                    response.raise_for_status()
                    self.assertTrue(response.json()["composition"])
                return response.json()

            sequential = [lookup(request) for request in requests]
            with ThreadPoolExecutor(max_workers=5) as pool:
                self.assertEqual(list(pool.map(lookup, requests * 3)), sequential * 3)

