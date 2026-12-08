"""Run only inside the verifier's temporary, unexposed API container."""

import json
import urllib.request
from app import connect
from partners import invite

def request(path, payload=None, token=None):
    headers = {"Content-Type":"application/json"}
    if token:
        headers["X-Partner"] = token
    request = urllib.request.Request("http://127.0.0.1:18742/" + path,
                                     data=json.dumps(payload).encode("utf-8") if payload is not None else None,
                                     headers=headers)
    with urllib.request.urlopen(request, timeout=15) as response:
        return json.load(response)


for name, phone, longitude, rows in [
    ("QA Pharmacy East", "+919000000004", 80.941, "23,10,8,5.00\n145,10,0,6.00"),
    ("QA Pharmacy West", "+919000000005", 80.931, "145,10,4,6.00"),
]:
    token = invite(connect)
    request("partner-api/profile", {"name": name, "address": "Synthetic verifier counter, Lucknow",
                           "pin": "226001", "phone": phone, "latitude": 26.853, "longitude": longitude,
                           "opted_in": True}, token)
    request("partner-api/inventory", {"revision": 0, "csv_text": "code,tablets_per_pack,packs_available,pack_price_inr\n" + rows}, token)

reply_token = invite(connect)
request("partner-api/profile", {"name":"QA Pharmacy Replies", "address":"Synthetic reply counter",
        "pin":"226001", "phone":"+919000000006", "latitude":26.853, "longitude":80.938, "opted_in":True}, reply_token)
reply_shop = next(s for s in request("citizen-api/nearby?pin=226001") if s["name"]=="QA Pharmacy Replies")
for code, available in [("23",True),("145",False)]:
    request("citizen-api/check", {"shop":reply_shop["id"], "key":code, "units":1, "whole_packs":True})
    message = next(r for r in request("partner-api/inbox",token=reply_token) if r["key"]==code)
    request("partner-api/inbox/"+str(message["id"]), {"available":available}, reply_token)
