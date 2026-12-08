"""Local medicine-name index and dated Uttar Pradesh pharmacy directory."""
import difflib
from infrastructure import cached
from transliteration import latin, phonetic
import gzip
import json
import math
import re
import sqlite3
import unicodedata
from contextlib import closing, contextmanager
from functools import lru_cache
from pathlib import Path
from threading import Lock

from fastapi import APIRouter, Query

DATA = Path(__file__).parent / "data"
AS_OF = "2026-12-08"
def read_data(name):
    return json.loads((DATA / name).read_text(encoding="utf8"))

CENTRES = read_data("up-centres.json")
PINS = read_data("up-pins.json")
# PMBI uses zero for an MRP still under process. Keep the source snapshot verbatim.
PACKS = {r["code"]: {**r, "mrp": r["mrp"] or None} for r in read_data("pack-prices.json")}
REVIEWED = {p["reference"]: {**p, "composition": group["composition"], "composition_source": group["source"]}
            for group in read_data("reviewed-formulations.json") for p in group["products"]}
DISTRICTS = sorted({r["district"] for r in CENTRES})
INDEX = sqlite3.connect(":memory:", check_same_thread=False)
with gzip.open(DATA / "medicine-index.db.gz", "rb") as snapshot:
    INDEX.deserialize(snapshot.read())
INDEX.row_factory = sqlite3.Row
INDEX.execute("PRAGMA query_only=ON")
_index_lock = Lock()


@contextmanager
def index_cursor(query, args=()):
    # All workers share one deserialized snapshot. Hold the lock until fetching finishes.
    with _index_lock, closing(INDEX.execute(query, args)) as cursor:
        yield cursor


def tokens(text):
    text = unicodedata.normalize("NFKC", text).casefold().replace("cetrizine", "cetirizine")
    return [s.replace(".", "d") for s in re.findall(r"[a-z]+|\d+(?:\.\d+)?", text)]


def record(row):
    item = dict(reference=row["ref"], name=row["name"], pack=row["pack"], maker=row["maker"],
                composition=row["composition"], retired=bool(row["retired"]), code=None)
    reviewed = REVIEWED.get(row["ref"])
    if reviewed and all(item[k] == reviewed[k] for k in ("name", "maker", "pack")):
        item.update(reviewed)
    return item


def reference_by_id(ref):
    with index_cursor("SELECT * FROM drug WHERE ref=?", (ref,)) as cursor:
        row = cursor.fetchone()
    return record(row) if row else None


FORMS = {"tablets": "tablet", "capsules": "capsule", "drops": "drop", "injections": "injection"}
STRENGTH = re.compile(r"(?<![\d.])(\d+(?:\.\d+)?)\s*(mcg|mg|ml|iu|g|%)(?![a-z])"
                      r"(?:\s*(?:/|per\s+)\s*(\d+(?:\.\d+)?)?\s*(ml|l|g)\b)?")
COMPONENTS = re.compile(r"\s*(?:[+,&]|\band\b)\s*")
LABEL_WORDS = {"ip","bp","usp","tablet","tablets","capsule","capsules","oral","injection","solution",
               "sr","er","pr","cr","dr","ec","mg","ml","mcg","iu","g","l"}


def listed_strengths(text):
    return {(amount,unit,(count or "1") if denominator else "",denominator)
            for amount,unit,count,denominator in STRENGTH.findall(text)}


def strength_filter(query):
    clauses = []
    for clause in COMPONENTS.split(query):
        strengths = listed_strengths(clause)
        if strengths:
            names = set(re.findall(r"[a-z]+",STRENGTH.sub(" ",clause))) - LABEL_WORDS
            clauses.append((strengths,names))

    def supports(row):
        if not clauses:
            return True
        title, composition = (row[k].casefold().replace("μg","mcg").replace("µg","mcg") for k in ("name","composition"))
        present = listed_strengths(title) | listed_strengths(composition)
        if any(not required <= present for required,_ in clauses):
            return False
        if not (COMPONENTS.search(composition) or COMPONENTS.search(title)):
            return True
        ingredients = COMPONENTS.split(composition)
        title_parts = COMPONENTS.split(title)
        for required,names in clauses:
            def named(part):
                return not names.isdisjoint(re.findall(r"[a-z]+",part))
            # Use the ingredient record first. A title with several unassigned strengths
            # (e.g. two ingredient names followed by 500mg/325mg) is ambiguous.
            candidates = [part for part in ingredients if named(part)]
            if not candidates and len(title_parts)>1:
                candidates = [part for part in title_parts if named(part)]
            if candidates and not any(required == listed_strengths(part) for part in candidates):
                return False
        return True
    return supports


def find_rows(parts, limit, title_only=False, autocomplete=False):
    # Preserve numeric tokens exactly, including decimal strengths. Never prefix-match them.
    terms = []
    for index, term in enumerate(parts):
        prefix = term in FORMS.values() or (autocomplete and index == len(parts)-1 and term.isalpha() and len(term) >= 3)
        terms.append(f'"{term}"' + ("*" if prefix else ""))
    expression = " AND ".join(terms)
    if title_only:
        expression = "title:("+expression+")"
    with index_cursor("""SELECT d.* FROM names JOIN drug d ON d.id=names.rowid
            WHERE names MATCH ? ORDER BY rank LIMIT ?""", (expression, limit)) as rows:
        return [record(row) for row in rows]


@lru_cache(maxsize=512)
def search_names(query, limit):
    query = latin(query)
    query = re.sub(r"^\s*(?:g|tab|cap|inj)\.\s*", "", query, flags=re.I)
    parts = [FORMS.get(p, p) for p in tokens(query)]
    if (len(parts) > 32 or any(c.isalpha() and not c.isascii() for c in query)
            or not any(p.isalpha() and len(p)>=2 and p not in {"mg","mcg","ml","iu"} for p in parts)):
        return {"matches": [], "similar": [], "name_only": []}
    supports = strength_filter(query.casefold())
    matches=find_rows(parts,limit,True)
    matches=[row for row in matches if supports(row)]
    if not matches:
        # The historic full-text index does not include subsequently reviewed label corrections.
        updated = [reference_by_id(key) for key,entry in REVIEWED.items()
                   if set(parts) <= set(tokens(entry["name"]+" "+entry["composition"]))]
        listed = [*updated, *find_rows(parts,limit*3)]
        matches=list({row["reference"]: row for row in listed if row and supports(row)}.values())[:limit]
    if not matches and not any(c.isdigit() for c in query):
        matches = find_rows(parts, limit, title_only=True, autocomplete=True)
    if matches:
        return {"matches":matches,"similar":[], "name_only":[]}
    if any(any(c.isdigit() for c in p) for p in parts):
        name_parts = [p for p in parts if p.isalpha() and p not in
                      {"mg","ml","mcg","mgml","g","w","v","iu","units"}]
        if name_parts:
            family = find_rows(name_parts, limit, True)
            if family:
                return {"matches":[], "similar":[], "name_only":family}
    # Discover possible spelling errors separately. The original reading is never replaced.
    words=[p for p in parts if len(p)>=4 and p.isalpha() and p not in ("tablet","tablets","capsule")]
    if not words:
        return {"matches":[],"similar":[], "name_only":[]}
    target=words[0]
    with index_cursor("SELECT word FROM vocabulary WHERE word>=? AND word<? AND length(word) BETWEEN ? AND ?",
                      (target[:2],target[:2]+"{",len(target)-2,len(target)+2)) as rows:
        candidates = [r[0] for r in rows]
    near=difflib.get_close_matches(target,candidates,n=12,cutoff=.70)
    near += [w for w in candidates if w not in near and phonetic(w)==phonetic(target)][:8]
    similar=[]
    for spelling in near:
        other=[p for p in parts if p!=target and (len(p)>1 or p.isdigit())]
        # Require the proposed name as a whole word and retain strength / release / form constraints.
        expr="title:("+" AND ".join('"'+w+'"' for w in [spelling,*other])+")"
        with index_cursor("SELECT d.* FROM names JOIN drug d ON d.id=names.rowid WHERE names MATCH ? ORDER BY rank LIMIT 2",
                          (expr,)) as rows:
            similar.extend(record(r) for r in rows)
        if len(similar)>=6:break
    return {"matches":[],"similar":[r for r in similar if supports(r)][:6], "name_only":[]}


def distance(a,b):
    lat1,lon1,lat2,lon2=map(math.radians,(*a,*b))
    hav=math.sin((lat2-lat1)/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin((lon2-lon1)/2)**2
    return 12742*math.asin(min(1,math.sqrt(hav)))


@lru_cache(maxsize=512)
def directory(pin):
    origin=PINS.get(pin,{})
    exact=[r for r in CENTRES if r["pin"]==pin]
    district=exact[0]["district"] if exact else origin.get("district")
    origin_point=origin.get("point")
    other=[r for r in CENTRES if r["pin"]!=pin]
    def km(row):
        return round(distance(origin_point,row["point"]),1) if origin_point and row["point"] else None
    if origin_point:
        other=[r for r in other if r["point"]]
    elif district:
        other=[r for r in other if r["district"].casefold()==district.casefold()]
    else:
        other=[]
    def ranked(rows):
        return sorted(({**r,"km":km(r)} for r in rows),key=lambda r:(r["km"] is None,r["km"] or 0,r["code"]))
    # Include nearby alternatives when a PIN has fewer than three listed counters.
    nearby=ranked(other)[:3] if len(exact)<3 else []
    return {"pin":pin, "district":district, "known":bool(origin or exact), "as_of":AS_OF,"origin":origin_point,
            "same_pin":len(exact),"centres":ranked(exact)+nearby}


router=APIRouter(prefix="/citizen-api")


@router.get("/packs")
def public_packs():
    from presentations import pack_size
    return {"as_of":AS_OF,"products":[{**p,"units_per_pack":pack_size(p)} for p in PACKS.values()]}


@router.get("/references")
def references(q: str=Query(min_length=1,max_length=240),limit: int=Query(default=8,ge=1,le=50)):
    def lookup():
        result = search_names(q,limit)
        if not any(result.values()):
            from public_catalogue import similar_names
            return {**result,"similar":similar_names(q,limit)}
        return result
    return cached("references-v5-"+AS_OF, f"{q.strip().casefold()}|{limit}", lookup)


@router.get("/directory/{pin}")
def centres_for_pin(pin: str):
    if not re.fullmatch(r"[1-9]\d{5}",pin,flags=re.ASCII):
        from fastapi import HTTPException
        raise HTTPException(422,"Enter a six-digit PIN")
    return cached("directory-"+AS_OF,pin,lambda:directory(pin),86400)


@router.get("/districts")
def districts():
    return DISTRICTS


@router.get("/districts/{name}")
def district_centres(name: str):
    from fastapi import HTTPException
    if name not in DISTRICTS:
        raise HTTPException(404, "Unknown district")
    rows = sorted((dict(r,km=None) for r in CENTRES if r["district"] == name),
                  key=lambda row:(row["pin"],row["code"]))
    return {"centres":rows, "as_of":AS_OF, "same_pin":0, "known":True}
