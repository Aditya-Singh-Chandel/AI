"""Copy a consistent DawaGhar SQLite snapshot into an empty PostgreSQL installation."""
import argparse
from pathlib import Path
import sqlite3

from dotenv import load_dotenv
import psycopg
from psycopg import sql

from storage import initialize_postgres, postgres_url


def migrate(source):
    source = Path(source).resolve(strict=True)
    if not postgres_url():
        raise ValueError("Set DAWAGHAR_DATABASE_URL to the destination database")
    initialize_postgres()
    src = sqlite3.connect(source.as_uri() + "?mode=ro", uri=True)
    try:
        src.execute("BEGIN")
        with psycopg.connect(postgres_url()) as dst:
            dst.execute("SET LOCAL search_path TO dawaghar")
            tables = [row[0] for row in dst.execute("""SELECT tablename FROM pg_tables
                     WHERE schemaname='dawaghar' AND tablename<>'schema_versions' ORDER BY tablename""")]
            src_tables = {row[0] for row in src.execute("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'")}
            if not src_tables.issubset(tables) or set(tables)-src_tables-{"nearby_checks","partner_locality","review_objects"}:
                raise ValueError("SQLite tables differ from the installed schema. Run the current SQLite app on a backup first.")
            dst.execute(sql.SQL("LOCK TABLE {} IN ACCESS EXCLUSIVE MODE").format(
                sql.SQL(", ").join(map(sql.Identifier, tables))))
            for table in tables:
                if dst.execute(sql.SQL("SELECT 1 FROM {} LIMIT 1").format(sql.Identifier(table))).fetchone():
                    raise ValueError("The destination already contains DawaGhar records. Use an empty database.")
            counts = {}
            for table in tables:
                if table not in src_tables:
                    counts[table] = 0
                    continue
                columns = [row[0] for row in dst.execute("""SELECT column_name FROM information_schema.columns
                           WHERE table_schema='dawaghar' AND table_name=%s ORDER BY ordinal_position""", (table,))]
                source_columns = {row[1] for row in src.execute(f'PRAGMA table_info("{table}")')}
                if set(columns) != source_columns:
                    raise ValueError(f"Schema mismatch for {table}. Upgrade the SQLite source first.")
                fields = ", ".join('"'+name+'"' for name in columns)
                with dst.cursor().copy(sql.SQL("COPY {} ({}) FROM STDIN").format(
                        sql.Identifier(table), sql.SQL(", ").join(map(sql.Identifier, columns)))) as copy:
                    for row in src.execute(f'SELECT {fields} FROM "{table}"'):
                        copy.write_row(row)
                count = src.execute(f'SELECT COUNT(*) FROM "{table}"').fetchone()[0]
                if dst.execute(sql.SQL("SELECT COUNT(*) FROM {}").format(sql.Identifier(table))).fetchone()[0] != count:
                    raise ValueError(f"Row count mismatch for {table}")
                counts[table] = count
            for table in ("checks", "citizens", "partners", "partner_requests", "saved_medicines"):
                high = src.execute(f'SELECT COALESCE(MAX(id),0) FROM "{table}"').fetchone()[0]
                if table == "partner_requests":
                    seq = src.execute("SELECT seq FROM sqlite_sequence WHERE name='partner_requests'").fetchone()
                    high = max(high, seq[0] if seq else 0,
                               src.execute("SELECT COALESCE(MAX(request_id),0) FROM partner_stock_reports").fetchone()[0])
                # RESTART is transactional, including when a subsequent table fails.
                dst.execute(sql.SQL("ALTER TABLE {} ALTER COLUMN id RESTART WITH {}").format(
                    sql.Identifier(table), sql.Literal(high + 1)))
        return counts
    finally:
        src.close()


if __name__ == "__main__":
    load_dotenv(Path(__file__).with_name(".env"), encoding="utf-8-sig")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--from-sqlite", required=True, type=Path)
    args = parser.parse_args()
    for name, count in migrate(args.from_sqlite).items():
        print(f"{name}  {count} rows")
