"""Conservative equivalence for explicit oral solid presentations in the two snapshots."""
import re
from collections import defaultdict
from decimal import Decimal
from functools import lru_cache

from references import INDEX, PACKS, record, reference_by_id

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
    source = source.lower().replace("μg","mcg").replace("µg","mcg")
    for pattern in RELEASE.values():
        source = re.sub(pattern, " ", source)
    source = PHARMACOPOEIA.sub(" ", FORM.sub(" ", source))
    ingredients = []
    for part in re.split(r"\s*(?:\+|,|\band\b)\s*", source):
        match = re.fullmatch(r"\s*([a-z][a-z -]*?)\s*\(?\s*(\d+(?:\.\d+)?)\s*" + UNIT + r"\s*\)?\s*", part)
        if not match:
            return None
        salt = " ".join(match[1].split()).replace("amoxycillin","amoxicillin")
        ingredients.append((salt, Decimal(match[2]), match[3]))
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
    rows = INDEX.execute("""SELECT d.* FROM names JOIN drug d ON d.id=names.rowid
                          WHERE names MATCH ? AND d.retired=0 AND d.ref LIKE 'in:%'""", (expr,))
    peers = []
    for row in rows:
        candidate = record(row)
        if candidate["reference"] != key and signature(candidate) == sig:
            peers.append(candidate)
            if len(peers) >= limit:
                break
    return peers
