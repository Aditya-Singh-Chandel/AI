"""Verify the public index on a disposable PostgreSQL instance. No project secrets are read."""
import argparse
import os
import secrets
import subprocess
import sys
import tempfile
import time
from uuid import uuid4

import httpx
import psycopg

from verify import ROOT, server


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--spatial",action="store_true",help="Exercise PostGIS instead of pgvector")
    spatial = parser.parse_args().spatial
    name = "dawaghar-public-"+uuid4().hex[:12]
    password = secrets.token_hex(18)
    image = "postgis/postgis:16-3.5" if spatial else "pgvector/pgvector:pg16"
    env = {k:v for k,v in os.environ.items() if not k.startswith(("DAWAGHAR_","WA_","GEMINI_","AWS_","PG"))}
    env.update(POSTGRES_PASSWORD=password, PYTHON_DOTENV_DISABLED="1", DAWAGHAR_HOST="127.0.0.1", PORT="0")
    subprocess.run(["docker","run","--rm","-d","--name",name,"-e","POSTGRES_PASSWORD","-p",
                    "127.0.0.1::5432",image],env=env,check=True,stdout=subprocess.DEVNULL)
    try:
        port = subprocess.check_output(["docker","port",name,"5432/tcp"],text=True).strip().rsplit(":",1)[1]
        url = f"postgresql://postgres:{password}@127.0.0.1:{port}/postgres"
        env["DAWAGHAR_DATABASE_URL"] = url
        for attempt in range(80):
            try:
                with psycopg.connect(url,connect_timeout=2) as db:
                    if spatial:
                        db.execute("CREATE EXTENSION IF NOT EXISTS postgis")
                break
            except psycopg.OperationalError:
                if attempt==79:
                    raise
                time.sleep(.5)
        options = [sys.executable,"public_catalogue.py","--enable-trigram"]
        if not spatial:
            options.append("--enable-pgvector")
        first = subprocess.check_output(options,cwd=ROOT,env=env)
        assert subprocess.check_output(options,cwd=ROOT,env=env)==first
        with psycopg.connect(url) as db:
            counts = dict(db.execute("SELECT kind,count(*) FROM dawaghar_public.products GROUP BY kind"))
            assert counts["pack"]==2453 and counts["brand"]==253973
            assert db.execute("SELECT count(*) FROM dawaghar_public.essential").fetchone()[0]==767
            assert db.execute("SELECT count(*) FROM dawaghar_public.guides WHERE cardinality(embedding)>1").fetchone()[0]==8
            if not spatial:
                assert dict(db.execute("""SELECT corpus,count(*) FROM dawaghar_public.passage_vectors
                    WHERE dawaghar_public.vector_dims(embedding)=12 GROUP BY corpus""")) == {"medicine":34,"scheme":8}
                assert db.execute("""SELECT 1 FROM dawaghar_public.passage_vectors WHERE corpus='medicine'
                    AND subject='paracetamol' AND max_months_exclusive IS NOT NULL""").fetchone()
        with tempfile.TemporaryDirectory() as tmp, server(tmp,env) as base, httpx.Client(base_url=base,timeout=30) as client:
            args={"query":"Vaya Vandana","care":"hospital","age":"70plus"}
            scheme=client.get("/citizen-api/scheme-question",params=args)
            scheme.raise_for_status()
            assert scheme.json()["guides"][0]["id"]=="vaya"
            younger = client.get("/citizen-api/scheme-question",params={**args,"age":"under70"})
            younger.raise_for_status()
            assert "vaya" not in {g["id"] for g in younger.json()["guides"]}
            def lookup(question, age):
                response = client.post("/citizen-api/knowledge/search",
                    json={"medicine":"paracetamol", "question":question, "age_range":age})
                response.raise_for_status()
                return response.json()
            general = lookup("pain", "unknown")
            assert any(item["id"]=="uses" and item["source"]["url"].startswith("https://") for item in general["chunks"])
            assert all(item["id"]!="infant" for item in general["chunks"])
            assert lookup("zxqv mystery glyph", "under_2_months")["status"]=="no_evidence"
            matches=client.get("/citizen-api/alternatives?key=23&pin=226001")
            matches.raise_for_status()
            assert matches.json()["brands"] and all(not b["retired"] for b in matches.json()["brands"])
            token=subprocess.check_output([sys.executable,"invite_partner.py"],cwd=ROOT,env=env,text=True).strip().split("#")[-1]
            headers={"X-Partner":token}
            data=dict(name="Synthetic reference desk",address="Synthetic area",phone="+919000000000",latitude=26.85,
                      longitude=80.93,pin="226001",opted_in=True,district="Lucknow",tehsil="Sadar")
            client.post("/partner-api/profile",headers=headers,json=data).raise_for_status()
            req=dict(key="23",units=1,latitude=26.85,longitude=80.93,pin="226002")
            result=client.post("/citizen-api/check-nearby",json=req)
            result.raise_for_status()
            assert len(result.json()["tickets"])==1
            inbox=client.get("/partner-api/inbox",headers=headers).json()
            client.post("/partner-api/inbox/"+str(inbox[0]["id"]),headers=headers,json={"available":False}).raise_for_status()
            statewide=client.get("/api/v1/govt/coverage")
            statewide.raise_for_status()
            assert next(d for d in statewide.json()["districts"] if d["district"]=="Lucknow")["sold_out"]==1
        print(image,"passed catalogue import and re-import, active brand peers, scheme retrieval, nearby enquiries and coverage.")
    finally:
        subprocess.run(["docker","stop",name],stdout=subprocess.DEVNULL,check=True)


if __name__=="__main__":
    main()
