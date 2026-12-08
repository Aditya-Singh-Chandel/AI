"""Conservative equivalence for explicit oral solid presentations in the two snapshots."""
import json
import re
from collections import defaultdict
from decimal import Decimal
from functools import lru_cache

from pathlib import Path

from references import PACKS, REVIEWED, index_cursor, record, reference_by_id

UNIT = r"(mcg|mg|g|iu)"
STRENGTH = re.compile(r"(?<![\w.])(\d+(?:\.\d+)?)\s*" + UNIT + r"\b")
RELEASE = {
    "sr": r"\bsr\b|sustained[ -]release",
    "er": r"\ber\b|extended[ -]release",
    "pr": r"\bpr\b|prolonged[ -]release",
    "dr": r"\bdr\b|delayed[ -]release",
    "cr": r"\bcr\b|controlled[ -]release",
    "ec": r"\bec\b|gastro[ -]resistant|enteric[ -]coated",
}
NTI = re.compile(r"thyroxine|thyroxin|digoxin|warfarin|phenytoin|carbamazepine|insulin", re.I)
SPECIAL = re.compile(r"\b(xl|xr|mr|la|retard|chrono|depot|dispersible|dt|mouth|odt|effervescent|chewable|md|sublingual|buccal|vaginal|intravaginal|urethral|lozenge|pessary|suckable|sachet|sprinkle|orally disintegrating|rapid|modified|bilayer|orodispersible|od|disintegrating|kit|combipack|scored)\b")
FORM = re.compile(r"\b(tablet|capsule)s?\b")
PHARMACOPOEIA = re.compile(r"\b(?:ip|bp|usp|ph[.]? eur)\b")


def product(key):
    return PACKS.get(key) or (reference_by_id(key) if key.startswith("in:") else None)


def pack_size(p):
    label = p.get("pack", "").lower().strip()
    count = re.fullmatch(r"(\d+)\s*['’]s(?:\s+(?:in\s+(?:a\s+)?)?(?:bottle|container|mono[ -]?(?:pack|carton)))?", label) or re.fullmatch(
        r"(?:strip|bottle|box) of (\d+) (?:tablets?|capsules?)", label)
    return int(count[1]) if count else None


def signature(p):
    if not p or p.get("retired"):
        return None
    title = p["name"].lower().replace("μg", "mcg").replace("µg", "mcg")
    description = title+" "+p.get("composition", "").lower()
    if SPECIAL.search(description):
        return None
    forms = FORM.findall(title)
    if len(set(forms)) != 1:
        return None
    markers = [key for key, pattern in RELEASE.items() if re.search(pattern, description)]
    if len(markers) > 1:
        return None
    source = p.get("composition") or title
    # The legacy Indian dataset supplied only two ingredient columns. A full second
    # column can be the start of a longer formula, as with Solvin Cold Tablet.
    if p.get("reference", "").startswith("in:") and "+" in source and not p.get("composition_source"):
        return None
    source = source.lower().replace("μg","mcg").replace("µg","mcg")
    for pattern in RELEASE.values():
        source = re.sub(pattern, " ", source)
    source = PHARMACOPOEIA.sub(" ", FORM.sub(" ", source)).replace("()", " ")
    ingredients = []
    for part in re.split(r"\s*(?:\+|,|&|\band\b)\s*", source):
        match = re.fullmatch(r"\s*([a-z][a-z -]*?)\s*\(?\s*(\d+(?:\.\d+)?)\s*" + UNIT + r"\s*\)?\s*", part)
        if not match:
            return None
        salt = " ".join(match[1].split()).replace("amoxycillin","amoxicillin")
        amount = Decimal(match[2])
        if amount <= 0 or any(salt == entry[0] for entry in ingredients):
            return None
        ingredients.append((salt, amount, match[3]))
    if markers and len(ingredients)>1:
        return None  # The snapshot does not identify which component has the modified release.
    return tuple(sorted(ingredients)), forms[0], tuple(markers)


@lru_cache(maxsize=1)
def generic_index():
    index = defaultdict(list)
    for pack in PACKS.values():
        key = signature(pack)
        if key:
            index[key].append(pack)
    return index


@lru_cache(maxsize=512)
def alternatives(key):
    p = product(key)
    identity = signature(p)
    caution = bool(p and NTI.search(p["name"]+" "+p.get("composition","")))
    packs = [r for r in generic_index().get(identity, ()) if r["code"] != key]
    return {"matched": bool(identity), "pharmacist_review": caution, "packs": packs}


def strict_brand_peers(key, limit=12):
    p = product(key)
    sig = signature(p)
    if not sig:
        return []
    words = sig[0][0][0].split()
    expr = " AND ".join('"'+w+'"' for w in words if w.isalpha())
    if not expr:
        return []
    reviewed = [reference_by_id(k) for k in REVIEWED if k != key]
    peers = [p for p in reviewed if signature(p) == sig]
    if len(sig[0]) > 1:
        return peers[:limit]
    with index_cursor("""SELECT d.* FROM names JOIN drug d ON d.id=names.rowid
                         WHERE names MATCH ? AND d.retired=0 AND d.ref LIKE 'in:%'""", (expr,)) as rows:
        for row in rows:
            candidate = record(row)
            if candidate["reference"] != key and signature(candidate) == sig:
                peers.append(candidate)
                if len(peers) >= limit:
                    break
    return peers


def ingredient_label(salt):
    # An abbreviated label is a lead for pack verification, never exact salt parity.
    return {"chlorpheniramine maleate": "chlorpheniramine", "phenylephrine hydrochloride": "phenylephrine",
            "metformin hydrochloride": "metformin"}.get(salt, salt)


def fields(sig):
    if not sig:
        return []
    return [{"salt": salt, "amount": format(amount, "f"), "unit": unit} for salt,amount,unit in sig[0]]


def composition_match(original, other):
    if not original or not other or original[1:] != other[1:]:
        return None
    a = {ingredient_label(s): (s,v,u) for s,v,u in original[0]}
    b = {ingredient_label(s): (s,v,u) for s,v,u in other[0]}
    shared = a.keys() & b.keys()
    if len(a) != len(original[0]) or len(b) != len(other[0]) or not shared:
        return None
    if any(a[s][2] != b[s][2] for s in shared):
        return None
    full = a.keys() == b.keys()
    if not full and len(shared) < 2:
        return None
    exact_names = full and all(a[s][0] == b[s][0] for s in shared)
    amounts = full and all(a[s][1] == b[s][1] for s in shared)
    checks = {"salts": exact_names, "strengths": amounts, "units": full, "form": True, "release": True}
    kind = ("exact" if exact_names and amounts else "different_strength" if exact_names else
            "salt_label" if full and amounts else "strength_and_salt_label" if full else "partial")
    return {"kind":kind, "score":sum(checks.values()), "out_of":5, "checks":checks,
            "components":fields(other)}


@lru_cache(maxsize=512)
def related_packs(key):
    sig = signature(product(key))
    if not sig:
        return []
    groups = defaultdict(list)
    for candidate, packs in generic_index().items():
        match = composition_match(sig, candidate)
        if match and match["kind"] != "exact":
            groups[match["kind"]].extend({"product":{**p, "units_per_pack":pack_size(p)}, **match} for p in packs)
    return [entry for kind in ("salt_label", "different_strength", "strength_and_salt_label", "partial")
            for entry in groups[kind]]


@lru_cache(maxsize=1)
def essential_rows():
    rows = json.loads((Path(__file__).parent / "web" / "up-edl.json").read_text(encoding="utf-8"))
    by_salt = defaultdict(list)
    for row in rows:
        row_sig = signature({"name": f"{row['name']} {row['strength']} {row['form']}"})
        names = {s for s,_,_ in row_sig[0]} if row_sig else {row["name"].strip().lower()}
        for salt in names:
            by_salt[ingredient_label(salt)].append((row, row_sig))
    return by_salt


def listed_salts(p):
    text = p.get("composition") or p["name"]
    names = []
    for part in re.split(r"\s*(?:\+|,|&|\band\b)\s*", text.lower()):
        match = re.match(r"^([a-z][a-z -]*?)\s*\(?\s*\d", part)
        if match:
            names.append(" ".join(PHARMACOPOEIA.sub(" ", FORM.sub(" ", match[1])).split()))
    return names


def scheme_matches(sig, p):
    rows = {}
    for salt in ([s for s,_,_ in sig[0]] if sig else listed_salts(p)):
        for row, row_sig in essential_rows().get(ingredient_label(salt), ()):
            rows[row["row"]] = {**row, "exact": bool(sig and sig == row_sig)}
    return sorted(rows.values(), key=lambda r:(not r["exact"], r["row"]))[:10]
