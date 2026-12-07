"""Citizen accounts, personal medicine lists and exact catalogue-pack observations."""
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
from contextlib import closing
from pathlib import Path

from fastapi import APIRouter, Cookie, Header, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field
from partners import account
from references import PACKS, reference_by_id

SNAPSHOT = json.loads((Path(__file__).parent / "web" / "pmbjp.json").read_text(encoding="utf-8"))
PRODUCTS = {p["code"]: p for p in SNAPSHOT["products"]} | PACKS
SESSION_LIFE = 7 * 86400


class Credentials(BaseModel):
    username: str = Field(pattern=r"^[A-Za-z0-9_.-]{3,48}$")
    password: str = Field(min_length=8, max_length=128)


class SavedMedicine(BaseModel):
    reference: str | None = Field(default=None, pattern=r"^(in|rx):[0-9]+$")
    code: str | None = Field(default=None, pattern=r"^[0-9]{1,8}$")
    name: str = Field(min_length=1, max_length=240)


class Observation(BaseModel):
    code: str | None = Field(default=None, pattern=r"^[0-9]{1,8}$")
    reference: str | None = Field(default=None, pattern=r"^(in|rx):[0-9]+$")
    packs: int = Field(ge=0, le=100000)
    price: int = Field(gt=0, le=10000000)
    revision: int = Field(ge=0)


def password_hash(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1)


def token_hash(value):
    return hashlib.sha256(value.encode()).hexdigest()


def routes(connect):
    router = APIRouter(prefix="/citizen-api")
    with closing(connect()) as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS citizens(id INTEGER PRIMARY KEY, login TEXT UNIQUE,
                salt BLOB, password BLOB, demo INTEGER NOT NULL DEFAULT 0);
            CREATE TABLE IF NOT EXISTS citizen_sessions(token TEXT PRIMARY KEY, citizen INTEGER, expires REAL);
            CREATE INDEX IF NOT EXISTS citizen_sessions_expiry ON citizen_sessions(expires);
            CREATE TABLE IF NOT EXISTS saved_medicines(id INTEGER PRIMARY KEY, citizen INTEGER,
                identity TEXT, code TEXT, name TEXT, UNIQUE(citizen,identity));
            CREATE TABLE IF NOT EXISTS catalogue_stock(shop INTEGER, code TEXT, packs INTEGER,
                price INTEGER, observed REAL, PRIMARY KEY(shop,code));
        """)
        if "reference" not in {r[1] for r in db.execute("PRAGMA table_info(saved_medicines)")}:
            db.execute("ALTER TABLE saved_medicines ADD COLUMN reference TEXT")

    def user(db, cookie):
        return db.execute("""SELECT c.* FROM citizen_sessions s JOIN citizens c ON c.id=s.citizen
            WHERE s.token=? AND s.expires>?""", (token_hash(cookie or ""), time.time())).fetchone()

    def profile(db, row):
        if row is None:
            return {"username": None, "demo": False, "medicines": []}
        items = db.execute("SELECT id,code,name,reference FROM saved_medicines WHERE citizen=? ORDER BY id DESC",
                           (row["id"],)).fetchall()
        return {"username": os.getenv("DAWAGHAR_DEMO_ID","judge") if row["demo"] else row["login"],
                "demo": bool(row["demo"]), "medicines": [dict(item) | (reference_by_id(item["reference"]) or {} if item["reference"] else {}) for item in items]}

    def begin_session(db, citizen, request, response):
        now = time.time()
        db.execute("DELETE FROM citizen_sessions WHERE expires<=?", (now,))
        db.execute("""DELETE FROM saved_medicines WHERE citizen IN (
            SELECT id FROM citizens WHERE demo=1 AND id NOT IN (SELECT citizen FROM citizen_sessions)) AND citizen!=?""", (citizen,))
        db.execute("DELETE FROM citizens WHERE demo=1 AND id NOT IN (SELECT citizen FROM citizen_sessions) AND id!=?", (citizen,))
        token = secrets.token_urlsafe(32)
        db.execute("INSERT INTO citizen_sessions VALUES(?,?,?)", (token_hash(token), citizen, now+SESSION_LIFE))
        response.set_cookie("dg_session", token, max_age=SESSION_LIFE, path="/citizen-api", httponly=True,
                            secure=request.url.scheme=="https" or os.getenv("DAWAGHAR_SECURE_COOKIE")=="1", samesite="lax")
        response.headers["Cache-Control"]="no-store"
        return profile(db, user(db, token))

    @router.get("/me")
    def me(response: Response, dg_session: str | None=Cookie(None)):
        response.headers["Cache-Control"]="no-store"
        with closing(connect()) as db:
            return profile(db, user(db, dg_session))

    @router.post("/register", status_code=201)
    def register(body: Credentials, request: Request, response: Response):
        login = body.username.lower()
        if login == os.getenv("DAWAGHAR_DEMO_ID","judge").lower():
            raise HTTPException(409, "ID unavailable")
        salt = secrets.token_bytes(16)
        with closing(connect()) as db, db:
            try:
                citizen = db.execute("INSERT INTO citizens(login,salt,password) VALUES(?,?,?)",
                                     (login, salt, password_hash(body.password,salt))).lastrowid
            except sqlite3.IntegrityError:
                raise HTTPException(409, "ID unavailable")
            return begin_session(db, citizen, request, response)

    @router.post("/login")
    def login(body: Credentials, request: Request, response: Response):
        login_id = body.username.lower()
        with closing(connect()) as db, db:
            if login_id == os.getenv("DAWAGHAR_DEMO_ID","judge").lower():
                secret = os.getenv("DAWAGHAR_DEMO_PASSWORD")
                if not secret or not hmac.compare_digest(body.password.encode(),secret.encode()):
                    raise HTTPException(401, "Incorrect credentials")
                citizen = db.execute("INSERT INTO citizens(demo) VALUES(1)").lastrowid
            else:
                row = db.execute("SELECT * FROM citizens WHERE login=?", (login_id,)).fetchone()
                hashed = password_hash(body.password, row["salt"] if row else bytes(16))
                if not row or not hmac.compare_digest(hashed,row["password"]):
                    raise HTTPException(401, "Incorrect credentials")
                citizen = row["id"]
            return begin_session(db, citizen, request, response)

    @router.post("/logout")
    def logout(response: Response, dg_session: str | None=Cookie(None)):
        with closing(connect()) as db, db:
            db.execute("DELETE FROM citizen_sessions WHERE token=?", (token_hash(dg_session or ""),))
        response.delete_cookie("dg_session", path="/citizen-api")
        return {"ok": True}

    @router.post("/medicines")
    def save(body: SavedMedicine, dg_session: str | None=Cookie(None)):
        if body.code and body.code not in PRODUCTS:
            raise HTTPException(422, "Unknown catalogue code")
        name = PRODUCTS[body.code]["name"] if body.code else " ".join(body.name.split())
        if body.reference:
            entry = reference_by_id(body.reference)
            if body.code or not entry:
                raise HTTPException(422, "Unknown or conflicting reference")
            name = entry["name"]
        if not name:
            raise HTTPException(422, "Enter a medicine name")
        with closing(connect()) as db, db:
            row = user(db, dg_session)
            if not row:
                raise HTTPException(401, "Sign in")
            db.execute("INSERT OR IGNORE INTO saved_medicines(citizen,identity,code,name,reference) VALUES(?,?,?,?,?)",
                       (row["id"],body.code or body.reference or "text:"+name.casefold(),body.code,name,body.reference))
            return profile(db,row)

    @router.delete("/medicines/{item}")
    def remove(item: int, dg_session: str | None=Cookie(None)):
        with closing(connect()) as db, db:
            row = user(db, dg_session)
            if not row:
                raise HTTPException(401, "Sign in")
            db.execute("DELETE FROM saved_medicines WHERE id=? AND citizen=?", (item,row["id"]))
            return profile(db,row)

    @router.post("/stock")
    def observe(body: Observation, x_partner: str=Header("")):
        if (bool(body.code) == bool(body.reference) or (body.code and body.code not in PRODUCTS)
                or (body.reference and not reference_by_id(body.reference))):
            raise HTTPException(422, "Unknown catalogue pack")
        with closing(connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            shop = account(db,x_partner)
            if not shop["active"] or body.revision != shop["revision"]:
                raise HTTPException(409, "Reopen your published listing")
            db.execute("INSERT OR REPLACE INTO catalogue_stock VALUES(?,?,?,?,?)",
                       (shop["id"],body.code or body.reference,body.packs,body.price,time.time()))
            db.execute("UPDATE partners SET revision=revision+1 WHERE id=?", (shop["id"],))
        return {"revision":body.revision+1}

    @router.get("/nearby")
    def nearby(pin: str=Query(pattern=r"^[1-9][0-9]{5}$"), code: str=Query(default="", max_length=8),
               reference: str=Query(default="",max_length=32)):
        if (code and code not in PRODUCTS) or (reference and (code or not reference_by_id(reference))):
            raise HTTPException(422,"Unknown catalogue pack")
        # Match the legacy observation only for the identical tablet and pack count.
        legacy = {"23": (0,10), "240": (1,10), "511": (2,15), "145": (3,10), "264": (5,10)}.get(code, (-1,0))
        with closing(connect()) as db:
            rows=db.execute("""SELECT p.name,p.address,p.phone,s.packs,s.price,s.observed,
                l.packs AS old_packs,l.price AS old_price,l.observed AS old_observed FROM partners p
                LEFT JOIN catalogue_stock s ON s.shop=p.id AND s.code=? LEFT JOIN partner_stock l ON l.shop=p.id AND l.product=? AND l.pack=?
                WHERE p.active=1 AND p.pin=? ORDER BY p.name""",(code or reference,*legacy,pin)).fetchall()
        now=time.time()
        results=[]
        for row in rows:
            entry=dict(row)
            for key in ("observed","packs","price"):
                if (row["old_observed"] or 0) > (row["observed"] or 0):
                    entry[key]=row["old_"+key]
                del entry["old_"+key]
            recent=entry["observed"] is not None and now-entry["observed"] < (43200 if entry["packs"] else 21600)
            entry["status"]=("available" if entry["packs"] else "sold_out") if recent else "unconfirmed"
            if entry["status"]!="available":
                entry["price"]=None
            results.append(entry)
        return sorted(results,key=lambda x:(x["status"]!="available", x["price"] or 0, x["name"]))
    return router
