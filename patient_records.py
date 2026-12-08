"""Account-scoped, explicitly saved prescriptions, medicine recall and stock estimates."""
import hashlib
import json
from contextlib import closing
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from functools import lru_cache
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.routing import APIRoute
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints, model_validator

from references import reference_by_id
from knowledge_vectors import DATA, embedding, similarity
from medicine_knowledge import AGE_RANGES


IST = timezone(timedelta(hours=5, minutes=30))
PRIVATE = {"Cache-Control": "private, no-store", "Vary": "Cookie", "X-Content-Type-Options": "nosniff"}
def age_band(value):
    if value not in AGE_RANGES:
        raise ValueError("Choose a supported age range")
    return value


AgeBand = Annotated[str, AfterValidator(age_band)]
Unit = Literal["tablet", "capsule", "ml", "unit", "pack"]
Stock = Annotated[Decimal, Field(ge=0, le=99999, decimal_places=3, allow_inf_nan=False)]
Daily = Annotated[Decimal, Field(gt=0, le=9999, decimal_places=3, allow_inf_nan=False)]
RecordName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=240)]
Problem = Annotated[str, StringConstraints(strip_whitespace=True, max_length=500)]


def today():
    return datetime.now(IST).date()


@lru_cache(maxsize=1)
def model_tag():
    return "tfidf-lsa-1:" + hashlib.sha256((DATA / "knowledge-embeddings.json").read_bytes()).hexdigest()


class PrivateRoute(APIRoute):
    def get_route_handler(self):
        handler = super().get_route_handler()

        async def private(request):
            try:
                response = await handler(request)
            except RequestValidationError:
                raise HTTPException(422, "Check the record fields", headers=PRIVATE)
            except HTTPException as exc:
                exc.headers = {**(exc.headers or {}), **PRIVATE}
                raise
            response.headers.update(PRIVATE)
            return response

        return private


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Medicine(Input):
    name: RecordName
    reference: str | None = Field(None, pattern=r"^(in|rx):[0-9]{1,16}$")
    code: str | None = Field(None, pattern=r"^[0-9]{1,8}$")
    unit: Unit | None = None
    stock_units: Stock | None = None
    daily_use: Daily | None = None
    counted_on: date | None = None

    @model_validator(mode="after")
    def check(self):
        if self.code and self.reference:
            raise ValueError("Choose one catalogue identity")
        if self.stock_units is None and (self.counted_on or self.daily_use is not None):
            raise ValueError("Enter a stock count first")
        if self.stock_units is not None and not self.unit:
            raise ValueError("Choose the unit counted")
        if self.counted_on and self.counted_on > today():
            raise ValueError("Count date is in the future")
        return self


class RecordContent(Input):
    age_band: AgeBand | None = None
    problem: Problem = ""
    prescribed_on: date | None = None
    medicines: list[Medicine] = Field(min_length=1, max_length=30)

    @model_validator(mode="after")
    def check(self):
        if self.prescribed_on and self.prescribed_on > today():
            raise ValueError("Prescription date is in the future")
        return self


class NewRecord(RecordContent):
    id: UUID


class EditedRecord(RecordContent):
    id: UUID | None = None
    revision: int = Field(ge=1)


class Recall(Input):
    query: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)]
    age_band: AgeBand | None = None


class RefillCount(Input):
    revision: int = Field(ge=1)
    stock_units: Stock
    daily_use: Daily | None = None
    unit: Unit


def shown_medicine(raw):
    item = json.loads(raw)
    amount = item["stock_units"]
    rate = item["daily_use"]
    estimate = None
    if amount is not None:
        item["stock_units"] = float(amount)
    if rate is not None:
        item["daily_use"] = float(rate)
    if amount is not None and rate is not None:
        count_date = date.fromisoformat(item["counted_on"])
        current = today()
        amount, rate = Decimal(amount), Decimal(rate)
        remaining = max(Decimal(0), amount - (current - count_date).days * rate)
        full_days = int(amount // rate)
        last_date = count_date + timedelta(days=full_days) if full_days <= (date.max-count_date).days else None
        estimate = {"remaining_units": float(remaining), "days_left": int(remaining // rate),
                    "refill_by": last_date.isoformat() if last_date else None, "as_of": current.isoformat()}
    return {**item, "estimate": estimate}


COLUMNS = "r.id,r.age_band,r.problem,r.prescribed_on,r.revision,r.created_at,r.updated_at,r.has_image"


from storage import begin_write, lock_write, postgres_url


def routes(connect, user, products, read_photo_bytes, prepare_image):
    router = APIRouter(prefix="/records", route_class=PrivateRoute)
    if not postgres_url():
        with closing(connect()) as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS patient_records (
                  citizen INTEGER NOT NULL, id TEXT NOT NULL, age_band TEXT NOT NULL,
                  problem TEXT NOT NULL, prescribed_on TEXT, revision INTEGER NOT NULL,
                  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, initial_digest TEXT NOT NULL,
                  has_image INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(citizen,id));
                CREATE INDEX IF NOT EXISTS patient_records_age ON patient_records(citizen,age_band);
                CREATE TABLE IF NOT EXISTS patient_lines (
                  citizen INTEGER NOT NULL, record_id TEXT NOT NULL, position INTEGER NOT NULL,
                  name TEXT NOT NULL, medicine TEXT NOT NULL, vector TEXT NOT NULL, model TEXT NOT NULL,
                  PRIMARY KEY(citizen,record_id,position));
                CREATE TABLE IF NOT EXISTS patient_images (
                  citizen INTEGER NOT NULL, record_id TEXT NOT NULL, image BLOB NOT NULL,
                  PRIMARY KEY(citizen,record_id));
            """)

    def owner(db, cookie):
        token, expected_login = cookie
        account = user(db, token)
        if account is None:
            raise HTTPException(401, "Sign in to a personal account")
        if account["demo"]:
            raise HTTPException(403, "Use a personal account for prescription records")
        if expected_login is not None and account["login"] != expected_login:
            raise HTTPException(401, "Account changed. Reopen your prescription records")
        return account["id"]

    def session(dg_session: str | None = Cookie(None), x_record_account: str | None = Header(None)):
        return dg_session, x_record_account

    def record(db, who, record_id, revision=None):
        row = db.execute(f"SELECT {COLUMNS} FROM patient_records r WHERE citizen=? AND id=?",
                         (who, str(record_id))).fetchone()
        if not row:
            raise HTTPException(404, "Record unavailable")
        if revision is not None and row["revision"] != revision:
            raise HTTPException(409, "Reopen the current record before changing it")
        return row

    def response_record(db, who, record_id):
        row = dict(record(db, who, record_id))
        lines = db.execute("""SELECT medicine FROM patient_lines WHERE citizen=? AND record_id=?
                              ORDER BY position""", (who, str(record_id)))
        return {**row, "has_image": bool(row["has_image"]), "medicines": [shown_medicine(x[0]) for x in lines]}

    def write_lines(db, who, record_id, medicines, problem):
        rows = []
        for position, med in enumerate(medicines):
            if (med.code and med.code not in products) or (med.reference and not reference_by_id(med.reference)):
                raise HTTPException(422, "Unknown catalogue identity")
            item = med.model_dump(mode="json")
            if med.stock_units is not None and not med.counted_on:
                item["counted_on"] = today().isoformat()
            vector = embedding(med.name + "\n" + problem)
            rows.append((who, str(record_id), position, med.name, json.dumps(item, ensure_ascii=False),
                         json.dumps(vector, ensure_ascii=False, separators=(",", ":")), model_tag()))
        db.execute("DELETE FROM patient_lines WHERE citizen=? AND record_id=?", (who, str(record_id)))
        db.executemany("INSERT INTO patient_lines VALUES(?,?,?,?,?,?,?)", rows)

    @router.get("")
    def list_records(dg_session=Depends(session)):
        with closing(connect()) as db:
            db.execute("BEGIN")
            who = owner(db, dg_session)
            rows = db.execute(f"SELECT {COLUMNS} FROM patient_records r WHERE citizen=? ORDER BY updated_at DESC,id",
                              (who,)).fetchall()
            items = {r["id"]: {**dict(r), "has_image": bool(r["has_image"]), "medicines": []} for r in rows}
            for line in db.execute("SELECT record_id,medicine FROM patient_lines WHERE citizen=? ORDER BY record_id,position", (who,)):
                items[line["record_id"]]["medicines"].append(shown_medicine(line["medicine"]))
            return {"records": list(items.values()), "age_ranges": list(AGE_RANGES.values())}

    @router.post("", status_code=201)
    def create(body: NewRecord, response: Response, dg_session=Depends(session)):
        digest = hashlib.sha256(body.model_dump_json().encode()).hexdigest()
        with closing(connect()) as db, db:
            begin_write(db)
            who = owner(db, dg_session)
            lock_write(db, f"citizen:{who}")
            key = str(body.id)
            existing = db.execute("SELECT initial_digest FROM patient_records WHERE citizen=? AND id=?", (who, key)).fetchone()
            if existing:
                if existing[0] != digest:
                    raise HTTPException(409, "Record identifier already in use")
                response.status_code = 200
                return response_record(db, who, key)
            if db.execute("SELECT count(*) FROM patient_records WHERE citizen=?", (who,)).fetchone()[0] >= 200:
                raise HTTPException(413, "Account has reached the 200-record limit")
            now = datetime.now(timezone.utc).isoformat()
            db.execute("""INSERT INTO patient_records(citizen,id,age_band,problem,prescribed_on,revision,created_at,updated_at,initial_digest)
                          VALUES(?,?,?,?,?,1,?,?,?)""", (who, key, body.age_band or "unknown", body.problem,
                          body.prescribed_on.isoformat() if body.prescribed_on else None, now, now, digest))
            write_lines(db, who, key, body.medicines, body.problem)
            return response_record(db, who, key)

    @router.post("/search")
    def search(body: Recall, dg_session=Depends(session)):
        with closing(connect()) as db:
            who = owner(db, dg_session)
            rows = db.execute("""SELECT r.id AS record_id,r.age_band,r.prescribed_on,r.problem,
                       l.position AS medicine_index,l.name,l.vector,l.model FROM patient_records r JOIN patient_lines l
                       ON l.citizen=r.citizen AND l.record_id=r.id
                       WHERE r.citizen=? AND (CAST(? AS TEXT) IS NULL OR r.age_band=?) ORDER BY r.updated_at DESC,l.position""",
                       (who, body.age_band, body.age_band)).fetchall()
        query = embedding(body.query)
        results = []
        for row in rows:
            item = dict(row)
            vector, tag = item.pop("vector"), item.pop("model")
            candidate = json.loads(vector) if tag == model_tag() else embedding(item["name"] + "\n" + item["problem"])
            score = similarity(query, candidate)
            if score >= 0.13:
                results.append({**item, "score": round(score, 4)})
        return {"matches": sorted(results, key=lambda r: r["score"], reverse=True)[:30]}

    @router.get("/refills")
    def refills(dg_session=Depends(session)):
        with closing(connect()) as db:
            who = owner(db, dg_session)
            rows = db.execute("""SELECT r.id,r.revision,r.prescribed_on,l.position,l.medicine
                                 FROM patient_records r JOIN patient_lines l
                                 ON r.citizen=l.citizen AND r.id=l.record_id WHERE r.citizen=?
                                 ORDER BY r.updated_at DESC,r.id,l.position""", (who,))
            return [{"id": row["id"], "revision": row["revision"], "position": row["position"],
                     "prescribed_on": row["prescribed_on"], **shown_medicine(row["medicine"])} for row in rows]

    @router.patch("/{record_id}/refills/{position}")
    def count_refill(record_id: UUID, position: int, body: RefillCount, dg_session=Depends(session)):
        with closing(connect()) as db, db:
            begin_write(db)
            who = owner(db, dg_session)
            lock_write(db, f"citizen:{who}")
            record(db, who, record_id, body.revision)
            args = (who, str(record_id), position)
            row = db.execute("SELECT medicine FROM patient_lines WHERE citizen=? AND record_id=? AND position=?", args).fetchone()
            if not row:
                raise HTTPException(404, "Medicine line unavailable")
            item = json.loads(row[0])
            item.update(body.model_dump(mode="json", exclude={"revision"}), counted_on=today().isoformat())
            value = json.dumps(item, ensure_ascii=False)
            db.execute("UPDATE patient_lines SET medicine=? WHERE citizen=? AND record_id=? AND position=?", (value, *args))
            db.execute("UPDATE patient_records SET revision=revision+1,updated_at=? WHERE citizen=? AND id=?",
                       (datetime.now(timezone.utc).isoformat(), who, str(record_id)))
            return {"revision": body.revision+1, **shown_medicine(value)}

    @router.get("/{record_id}")
    def get(record_id: UUID, dg_session=Depends(session)):
        with closing(connect()) as db:
            db.execute("BEGIN")
            return response_record(db, owner(db, dg_session), record_id)

    @router.put("/{record_id}")
    def update(record_id: UUID, body: EditedRecord, dg_session=Depends(session)):
        if body.id is not None and body.id != record_id:
            raise HTTPException(422, "Record identifier mismatch")
        with closing(connect()) as db, db:
            begin_write(db)
            who = owner(db, dg_session)
            lock_write(db, f"citizen:{who}")
            record(db, who, record_id, body.revision)
            write_lines(db, who, record_id, body.medicines, body.problem)
            db.execute("""UPDATE patient_records SET age_band=?,problem=?,prescribed_on=?,updated_at=?,revision=revision+1
                         WHERE citizen=? AND id=?""", (body.age_band or "unknown", body.problem,
                         body.prescribed_on.isoformat() if body.prescribed_on else None,
                         datetime.now(timezone.utc).isoformat(), who, str(record_id)))
            return response_record(db, who, record_id)

    @router.delete("/{record_id}")
    def delete(record_id: UUID, revision: int = Query(ge=1), dg_session=Depends(session)):
        with closing(connect()) as db, db:
            begin_write(db)
            who = owner(db, dg_session)
            lock_write(db, f"citizen:{who}")
            record(db, who, record_id, revision)
            pair = (who, str(record_id))
            db.execute("DELETE FROM patient_images WHERE citizen=? AND record_id=?", pair)
            db.execute("DELETE FROM patient_lines WHERE citizen=? AND record_id=?", pair)
            db.execute("DELETE FROM patient_records WHERE citizen=? AND id=?", pair)
            return {"deleted": True}

    def change_image(cookie, record_id, revision, image):
        with closing(connect()) as db, db:
            begin_write(db)
            who = owner(db, cookie)
            lock_write(db, f"citizen:{who}")
            row = record(db, who, record_id, revision)
            if image is not None:
                used = db.execute("""SELECT coalesce(sum(length(image)),0) FROM patient_images
                                     WHERE citizen=? AND record_id<>?""", (who, str(record_id))).fetchone()[0]
                if used + len(image) > 20_000_000:
                    raise HTTPException(413, "Photo storage is full. Remove an older photo first")
                db.execute("""INSERT INTO patient_images VALUES(?,?,?) ON CONFLICT(citizen,record_id)
                              DO UPDATE SET image=excluded.image""", (who, str(record_id), image))
            elif row["has_image"]:
                db.execute("DELETE FROM patient_images WHERE citizen=? AND record_id=?", (who, str(record_id)))
            else:
                return response_record(db, who, record_id)
            db.execute("UPDATE patient_records SET has_image=?,revision=revision+1,updated_at=? WHERE citizen=? AND id=?",
                       (int(image is not None), datetime.now(timezone.utc).isoformat(), who, str(record_id)))
            return response_record(db, who, record_id)

    @router.put("/{record_id}/image")
    async def attach(record_id: UUID, request: Request, revision: int = Query(ge=1), consent: bool = False,
                     dg_session=Depends(session)):
        with closing(connect()) as db:
            record(db, owner(db, dg_session), record_id, revision)
        if not consent:
            raise HTTPException(422, "Confirm saving this photo")
        raw = await read_photo_bytes(request, 5_000_000)
        image = await run_in_threadpool(prepare_image, raw)
        return await run_in_threadpool(change_image, dg_session, record_id, revision, image)

    @router.get("/{record_id}/image")
    def image(record_id: UUID, dg_session=Depends(session)):
        with closing(connect()) as db:
            who = owner(db, dg_session)
            photo = db.execute("SELECT image FROM patient_images WHERE citizen=? AND record_id=?", (who, str(record_id))).fetchone()
            if not photo:
                raise HTTPException(404, "Photo unavailable")
            return Response(photo[0], media_type="image/jpeg")

    @router.delete("/{record_id}/image")
    def remove_image(record_id: UUID, revision: int = Query(ge=1), dg_session=Depends(session)):
        return change_image(dg_session, record_id, revision, None)

    return router
