"""Shared cache, durable quotas and low-frequency cross-worker event reconciliation."""
import asyncio
from contextlib import suppress
import hashlib
import json
import os
import threading
import time
from collections import defaultdict
from contextlib import asynccontextmanager, closing
from functools import lru_cache

from fastapi import HTTPException
from redis import Redis, RedisError
from storage import begin_write, lock_write


@lru_cache(maxsize=1)
def redis_client(url):
    return Redis.from_url(url, socket_connect_timeout=0.25, socket_timeout=0.4, max_connections=32)


def cached(namespace, identity, compute, ttl=1800):
    url = os.getenv("DAWAGHAR_REDIS_URL")
    if not url:
        return compute()
    key = "dg:v3:" + namespace + ":" + hashlib.sha256(identity.encode()).hexdigest()
    try:
        client = redis_client(url)
        value = client.get(key)
        if value is not None:
            return json.loads(value)
    except (RedisError, ValueError):
        return compute()
    result = compute()
    try:
        client.setex(key, ttl, json.dumps(result, ensure_ascii=False))
    except RedisError:
        pass
    return result


def quota(connect, request, scope, maximum, window=3600):
    now = int(time.time())
    identities = [("ip", request.client.host if request.client else "local")]
    cookie = request.cookies.get("dg_session") or request.cookies.get("dg_reader")
    if cookie:
        identities.append(("session", cookie))
    with closing(connect()) as db, db:
        begin_write(db)
        db.execute("DELETE FROM usage_limits WHERE expires<=?", (now,))
        for kind, identity in identities:
            key = hashlib.sha256(f"{scope}/{kind}/{identity}".encode()).hexdigest()
            lock_write(db, "quota:"+key)
            row = db.execute("SELECT count,expires FROM usage_limits WHERE identity=?", (key,)).fetchone()
            if row and row["count"] >= maximum:
                raise HTTPException(429, "Request limit reached", headers={"Retry-After": str(max(1,row["expires"]-now))})
            db.execute("""INSERT INTO usage_limits VALUES(?,1,?) ON CONFLICT(identity)
                          DO UPDATE SET count=usage_limits.count+1""", (key, now+window))


_listeners = defaultdict(set)
_lock = threading.Lock()
_origin = os.urandom(12).hex()


def operational_namespace():
    identity = os.getenv("DAWAGHAR_DATABASE_URL") or os.path.abspath(os.getenv("DAWAGHAR_DB") or "pilot.sqlite3")
    return "dg:ops:"+hashlib.sha256(identity.encode()).hexdigest()[:20]


def cooldown_keys(shops, formulation):
    return {s:operational_namespace()+f":ping:{s}:{formulation}" for s in shops}


def cached_cooldowns(shops, formulation):
    url = os.getenv("DAWAGHAR_REDIS_URL")
    keys = cooldown_keys(shops,formulation)
    if not url or not keys:
        return set()
    try:
        return {s for s,value in zip(keys,redis_client(url).mget(list(keys.values()))) if value}
    except (RedisError,ValueError):
        return set()


def remember_cooldowns(shops, formulation, until):
    url = os.getenv("DAWAGHAR_REDIS_URL")
    if not url or not shops:
        return
    try:
        with redis_client(url).pipeline(transaction=False) as pipe:
            for key in cooldown_keys(shops,formulation).values():
                pipe.set(key,"1",exat=int(until))
            pipe.execute()
    except (RedisError,ValueError):
        pass


@asynccontextmanager
async def listen(channel):
    event = asyncio.Event()
    subscription = (asyncio.get_running_loop(), event)
    with _lock:
        _listeners[channel].add(subscription)
    try:
        yield event
    finally:
        with _lock:
            _listeners[channel].discard(subscription)
            if not _listeners[channel]:
                del _listeners[channel]


def _notify_local(channel):
    with _lock:
        listeners = list(_listeners.get(channel, ()))
    for loop, event in listeners:
        if not loop.is_closed():
            loop.call_soon_threadsafe(event.set)


def wake(channel):
    _notify_local(channel)
    url = os.getenv("DAWAGHAR_REDIS_URL")
    if url:
        try:
            redis_client(url).publish(operational_namespace()+":events",json.dumps([_origin,channel]))
        except (RedisError,ValueError):
            pass


async def relay_events():
    from redis.asyncio import Redis as AsyncRedis
    url = os.getenv("DAWAGHAR_REDIS_URL")
    if not url:
        return
    while True:
        try:
            async with AsyncRedis.from_url(url,socket_connect_timeout=2,health_check_interval=20) as client:
                async with client.pubsub() as feed:
                    await feed.subscribe(operational_namespace()+":events")
                    async for message in feed.listen():
                        if message["type"]!="message":
                            continue
                        with suppress(ValueError,TypeError):
                            origin, channel = json.loads(message["data"])
                            if origin!=_origin:
                                _notify_local(tuple(channel) if isinstance(channel,list) else channel)
        except (RedisError,OSError,ValueError):
            await asyncio.sleep(3)
