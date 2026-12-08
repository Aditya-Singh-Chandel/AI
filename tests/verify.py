"""Run the release checks against disposable local servers. Run from the repository root."""
import argparse
import importlib.util
import json
import os
import re
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

import httpx

ROOT = Path(__file__).resolve().parents[1]


@contextmanager
def server(directory, environment):
    log = Path(directory) / "uvicorn.log"
    with log.open("w", encoding="utf8") as stream:
        process = subprocess.Popen([sys.executable, "serve.py"], cwd=ROOT,
                                   env=environment, stdout=stream, stderr=stream)
        try:
            for _ in range(300):
                output = log.read_text(encoding="utf8", errors="replace")
                match = re.search(r"Uvicorn running on (http://127\.0\.0\.1:\d+)", output)
                if match:
                    httpx.get(match[1] + "/healthz", timeout=5, trust_env=False).raise_for_status()
                    yield match[1]
                    return
                if process.poll() is not None:
                    raise RuntimeError(output)
                time.sleep(0.2)
            raise RuntimeError("Server did not become ready within one minute")
        finally:
            if os.name == "nt" and process.poll() is None:
                # A Windows venv launcher can own a second interpreter which holds the log open.
                subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"],
                               capture_output=True, timeout=12, check=False)
            elif process.poll() is None:
                process.terminate()
            process.wait(timeout=15)


def run():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true", help="compare with the live PIB catalogue")
    parser.add_argument("--cloud", action="store_true", help="also send the public PIB crop to Gemini")
    parser.add_argument("--papers", type=Path, help="use three existing source PDFs instead of the default local paper cache")
    parser.add_argument("--cloud-handwriting", action="store_true",
                        help="also send the three published annotated strength crops to Gemini")
    parser.add_argument("--require-exact-handwriting", action="store_true",
                        help="fail if any scored crop misses an annotated field")
    args = parser.parse_args()
    if importlib.util.find_spec("pymupdf") is None:
        parser.error("Install the OCR test dependencies with python -m pip install -r tests/requirements.txt")
    papers = args.papers.resolve() if args.papers else ROOT / ".local" / "handwriting-papers"
    with tempfile.TemporaryDirectory() as temp:
        env = {k: v for k, v in os.environ.items() if not k.startswith(("WA_", "DAWAGHAR_", "GEMINI_"))}
        env.update(PYTHON_DOTENV_DISABLED="1", PORT="0", DAWAGHAR_HOST="127.0.0.1",
                   DAWAGHAR_DB=str(Path(temp) / "nested" / "acceptance.sqlite3"))
        def check(*command):
            print("Running", *map(str, command), flush=True)
            subprocess.run(command, env=env, cwd=ROOT, check=True, timeout=900)

        reports = []
        def score_handwriting(base, reader, *options):
            output = Path(temp) / (reader + ".json")
            check(sys.executable, "handwriting_check.py", papers, "--url", base,
                  "--output", output, *options)
            reports.append(json.loads(output.read_text(encoding="utf8")))

        python = sys.executable
        check(python, "-m", "unittest", "discover", "-v")
        check(python, "benchmark.py")
        check(python, "scale_check.py")
        check("npm.cmd" if os.name == "nt" else "npm", "run", "build")
        credentials = {"username": "restart-" + uuid4().hex, "password": uuid4().hex}
        with server(temp, env) as base:
            with httpx.Client(base_url=base, trust_env=False) as client:
                client.post("/citizen-api/register", json=credentials).raise_for_status()
                client.post("/citizen-api/medicines", json={"name": "restart fixture", "code": "23"}).raise_for_status()
        with server(temp, env) as base:
            with httpx.Client(base_url=base, trust_env=False) as client:
                client.post("/citizen-api/login", json=credentials).raise_for_status()
                items = client.get("/citizen-api/me").json()["medicines"]
                if [item["code"] for item in items] != ["23"]:
                    raise AssertionError("Saved medicine missing after restart")
            print("Saved medicine survived a fresh server process.", flush=True)
            env["DAWAGHAR_URL"] = base
            check(python, "-m", "unittest", "discover", "-s", "tests/acceptance", "-v")
            crops = Path(temp) / "crops"
            fetch_options = [] if args.papers else ["--fetch-missing"]
            score_handwriting(base, "local", "--save-crops", crops, *fetch_options)
            score_handwriting(base, "local-enhanced", "--enhance")
            env["DAWAGHAR_HANDWRITING_DIR"] = str(crops)
            for suite in ("partner", "search-stock", "ingredient-stock", "stock-enquiry"):
                invitation = subprocess.check_output([python, "invite_partner.py"], env=env, cwd=ROOT, text=True)
                env["DAWAGHAR_TEST_INVITE"] = invitation.strip().split("#")[-1]
                check("node", f"tests/browser/check-{suite}.mjs")
            del env["DAWAGHAR_TEST_INVITE"]
            for suite in ("handwriting", "presentation", "confidence", "offline", "layout", "journey", "pickup-costs", "signout-navigation", "email-account", "records", "care-navigation", "knowledge", "prescription-lines", "prescription-boundaries"):
                check("node", f"tests/browser/check-{suite}.mjs")
        if args.live or args.cloud or args.cloud_handwriting:
            provider_env = env.copy()
            if args.cloud or args.cloud_handwriting:
                from dotenv import dotenv_values
                values = dotenv_values(ROOT / ".env", encoding="utf-8-sig")
                for key in ("GEMINI_API_KEY", "GEMINI_MODEL"):
                    if value := os.environ.get(key) or values.get(key):
                        provider_env[key] = value
                if not provider_env.get("GEMINI_API_KEY"):
                    raise ValueError("--cloud requires GEMINI_API_KEY")
            if args.cloud:
                env["DAWAGHAR_TEST_CLOUD"] = "1"
            with server(temp, provider_env) as base:
                env["DAWAGHAR_URL"] = base
                if args.cloud_handwriting:
                    score_handwriting(base, "gemini", "--cloud-anchors")
                if args.live or args.cloud:
                    check("node", "tests/browser/check-live.mjs")
        else:
            print("Live PIB and Gemini checks omitted. Use --live or --cloud to run them.")
        for report in reports:
            reader = report["reader"] + (" (contrast enhanced)" if report["enhanced"] else "")
            print(f"{reader} handwriting: {report['drafts']}/{report['count']} drafts, "
                  f"{report['all_fields_matched']}/{report['scored_crops']} exact annotated crops.")
            for field, score in report["field_scores"].items():
                print(f"  {field}: {score['matched']}/{score['scored']}")
        if args.require_exact_handwriting and any(
                r["all_fields_matched"] != r["scored_crops"] for r in reports):
            raise SystemExit("Exact handwriting acceptance failed. See field scores above.")


if __name__ == "__main__":
    run()
