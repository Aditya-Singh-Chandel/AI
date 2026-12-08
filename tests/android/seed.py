"""Run only inside the verifier's temporary, unexposed API container."""

import json
import urllib.request
from app import connect
from partners import invite

def post(token, path, payload):
    request = urllib.request.Request("http://127.0.0.1:18742/partner-api/" + path,
                                     data=json.dumps(payload).encode("utf-8"),
                                     headers={"Content-Type": "application/json", "X-Partner": token})
    with urllib.request.urlopen(request, timeout=15) as response:
        return json.load(response)


for name, phone, longitude, rows in [
    ("QA Pharmacy East", "+919000000004", 80.941, "23,10,8,5.00\n145,10,0,6.00"),
    ("QA Pharmacy West", "+919000000005", 80.931, "145,10,4,6.00"),
]:
    token = invite(connect)
    post(token, "profile", {"name": name, "address": "Synthetic verifier counter, Lucknow",
                           "pin": "226001", "phone": phone, "latitude": 26.853, "longitude": longitude,
                           "opted_in": True})
    post(token, "inventory", {"revision": 0, "csv_text": "code,tablets_per_pack,packs_available,pack_price_inr\n" + rows})
