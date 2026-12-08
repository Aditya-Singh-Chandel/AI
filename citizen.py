"""Citizen accounts, personal medicine lists and exact catalogue-pack observations."""
import hashlib
import hmac
import json
import os
import re
import secrets
from storage import postgres_url, begin_write
import time
from contextlib import closing
from pathlib import Path

from email_validator import EmailNotValidError, validate_email
from fastapi import APIRouter, Cookie, Header, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import BaseModel, Field, field_validator
from partners import account, discounted_price
from references import PACKS, reference_by_id

SNAPSHOT = json.loads((Path(__file__).parent / "web" / "pmbjp.json").read_text(encoding="utf-8"))
PRODUCTS = {p["code"]: p for p in SNAPSHOT["products"]} | PACKS
SESSION_LIFE = 7 * 86400


class Credentials(BaseModel):
    username: str = Field(description="Email address or 3–48 character account ID")
    password: str = Field(min_length=8, max_length=128)

    @field_validator("username")
    @classmethod
    def normalize_login(cls, value):
        login = value.strip()
        if re.fullmatch(r"[A-Za-z0-9_.-]{3,48}", login):
            return login.lower()
        if "@" in login and len(login) <= 254:
            try:
                address = validate_email(login, check_deliverability=False, allow_smtputf8=False)
                return address.ascii_email.lower()
            except EmailNotValidError:
                pass
        raise ValueError("Invalid account identifier")


class CredentialRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def validate(request):
            try:
                return await handler(request)
            except RequestValidationError as error:
                # Return the field to correct without including submitted credentials.
                fields = [item["loc"][-1] for item in error.errors() if item["loc"]]
                detail = "Invalid password" if fields == ["password"] else "Invalid account identifier"
                raise HTTPException(422, detail, headers={"Cache-Control": "no-store"}) from None

        return validate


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


def routes(connect, read_photo_bytes, prepare_image):
    router = APIRouter(prefix="/citizen-api")
    auth = APIRouter(route_class=CredentialRoute)
    if not postgres_url():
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
            db.execute("BEGIN IMMEDIATE")
            if "reference" not in {r[1] for r in db.execute("PRAGMA table_info(saved_medicines)")}:
                db.execute("ALTER TABLE saved_medicines ADD COLUMN reference TEXT")
            db.commit()

    def user(db, cookie):
        return db.execute("""SELECT c.* FROM citizen_sessions s JOIN citizens c ON c.id=s.citizen
            WHERE s.token=? AND s.expires>?""", (token_hash(cookie or ""), time.time())).fetchone()

    def profile(db, row, session_token):
        if row is None:
            return {"username": None, "demo": False, "medicines": []}
        items = db.execute("SELECT id,code,name,reference FROM saved_medicines WHERE citizen=? ORDER BY id DESC",
                           (row["id"],)).fetchall()
        return {"username": os.getenv("DAWAGHAR_DEMO_ID","judge") if row["demo"] else row["login"],
                "session_scope": token_hash("signout/"+session_token), "demo": bool(row["demo"]),
                "medicines": [dict(item) | (reference_by_id(item["reference"]) or {} if item["reference"] else {}) for item in items]}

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
        return profile(db, user(db, token), token)

    @router.get("/me")
    def me(response: Response, dg_session: str | None=Cookie(None)):
        response.headers["Cache-Control"]="no-store"
        with closing(connect()) as db:
            return profile(db, user(db, dg_session), dg_session)

    @auth.post("/register", status_code=201)
    def register(body: Credentials, request: Request, response: Response):
        login = body.username
        if login == os.getenv("DAWAGHAR_DEMO_ID","judge").lower():
            raise HTTPException(409, "ID unavailable")
        salt = secrets.token_bytes(16)
        with closing(connect()) as db, db:
            row = db.execute("""INSERT INTO citizens(login,salt,password) VALUES(?,?,?)
                                ON CONFLICT(login) DO NOTHING RETURNING id""",
                             (login, salt, password_hash(body.password,salt))).fetchone()
            if row is None:
                raise HTTPException(409, "ID unavailable")
            return begin_session(db, row[0], request, response)

    @auth.post("/login")
    def login(body: Credentials, request: Request, response: Response):
        login_id = body.username
        with closing(connect()) as db, db:
            if login_id == os.getenv("DAWAGHAR_DEMO_ID","judge").lower():
                secret = os.getenv("DAWAGHAR_DEMO_PASSWORD")
                if not secret or not hmac.compare_digest(body.password.encode(),secret.encode()):
                    raise HTTPException(401, "Incorrect credentials")
                citizen = db.execute("INSERT INTO citizens(demo) VALUES(1) RETURNING id").fetchone()[0]
            else:
                row = db.execute("SELECT * FROM citizens WHERE login=?", (login_id,)).fetchone()
                hashed = password_hash(body.password, row["salt"] if row else bytes(16))
                if not row or not hmac.compare_digest(hashed,row["password"]):
                    raise HTTPException(401, "Incorrect credentials")
                citizen = row["id"]
            return begin_session(db, citizen, request, response)

    router.include_router(auth)

    @router.post("/logout")
    def logout(response: Response, dg_session: str | None=Cookie(None), x_logout_scope:str|None=Header(None)):
        if x_logout_scope is not None and (not dg_session or x_logout_scope!=token_hash("signout/"+dg_session)):
            return {"ok":True}
        with closing(connect()) as db, db:
            db.execute("DELETE FROM citizen_sessions WHERE token=?", (token_hash(dg_session or ""),))
        # A resumed logout may finish after a new login has issued a cookie in another tab.
        if x_logout_scope is None:
            response.delete_cookie("dg_session", path="/citizen-api")
        return {"ok": True}

    @router.post("/medicines")
    def save(body: SavedMedicine, dg_session: str | None=Cookie(None), x_record_account: str | None=Header(None)):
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
            if not row or (x_record_account is not None and x_record_account != (os.getenv("DAWAGHAR_DEMO_ID", "judge") if row["demo"] else row["login"])):
                raise HTTPException(401, "Sign in")
            db.execute("INSERT INTO saved_medicines(citizen,identity,code,name,reference) VALUES(?,?,?,?,?) ON CONFLICT(citizen,identity) DO NOTHING",
                       (row["id"],body.code or body.reference or "text:"+name.casefold(),body.code,name,body.reference))
            return profile(db,row,dg_session)

    @router.delete("/medicines/{item}")
    def remove(item: int, dg_session: str | None=Cookie(None), x_record_account: str | None=Header(None)):
        with closing(connect()) as db, db:
            row = user(db, dg_session)
            if not row or (x_record_account is not None and x_record_account != (os.getenv("DAWAGHAR_DEMO_ID", "judge") if row["demo"] else row["login"])):
                raise HTTPException(401, "Sign in")
            db.execute("DELETE FROM saved_medicines WHERE id=? AND citizen=?", (item,row["id"]))
            return profile(db,row,dg_session)

    from catalogue import INVENTORY_FRESH_SECONDS, validate_price, area_shops, stock_rows, stock_replies
    from references import PINS

    @router.post("/stock")
    def observe(body: Observation, x_partner: str=Header("")):
        entry = reference_by_id(body.reference) if body.reference else None
        if (bool(body.code) == bool(body.reference) or (body.code and body.code not in PRODUCTS)
                or (body.reference and (not entry or entry["retired"]))):
            raise HTTPException(422, "Unknown catalogue pack")
        with closing(connect()) as db, db:
            begin_write(db, "partner:"+token_hash(x_partner))
            shop = account(db,x_partner)
            if not shop["active"] or body.revision != shop["revision"]:
                raise HTTPException(409, "Reopen your published listing")
            if body.code in PACKS or body.reference and body.reference.startswith("in:"):
                validate_price(body.code or body.reference,body.price,observation=True)
            db.execute("""INSERT INTO catalogue_stock(shop,code,packs,price,observed) VALUES(?,?,?,?,?)
                          ON CONFLICT(shop,code) DO UPDATE SET
                          packs=excluded.packs, price=excluded.price, observed=excluded.observed""",
                       (shop["id"],body.code or body.reference,body.packs,body.price,time.time()))
            db.execute("UPDATE partners SET revision=revision+1 WHERE id=?", (shop["id"],))
        mrp=PACKS.get(body.code,{}).get("mrp")
        return {"revision":body.revision+1,"above_published_mrp":bool(mrp and body.price>mrp),"reference_mrp":mrp}

    @router.get("/nearby")
    def nearby(pin: str=Query(pattern=r"^[1-9][0-9]{5}$"), code: str=Query(default="", max_length=8),
               reference: str=Query(default="",max_length=32), latitude: float | None=Query(None,ge=-90,le=90),
               longitude: float | None=Query(None,ge=-180,le=180), nearby_pins: bool=False):
        if (code and code not in PRODUCTS) or (reference and (code or not reference_by_id(reference))):
            raise HTTPException(422,"Unknown catalogue pack")
        if (latitude is None)!=(longitude is None):
            raise HTTPException(422,"Enter both coordinates")
        origin = [latitude,longitude] if latitude is not None else PINS.get(pin,{}).get("point")
        now = time.time()
        with closing(connect()) as db:
            shops = area_shops(db,pin,origin)
            if latitude is None and not nearby_pins:
                shops = [s for s in shops if s["pin"]==pin]
            rows = stock_rows(db,shops,{code or reference})
            replies = stock_replies(db,shops,{code or reference},now) if code or reference else {}
        for shop in shops:
            row = rows.get((shop["id"],code or reference)) or {}
            packs = row.get("packs")
            observed = row.get("observed")
            fresh = observed and now-observed < (INVENTORY_FRESH_SECONDS if packs else 21600)
            price = discounted_price(row["price"],shop["discount"]) if fresh and packs else None
            mrp = PACKS.get(code, {}).get("mrp")
            shop.update(observed=observed,price=price,packs=packs,above_published_mrp=bool(price and mrp and price>mrp),
                        status=("available" if packs else "sold_out") if fresh else "unconfirmed")
            reply = replies.get((shop["id"],code or reference,1,True))
            if reply and reply["answered"] > (observed or 0):
                status = {"confirmed":"available","reported":"available", "declined":"declined", "stale":"unconfirmed"}[reply["status"]]
                shop.update(status=status, price=reply["accepted_price"] if reply["status"]=="confirmed" else None, packs=None,
                            above_published_mrp=False, observed=reply["answered"])
        return sorted(shops,key=lambda s:(s["status"]!="available",s["price"] or 0,s["km"] or 0,s["name"]))
    from patient_records import routes as patient_routes
    router.include_router(patient_routes(connect, user, PRODUCTS, read_photo_bytes, prepare_image))
    return router
