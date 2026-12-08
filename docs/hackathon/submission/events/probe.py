"""Exercise a stock outbox, two Kafka consumer groups and a replay on a local test broker."""
import argparse
from contextlib import closing
import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory
from time import monotonic
from uuid import uuid4

from kafka import KafkaAdminClient, KafkaConsumer, KafkaProducer
from kafka.admin import NewTopic


def record_report(db, event_id, shop, product, status):
    key = f"{shop}/{product}"
    with db:
        db.execute("INSERT OR REPLACE INTO stock VALUES (?, ?)", (key, status))
        payload = json.dumps({"event_id": event_id, "shop_pack": key, "status": status})
        db.execute("INSERT INTO outbox VALUES (?, ?, ?)", (event_id, key, payload))


def consume(server, topic, reader, db, count, replay=False):
    consumer = KafkaConsumer(topic, bootstrap_servers=server, group_id=f"{topic}-{reader}",
                             auto_offset_reset="earliest", enable_auto_commit=False)
    received = applied = 0
    try:
        deadline = monotonic() + 30
        if replay:
            while not consumer.assignment() and monotonic() < deadline:
                consumer.poll(timeout_ms=250)
            consumer.seek_to_beginning(*consumer.assignment())
        while received < count and monotonic() < deadline:
            for batch in consumer.poll(timeout_ms=500).values():
                for message in batch:
                    event = json.loads(message.value)
                    with db:
                        inserted = db.execute("INSERT OR IGNORE INTO seen VALUES (?, ?)",
                                              (reader, event["event_id"])).rowcount
                        if inserted:
                            db.execute("INSERT OR REPLACE INTO view VALUES (?, ?, ?)",
                                       (reader, event["shop_pack"], event["status"]))
                        applied += inserted
                    received += 1
        if received != count:
            raise RuntimeError(f"{reader} received {received} of {count} records")
        consumer.commit()
    finally:
        consumer.close()
    return {"received": received, "applied": applied}


def run(server):
    topic = "dawaghar-stock-" + uuid4().hex[:12]
    admin = KafkaAdminClient(bootstrap_servers=server)
    try:
        admin.create_topics([NewTopic(topic, num_partitions=3, replication_factor=1)])
        with TemporaryDirectory() as directory, closing(sqlite3.connect(Path(directory) / "shop.db")) as db:
            db.executescript("""
                CREATE TABLE stock (shop_pack TEXT PRIMARY KEY, status TEXT NOT NULL);
                CREATE TABLE outbox (event_id TEXT PRIMARY KEY, shop_pack TEXT, payload TEXT);
                CREATE TABLE seen (reader TEXT, event_id TEXT, PRIMARY KEY (reader, event_id));
                CREATE TABLE view (reader TEXT, shop_pack TEXT, status TEXT,
                                   PRIMARY KEY (reader, shop_pack));
            """)
            record_report(db, "s1", "sample-a", "23", "available")
            record_report(db, "s2", "sample-b", "23", "sold_out")
            record_report(db, "s3", "sample-a", "23", "sold_out")
            rows = db.execute("SELECT shop_pack, payload FROM outbox ORDER BY rowid").fetchall()
            producer = KafkaProducer(bootstrap_servers=server, acks="all")
            try:
                for key, event in [*rows, rows[-1]]:
                    producer.send(topic, key=key.encode(), value=event.encode()).get(timeout=15)
            finally:
                producer.close()
            result = {reader: consume(server, topic, reader, db, 4) for reader in ("quotes", "district")}
            result["district_replay"] = consume(server, topic, "district", db, 4, replay=True)
            for reader in ("quotes", "district"):
                state = dict(db.execute("SELECT shop_pack, status FROM view WHERE reader=?", (reader,)))
                assert state == {"sample-a/23": "sold_out", "sample-b/23": "sold_out"}
            assert result["quotes"] == result["district"] == {"received": 4, "applied": 3}
            assert result["district_replay"] == {"received": 4, "applied": 0}
            return result
    finally:
        admin.delete_topics([topic])
        admin.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--broker", default="127.0.0.1:19092")
    print(json.dumps(run(parser.parse_args().broker), indent=2))
