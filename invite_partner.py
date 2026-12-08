"""Issue one private capability for a consenting pharmacy, on the server machine."""
import argparse
import os
import secrets
from contextlib import closing
import sqlite3
from pathlib import Path
from dotenv import load_dotenv
from partners import digest, invite, setup

ROOT=Path(__file__).resolve().parent
load_dotenv(ROOT/".env",encoding="utf-8-sig")


def connect():
    path=ROOT/(os.getenv("DAWAGHAR_DB") or "pilot.sqlite3")
    path.parent.mkdir(parents=True,exist_ok=True)
    return sqlite3.connect(path,timeout=8)

if __name__=="__main__":
    setup(connect)
    parser=argparse.ArgumentParser(description="Issue, recover or revoke a pharmacy edit link on the server")
    action=parser.add_mutually_exclusive_group()
    action.add_argument("--recover",type=int,metavar="SHOP_ID")
    action.add_argument("--revoke",type=int,metavar="SHOP_ID")
    args=parser.parse_args()
    shop=args.recover if args.recover is not None else args.revoke
    if shop is not None:
        token=secrets.token_urlsafe(32)
        with closing(connect()) as db, db:
            if not db.execute("UPDATE partners SET secret=? WHERE id=?", (digest(token),shop)).rowcount:
                parser.error("Unknown shop ID")
        if args.revoke is not None:
            print("Edit link revoked.")
            raise SystemExit(0)
    else:
        token=invite(connect)
    print("Private pharmacy link. Open on this host or use the same path on your pilot HTTPS domain.")
    origin = os.getenv("DAWAGHAR_PUBLIC_URL") or "http://127.0.0.1:" + os.getenv("PORT", "8766")
    print(origin.rstrip("/") + "/partners.html#" + token)
