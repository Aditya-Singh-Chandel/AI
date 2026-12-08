"""Copy two synthetic PostgreSQL schemas via the operator's normal Docker entry point."""
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
from uuid import uuid4

from dotenv import dotenv_values
import psycopg

ROOT = Path(__file__).resolve().parents[1]


def main():
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "tools").mkdir()
        for name in ("compose.yaml", "compose.postgres.yaml", "tools/postgres-init.sql", "tools/docker_postgres.py"):
            shutil.copyfile(ROOT / name, root / name)
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        project = "dgcheck" + uuid4().hex[:10]
        env = {k:v for k,v in os.environ.items() if not k.startswith(("DAWAGHAR_", "COMPOSE_", "PG"))}
        env.update(COMPOSE_PROJECT_NAME=project, DAWAGHAR_PG_VOLUME=project+"data", DAWAGHAR_PG_PORT=str(port))
        if os.name == "posix" and Path("/usr/lib/postgresql/16/bin/pg_dump").is_file():
            # Debian's unversioned wrapper may select a newer installed client by default.
            wrong_major = root / "newer-client"
            wrong_major.mkdir()
            for name in ("pg_dump", "pg_restore"):
                program = wrong_major / name
                program.write_text(f'#!/bin/sh\n[ "$1" = "--version" ] || exit 19\necho "{name} (PostgreSQL) 17.0"\n')
                program.chmod(0o755)
            env["PATH"] = str(wrong_major) + os.pathsep + env["PATH"]
        envfile = root / ".env"
        envfile.write_text("SYNTHETIC_SETTING=preserve\n", encoding="utf8")
        command = [sys.executable, "tools/docker_postgres.py"]
        try:
            subprocess.run([*command, "start"], cwd=root, env=env, check=True)
            password = (root / ".local/postgres/admin-password").read_text()
            admin = f"postgresql://postgres:{password}@127.0.0.1:{port}/"
            with psycopg.connect(admin+"postgres", autocommit=True) as db:
                db.execute("CREATE DATABASE synthetic_source")
            source = admin+"synthetic_source"
            with psycopg.connect(source) as db:
                db.execute("""CREATE SCHEMA dawaghar; CREATE SCHEMA dawaghar_public;
                    CREATE EXTENSION vector WITH SCHEMA public;
                    CREATE SCHEMA "extension functions"; CREATE EXTENSION pg_trgm WITH SCHEMA "extension functions";
                    CREATE TABLE public.other_project(secret text);
                    CREATE TABLE dawaghar.schema_versions(version integer PRIMARY KEY);
                    CREATE TABLE dawaghar.records(id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, photo bytea);
                    CREATE TABLE dawaghar_public.guides(id text PRIMARY KEY, embedding public.vector(2));
                    CREATE INDEX spellings ON dawaghar_public.guides USING gin(id "extension functions".gin_trgm_ops);
                    INSERT INTO dawaghar.schema_versions VALUES (4);
                    INSERT INTO dawaghar_public.guides VALUES ('स्रोत','[1,0]')""")
                db.execute("INSERT INTO dawaghar.records(photo) VALUES (%s)", (b"\x00synthetic\xff",))
                db.execute("SELECT setval('dawaghar.records_id_seq',41)")
            envfile.write_text(f"SYNTHETIC_SETTING=preserve\r\nDAWAGHAR_DATABASE_URL={source}\r\n",encoding="utf8")
            original = envfile.read_bytes()
            subprocess.run([*command, "migrate"], cwd=root, env=env, check=True)
            settings = dotenv_values(envfile)
            assert settings["SYNTHETIC_SETTING"] == "preserve" and "@postgres:" in settings["DAWAGHAR_DOCKER_DATABASE_URL"]
            migrated = settings["DAWAGHAR_DATABASE_URL"]
            assert migrated != source
            with psycopg.connect(migrated) as db:
                assert db.execute("SELECT rolsuper FROM pg_roles WHERE rolname=current_user").fetchone() == (False,)
                assert db.execute("SELECT to_regclass('public.other_project')").fetchone() == (None,)
                assert db.execute("SELECT photo FROM dawaghar.records").fetchone() == (b"\x00synthetic\xff",)
                assert db.execute("SELECT id FROM dawaghar_public.guides").fetchone() == ("स्रोत",)
                assert db.execute("SELECT nextval('dawaghar.records_id_seq')").fetchone() == (42,)
                assert db.execute("SELECT embedding OPERATOR(public.<=>) '[0,1]' FROM dawaghar_public.guides").fetchone() == (1.0,)
                assert db.execute("""SELECT "extension functions".similarity('medicine','medicine'),
                    to_regclass('dawaghar_public.spellings') IS NOT NULL""").fetchone() == (1.0, True)
            backup = next((root / ".local/postgres").glob("migration-*/previous.env"))
            assert backup.read_bytes() == original
            subprocess.run([*command, "migrate"], cwd=root, env=env, check=True)
            envfile.write_bytes(original)
            retry = subprocess.run([*command, "migrate"], cwd=root, env=env, capture_output=True, text=True)
            assert retry.returncode and "already contains" in retry.stderr and envfile.read_bytes() == original
            print("Docker migration verified private bytes, Hindi text, sequence positions, unrelated schemas, role privileges, backups and repeat behaviour.")
        finally:
            subprocess.run(["docker","compose","-f","compose.yaml","-f","compose.postgres.yaml","down","-v"],
                           cwd=root, check=True, env={**env,"DAWAGHAR_DOCKER_DATABASE_URL":"unused"})


if __name__ == "__main__":
    main()
