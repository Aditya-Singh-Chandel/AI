"""Local bilingual TF-IDF and latent semantic vectors for evidence retrieval."""

from collections import Counter
from functools import lru_cache
import json
import math
from pathlib import Path
import unicodedata


DATA = Path(__file__).parent / "data"
STOP = frozenset("""
a an the of on about for to is are do does i my we me you what which it this that
can could how who why and or in with from some for as at be these those have has
यह ये इस उस के की का को के लिए और में से पर क्या कि है हैं हूँ मुझे मेरा मेरी मैं हम
कैसे किस कौन कौनसी बताएं बताइए दवा medicine medication drug please tell
""".split())


def tokens(text):
    """Keep combining marks on Devanagari tokens and split digits/words at punctuation."""
    normal = unicodedata.normalize("NFKD", text.casefold()).replace("\u093c", "")
    letters = "".join(char if unicodedata.category(char)[0] in "LMN" else " " for char in normal)
    return [token for token in letters.split() if token not in STOP]


def passage_text(item):
    return " ".join((item["title"]["en"], item["text"]["en"], item["title"]["hi"],
                     item["text"]["hi"], item.get("terms", "")))


@lru_cache(maxsize=1)
def _model():
    return json.loads((DATA / "knowledge-embeddings.json").read_text(encoding="utf8"))


def _normalize(vector):
    norm = math.sqrt(sum(value * value for value in vector))
    return [value / norm for value in vector] if norm else vector


def embedding(text):
    """Return a unit dense LSA vector and a unit sparse term vector. No user text is cached."""
    model = _model()
    dense = [0.0] * model["dimensions"]
    sparse = {}
    for word, count in Counter(tokens(text)).items():
        entry = model["vocabulary"].get(word)
        weight = (1.0 + math.log(count)) * (entry[0] if entry else 1.0)
        sparse[word] = weight
        if entry:
            for index, coefficient in enumerate(entry[1:]):
                dense[index] += weight * coefficient
    norm = math.sqrt(sum(value * value for value in sparse.values()))
    if norm:
        sparse = {word: weight / norm for word, weight in sparse.items()}
    return _normalize(dense), sparse


def similarity(left, right, *, cosine=None):
    lexical = sum(weight * right[1].get(word, 0.0) for word, weight in left[1].items())
    # Unseen terms (e.g. names in a private record) can still be an exact match.
    if not any(left[0]) or not any(right[0]):
        return max(0.0, min(1.0, lexical))
    if cosine is None:
        cosine = sum(a * b for a, b in zip(left[0], right[0]))
    return max(0.0, min(1.0, 0.55 * cosine + 0.45 * lexical))


def rank_texts(query, texts):
    """Score texts in their original order. Patient text never leaves this call."""
    vector = embedding(query)
    return [similarity(vector, embedding(candidate)) for candidate in texts]
