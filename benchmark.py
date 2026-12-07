"""Exercise the HTTP quote endpoint against independently priced demo baskets."""
import json
import math
import os
import statistics
import tempfile
import time
from pathlib import Path


def run():
    with tempfile.TemporaryDirectory() as temporary:
        os.environ["DAWAGHAR_DB"] = str(Path(temporary) / "bench.sqlite3")
        from app import app
        from fastapi.testclient import TestClient
        checks, durations, failures = 0, [], []
        with TestClient(app) as client:
            for reply in ("pending","confirmed","sold out"):
                room=client.post("/api/rooms").json()
                url="/api/"+room["room"]
                if reply!="pending":
                    client.post(url+"/checks",json={"shop":0,"product":1,"units":10}).raise_for_status()
                    headers={"X-Operator":room["operator"]}
                    check=client.get(url+"/desk",headers=headers).json()[0]["id"]
                    client.post(f"{url}/reply/{check}",headers=headers,json={"available":reply=="confirmed"}).raise_for_status()
                for units_a in (1,10,11,15,20,21,80,81):
                    for units_b in (1,10,11,20,80,81):
                        a,b=math.ceil(units_a/10),math.ceil(units_b/10)
                        # One-stop totals by store, fixture values in integer paise.
                        one=min(3200*a+1200*b,3600*a+2600*b)
                        if reply=="confirmed" and b==1: one=min(one,1800*a+2000*b)
                        low=1800*a+1200*b
                        expected=(one,low) if max(a,b)<=8 else (None,None)
                        start=time.perf_counter()
                        r=client.post(url+"/quote",json={"lines":[{"product":0,"units":units_a},{"product":1,"units":units_b}]})
                        r.raise_for_status()
                        durations.append(1000*(time.perf_counter()-start))
                        actual=tuple((r.json()[key] or {}).get("total") for key in ("fewest","cheapest"))
                        checks+=1
                        if actual!=expected: failures.append([reply,units_a,units_b,actual,expected])
        return {"scope":"Synthetic two-item baskets; in-process HTTP, no network or human participants",
                "cases":checks,"passed":checks-len(failures),"failures":failures,
                "median_ms":round(statistics.median(durations),2),"p95_ms":round(sorted(durations)[math.ceil(.95*checks)-1],2)}


if __name__=="__main__":
    result=run()
    print(json.dumps(result,indent=2))
    raise SystemExit(bool(result["failures"]))
