"""Exercise a disposable PostgreSQL migration and two application instances over HTTP."""
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
from uuid import uuid4

import httpx
from verify import ROOT, server


def main():
    name = "dawaghar-pg-check-" + uuid4().hex[:10]
    password = secrets.token_hex(18)
    docker_env = dict(os.environ, POSTGRES_PASSWORD=password)
    subprocess.run(["docker","run","--rm","-d","--name",name,"-e","POSTGRES_PASSWORD","-e",
                    "POSTGRES_DB=journey","-p","127.0.0.1::5432","postgres:16-alpine"],
                   check=True, env=docker_env, stdout=subprocess.DEVNULL)
    try:
        port = subprocess.check_output(["docker","port",name,"5432/tcp"],text=True).strip().rsplit(":",1)[1]
        url = f"postgresql://postgres:{password}@127.0.0.1:{port}/journey"
        with tempfile.TemporaryDirectory() as tmp:
            cwd = Path(tmp)
            env = {k:v for k,v in os.environ.items() if not k.startswith(("DAWAGHAR_","GEMINI_","WA_"))}
            env.update(PYTHON_DOTENV_DISABLED="1", DAWAGHAR_DATABASE_URL="",
                       DAWAGHAR_DB=str(cwd/"source.sqlite3"), DAWAGHAR_HOST="127.0.0.1", PORT="0")
            credentials={"username":"migration-user","password":secrets.token_hex(18)}
            rid=str(uuid4())
            with server(tmp,env) as site, httpx.Client(base_url=site) as citizen:
                citizen.post("/citizen-api/register",json=credentials).raise_for_status()
                cookie=citizen.cookies.get("dg_session")
                citizen.post("/citizen-api/medicines",json={"code":"23","name":"Known pack"}).raise_for_status()
                citizen.post("/citizen-api/records",json={"id":rid,"medicines":[{"code":"23","name":"Synthetic tablets"}]}).raise_for_status()
                citizen.put(f"/citizen-api/records/{rid}/image?consent=true&revision=1",
                            content=(ROOT/"samples/synthetic-label-500mg.png").read_bytes()).raise_for_status()
                original=citizen.get(f"/citizen-api/records/{rid}/image").content
                token=subprocess.check_output([sys.executable,"invite_partner.py"],cwd=ROOT,env=env,text=True).strip().split("#")[-1]
                partner={"X-Partner":token}
                citizen.post("/partner-api/profile",headers=partner,json={"name":"Synthetic counter","address":"Synthetic lane",
                    "pin":"226001","phone":"+919000000039","latitude":26.85,"longitude":80.95,"opted_in":True,"district":"Lucknow"}).raise_for_status()
                citizen.post("/partner-api/inventory",headers=partner,json={"revision":0,"csv_text":
                    "code,tablets_per_pack,packs_available,pack_price_inr\n23,10,6,5.00"}).raise_for_status()
            pg={**env,"DAWAGHAR_DATABASE_URL":url}
            cmd=[sys.executable,"migrate_storage.py","--from-sqlite",env["DAWAGHAR_DB"]]
            subprocess.run(cmd,cwd=ROOT,env=pg,check=True,capture_output=True)
            second=subprocess.run(cmd,cwd=ROOT,env=pg,capture_output=True,text=True)
            assert second.returncode and "already contains DawaGhar records" in second.stderr
            other=cwd/"other"
            other.mkdir()
            with server(tmp,pg) as a, server(other,pg) as b, httpx.Client(base_url=a) as client:
                client.cookies.set("dg_session",cookie,domain="127.0.0.1",path="/citizen-api")
                assert client.get("/citizen-api/me").json()["medicines"][0]["code"]=="23"
                assert client.get(f"/citizen-api/records/{rid}/image").content==original
                assert client.post("/citizen-api/login",json=credentials).is_success
                def edit(origin,n):
                    return httpx.patch(origin+f"/citizen-api/records/{rid}/refills/0",cookies={"dg_session":cookie},
                        json={"stock_units":n,"unit":"tablet","daily_use":2,"revision":2}).status_code
                with ThreadPoolExecutor(2) as pool:
                    jobs=[pool.submit(edit,a,10),pool.submit(edit,b,14)]
                    assert sorted(j.result() for j in jobs)==[200,409]
                rows=client.get("/citizen-api/records/refills").json()
                assert rows[0]["revision"]==3 and rows[0]["estimate"]["days_left"] in (5,7)
                assert client.post("/citizen-api/records/search",json={"query":"tablets"}).is_success
                assert httpx.get(b+"/citizen-api/records/refills").status_code==401
                def publish(origin,price):
                    return httpx.post(origin+"/partner-api/inventory",headers=partner,json={"revision":1,"csv_text":
                        f"code,tablets_per_pack,packs_available,pack_price_inr\n23,10,6,{price}"}).status_code
                with ThreadPoolExecutor(2) as pool:
                    jobs=[pool.submit(publish,a,"5.50"),pool.submit(publish,b,"6.00")]
                    assert sorted(j.result() for j in jobs)==[200,409]
                payload={"pin":"226001","items":[{"key":"23","units":12}]}
                result=client.post("/citizen-api/basket",json=payload).json()
                assert result["frontier"][0]["total"] in (1100,1200)
                check={"shop":result["stores"][0]["id"],"key":"23","units":12,"hold":True}
                ticket=client.post("/citizen-api/check",json=check)
                ticket.raise_for_status()
                assert client.post("/citizen-api/check",json=check).status_code==429
                inbox=client.get("/partner-api/inbox",headers=partner).json()
                client.post("/partner-api/inbox/"+str(inbox[0]["id"]),headers=partner,json={"available":True,"hold":True}).raise_for_status()
                assert client.get("/citizen-api/ticket",headers={"X-Ticket":ticket.json()["ticket"]}).json()["state"]=="held"
                lookup = {"pin":"226001","items":[{"key":"2060","units":1,"whole_packs":True}]}
                label = client.get("/citizen-api/alternatives",params={"key":"2060","pin":"226001"}).json()
                lower = next(r for r in label["related"] if r["product"]["code"]=="23")
                assert lower["kind"]=="different_strength" and lower["offer"]["price"] in (550,600)
                hold = {"shop":check["shop"],"key":"23","units":1,"whole_packs":True,"hold":True}
                receipt = client.post("/citizen-api/check", json=hold)
                receipt.raise_for_status()
                waiting = httpx.get(b+"/partner-api/inbox", headers=partner).json()
                request = next(row for row in waiting if row["state"]=="pending" and row["kind"]=="hold")
                httpx.post(b+"/partner-api/inbox/"+str(request["id"]), headers=partner, json={"available":False}).raise_for_status()
                assert client.get("/citizen-api/ticket",headers={"X-Ticket":receipt.json()["ticket"]}).json()["state"]=="sold_out"
                offer = client.post("/citizen-api/basket/refresh",json={"pin":"226001",
                                    "items":[{"key":"23","units":1,"whole_packs":True}]}).json()
                assert offer["stores"][0]["lines"][0]["status"]=="declined" and not offer["frontier"]
                assert client.get("/citizen-api/nearby",params={"pin":"226001","code":"23"}).json()[0]["price"] is None
                enquiry = client.post("/citizen-api/check",json={"shop":check["shop"],"key":"2060","units":1,"whole_packs":True})
                enquiry.raise_for_status()
                message = next(r for r in httpx.get(b+"/partner-api/inbox",headers=partner).json() if r["key"]=="2060")
                httpx.post(b+"/partner-api/inbox/"+str(message["id"]),headers=partner,json={"available":True}).raise_for_status()
                refreshed = client.post("/citizen-api/basket/refresh",json=lookup).json()
                assert refreshed["stores"][0]["lines"][0]["status"]=="reported" and refreshed["frontier"]==[]
                assert client.get("/api/v1/govt/shortages?district=Lucknow").json()["search_lines"]==1
                room=client.post("/api/rooms").json()["room"]
                assert client.post(f"/api/{room}/quote",json={"lines":[{"product":0,"units":1}]}).is_success
                assert client.get("/partner-api/nearby?product=0&units=1&pin=226001").is_success
                # The imported identity sequence must allocate an ID beyond the existing user.
                assert client.post("/citizen-api/register",json={**credentials,"username":"next-account"}).status_code==201
                assert client.get("/citizen-api/me").json()["username"]=="next-account"
                assert client.get("/citizen-api/records/refills").json()==[]
                email = "citizen+two-instances@example.org"
                login = {"username": email, "password": secrets.token_hex(18)}
                assert client.post("/citizen-api/register", json=login).status_code == 201
                with httpx.Client(base_url=b) as visitor:
                    mixed_case = {**login, "username": email.upper()}
                    assert visitor.post("/citizen-api/register", json=mixed_case).status_code == 409
                    response = visitor.post("/citizen-api/login", json=mixed_case)
                    assert response.status_code == 200 and response.json()["username"] == email
        print("PostgreSQL passed migration, nonempty target refusal, session and image continuity, concurrent changes, quotes, holds, telemetry and new IDs.")
    finally:
        subprocess.run(["docker","stop",name],check=True,stdout=subprocess.DEVNULL)


if __name__=="__main__":
    main()
