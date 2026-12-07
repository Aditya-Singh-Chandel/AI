"""Probe published Indian handwriting through the running DawaGhar image endpoint.

Run with a directory containing the three source PDFs listed in docs/HANDWRITING_INDIA.md.
PyMuPDF and Pillow are development dependencies for preparing the image crops.
"""
import argparse
import hashlib
import io
import json
import re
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
# Compare one annotated strength per image, not every medicine on the page.
ANCHORS = {
    "Trichy-51": ("50 mg", ["5 mg"]),
    "Trichy-55": ("100 mcg", ["150 mg", "100 mg"]),
    "Trichy-70": ("0.25 mg", ["25 mg"]),
}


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


def compare_strength(text, anchor):
    pairs = re.findall(r"(?<![\w.])(\d+(?:\.\d+)?|\.\d+)\s*(mcg|[µμ]g|mg)\b", text, re.IGNORECASE)
    observed = {(Decimal(number), unit.lower().replace("µg","mcg").replace("μg","mcg")) for number, unit in pairs}
    def strength(value):
        number, unit = value.split()
        return Decimal(number), unit
    expected, alternatives = anchor
    if any(strength(value) in observed for value in alternatives):
        return "conflicting strength"
    return "reference present" if strength(expected) in observed else "reference absent"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("papers", type=Path)
    parser.add_argument("--url", default="http://127.0.0.1:8766")
    parser.add_argument("--enhance", action="store_true")
    parser.add_argument("--cloud-anchors", action="store_true",
                        help="Send only the three published Trichy strength crops to the configured Gemini reader")
    parser.add_argument("--save-crops", type=Path, help="Write the medication-region images locally for browser trials")
    args = parser.parse_args()
    if args.save_crops:
        args.save_crops.mkdir(parents=True, exist_ok=True)
    results = []
    with httpx.Client(timeout=45, trust_env=False) as client:
        for label, image in source_crops(args.papers):
            if args.cloud_anchors and label not in ANCHORS:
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
            if label in ANCHORS:
                result["strength_check"] = compare_strength(draft, ANCHORS[label])
            results.append(result)
    print(json.dumps({"reader": "Gemini" if args.cloud_anchors else "Windows", "enhanced": args.enhance,
                      "count": len(results), "results": results}, indent=2))


if __name__ == "__main__":
    main()

