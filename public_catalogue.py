"""Publish versioned public reference data separately from private PostgreSQL records."""
import json
from functools import lru_cache
from hashlib import sha256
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


@lru_cache(maxsize=1)
def passage_edition():
    from knowledge_vectors import DATA
    digest = sha256(b"dawaghar-public-lsa-v1")
    for filename in ("medicine-knowledge.json", "scheme-guides.json", "knowledge-embeddings.json"):
        digest.update((DATA / filename).read_bytes())
    return digest.hexdigest()


def vector_literal(values):
    return "[" + ",".join(str(float(value)) for value in values) + "]"


def passage_scores(db, vector, corpus, subject, condition, parameters):
    if not isinstance(db, PostgresConnection) or not any(vector):
        return None
    if not db.execute("SELECT to_regclass('dawaghar_public.passage_vectors')").fetchone()[0]:
        return None
    ext = extension_schema(db, "vector")
    if not ext:
        return None
    edition = passage_edition()
    # Restrict to one ingredient or the programme guides before evaluating exact distances.
    # A global nearest-neighbour limit could omit an eligible age-specific passage.
    rows = db.execute(f"""SELECT passage, 1 - (embedding OPERATOR({ext}.<=>) (?::{ext}.vector)) AS score
        FROM dawaghar_public.passage_vectors WHERE edition=? AND corpus=? AND subject=? AND ({condition})""",
        (vector_literal(vector), edition, corpus, subject, *parameters)).fetchall()
    if not rows and not db.execute("SELECT 1 FROM dawaghar_public.passage_vectors WHERE edition=? LIMIT 1",
                                   (edition,)).fetchone():
        return None
    return {row["passage"]: row["score"] for row in rows}


def medicine_passage_scores(db, vector, ingredient, band):
    low, high = band["min_months"], band["max_months_exclusive"]
    return passage_scores(db, vector, "medicine", ingredient, """
        (min_months IS NULL AND max_months_exclusive IS NULL) OR
        (?::integer IS NOT NULL AND ?::integer >= COALESCE(min_months,0)
         AND (max_months_exclusive IS NULL OR ?::integer <= max_months_exclusive))""", (low, low, high))


def scheme_passage_scores(db, vector, criteria):
    return passage_scores(db, vector, "scheme", "programmes", """
        ? = ANY(care) AND (required_card IS NULL OR required_card=?)
        AND (min_months IS NULL OR ? <> 'under70')""", (criteria["care"], criteria["cover"], criteria["age"]))


def publish_vectors(db, schema):
    from citizen_workflow import GUIDES, guide_embedding
    from knowledge_vectors import embedding
    from medicine_knowledge import public_passages
    dimension = len(embedding("")[0])
    db.execute(sql.SQL("""CREATE TABLE IF NOT EXISTS dawaghar_public.passage_vectors(
        edition text NOT NULL, corpus text NOT NULL, subject text NOT NULL, passage text NOT NULL,
        min_months integer, max_months_exclusive integer, care text[], required_card text,
        embedding {}.vector({}) NOT NULL, PRIMARY KEY(edition,corpus,subject,passage))""")
        .format(sql.Identifier(schema), sql.Literal(dimension)))
    edition = passage_edition()
    if db.execute("SELECT 1 FROM dawaghar_public.passage_vectors WHERE edition=%s LIMIT 1", (edition,)).fetchone():
        return
    with db.cursor().copy("""COPY dawaghar_public.passage_vectors
        (edition,corpus,subject,passage,min_months,max_months_exclusive,care,required_card,embedding) FROM STDIN""") as dest:
        for ingredient, passage, low, high, vector in public_passages():
            dest.write_row((edition, "medicine", ingredient, passage, low, high, None, None, vector_literal(vector)))
        for i, guide in enumerate(GUIDES):
            age = guide.get("min_age")
            dest.write_row((edition, "scheme", "programmes", guide["id"], 12 * age if age else None,
                            None, guide["care"], guide.get("card"), vector_literal(guide_embedding(i)[0])))


def import_public(enable_trigram=False, enable_pgvector=False):
    import psycopg
    from citizen_workflow import GUIDES,guide_embedding
    from references import PACKS, index_cursor, record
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
                with index_cursor("SELECT * FROM drug WHERE ref LIKE 'in:%'") as rows:
                    for row in rows:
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
        if enable_pgvector:
            db.execute("CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA dawaghar_public")
        vector_extension = db.execute("""SELECT n.nspname FROM pg_catalog.pg_extension e
            JOIN pg_catalog.pg_namespace n ON n.oid=e.extnamespace WHERE e.extname='vector'""").fetchone()
        if vector_extension:
            publish_vectors(db, vector_extension[0])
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
    parser.add_argument("--enable-pgvector",action="store_true",help="Enable pgvector in this database and index source-linked public passages")
    args = parser.parse_args()
    print(import_public(args.enable_trigram, args.enable_pgvector))
