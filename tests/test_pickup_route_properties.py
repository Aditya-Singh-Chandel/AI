"""Independently enumerate return trips for public, fictional baskets."""
import itertools
import math
import random
import unittest
from functools import lru_cache

from fastapi.testclient import TestClient

from tests.support import app


def road_estimate(a, b):
    # Spherical law of cosines. The published fallback multiplier is 1.3.
    a_lat, a_lon, b_lat, b_lon = map(math.radians, (*a, *b))
    cosine = math.sin(a_lat)*math.sin(b_lat) + math.cos(a_lat)*math.cos(b_lat)*math.cos(a_lon-b_lon)
    return round(6371000 * math.acos(max(-1, min(1, cosine))) * 1.3)


def lowest_return_cost(shops, origin, items, rate):
    choices = []
    for i, item in enumerate(items):
        offers = []
        for s, shop in enumerate(shops):
            line = shop["lines"][i]
            count = item["units"] if item["whole_packs"] else math.ceil(item["units"] / line["pack"])
            if count <= line["reported_packs"]:
                offers.append((s, count * line["price"]))
        if not offers:
            return None
        choices.append(offers)
    points = [s["point"] for s in shops] + [origin]
    @lru_cache(maxsize=None)
    def shortest(stops):
        return min(sum(road_estimate(points[a], points[b]) for a, b in zip((-1, *path), (*path, -1)))
                   for path in itertools.permutations(stops))
    costs = []
    for purchase in itertools.product(*choices):
        stops = tuple(sorted({shop for shop, _ in purchase}))
        distance = shortest(stops)
        travel = (rate * distance + 500) // 1000
        costs.append(sum(price for _, price in purchase) + travel)
    return min(costs)


class PickupRouteProperties(unittest.TestCase):
    def test_fares_and_allocations_match_exhaustive_purchase_and_visit_orders(self):
        randomizer = random.Random(550302)
        client = self.enterContext(TestClient(app.app))
        packs = ["23", "240", "511", "145", "264"]
        for pin, rate in itertools.product(("226001", "221001", "211001"), (0, 1, 375, 100000)):
            items = [{"key": key, "units": randomizer.randint(1, 16), "whole_packs": randomizer.choice((True, False))}
                     for key in randomizer.sample(packs, 4)]
            with self.subTest(pin=pin, rate=rate, items=items):
                response = client.post("/citizen-api/sample-basket",
                                       json={"pin": pin, "items": items, "fare_per_km": rate})
                response.raise_for_status()
                data = response.json()
                shops, trips = data["stores"], data["trips"]
                self.assertTrue(trips["exhaustive"])
                self.assertEqual(trips["covered"], list(range(4)))
                best = trips["options"][0]
                expected = lowest_return_cost(shops, data["origin"], items, rate)
                self.assertIsNotNone(expected)
                self.assertEqual(best["total"], expected)
                for option in trips["options"]:
                    self.assertEqual(set(option["allocation"]), set(option["stops"]))
                    self.assertEqual(len(option["legs_m"]), len(option["stops"]) + 1)
                    self.assertEqual(sum(option["legs_m"]), option["distance_m"])
                    self.assertEqual(sum(shops[s]["lines"][i]["amount"] for i, s in enumerate(option["allocation"])),
                                     option["medicines"])
                    self.assertEqual(option["total"], option["travel"] + option["medicines"])

    def test_all_unavailable_fictional_units_cannot_turn_into_a_priced_pickup(self):
        client = self.enterContext(TestClient(app.app))
        r = client.post("/citizen-api/sample-basket",
                        json={"pin": "226001", "items": [{"key": "23", "units": 99999, "whole_packs": True}]})
        r.raise_for_status()
        data = r.json()
        self.assertEqual(data["trips"]["covered"], [])
        self.assertEqual(data["trips"]["options"], [])
        self.assertEqual(data["frontier"], [])
        self.assertTrue(all(s["lines"][0]["status"] == "insufficient" for s in data["stores"]))

