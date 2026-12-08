"""Publish versioned public reference data separately from private PostgreSQL records."""
import json
from pathlib import Path

from psycopg import sql
from psycopg.types.json import Jsonb
from storage import PostgresConnection
from references import AS_OF

EDITION = AS_OF+"-1"


def formulation(p):
    from presentations import signature
    s = signature(p)
    if not s:
        return None
    return json.dumps([[(k,format(v.normalize(),"f"),u) for k,v,u in s[0]],s[1],s[2]],separators=(",",":"))


def ready(db):
    return (isinstance(db,PostgresConnection) and db.execute("SELECT to_regclass('dawaghar_public.editions')").fetchone()[0]
            and db.execute("SELECT 1 FROM dawaghar_public.editions WHERE edition=?",(EDITION,)).fetchone())


def matching_packs(db,p):
    sig = formulation(p)
    if not sig or not ready(db):
        return None
    return [r[0] for r in db.execute("""SELECT payload FROM dawaghar_public.products WHERE edition=?
        AND formulation=? AND kind='pack' ORDER BY length(ref),ref""",(EDITION,sig))]


def matching_brands(db,p):
    sig = formulation(p)
    if not sig or not ready(db):
        return None
    return [r[0] for r in db.execute("""SELECT payload FROM dawaghar_public.products WHERE edition=?
        AND formulation=? AND kind='brand' AND ref<>? AND payload->>'retired'='false'
        ORDER BY reviewed DESC,ref LIMIT 12""",
        (EDITION,sig,p.get("reference") or p.get("code")))]


def extension_schema(db,name):
    row = db.execute("""SELECT n.nspname FROM pg_catalog.pg_extension e JOIN pg_catalog.pg_namespace n
        ON n.oid=e.extnamespace WHERE e.extname=?""",(name,)).fetchone()
    return sql.Identifier(row[0]).as_string() if row else None


def spatial_rows(db, pin, origin):
    if not isinstance(db,PostgresConnection):
        return None
    ext = extension_schema(db,"postgis")
    if not ext:
        return None
    # The spherical filter leaves a margin for the shared 25 km distance calculation.
    return db.execute(f"""SELECT * FROM partners WHERE active=1 AND (pin=? OR
        {ext}.ST_DWithin({ext}.ST_SetSRID({ext}.ST_MakePoint(longitude,latitude),4326)::{ext}.geography,
        {ext}.ST_SetSRID({ext}.ST_MakePoint(?,?),4326)::{ext}.geography,25100,false))""",
        (pin,origin[1],origin[0]))


def similar_names(query, limit):
    from contextlib import closing
    from references import FORMS, strength_filter, tokens
    from storage import connect_database, postgres_url
    from transliteration import latin
    url = postgres_url()
    query = latin(query).lower().strip()
    words = tokens(query)
    if not url or not any(w.isalpha() and len(w)>=4 for w in words):
        return []
    supports = strength_filter(query)
    fixed = {FORMS.get(w,w) for w in words if w in FORMS or w in
             {"tablet","capsule","injection","syrup","drop","sr","er","xl","cr","pr","dr","ec","mr","xr","ir"}}
    with closing(connect_database(None,url)) as db:
        if not ready(db):
            return []
        ext = extension_schema(db,"pg_trgm")
        if not ext or not db.execute("SELECT to_regclass('dawaghar_public.brand_trigrams')").fetchone()[0]:
            return []
        rows = db.execute(f"""SELECT payload FROM dawaghar_public.products WHERE edition=? AND kind='brand'
            AND payload->>'retired'='false' AND lower(name) OPERATOR({ext}.%) ?
            ORDER BY {ext}.similarity(lower(name),?) DESC,ref LIMIT 48""",(EDITION,query,query))
        found = []
        for row in rows:
            brand = row[0]
            if supports(brand) and fixed.issubset({FORMS.get(w,w) for w in tokens(brand["name"])}):
                found.append(brand)
                if len(found)>=min(limit,6):
                    break
    return found


def ranked_guides(db,vector):
    if not ready(db):
        return []
    ext = extension_schema(db,"vector")
    if not ext:
        return []
    literal = "["+",".join(str(float(x)) for x in vector)+"]"
    return [r[0] for r in db.execute(f"""SELECT guide FROM dawaghar_public.guides WHERE edition=?
        ORDER BY (embedding::{ext}.vector) OPERATOR({ext}.<=>) (?::{ext}.vector),guide""",(EDITION,literal))]


def import_public(enable_trigram=False):
    import psycopg
    from citizen_workflow import GUIDES,guide_embedding
    from references import INDEX,PACKS,record
    from storage import postgres_url
    if not postgres_url():
        raise ValueError("Set DAWAGHAR_DATABASE_URL")
    with psycopg.connect(postgres_url(),connect_timeout=8) as db:
        db.execute("SELECT pg_advisory_xact_lock(168436771,4)")
        db.execute("CREATE SCHEMA IF NOT EXISTS dawaghar_public")
        db.execute("""CREATE TABLE IF NOT EXISTS dawaghar_public.editions(edition text PRIMARY KEY);
            CREATE TABLE IF NOT EXISTS dawaghar_public.products(edition text,ref text,kind text,name text,formulation text,
                reviewed boolean,payload jsonb NOT NULL,PRIMARY KEY(edition,ref));
            CREATE INDEX IF NOT EXISTS public_formulations ON dawaghar_public.products(edition,kind,formulation);
            CREATE TABLE IF NOT EXISTS dawaghar_public.essential(edition text,entry integer,payload jsonb NOT NULL,PRIMARY KEY(edition,entry));
            CREATE TABLE IF NOT EXISTS dawaghar_public.guides(edition text,guide text,embedding real[],payload jsonb NOT NULL,
                PRIMARY KEY(edition,guide));""")
        if not db.execute("SELECT 1 FROM dawaghar_public.editions WHERE edition=%s",(EDITION,)).fetchone():
            with db.cursor().copy("COPY dawaghar_public.products FROM STDIN") as dst:
                for code,p in PACKS.items():
                    dst.write_row((EDITION,code,"pack",p["name"],formulation(p),True,Jsonb(p)))
                for row in INDEX.execute("SELECT * FROM drug WHERE ref LIKE 'in:%'"):
                    p=record(row)
                    dst.write_row((EDITION,p["reference"],"brand",p["name"],formulation(p),bool(p.get("composition_source")),Jsonb(p)))
            with db.cursor().copy("COPY dawaghar_public.essential FROM STDIN") as dst:
                for row in json.loads((Path(__file__).parent/"web/up-edl.json").read_text(encoding="utf8")):
                    dst.write_row((EDITION,row["row"],Jsonb(row)))
            with db.cursor().copy("COPY dawaghar_public.guides FROM STDIN") as dst:
                for i,guide in enumerate(GUIDES):
                    dst.write_row((EDITION,guide["id"],guide_embedding(i)[0],Jsonb(guide)))
            db.execute("INSERT INTO dawaghar_public.editions VALUES(%s)",(EDITION,))
        if enable_trigram:
            db.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA dawaghar_public")
            ext = db.execute("""SELECT n.nspname FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace
                                WHERE e.extname='pg_trgm'""").fetchone()[0]
            db.execute(sql.SQL("""CREATE INDEX IF NOT EXISTS brand_trigrams ON dawaghar_public.products
                USING gin (lower(name) {}.gin_trgm_ops) WHERE kind='brand' AND payload->>'retired'='false'""").format(sql.Identifier(ext)))
        counts = db.execute("""SELECT kind,count(*) FROM dawaghar_public.products WHERE edition=%s GROUP BY kind
                UNION ALL SELECT 'edl',count(*) FROM dawaghar_public.essential WHERE edition=%s
                UNION ALL SELECT 'schemes',count(*) FROM dawaghar_public.guides WHERE edition=%s""",(EDITION,)*3).fetchall()
    return dict(counts)


if __name__=="__main__":
    import argparse
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).with_name(".env"),encoding="utf-8-sig")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--enable-trigram",action="store_true",help="Create the database-local pg_trgm extension and brand spelling index")
    print(import_public(parser.parse_args().enable_trigram))
