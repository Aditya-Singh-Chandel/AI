"""Run the filmed case on loopback with a disposable DawaGhar database."""

import asyncio
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]


def application(directory):
    os.environ.update({
        "PYTHON_DOTENV_DISABLED": "1", "DAWAGHAR_DB": str(directory / "case.sqlite3"),
        "DAWAGHAR_DATABASE_URL": "", "DAWAGHAR_REDIS_URL": "", "WA_ACCESS_TOKEN": "",
        "WA_APP_SECRET": secrets.token_hex(32), "WA_NUMBER_ID": "film-sender",
        "WA_TEST_RECIPIENT": "film-pharmacy", "DAWAGHAR_REVIEW_BUCKET": "",
        "GEMINI_API_KEY": "", "BHASHINI_INFERENCE_KEY": "",
    })
    sys.path.insert(0, str(ROOT))
    import httpx
    from fastapi import FastAPI, HTTPException, Request
    from fastapi.responses import FileResponse
    from fastapi.staticfiles import StaticFiles
    from pydantic import BaseModel, Field
    from app import app as core, transcribe

    api = FastAPI(lifespan=core.router.lifespan_context)

    class StockReply(BaseModel):
        room: str = Field(min_length=8, max_length=64)
        operator: str = Field(min_length=8, max_length=80)
        available: bool

    class Reading(BaseModel):
        text: str = Field(min_length=1, max_length=600)

    @api.get("/case")
    def case():
        return FileResponse(HERE / "DawaGhar-demo.html")

    @api.get("/case/sample")
    def sample():
        return FileResponse(HERE / "case-prescription.png")

    @api.post("/case/bill-read")
    async def bill_read(request: Request):
        return await transcribe(request, cloud=False, shelf=True)

    @api.post("/case/reply")
    async def send_reply(reply: StockReply):
        # The fixture uses only this process's disposable sender and signing secret.
        transport = httpx.ASGITransport(app=core)
        async with httpx.AsyncClient(transport=transport, base_url="http://localhost") as client:
            desk = await client.get(f"/api/{reply.room}/desk", headers={"X-Operator": reply.operator})
            if desk.status_code != 200:
                raise HTTPException(desk.status_code, "Open a fresh case")
            ticket = next((row for row in desk.json() if row["shop"] == 0 and row["product"] == 1), None)
            if not ticket:
                raise HTTPException(409, "Request stock first")
            answer = "yes" if reply.available else "no"
            value = {"metadata": {"phone_number_id": "film-sender"}, "messages": [{
                "from": "film-pharmacy", "type": "button",
                "button": {"payload": f"dg.{ticket['id']}.{answer}"}}]}
            body = json.dumps({"entry": [{"changes": [{"value": value}]}]}).encode()
            signature = hmac.new(os.environ["WA_APP_SECRET"].encode(), body, hashlib.sha256).hexdigest()
            response = await client.post("/api/v1/webhooks/wa", content=body,
                                         headers={"X-Hub-Signature-256": "sha256=" + signature})
            response.raise_for_status()
            return {"received": True, "transport": "local signed WhatsApp callback"}

    @api.post("/case/mask")
    async def mask(reading: Reading):
        # The optional model installation is owned by the team and stays on this machine.
        project = Path(os.environ.get("DAWAGHAR_PII_PROJECT", str(Path.home() / "Desktop/PII")))
        python = project / (".venv-indic/Scripts/python.exe" if os.name == "nt" else ".venv-indic/bin/python")
        if not python.is_file():
            raise HTTPException(503, "Local Indic PII model unavailable")
        process = await asyncio.create_subprocess_exec(
            str(python), "-B", "-X", "utf8", str(HERE / "mask_text.py"), str(project / "integration"),
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL, env={**os.environ, "HF_HUB_OFFLINE": "1"})
        try:
            output, _ = await asyncio.wait_for(process.communicate(reading.text.encode()), timeout=45)
        except asyncio.TimeoutError:
            process.kill()
            await process.wait()
            raise HTTPException(503, "Local model timed out")
        if process.returncode:
            raise HTTPException(503, "Local model unavailable")
        return json.loads(output)

    api.mount("/case-assets", StaticFiles(directory=HERE), name="case-assets")
    api.mount("/", core)
    return api


if __name__ == "__main__":
    import argparse
    import uvicorn
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=18864)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="dawaghar-film-") as temp:
        uvicorn.run(application(Path(temp)), host="127.0.0.1", port=args.port, access_log=False)
