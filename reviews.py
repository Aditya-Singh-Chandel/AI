"""Expiring image reviews shared between workers on the same SQLite database."""
import time
from contextlib import closing
from uuid import UUID

from fastapi import APIRouter, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field
from infrastructure import wake
from storage import begin_write, postgres_url

LIFETIME = 15 * 60


class Answer(BaseModel):
    product: int | None = Field(default=None, ge=0)
    units: int | None = Field(default=None, ge=1, le=999)


def routes(connect, room_exists, authorize, read_bytes, prepare_image, catalog):
    router = APIRouter(prefix="/api/{room}/line-review")
    if not postgres_url():
        with closing(connect()) as db:
            db.execute("""CREATE TABLE IF NOT EXISTS line_reviews(room TEXT PRIMARY KEY,id TEXT,expires REAL,
                       image BLOB,status TEXT,product INTEGER,units INTEGER)""")

    def current(db,room):
        db.execute("DELETE FROM line_reviews WHERE expires<=?", (time.time(),))
        return db.execute("SELECT id,expires,status,product,units FROM line_reviews WHERE room=?", (room,)).fetchone()

    def changed(db,room):
        db.execute("UPDATE rooms SET revision=revision+1 WHERE id=?", (room,))

    @router.get("")
    def state(room: str, response: Response):
        response.headers["Cache-Control"]="no-store"
        with closing(connect()) as db, db:
            room_exists(db,room)
            item = current(db,room)
            return dict(item) if item else None

    @router.post("/{review_id}")
    async def submit(room: str, review_id: UUID, request: Request):
        with closing(connect()) as db:
            room_exists(db, room)
        image = prepare_image(await read_bytes(request,1_000_000),max_side=1100)
        with closing(connect()) as db, db:
            begin_write(db, "room:"+room)
            room_exists(db,room)
            item = current(db,room)
            if item and item["id"]!=str(review_id):
                raise HTTPException(409,"Finish or cancel the current review")
            if not item:
                db.execute("INSERT INTO line_reviews VALUES(?,?,?,?,'pending',NULL,NULL)",
                           (room,str(review_id),time.time()+LIFETIME,image))
                changed(db,room)
            result = dict(current(db,room))
        wake(room)
        return result

    @router.get("/{review_id}/image")
    def preview(room: str, review_id: UUID, x_operator: str=Header("")):
        with closing(connect()) as db:
            authorize(db,room,x_operator)
            row=db.execute("SELECT image FROM line_reviews WHERE room=? AND id=? AND expires>?",
                           (room,str(review_id),time.time())).fetchone()
        if not row:
            raise HTTPException(404,"Review ended")
        if not row["image"]:
            raise HTTPException(410,"Image released")
        return Response(row["image"],media_type="image/jpeg",headers={"Cache-Control":"no-store"})

    @router.post("/{review_id}/answer")
    def answer(room: str, review_id: UUID, answer: Answer, x_operator: str=Header("")):
        if ((answer.product is None)!=(answer.units is None)
                or answer.product is not None and answer.product>=len(catalog)):
            raise HTTPException(422,"Choose the exact tablet and count")
        with closing(connect()) as db, db:
            begin_write(db, "room:"+room)
            authorize(db,room,x_operator)
            row=current(db,room)
            if not row or row["id"]!=str(review_id):
                raise HTTPException(404,"Review ended")
            if row["status"]!="pending":
                if (row["product"],row["units"])!=(answer.product,answer.units):
                    raise HTTPException(409,"Already answered")
                return dict(row)
            db.execute("UPDATE line_reviews SET status=?,product=?,units=?,image=NULL WHERE room=?",
                       ("clarify" if answer.product is None else "reviewed",answer.product,answer.units,room))
            changed(db,room)
            result=dict(current(db,room))
        wake(room)
        return result

    @router.delete("/{review_id}")
    def end(room: str, review_id: UUID):
        with closing(connect()) as db, db:
            room_exists(db,room)
            removed=db.execute("DELETE FROM line_reviews WHERE room=? AND id=?", (room,str(review_id))).rowcount
            if removed:
                changed(db,room)
        wake(room)
        return {"removed":bool(removed)}
    return router
