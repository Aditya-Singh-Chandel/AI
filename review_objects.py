"""Private object storage for explicit pharmacist-review crops, with a durable deletion queue."""
from contextlib import closing
from functools import lru_cache
import os
import secrets
import time

from fastapi import HTTPException

PREFIX = b"dg-review-s3/"
REVIEW_SECS = 900


@lru_cache(maxsize=1)
def client():
    import boto3
    from botocore.config import Config
    return boto3.client("s3", endpoint_url=os.getenv("DAWAGHAR_S3_ENDPOINT") or None,
                        config=Config(connect_timeout=3,read_timeout=6,retries={"total_max_attempts":2}))


@lru_cache(maxsize=4)
def check_bucket(bucket):
    # An unversioned bucket permits a retry to erase even an upload whose acknowledgement was lost.
    if client().get_bucket_versioning(Bucket=bucket).get("Status"):
        raise ValueError("Use an unversioned, private temporary review bucket")


def store(connect, image):
    bucket = os.getenv("DAWAGHAR_REVIEW_BUCKET")
    if not bucket:
        return image
    from botocore.exceptions import BotoCoreError, ClientError
    key = "dawaghar/reviews/" + secrets.token_hex(32)
    try:
        check_bucket(bucket)
        with closing(connect()) as db, db:
            db.execute("INSERT INTO review_objects(object_key,bucket,expires) VALUES(?,?,?)",
                       (key,bucket,time.time()+REVIEW_SECS))
        client().put_object(Bucket=bucket,Key=key,Body=image,ContentType="image/jpeg",ServerSideEncryption="AES256",
                            CacheControl="no-store")
    except (BotoCoreError,ClientError,ValueError) as exc:
        raise HTTPException(503,"Private review storage unavailable. Retry or use the medicine search.") from exc
    return PREFIX + key.encode("ascii")


def release(db, value):
    if value and bytes(value).startswith(PREFIX):
        db.execute("UPDATE review_objects SET expires=? WHERE object_key=?", (time.time(),bytes(value)[len(PREFIX):].decode("ascii")))


def read(db, value):
    value = bytes(value)
    if not value.startswith(PREFIX):
        return value
    from botocore.exceptions import BotoCoreError, ClientError
    key = value[len(PREFIX):].decode("ascii")
    row = db.execute("SELECT bucket FROM review_objects WHERE object_key=? AND expires>?",(key,time.time())).fetchone()
    if not row:
        raise HTTPException(404)
    try:
        with closing(client().get_object(Bucket=row["bucket"],Key=key)["Body"]) as body:
            return body.read()
    except (ClientError,BotoCoreError) as exc:
        raise HTTPException(503,"Private review storage unavailable") from exc


def purge(connect):
    with closing(connect()) as db:
        rows = db.execute("SELECT object_key,bucket FROM review_objects WHERE expires<=? ORDER BY expires LIMIT 64",
                          (time.time(),)).fetchall()
    if not rows:
        return
    from botocore.exceptions import BotoCoreError, ClientError
    for row in rows:
        try:
            client().delete_object(Bucket=row["bucket"],Key=row["object_key"])
        except (BotoCoreError,ClientError):
            continue
        with closing(connect()) as db, db:
            db.execute("DELETE FROM review_objects WHERE object_key=?", (row["object_key"],))
