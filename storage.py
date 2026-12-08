"""Operational connections. The read-only public medicine index stays local to each worker."""
import os
import sqlite3
from functools import lru_cache
from pathlib import Path

from psycopg import pq
from psycopg_pool import ConnectionPool


def postgres_url():
    url = os.getenv("DAWAGHAR_DATABASE_URL", "").strip()
    if url and not url.startswith(("postgresql://", "postgres://")):
        raise ValueError("DAWAGHAR_DATABASE_URL must be a PostgreSQL connection URL")
    return url


class Row(dict):
    def __init__(self, columns, values):
        self.values_by_position = values
        super().__init__(zip(columns, values))

    def __getitem__(self, key):
        if isinstance(key, int):
            return self.values_by_position[key]
        return super().__getitem__(key)


def row_factory(cursor):
    names = [col.name for col in cursor.description or ()]
    return lambda values: Row(names, values)


@lru_cache(maxsize=1)
def pool_for(url):
    return ConnectionPool(url, min_size=0, max_size=int(os.getenv("DAWAGHAR_DB_POOL_SIZE", "8")),
                          timeout=10, kwargs={"autocommit": True, "row_factory": row_factory,
                          "options": "-c search_path=dawaghar", "connect_timeout": 5},
                          check=ConnectionPool.check_connection)


class PostgresConnection:
    def __init__(self, pool):
        self.pool = pool
        self.raw = pool.getconn()

    def execute(self, sql, args=()):
        if sql == "BEGIN":
            sql = "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
        if args:
            return self.raw.execute(sql.replace("%", "%%").replace("?", "%s"), args)
        return self.raw.execute(sql)

    def executemany(self, sql, rows):
        with self.raw.cursor() as cur:
            cur.executemany(sql.replace("%", "%%").replace("?", "%s"), rows)

    def __enter__(self):
        self.transaction = self.raw.transaction()
        self.transaction.__enter__()
        return self

    def __exit__(self, *exc):
        return self.transaction.__exit__(*exc)

    def close(self):
        try:
            if self.raw.info.transaction_status in (pq.TransactionStatus.INTRANS, pq.TransactionStatus.INERROR):
                self.raw.rollback()
        finally:
            self.pool.putconn(self.raw)


def connect_database(sqlite_path, url):
    if url:
        return PostgresConnection(pool_for(url))
    db = sqlite3.connect(sqlite_path, timeout=8)
    db.row_factory = sqlite3.Row
    return db


def initialize_postgres():
    import psycopg
    with psycopg.connect(postgres_url(), connect_timeout=8) as db:
        db.execute("SELECT pg_advisory_xact_lock(168436771, 1)")
        db.execute("CREATE SCHEMA IF NOT EXISTS dawaghar")
        db.execute("SET LOCAL search_path TO dawaghar")
        db.execute("CREATE TABLE IF NOT EXISTS schema_versions(version integer PRIMARY KEY)")
        if not db.execute("SELECT 1 FROM schema_versions WHERE version=1").fetchone():
            db.execute(Path(__file__).with_name("postgres_schema.sql").read_text(encoding="utf-8"))
            db.execute("INSERT INTO schema_versions VALUES(1)")


def begin_write(db, key=None):
    if isinstance(db, sqlite3.Connection):
        db.execute("BEGIN IMMEDIATE")
    elif key is not None:
        lock_write(db, key)


def lock_write(db, key):
    if isinstance(db, PostgresConnection):
        db.execute("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", (str(key),))
