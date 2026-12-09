"""Replay the English film’s shelf publication on an isolated product server."""

import os
from pathlib import Path
import subprocess
import sys
import tempfile

from verify import ROOT, server


def main():
    with tempfile.TemporaryDirectory(prefix="dawaghar-shelf-film-") as directory:
        env = {key: value for key, value in os.environ.items()
               if not key.startswith(("DAWAGHAR_", "WA_", "GEMINI_", "BHASHINI_"))}
        env.update(PYTHON_DOTENV_DISABLED="1", PORT="0", DAWAGHAR_HOST="127.0.0.1",
                   DAWAGHAR_DB=str(Path(directory) / "shelf.sqlite3"))
        with server(directory, env) as base:
            invitation = subprocess.check_output([sys.executable, "invite_partner.py"], cwd=ROOT, env=env, text=True)
            env.update(DAWAGHAR_URL=base, DAWAGHAR_TEST_SHOP=invitation.strip().rsplit("#", 1)[-1])
            subprocess.run(["node", "tests/browser/check-shelf-publication.mjs"], cwd=ROOT, env=env,
                           timeout=120, check=True)


if __name__ == "__main__":
    main()
