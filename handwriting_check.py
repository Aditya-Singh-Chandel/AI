"""Probe published Indian handwriting through the running DawaGhar image endpoint.

Run with a directory containing the three source PDFs listed in docs/HANDWRITING_INDIA.md.
PyMuPDF and Pillow are development dependencies for preparing the image crops.
"""
import argparse
import hashlib
import io
import json
import re
import shutil
import tempfile
import unicodedata
import urllib.request
from datetime import datetime, timezone
from decimal import Decimal
from pathlib import Path

import httpx
import pymupdf
from PIL import Image


SOURCES = {
    "trichy.pdf": "0b265246eba5d7d3e15ee5d9c656775ebe76f04d4486c8a8bed775bbe8ef20a2",
    "latur.pdf": "4eb8ae250b7287fdf3315a792ec90bbc1d4ff435844e61b67d481a55760a7a1e",
    "odisha-cag.pdf": "e8c8512a67f0e0525097cddb1d92fa15a913a451aa57249a41db4ca3ab1d6387",
}
# Fixed figure locations in the cited editions. Whole slips stay out of OCR requests.
TRICHY_FIGURES = [(2, 37), (2, 38), (3, 42), (4, 48), (4, 52), (4, 51),
                  (5, 55), (7, 65), (7, 66), (8, 70)]
REGIONS = [
    ("Latur", "latur.pdf", 434, (.54, .59, .82, .665)),
    ("Kandhamal", "odisha-cag.pdf", 4805, (.48, .61, .93, .77)),
    ("Bhadrak", "odisha-cag.pdf", 4806, (.26, .64, .90, .78)),
]
REFERENCE = Path(__file__).parent / "benchmarks" / "handwriting-reference.json"
CLOUD_CASES = {"Trichy-51", "Trichy-55", "Trichy-70"}


def fetch_missing_papers(folder):
    folder.mkdir(parents=True, exist_ok=True)
    urls = json.loads(REFERENCE.read_text(encoding="utf8"))["sources"]
    for name, digest in SOURCES.items():
        target = folder / name
        if target.exists():
            continue  # source_crops verifies cached and explicitly supplied editions before extraction.
        request = urllib.request.Request(urls[name], headers={"User-Agent":"DawaGhar local verification"})
        with tempfile.NamedTemporaryFile(dir=folder, suffix=".part", delete=False) as output:
            temporary = Path(output.name)
        try:
            with urllib.request.urlopen(request, timeout=60) as response, temporary.open("wb") as stream:
                shutil.copyfileobj(response, stream)
            with temporary.open("rb") as stream:
                if hashlib.file_digest(stream, "sha256").hexdigest() != digest:
                    raise ValueError(f"Unexpected edition of {name}. Supply the pinned PDF with --papers.")
            temporary.replace(target)
        finally:
            temporary.unlink(missing_ok=True)


def source_crops(folder):
    for name, digest in SOURCES.items():
        if hashlib.sha256((folder / name).read_bytes()).hexdigest() != digest:
            raise ValueError(f"Unexpected edition of {name}. Check the document before cropping.")
    with pymupdf.open(folder / "trichy.pdf") as document:
        for page_number, xref in TRICHY_FIGURES:
            page = document[page_number - 1]
            position = next(i["bbox"] for i in page.get_image_info(xrefs=True) if i["xref"] == xref)
            # Rendering the page region preserves the rotation used in the publication.
            yield f"Trichy-{xref}", page.get_pixmap(matrix=pymupdf.Matrix(2, 2), clip=position).tobytes("png")
    for label, file, xref, bounds in REGIONS:
        with pymupdf.open(folder / file) as document:
            with Image.open(io.BytesIO(document.extract_image(xref)["image"])) as image:
                box = tuple(round(v * (image.width if i % 2 == 0 else image.height)) for i, v in enumerate(bounds))
                output = io.BytesIO()
                image.crop(box).convert("RGB").save(output, format="PNG")
                yield label, output.getvalue()


def compare_strength(text, expected, alternatives):
    pairs = re.findall(r"(?<![\w.+-])(\d+(?:\.\d+)?|\.\d+)\s*(mcg|[µμ]g|mg|g)\b(?!\s*/)", text, re.IGNORECASE)
    observed = {(Decimal(number), unit.lower().replace("µg","mcg").replace("μg","mcg")) for number, unit in pairs}
    def strength(value):
        number, unit = value.split()
        return Decimal(number), unit
    if any(strength(value) in observed for value in alternatives):
        return "conflicting strength"
    return "reference present" if strength(expected) in observed else "reference absent"


def score_line(line, case):
    line = unicodedata.normalize("NFKC", line).casefold()
    fields = {}
    for field, expected in case["fields"].items():
        if field == "strength":
            fields[field] = compare_strength(line, expected, case.get("conflicting_strengths", []))
        else:
            matched = any(re.search(r"(?<!\w)" + re.escape(unicodedata.normalize("NFKC", term).casefold())
                                    + r"(?!\w)", line) for term in expected)
            fields[field] = "reference present" if matched else "reference absent"
    return fields


def score_draft(draft, case):
    lines = [score_line(line, case) for line in draft.splitlines() if line.strip()] or [score_line("", case)]
    # Choose one target line, preferring the matching medicine name when one is known.
    best = max(lines, key=lambda row: (row.get("name") == "reference present",
                                       list(row.values()).count("reference present")))
    return {"fields": best, "all_reference_fields_on_one_line": all(v == "reference present" for v in best.values())}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("papers", type=Path)
    parser.add_argument("--fetch-missing", action="store_true", help="Cache missing checksum-verified public PDFs")
    parser.add_argument("--url", default="http://127.0.0.1:8766")
    parser.add_argument("--enhance", action="store_true")
    parser.add_argument("--output", type=Path, help="Save the machine-readable run report")
    parser.add_argument("--cloud-anchors", action="store_true",
                        help="Send only the three published Trichy strength crops to the configured Gemini reader")
    parser.add_argument("--save-crops", type=Path, help="Write the medication-region images locally for browser trials")
    args = parser.parse_args()
    if args.fetch_missing:
        fetch_missing_papers(args.papers)
    reference = json.loads(REFERENCE.read_text(encoding="utf8"))
    cases = reference["cases"]
    if args.save_crops:
        args.save_crops.mkdir(parents=True, exist_ok=True)
    results = []
    seen = set()
    with httpx.Client(timeout=45, trust_env=False) as client:
        for label, image in source_crops(args.papers):
            if label not in cases or label in seen:
                raise ValueError(f"Unexpected or duplicate benchmark crop: {label}")
            seen.add(label)
            if args.cloud_anchors and label not in CLOUD_CASES:
                continue
            if args.save_crops:
                (args.save_crops / f"{label}.png").write_bytes(image)
            response = client.post(args.url.rstrip("/") + "/api/read-label", content=image,
                                   params={"cloud": args.cloud_anchors, "enhance": args.enhance})
            if response.status_code == 422 and response.json().get("detail") == "No legible text":
                draft = ""
            else:
                response.raise_for_status()
                draft = response.json()["text"]
            result = {"case": label, "reader_returned_text": bool(draft.strip())}
            if args.cloud_anchors and draft:
                result["model_reading_confidence_by_line"] = [line["confidence"] for line in response.json()["lines"]]
            if cases[label]["fields"]:
                result.update(score_draft(draft, cases[label]))
            results.append(result)
    if seen != set(cases):
        raise ValueError(f"Missing benchmark crops: {sorted(set(cases) - seen)}")
    scored = [row for row in results if "fields" in row]
    field_scores = {}
    for field in ("name", "strength", "form"):
        values = [row["fields"][field] for row in scored if field in row["fields"]]
        field_scores[field] = {"matched":values.count("reference present"), "scored":len(values)}
    report = json.dumps({"reference_version": reference["version"], "reference_sha256": hashlib.sha256(REFERENCE.read_bytes()).hexdigest(),
                         "tested_at": datetime.now(timezone.utc).isoformat(),
                         "reader": "Gemini" if args.cloud_anchors else "Local OCR", "enhanced": args.enhance,
                         "count": len(results), "scored_crops": len(scored),
                         "drafts":sum(row["reader_returned_text"] for row in results), "field_scores":field_scores,
                         "all_fields_matched": sum(row["all_reference_fields_on_one_line"] for row in scored),
                         "results": results}, indent=2)
    if args.output:
        args.output.write_text(report + "\n", encoding="utf8")
    print(report)


if __name__ == "__main__":
    main()

