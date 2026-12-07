"""Exercise the shared partner trip API at growing synthetic shop counts."""
import json
import os
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory
from time import perf_counter, time
from contextlib import closing

def run():
    with TemporaryDirectory() as tmp:
        os.environ["DAWAGHAR_DB"]=str(Path(tmp)/"scale.sqlite3")
        from app import app,connect
        from fastapi.testclient import TestClient
        previous=0
        measurements=[]
        with TestClient(app) as client:
            for count in (5,25,100):
                with closing(connect()) as db,db:
                    for shop in range(previous,count):
                        db.execute("INSERT INTO partners(id,secret,name,pin,active) VALUES(?,?,?,?,1)",
                                   (shop+1,f"fixture-{shop}",f"Demo {shop+1}","226010"))
                        for product in range(6):
                            # Whole packs cost different amounts at each shop.
                            price=500+((shop*73+product*191)%1600)
                            db.execute("INSERT INTO partner_stock VALUES(?,?,?,?,?,?)",
                                       (shop+1,product,10,10,price,time()))
                previous=count
                durations=[]
                cases=0
                for packs in (1,2,3,4,5):
                    items=[{"product":i,"units":packs*10-1} for i in range(6)]
                    start=perf_counter()
                    response=client.post("/partner-api/trip",json={"pin":"226010","items":items})
                    response.raise_for_status()
                    result=response.json()
                    durations.append((perf_counter()-start)*1000)
                    prices=[[500+((shop*73+p*191)%1600) for p in range(6)] for shop in range(count)]
                    assert result["fewest"]["amount"]==packs*min(map(sum,prices))
                    assert len(result["fewest"]["stops"])==1
                    assert result["cheapest"]["amount"]==packs*sum(map(min,zip(*prices)))
                    cases+=1
                measurements.append({"simulated_shops":count,"lines":6,"correct_cases":cases,
                                     "median_ms":round(median(durations),1),"max_ms":round(max(durations),1)})
        return measurements

if __name__=="__main__":
    print(json.dumps(run(),indent=2))
