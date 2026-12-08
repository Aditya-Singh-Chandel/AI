"""Run the full-catalogue browser journeys with fresh operator credentials and disposable stock."""
import argparse
import os
from dotenv import dotenv_values
import subprocess
import sys
import tempfile
from pathlib import Path

from verify import ROOT, server


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--cloud",action="store_true",help="also send one generated two-line label to Gemini")
    args=parser.parse_args()
    with tempfile.TemporaryDirectory() as temp:
        env = {k:v for k,v in os.environ.items() if not k.startswith(("DAWAGHAR_","WA_","GEMINI_"))}
        env.update(PYTHON_DOTENV_DISABLED="1",DAWAGHAR_DB=str(Path(temp)/"qa.sqlite3"),PORT="0",DAWAGHAR_HOST="127.0.0.1",
                   DAWAGHAR_WHISPER_MODEL=str(Path(temp)/"without-optional-weights"))
        if args.cloud:
            settings=dotenv_values(ROOT/".env",encoding="utf-8-sig")
            for key in ("GEMINI_API_KEY","GEMINI_MODEL"):
                if value:=os.getenv(key) or settings.get(key):
                    env[key]=value
            if not env.get("GEMINI_API_KEY"):
                raise RuntimeError("Gemini API key is required for --cloud")
        if os.getenv("DAWAGHAR_NEW_SCREENSHOT"):
            env["DAWAGHAR_NEW_SCREENSHOT"]=os.environ["DAWAGHAR_NEW_SCREENSHOT"]
        with server(temp,env) as base:
            env["DAWAGHAR_URL"]=base
            for name in ("A","B"):
                invite=subprocess.check_output([sys.executable,"invite_partner.py"],cwd=ROOT,env=env,text=True)
                env["DAWAGHAR_TEST_SHOP_"+name]=invite.strip().split("#")[-1]
            subprocess.run(["node","tests/browser/check-citizen.mjs"],cwd=ROOT,env=env,check=True,timeout=240)
            if args.cloud:
                subprocess.run(["node","tests/browser/check-gemini-upload.mjs"],cwd=ROOT,env=env,check=True,timeout=120)


if __name__=="__main__":
    main()
