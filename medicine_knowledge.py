"""Structured retrieval from versioned public drug references. Never write patient data."""

import json
import re
import unicodedata

from knowledge_vectors import DATA, embedding, passage_text, rank_texts, similarity, tokens


_DATA = json.loads((DATA / "medicine-knowledge.json").read_text(encoding="utf8"))
AGE_RANGES = {band["id"]: band for band in _DATA["age_ranges"]}
_SOURCES = _DATA["sources"]
_MEDICINES = {medicine["id"]: medicine for medicine in _DATA["medicines"]}


def _normalize(name):
    return " ".join(unicodedata.normalize("NFKC", name).casefold().split())


_NAMES = {_normalize(name): med["id"] for med in _MEDICINES.values()
          for name in [med["id"], *med["name"].values(), *med["aliases"]]}
_CODES = {code: med["id"] for med in _MEDICINES.values() for code in med["catalogue_codes"]}
_PMBI = json.loads((DATA / "pack-prices.json").read_text(encoding="utf8"))
_PACK_NAMES = {_normalize(row["name"]): _CODES[row["code"]] for row in _PMBI if row["code"] in _CODES}
del _PMBI
_PASSAGES = {passage_text(item): embedding(passage_text(item)) for med in _MEDICINES.values()
             for item in med["chunks"] + med["differences"]}


def public_passages():
    for medicine in _MEDICINES.values():
        for section in ("chunks", "differences"):
            for item in medicine[section]:
                yield (medicine["id"], section + "/" + item["id"], item.get("min_months"),
                       item.get("max_months_exclusive"), _PASSAGES[passage_text(item)][0])


def _descriptor(med):
    return {"id": med["id"], "name": med["name"], "category": med["category"]}


def directory():
    return {"categories": [{**cat, "medicines": [_descriptor(med) for med in _MEDICINES.values()
                                                  if med["category"] == cat["id"]]}
                           for cat in _DATA["categories"]],
            "age_ranges": _DATA["age_ranges"], "sources": _SOURCES}


def _ingredient(key):
    direct = _NAMES.get(key) or _CODES.get(key.removeprefix("pack:")) or _PACK_NAMES.get(key)
    if direct or not re.fullmatch(r"in:\d+", key):
        return direct
    # Reuse the catalogue's strict parser, including its retired, route and form checks.
    from presentations import product, signature
    profile = signature(product(key))
    if profile is None:
        return None
    salts = tuple(salt for salt, _, _ in profile[0])
    if len(salts) == 1:
        return _NAMES.get(salts[0])
    if len(salts) == 2 and salts[0] == "amoxicillin" and salts[1] in {"clavulanic acid", "potassium clavulanate"}:
        return "co-amoxiclav"
    return None


def _age_applies(item, band):
    if "min_months" not in item and "max_months_exclusive" not in item:
        return True
    low, high = band["min_months"], band["max_months_exclusive"]
    if low is None or low < item.get("min_months", 0):
        return False
    upper_limit = item.get("max_months_exclusive")
    return upper_limit is None or (high is not None and high <= upper_limit)


def _evidence(item, score=None):
    result = {key: value for key, value in item.items() if key != "terms"}
    result["source"] = _SOURCES[item["source_id"]]
    if score is not None:
        result["score"] = round(score, 4)
    return result


def lookup(medicine, age_range="unknown", question="", db=None):
    if not isinstance(medicine, str) or not medicine.strip() or len(medicine) > 240:
        raise ValueError("Choose a medicine name or catalogue code (up to 240 characters).")
    if not isinstance(age_range, str) or age_range not in AGE_RANGES:
        raise ValueError("Choose a listed age range.")
    if not isinstance(question, str) or len(question) > 240:
        raise ValueError("Use a question of up to 240 characters.")
    band = AGE_RANGES[age_range]
    identifier = _ingredient(_normalize(medicine))
    result = {"status": "uncovered", "age_range": band, "medicine": None,
              "chunks": [], "differences": []}
    if not identifier:
        return result
    med = _MEDICINES[identifier]
    result["medicine"] = _descriptor(med)
    name_tokens = {word for name in [med["id"], *med["name"].values(), *med["aliases"]] for word in tokens(name)}
    question_tokens = [word for word in tokens(question) if word not in name_tokens]
    # Generic question words should not ground a claim for an unrelated disease.
    generic = {"use", "uses", "used", "usage", "काम", "उपयोग"}
    specific = set(question_tokens) - generic
    grounding = specific or set(question_tokens)
    query = embedding(" ".join(question_tokens)) if grounding else None
    scores = None
    if query and db is not None:
        from public_catalogue import medicine_passage_scores
        scores = medicine_passage_scores(db, query[0], identifier, band)
    for section in ("chunks", "differences"):
        items = [item for item in med[section] if _age_applies(item, band)]
        if query is None:
            result[section] = [_evidence(item) for item in items]
            continue
        ranked = []
        for item in items:
            key = section + "/" + item["id"]
            if scores is not None and key not in scores:
                continue
            vector = _PASSAGES[passage_text(item)]
            if grounding.isdisjoint(vector[1]):
                continue
            ranked.append(_evidence(item, similarity(query, vector, cosine=scores[key] if scores is not None else None)))
        result[section] = sorted(ranked, key=lambda evidence: -evidence["score"])
    result["status"] = "ok" if result["chunks"] or result["differences"] else "no_evidence"
    return result
