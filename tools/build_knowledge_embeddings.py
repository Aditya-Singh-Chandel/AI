"""Regenerate the local LSA model with Python and NumPy. No network or runtime NumPy required."""

from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import sys

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from knowledge_vectors import DATA, passage_text, tokens


def main():
    corpus = (DATA / "medicine-knowledge.json").read_bytes()
    records = json.loads(corpus)["medicines"]
    # Shared citations occur in more than one section. Give each passage one vote.
    passages = list(dict.fromkeys(passage_text(item) for medicine in records
                                  for item in medicine["chunks"] + medicine["differences"]))
    documents = [Counter(tokens(passage)) for passage in passages]
    words = sorted(set().union(*documents))
    counts = np.asarray([[doc[word] for word in words] for doc in documents], dtype=float)
    idf = np.log((1 + len(documents)) / (1 + np.count_nonzero(counts, axis=0))) + 1
    matrix = np.where(counts > 0, 1 + np.log(np.maximum(counts, 1)), 0) * idf
    matrix /= np.linalg.norm(matrix, axis=1, keepdims=True)
    _, _, axes = np.linalg.svd(matrix, full_matrices=False)
    axes = axes[:12]
    # Make component signs deterministic across SVD implementations.
    for axis in axes:
        if axis[np.abs(axis).argmax()] < 0:
            axis *= -1
    model = {
        "dimensions": len(axes),
        "corpus_sha256": sha256(corpus.replace(b"\r\n", b"\n")).hexdigest(),
        "vocabulary": {word: [round(float(idf[pos]), 6),
                              *(round(float(value), 6) for value in axes[:, pos])]
                       for pos, word in enumerate(words)},
    }
    output = DATA / "knowledge-embeddings.json"
    with output.open("w", encoding="utf8", newline="\n") as stream:
        json.dump(model, stream, ensure_ascii=False, separators=(",", ":"))
        stream.write("\n")
    print(f"{len(documents)} source passages, {len(words)} terms, {len(axes)} latent dimensions")


if __name__ == "__main__":
    main()
