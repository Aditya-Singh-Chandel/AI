"""Check partner quotes against exhaustive allocations at freshly generated prices."""
import itertools
import math
import os
import random
import secrets
import unittest

from fastapi.testclient import TestClient

from partners import invite
from tests.support import app


class GeneratedBasketTests(unittest.TestCase):
    def test_quotes_for_unseen_prices_and_pack_sizes(self):
        seed = int(os.environ["BASKET_TEST_SEED"]) if "BASKET_TEST_SEED" in os.environ else secrets.randbits(32)
        rng = random.Random(seed)
        stock = []
        with TestClient(app.app) as client:
            for shop in range(3):
                headers = {"X-Partner": invite(app.connect)}
                profile = dict(name=f"Generated shop {shop}", address="Example street", pin="226020",
                               phone="+919000000000", latitude=26.8, longitude=81.1, opted_in=True)
                client.post("/partner-api/profile", headers=headers, json=profile).raise_for_status()
                csv = ["product_id,tablets_per_pack,packs_available,pack_price_inr"]
                inventory = []
                for product in range(3):
                    pack, count, price = rng.randint(5, 18), rng.randint(1, 5), rng.randint(107, 7200)
                    inventory.append((pack, count, price))
                    csv.append(f"{product},{pack},{count},{price // 100}.{price % 100:02d}")
                stock.append(inventory)
                client.post("/partner-api/inventory", headers=headers, json={
                    "revision": 0, "csv_text": "\n".join(csv)}).raise_for_status()
            for units in [(1, 1, 1), (99, 99, 99), *[tuple(rng.randint(1, 35) for _ in range(3)) for _ in range(20)]]:
                with self.subTest(seed=seed, units=units):
                    feasible = []
                    for allocation in itertools.product(range(3), repeat=3):
                        total = 0
                        for product, shop in enumerate(allocation):
                            pack, count, price = stock[shop][product]
                            needed = math.ceil(units[product] / pack)
                            if needed > count:
                                break
                            total += needed * price
                        else:
                            feasible.append((len(set(allocation)), total))
                    quote = client.post("/partner-api/trip", json={"pin": "226020", "items": [
                        {"product": product, "units": amount} for product, amount in enumerate(units)]}).json()
                    if not feasible:
                        self.assertIsNone(quote["fewest"])
                        self.assertIsNone(quote["cheapest"])
                    else:
                        for name, expected in [("fewest", min(feasible)),
                                               ("cheapest", min(feasible, key=lambda pair: pair[::-1]))]:
                            plan = quote[name]
                            self.assertEqual((len(plan["stops"]), plan["amount"]), expected)
