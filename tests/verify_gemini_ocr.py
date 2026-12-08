"""Measure the configured Gemini reader on printed controls and published handwriting."""
import argparse
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

from dotenv import dotenv_values
import httpx
from PIL import Image, ImageDraw, ImageFont

from verify import ROOT, server

sys.path.insert(0, str(ROOT))
from handwriting_check import CLOUD_CASES, REFERENCE, fetch_missing_papers, score_draft, source_crops


def read(client, picture):
    reply = client.post("/api/read-label", params={"cloud": True}, content=picture)
    if reply.status_code == 422 and reply.json().get("detail") == "No legible text":
        return ""
    reply.raise_for_status()
    body = reply.json()
    assert body["lines"] and all(row["confidence"] in ("high", "medium", "low") for row in body["lines"])
    assert body["text"] == "\n".join(row["text"] for row in body["lines"])
    return body["text"]


def check_shelf(client, env):
    invite = subprocess.check_output([sys.executable, "invite_partner.py"], cwd=ROOT, env=env, text=True)
    headers = {"X-Partner": invite.strip().split("#")[-1]}
    picture = Image.new("RGB", (1150, 180), "white")
    draw = ImageDraw.Draw(picture)
    font = ImageFont.load_default(size=32)
    draw.text((20, 15), "Shelf count: PMBI 23  Paracetamol 500 mg tablets", font=font, fill="black")
    draw.text((20, 92), "Units per pack: 10      Packs on hand: 2      Pack price INR: 4.50", font=font, fill="black")
    stream = io.BytesIO()
    picture.save(stream, format="PNG")
    response = client.post("/partner-api/read-card", params={"cloud": True}, headers=headers, content=stream.getvalue())
    response.raise_for_status()
    rows = [row["fields"] for row in response.json()["lines"]]
    assert any(re.search(r"\b23\b|paracetamol", row["product"], re.I) and re.search(r"\b10\b", row["pack"])
               and re.search(r"\b2\b", row["packs"]) and re.search(r"\b4\.50?\b", row["price"]) for row in rows), rows
    account = client.get("/partner-api/account", headers=headers).json()
    assert account["revision"] == 0 and account["catalogue_stock"] == []
    print("Gemini shelf card: product, pack size, packs on hand and price matched. Stock remained unpublished.", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--papers", type=Path, help="Directory containing the three verified source editions")
    parser.add_argument("--all-published", action="store_true",
                        help="Send all 13 published medication excerpts, including the unannotated examples")
    parser.add_argument("--require-exact-handwriting", action="store_true")
    args = parser.parse_args()
    reference = json.loads(REFERENCE.read_text(encoding="utf8"))["cases"]
    papers = args.papers or ROOT / ".local/handwriting-papers"
    if not args.papers:
        fetch_missing_papers(papers)
    crops = dict(source_crops(papers))
    if crops.keys() != reference.keys():
        raise ValueError("The published excerpts and reference annotations differ")
    settings = dotenv_values(ROOT / ".env", encoding="utf-8-sig")
    env = {k: v for k, v in os.environ.items() if not k.startswith(("DAWAGHAR_", "WA_", "GEMINI_"))}
    for key in ("GEMINI_API_KEY", "GEMINI_MODEL"):
        if value := os.getenv(key) or settings.get(key):
            env[key] = value
    if not env.get("GEMINI_API_KEY"):
        raise ValueError("Set GEMINI_API_KEY to run the live reader")
    failures = []
    with tempfile.TemporaryDirectory() as temp:
        env.update(PYTHON_DOTENV_DISABLED="1", PORT="0", DAWAGHAR_HOST="127.0.0.1", DAWAGHAR_DB=str(Path(temp) / "ocr.sqlite3"))
        with server(temp, env) as base, httpx.Client(base_url=base, timeout=60, trust_env=False) as client:
            def attempt(label, picture):
                try:
                    return read(client, picture)
                except httpx.HTTPStatusError as error:
                    detail = error.response.json().get("detail", "No reader response")
                    print(f"{label}: HTTP {error.response.status_code}, {detail}", flush=True)
                except httpx.TransportError as error:
                    print(f"{label}: {type(error).__name__}", flush=True)
                return None

            for strength in (500, 650):
                fields = {"name": ["paracetamol"], "strength": f"{strength} mg", "form": ["tablet", "tablets"]}
                draft = attempt(f"Printed {strength} mg", (ROOT / f"samples/synthetic-label-{strength}mg.png").read_bytes())
                if draft is None:
                    failures.append(f"Printed {strength} mg unavailable")
                    continue
                score = score_draft(draft, {"fields": fields})
                print("Printed", strength, "mg", score, flush=True)
                if not score["all_reference_fields_on_one_line"]:
                    failures.append(f"Printed {strength} mg")
            readings = {}
            submitted = 0
            for label, picture in crops.items():
                if args.all_published or label in CLOUD_CASES:
                    submitted += 1
                    draft = attempt(label, picture)
                    if draft is None:
                        failures.append(f"{label} unavailable")
                        continue
                    readings[label] = draft
                    print(label, "editable draft" if draft else "no medicine draft", flush=True)
            scores = {key: score_draft(draft, reference[key]) for key, draft in readings.items() if reference[key]["fields"]}
            exact = sum(score["all_reference_fields_on_one_line"] for score in scores.values())
            print(f"Handwriting: {len(readings)}/{submitted} requests evaluated, "
                  f"{sum(bool(v) for v in readings.values())}/{len(readings)} drafts, {exact}/{len(scores)} exact annotated crops.")
            for field in ("name", "strength", "form"):
                values = [score["fields"][field] for score in scores.values() if field in score["fields"]]
                print(f"  {field}: {values.count('reference present')}/{len(values)}")
            if args.require_exact_handwriting and exact != len(scores):
                failures.append("Exact handwriting acceptance")
            try:
                check_shelf(client, env)
            except (httpx.HTTPError, AssertionError) as error:
                print("Shelf card:", error, flush=True)
                failures.append("Shelf card")
            env.update(DAWAGHAR_URL=base, DAWAGHAR_TEST_CLOUD="1")
            for suite in ("gemini-upload", "live"):
                if subprocess.run(["node", f"tests/browser/check-{suite}.mjs"], env=env, cwd=ROOT, timeout=240).returncode:
                    failures.append(suite)
    if failures:
        raise SystemExit("Failed: " + ", ".join(failures))


if __name__ == "__main__":
    main()

