"""Start DawaGhar's private Docker database or copy its existing PostgreSQL schemas."""
import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
from hashlib import sha256
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import tempfile
from urllib.parse import quote

from dotenv import dotenv_values
import psycopg
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict

ROOT = Path(__file__).resolve().parents[1]
PRIVATE = ROOT / ".local" / "postgres"
SCHEMAS = ("dawaghar", "dawaghar_public")


def private_password(name):
    path = PRIVATE / name
    try:
        with path.open("x", encoding="ascii") as target:
            target.write(secrets.token_hex(32))
    except FileExistsError:
        pass
    value = path.read_text(encoding="ascii").strip()
    if not re.fullmatch("[a-f0-9]{64}", value):
        raise ValueError(f"Invalid or incomplete local Docker secret in {name}.")
    return value


def start(settings):
    PRIVATE.mkdir(mode=0o700, parents=True, exist_ok=True)
    private_password("admin-password")
    password = quote(private_password("app-password"), safe="")
    port = int(os.environ.get("DAWAGHAR_PG_PORT") or settings.get("DAWAGHAR_PG_PORT") or 55432)
    if not 1 <= port <= 65535:
        raise ValueError("Choose a valid local PostgreSQL port.")
    docker_url = f"postgresql://dawaghar_app:{password}@postgres:5432/dawaghar"
    local_url = f"postgresql://dawaghar_app:{password}@127.0.0.1:{port}/dawaghar"
    subprocess.run(["docker", "compose", "-f", "compose.yaml", "-f", "compose.postgres.yaml",
                    "up", "-d", "--wait", "postgres"], cwd=ROOT, check=True,
                   env={**os.environ, "DAWAGHAR_DOCKER_DATABASE_URL": docker_url})
    with psycopg.connect(local_url, connect_timeout=5) as db:
        version = db.execute("SELECT extversion FROM pg_extension WHERE extname='vector'").fetchone()
        if not version:
            raise ValueError("The selected volume has no pgvector extension.")
    print(f"Docker PostgreSQL is ready on loopback port {port} with pgvector {version[0]}.", flush=True)
    return local_url, docker_url


@contextmanager
def utility_connection(url):
    options = conninfo_to_dict(url)
    password = options.pop("password", None)
    if any("\n" in value or "\r" in value for value in options.values()):
        raise ValueError("Unsupported multiline libpq setting.")
    with tempfile.TemporaryDirectory(dir=PRIVATE) as directory:
        service = Path(directory) / "pg_service.conf"
        service.write_text("[migration]\n" + "".join(f"{k}={v}\n" for k, v in options.items()), encoding="utf8")
        env = {**os.environ, "PGSERVICEFILE": str(service), "PGSERVICE": "migration"}
        if password is not None:
            env["PGPASSWORD"] = password
        yield env


def utility(name, major):
    candidates = [Path(location) for directory in os.get_exec_path()
                  if (location := shutil.which(name, path=directory))]
    directories = [
        Path(os.environ.get("ProgramFiles", "C:/Program Files")) / "PostgreSQL" / str(major) / "bin",
        Path(f"/usr/lib/postgresql/{major}/bin"), Path(f"/usr/pgsql-{major}/bin"),
        Path(f"/opt/homebrew/opt/postgresql@{major}/bin"), Path(f"/usr/local/opt/postgresql@{major}/bin"),
    ]
    candidates.extend(directory / (name + (".exe" if os.name == "nt" else "")) for directory in directories)
    for path in dict.fromkeys(candidates):
        if not path.is_file():
            continue
        try:
            version = subprocess.check_output([str(path), "--version"], text=True, timeout=5)
        except (OSError, subprocess.SubprocessError):
            continue
        if re.search(rf"PostgreSQL\) {major}(?:\.|\s|$)", version):
            return str(path)
    raise ValueError(f"Install PostgreSQL {major} client tools. {name} must match the Docker server's major version.")


def relations(db):
    return db.execute("""SELECT n.nspname,c.relname,c.relkind::text FROM pg_class c
        JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=ANY(%s)
        AND c.relkind IN ('r','p','S') ORDER BY 1,2""", (list(SCHEMAS),)).fetchall()


def extension_locations(db):
    return dict(db.execute("""SELECT e.extname,n.nspname FROM pg_catalog.pg_extension e
        JOIN pg_catalog.pg_namespace n ON n.oid=e.extnamespace WHERE e.extname IN ('vector','pg_trgm')"""))


def align_extensions(destination, source_locations, installed):
    moves = [(name, schema) for name, schema in source_locations.items() if installed.get(name) != schema]
    if not moves:
        return
    # The archive uses schema-qualified vector types, operators and index operator classes.
    # Only the new dedicated database's provisioning role may relocate these extensions.
    password = (PRIVATE / "admin-password").read_text(encoding="ascii").strip()
    with psycopg.connect(destination, user="postgres", password=password) as db:
        for name, schema in moves:
            identifier = sql.Identifier(schema)
            db.execute(sql.SQL("CREATE SCHEMA IF NOT EXISTS {}").format(identifier))
            db.execute(sql.SQL("ALTER EXTENSION {} SET SCHEMA {}").format(sql.Identifier(name), identifier))
            db.execute(sql.SQL("GRANT USAGE ON SCHEMA {} TO dawaghar_app").format(identifier))


def fingerprint(url):
    tables, sequences = {}, {}
    with psycopg.connect(url) as db:
        db.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        db.execute("SET LOCAL timezone='UTC'")
        db.execute("SET LOCAL datestyle='ISO, YMD'")
        db.execute("SET LOCAL bytea_output='hex'")
        for schema, name, kind in relations(db):
            table = sql.Identifier(schema, name)
            if kind == "S":
                sequences[(schema, name)] = db.execute(
                    sql.SQL("SELECT last_value,is_called FROM {}").format(table)).fetchone()
                continue
            count = db.execute(sql.SQL("SELECT count(*) FROM {}").format(table)).fetchone()[0]
            digest = sha256()
            # The byte order is independent of each operating system's database collation.
            statement = sql.SQL("""COPY (SELECT to_jsonb(t)::text COLLATE "C" AS row_data
                FROM {} t ORDER BY row_data) TO STDOUT WITH (ENCODING 'UTF8')""").format(table)
            with db.cursor().copy(statement) as stream:
                for block in stream:
                    digest.update(block)
            tables[(schema, name)] = (count, digest.hexdigest())
    return tables, sequences


def switch_settings(original, local_url, docker_url, backup):
    path = ROOT / ".env"
    if path.read_bytes() != original:
        raise ValueError("The private .env changed during the copy. The connection was left in place.")
    text = original.decode("utf-8-sig")
    newline = "\r\n" if "\r\n" in text else "\n"
    for key, value in (("DAWAGHAR_DATABASE_URL", local_url), ("DAWAGHAR_DOCKER_DATABASE_URL", docker_url)):
        pattern = rf"(?m)^(?:export[ \t]+)?{key}[ \t]*=[^\r\n]*"
        text, matches = re.subn(pattern, lambda _: f"{key}={value}", text)
        if not matches:
            text = text.rstrip("\r\n") + newline + f"{key}={value}" + newline
    backup.write_bytes(original)
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".env.", delete=False) as replacement:
        if original.startswith(b"\xef\xbb\xbf"):
            replacement.write(b"\xef\xbb\xbf")
        replacement.write(text.encode("utf8"))
        replacement.flush()
        os.fsync(replacement.fileno())
    os.replace(replacement.name, path)


def migrate(source, destination, docker_url, original):
    if source == destination:
        print("The private .env already uses this Docker database.")
        return
    with psycopg.connect(destination) as db:
        if relations(db):
            raise ValueError("The Docker destination already contains DawaGhar tables. A fresh volume is required for a copy.")
        installed = extension_locations(db)
        major = db.info.server_version // 10000
    with psycopg.connect(source) as db:
        if not db.execute("SELECT to_regclass('dawaghar.schema_versions')").fetchone()[0]:
            raise ValueError("The source does not contain a DawaGhar PostgreSQL installation.")
        if db.info.server_version // 10000 > major:
            raise ValueError("Use a Docker PostgreSQL major version at least as new as the source database.")
        source_locations = extension_locations(db)
    dump, restore = utility("pg_dump", major), utility("pg_restore", major)
    align_extensions(destination, source_locations, installed)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    folder = PRIVATE / ("migration-" + stamp)
    folder.mkdir(mode=0o700)
    archive = folder / "dawaghar.dump"
    with utility_connection(source) as env:
        subprocess.run([dump, "-Fc", "--no-owner", "--no-privileges", "--lock-wait-timeout=15s",
                        "-n", SCHEMAS[0], "-n", SCHEMAS[1], "-f", str(archive)], env=env, check=True)
    listing = subprocess.check_output([restore, "--list", str(archive)])
    # The image provisions the two schemas and their extensions with the required owners.
    skip = rb"^\d+; \d+ \d+ SCHEMA - (?:dawaghar|dawaghar_public) "
    toc = folder / "restore.list"
    toc.write_bytes(b"".join(line for line in listing.splitlines(keepends=True) if not re.match(skip, line)))
    with utility_connection(destination) as env:
        subprocess.run([restore, "--dbname=service=migration", "--single-transaction", "--no-owner",
                        "--no-privileges", "--use-list", str(toc), str(archive)], env=env, check=True)
    original_tables, original_sequences = fingerprint(source)
    copied_tables, copied_sequences = fingerprint(destination)
    if original_tables != copied_tables or original_sequences != copied_sequences:
        raise ValueError("Database contents or sequence positions differ. The app still uses its previous connection.")
    switch_settings(original, destination, docker_url, folder / "previous.env")
    print(f"Verified {len(copied_tables)} tables, {sum(row[0] for row in copied_tables.values())} rows "
          f"and {len(copied_sequences)} sequences. Private backup: {folder.relative_to(ROOT)}", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["start", "migrate"], help="Pause writes before migrating an existing PostgreSQL database")
    action = parser.parse_args().action
    env_path = ROOT / ".env"
    config = dotenv_values(env_path, encoding="utf-8-sig")
    try:
        original_env = env_path.read_bytes() if action == "migrate" else None
        if action == "migrate" and not config.get("DAWAGHAR_DATABASE_URL"):
            raise ValueError("Set the existing PostgreSQL connection in the private .env before copying it.")
        local, internal = start(config)
        if action == "migrate":
            migrate(config["DAWAGHAR_DATABASE_URL"], local, internal, original_env)
    except (ValueError, OSError, psycopg.Error, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"{exc}\n")
