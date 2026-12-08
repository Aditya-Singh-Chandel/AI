"""Signed WhatsApp replies for participating pharmacies and an isolated rehearsal."""
import hashlib
import hmac
import os
import re

import httpx

def configured():
    return all(os.getenv(name) for name in (
        "WA_TEST_RECIPIENT","WA_NUMBER_ID","WA_ACCESS_TOKEN","WA_APP_SECRET",
        "WA_VERIFY_TOKEN","WA_TEMPLATE","WA_GRAPH_VERSION","WA_REHEARSAL_KEY"))

def valid_signature(body, signature):
    secret=os.getenv("WA_APP_SECRET")
    if not secret: return False
    digest=hmac.new(secret.encode(),body,hashlib.sha256).hexdigest()
    return hmac.compare_digest("sha256="+digest,signature)

def partner_configured():
    return all(os.getenv(name) for name in ("WA_NUMBER_ID","WA_ACCESS_TOKEN","WA_APP_SECRET",
               "WA_VERIFY_TOKEN","WA_TEMPLATE","WA_GRAPH_VERSION"))


def send_request(check, medicine, units, pack, price, recipient=None, prefix="dg"):
    return send_template(check,[medicine,str(units),f"INR {price/100:.2f} per {pack} tablets"],recipient,prefix)


def send_nearby(number,medicine,terms):
    quantity = f'{terms["units"]} '+("whole packs" if terms["whole_packs"] else "units")
    price = terms["offered_price"]
    offer = "price to be confirmed at the counter" if price is None else f"INR {price/100:.2f} per pack"
    if terms["pack"]:
        offer += f' ({terms["pack"]} units per pack)'
    return send_template(number,[medicine,quantity,offer],terms["phone"],"dp")


def send_template(check, values, recipient, prefix):
    version=os.environ["WA_GRAPH_VERSION"]
    if not re.fullmatch(r"v\d+\.\d+",version): raise ValueError("Invalid Graph API version")
    components=[{"type":"body","parameters":[{"type":"text","text":value} for value in values]}]
    for index,answer in enumerate(("yes","no")):
        components.append({"type":"button","sub_type":"quick_reply","index":str(index),
                           "parameters":[{"type":"payload","payload":f"{prefix}.{check}.{answer}"}]})
    payload={"messaging_product":"whatsapp","to":recipient or os.environ["WA_TEST_RECIPIENT"],"type":"template",
             "template":{"name":os.environ["WA_TEMPLATE"],"language":{"code":os.getenv("WA_TEMPLATE_LANG","en_US")},
                         "components":components}}
    response=httpx.post(f"https://graph.facebook.com/{version}/{os.environ['WA_NUMBER_ID']}/messages",
                        headers={"Authorization":"Bearer "+os.environ["WA_ACCESS_TOKEN"]},json=payload,timeout=8)
    response.raise_for_status()
