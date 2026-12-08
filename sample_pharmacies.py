"""On-demand fictional stock for the public UP PIN directory. No contacts or database writes."""
import hashlib
import math

from fastapi import HTTPException

from presentations import pack_size
from references import PINS, distance


def sample_inventory(pin, origin, products, now):
    area = PINS.get(pin)
    if not area:
        raise HTTPException(422, "Sample pharmacies require a listed UP PIN")
    centre = area["point"]
    stores, stock = [], {}
    for i, (north, east) in enumerate(((0.45, 0.32), (-1.35, 0.8), (1.85, -1.6))):
        point = [round(centre[0] + north / 111, 6),
                 round(centre[1] + east / (111 * math.cos(math.radians(centre[0]))), 6)]
        shop_id = -(int(pin) * 10 + i + 1)
        stores.append({"id": shop_id, "name": f"Sample pharmacy {chr(65+i)}",
                       "sample": True, "phone": None, "address": f"{area['district']} · {pin}",
                       "point": point, "pin": pin, "km": round(distance(origin or centre, point), 2),
                       "discount": 0, "facility_kind": "Sample"})
        for key, product in products.items():
            seed = int.from_bytes(hashlib.sha256(f"{pin}/{key}".encode()).digest()[:4], "big")
            # One fictional counter supplies a broad range. The others vary by pack and PIN.
            cheaper = 1 + seed % 2
            packs = 25 + seed % 76 if i in (0, cheaper) else seed % 3
            mrp = product.get("mrp") or (500 + seed % 11000)
            price = max(1, mrp * (88 if i == 0 else 65 + seed % 15) // 100)
            stock[shop_id, key] = {"pack": pack_size(product), "price": price, "packs": packs,
                                    "observed": now - 300 * (i + 1)}
    return stores, stock
