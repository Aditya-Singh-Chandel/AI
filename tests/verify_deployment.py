"""Build and replace a disposable Compose deployment, then verify retained user data."""
import argparse
import os
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

import httpx


def main():
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--papers", type=Path, help="use existing checksum-verified handwriting PDFs")
    args = parser.parse_args()
    papers = args.papers.resolve() if args.papers else root / ".local" / "handwriting-papers"
    project = "dawaghar-check-" + uuid4().hex[:12]
    env = dict(os.environ, PORT="0", DAWAGHAR_HOST="127.0.0.1", DAWAGHAR_ENV_FILE=".env.example",
               DAWAGHAR_VOLUME=project + "-data")
    def compose(*args, capture=False):
        return subprocess.run(["docker", "compose", "--env-file", ".env.example", "-p", project, *args],
                              cwd=root, env=env, check=True, capture_output=capture, text=True)

    def base_url():
        address = compose("port", "app", "8000", capture=True).stdout.strip()
        return "http://" + address

    try:
        compose("up", "--build", "--wait", "--wait-timeout", "100")
        with httpx.Client(base_url=base_url(), trust_env=False) as client:
            room = client.post("/api/rooms").json()["room"]
        compose("up", "--force-recreate", "--wait", "--wait-timeout", "100")
        with httpx.Client(base_url=base_url(), trust_env=False) as client:
            result = client.post(f"/api/{room}/quote", json={"lines": [{"product": 0, "units": 11}]}).json()
            assert result["cheapest"]["total"] == 3600
        subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", "tests/acceptance", "-v"],
                       cwd=root, env=dict(env, DAWAGHAR_URL=base_url()), check=True)
        subprocess.run([sys.executable, "handwriting_check.py", str(papers), "--url", base_url(),
                        "--enhance", *([] if args.papers else ["--fetch-missing"])], cwd=root, check=True)
        print("Compose replacement retained the room and its inventory.")
    finally:
        compose("down", "--volumes", "--rmi", "local")


if __name__ == "__main__":
    main()
