"""Check a Windows launcher repair and ticket upgrades in disposable installations."""
import ensurepip
import hashlib
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
from contextlib import closing
from pathlib import Path

import httpx

from tests.verify import ROOT, server


class StartupTests(unittest.TestCase):
    @unittest.skipUnless(os.name == "nt", "The project PowerShell launcher uses Windows venv paths")
    def test_launcher_repairs_pip_and_stops_if_a_dependency_cannot_be_installed(self):
        with tempfile.TemporaryDirectory() as directory:
            install = Path(directory)
            shutil.copy(ROOT / "start.ps1", install)
            (install / ".env.example").write_text("PORT=0\n")
            (install / "requirements.txt").write_text(f"pip=={ensurepip.version()}\n")
            (install / "serve.py").write_text("print('launcher reached the server')\n")
            subprocess.run([sys.executable, "-m", "venv", "--without-pip", str(install / ".pilot")], check=True)
            shell = shutil.which("pwsh") or "powershell"
            def launch():
                return subprocess.run([shell, "-NoProfile", "-NonInteractive", "-File", str(install / "start.ps1")],
                                      cwd=install.parent, env=dict(os.environ, PIP_NO_INDEX="1"),
                                      capture_output=True, text=True, errors="replace", timeout=90)
            started = launch()
            self.assertEqual(started.returncode, 0, started.stderr)
            self.assertIn("launcher reached the server", started.stdout)
            self.assertEqual((install / ".env").read_text(), "PORT=0\n")
            (install / "requirements.txt").write_text("unavailable-dawaghar-test-package==1.0.0\n")
            failed = launch()
            self.assertNotEqual(failed.returncode, 0)
            self.assertNotIn("launcher reached the server", failed.stdout)

    def test_upgrade_preserves_live_tickets_and_ids_from_already_expired_reports(self):
        for live_ticket in (False, True):
            with self.subTest(live_ticket=live_ticket), tempfile.TemporaryDirectory() as directory:
                path = Path(directory) / "previous.sqlite3"
                now = time.time()
                with closing(sqlite3.connect(path)) as db, db:
                    db.executescript("""
                        CREATE TABLE partner_requests(id INTEGER PRIMARY KEY, shop INTEGER, kind TEXT,
                            key TEXT, units INTEGER, whole_packs INTEGER, created REAL, expires REAL,
                            secret TEXT UNIQUE, state TEXT, image BLOB, answer_key TEXT, hold_code TEXT);
                        CREATE TABLE partner_stock_reports(request_id INTEGER PRIMARY KEY, shop INTEGER,
                            key TEXT, available INTEGER, answered REAL);
                    """)
                    db.execute("INSERT INTO partner_stock_reports VALUES(91,1,'23',1,?)",(now-10800,))
                    if live_ticket:
                        secret = hashlib.sha256(b"older-ticket").hexdigest()
                        db.execute("""INSERT INTO partner_requests(id,shop,kind,key,units,whole_packs,
                            created,expires,secret,state) VALUES(8,1,'stock','23',1,0,?,?,?,'pending')""",
                            (now,now+3600,secret))
                env = dict(os.environ, PYTHON_DOTENV_DISABLED="1", DAWAGHAR_DB=str(path), PORT="0",
                           DAWAGHAR_HOST="127.0.0.1", WA_ACCESS_TOKEN="", DAWAGHAR_REDIS_URL="")
                invite = subprocess.check_output([sys.executable, "invite_partner.py"], cwd=ROOT,
                                                 env=env, text=True).strip().split("#")[-1]
                headers = {"X-Partner":invite}
                with server(directory, env) as base, httpx.Client(base_url=base, trust_env=False) as client:
                    client.post("/partner-api/profile", headers=headers, json=dict(name="Upgrade counter",
                        address="Synthetic street", pin="226010", phone="+919000000006",
                        latitude=26.85, longitude=80.99, opted_in=True)).raise_for_status()
                    if live_ticket:
                        self.assertEqual(client.get("/citizen-api/ticket",headers={"X-Ticket":"older-ticket"}).json()["state"],"pending")
                    token = client.post("/citizen-api/check",json={"shop":1,"key":"23","units":2}).json()["ticket"]
                    inbox = client.get("/partner-api/inbox",headers=headers).json()
                    number = next(r["id"] for r in inbox if r["units"]==2)
                    self.assertGreater(number,91)
                    client.post(f"/partner-api/inbox/{number}",headers=headers,json={"available":False}).raise_for_status()
                with server(directory, env) as base, httpx.Client(base_url=base, trust_env=False) as client:
                    self.assertEqual(client.get("/citizen-api/ticket",headers={"X-Ticket":token}).json()["state"],"sold_out")
                    report = client.get("/api/v1/govt/shortages",params={"district":"Lucknow"}).json()
                    self.assertEqual([(r["product"],r["sold_out"]) for r in report["rows"]],[("23",1)])
