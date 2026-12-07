"""Short-lived handwriting review in one running pilot process."""
import asyncio
import threading
import time
from contextlib import closing
from dataclasses import dataclass
from uuid import UUID

from fastapi import APIRouter, Header, HTTPException, Request, Response
from pydantic import BaseModel, Field


LIFETIME = 15 * 60


class Answer(BaseModel):
    product: int | None = Field(default=None, ge=0)
    units: int | None = Field(default=None, ge=1, le=999)


@dataclass
class Review:
    id: UUID
    expires: float
    image: bytes | None
    status: str = "pending"
    product: int | None = None
    units: int | None = None

    def summary(self):
        return {"id": str(self.id), "status": self.status, "expires": self.expires,
                "product": self.product, "units": self.units}


def routes(connect, room_exists, authorize, read_bytes, prepare_image, catalog):
    router = APIRouter(prefix="/api/{room}/line-review")
    active = {}
    lock = threading.Lock()

    def current(room):
        item = active.get(room)
        if item and time.time() >= item.expires:
            active.pop(room)
            return None
        return item

    def locate(room, review_id):
        item = current(room)
        if not item or item.id != review_id:
            raise HTTPException(404, "Review ended")
        return item

    def check_room(room, operator=None):
        with closing(connect()) as db:
            if operator is None:
                room_exists(db, room)
            else:
                authorize(db, room, operator)

    def signal(room):
        with closing(connect()) as db, db:
            db.execute("UPDATE rooms SET revision=revision+1 WHERE id=?", (room,))

    def expire(room, review_id):
        with lock:
            item = active.get(room)
            if not item or item.id != review_id:
                return
            active.pop(room)
        signal(room)

    @router.get("")
    def state(room: str, response: Response):
        check_room(room)
        response.headers["Cache-Control"] = "no-store"
        with lock:
            item = current(room)
            return item.summary() if item else None

    @router.post("/{review_id}")
    async def submit(room: str, review_id: UUID, request: Request):
        check_room(room)
        raw = await read_bytes(request, 1_000_000)
        image = prepare_image(raw, max_side=1100)
        with lock:
            item = current(room)
            if item and item.id != review_id:
                raise HTTPException(409, "Finish or cancel the current review")
            if item:
                return item.summary()
            item = Review(review_id, time.time() + LIFETIME, image)
            active[room] = item
        asyncio.get_running_loop().call_later(LIFETIME, expire, room, review_id)
        signal(room)
        return item.summary()

    @router.get("/{review_id}/image")
    def preview(room: str, review_id: UUID, x_operator: str = Header(default="")):
        check_room(room, x_operator)
        with lock:
            image = locate(room, review_id).image
        if image is None:
            raise HTTPException(410, "Image released")
        return Response(image, media_type="image/jpeg", headers={"Cache-Control": "no-store"})

    @router.post("/{review_id}/answer")
    def answer(room: str, review_id: UUID, answer: Answer, x_operator: str = Header(default="")):
        check_room(room, x_operator)
        if ((answer.product is None) != (answer.units is None)
                or answer.product is not None and answer.product >= len(catalog)):
            raise HTTPException(422, "Choose the exact presentation and a verified tablet count")
        with lock:
            item = locate(room, review_id)
            if item.status != "pending":
                if (item.product, item.units) != (answer.product, answer.units):
                    raise HTTPException(409, "This line already has a reply")
                return item.summary()
            item.product, item.units = answer.product, answer.units
            item.status = "clarify" if answer.product is None else "reviewed"
            item.image = None
            result = item.summary()
        signal(room)
        return result

    @router.delete("/{review_id}")
    def end(room: str, review_id: UUID):
        check_room(room)
        with lock:
            item = current(room)
            if item and item.id == review_id:
                active.pop(room)
                removed = True
            else:
                removed = False
        if removed:
            signal(room)
        return {"removed": removed}

    return router

