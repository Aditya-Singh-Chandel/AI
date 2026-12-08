"""Run the shipping routing service on a disposable, asymmetric three-street map."""
import json
import os
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from uuid import uuid4

import httpx

ROOT = Path(__file__).resolve().parents[1]


def verify():
    with tempfile.TemporaryDirectory() as temp:
        project = Path(temp)
        graph = project / ".local/routing-up"
        graph.mkdir(parents=True)
        for name in ("compose.yaml", "compose.routing.yaml"):
            shutil.copyfile(ROOT / name, project / name)
        shutil.copyfile(ROOT / ".env.example", project / ".env")
        points = [(1,26.85,80.93),(2,26.85,80.94),(3,26.86,80.94)]
        nodes = "".join(f'<node id="{i}" lat="{lat}" lon="{lon}"/>' for i,lat,lon in points)
        way = '<way id="10"><nd ref="1"/><nd ref="2"/><nd ref="3"/><nd ref="1"/><tag k="highway" v="residential"/><tag k="oneway" v="yes"/></way>'
        (graph/"roads.osm").write_text(f'<osm version="0.6" generator="DawaGhar verification">{nodes}{way}</osm>',encoding="utf8")
        env = {k:v for k,v in os.environ.items() if not k.startswith(("DAWAGHAR_","COMPOSE_"))}
        env["DAWAGHAR_ROUTING_PORT"] = "0"
        command = ["docker","compose","-p","dg-route-"+uuid4().hex[:10],"-f","compose.yaml","-f","compose.routing.yaml"]
        def compose(*args):
            return subprocess.check_output([*command,*args],cwd=project,env=env,text=True)
        service = json.loads(compose("config","--format","json"))["services"]["routing"]
        for step in (["osrm-extract","--threads","1","-p","/opt/car.lua","/data/roads.osm"],
                     ["osrm-contract","--threads","1","/data/roads.osrm"]):
            subprocess.run(["docker","run","--rm","--volume",f"{graph}:/data",service["image"],*step],check=True,
                           stdout=subprocess.DEVNULL, timeout=180)
        try:
            compose("up","-d","routing")
            endpoint = "http://"+compose("port","routing","5000").strip()
            coords = "80.93000,26.85000;80.94000,26.85000"
            with httpx.Client(base_url=endpoint,trust_env=False,timeout=2) as client:
                for _ in range(45):
                    try:
                        result = client.get("/table/v1/driving/"+coords,params={"annotations":"distance"})
                        result.raise_for_status()
                        break
                    except httpx.HTTPError:
                        time.sleep(.5)
                else:
                    raise AssertionError("Routing service did not come up with the fixture graph")
            answer = result.json()
            assert answer["code"]=="Ok" and len(answer["sources"])==2
            matrix = answer["distances"]
            assert 800 < matrix[0][1] < 1200 and matrix[1][0] > matrix[0][1]*2
            logs = compose("logs","--no-color","routing")
            assert "/table/v1" not in logs and "80.93000" not in logs
            print("Verified outbound and longer return on a one-way network. Successful requests left no coordinates in routing logs.")
        finally:
            compose("down")


if __name__ == "__main__":
    verify()
