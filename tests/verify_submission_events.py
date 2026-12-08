"""Check the isolated stock event experiment against a running disposable Kafka broker."""

import argparse
import importlib.util
from pathlib import Path
import sqlite3
import unittest


ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("submission_stock_probe", ROOT / "docs/hackathon/submission/events/probe.py")
probe = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(probe)


class StockEventChecks(unittest.TestCase):
    broker = "127.0.0.1:19092"

    def test_failed_outbox_insert_leaves_the_last_committed_stock(self):
        with sqlite3.connect(":memory:") as db:
            db.execute("CREATE TABLE stock (shop_pack TEXT PRIMARY KEY, status TEXT)")
            db.execute("CREATE TABLE outbox (id TEXT PRIMARY KEY, shop TEXT, payload TEXT)")
            probe.record_report(db, "stock-1", "demo-shop", "23", "available")
            with self.assertRaises(sqlite3.IntegrityError):
                probe.record_report(db, "stock-1", "demo-shop", "23", "sold_out")
            self.assertEqual(db.execute("SELECT * FROM stock").fetchall(), [("demo-shop/23", "available")])
            self.assertEqual(db.execute("SELECT count(*) FROM outbox").fetchone()[0], 1)

    def test_independent_readers_and_replay(self):
        result = probe.run(self.broker)
        for reader in ("quotes", "district"):
            self.assertEqual(result[reader], {"received": 4, "applied": 3})
        self.assertEqual(result["district_replay"], {"received": 4, "applied": 0})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--broker", default=StockEventChecks.broker)
    StockEventChecks.broker = parser.parse_args().broker
    unittest.main(argv=["verify_submission_events.py"], verbosity=2)
