"""Exercise a clean installation with a private .env and an overriding host setting."""
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class ConfigurationTests(unittest.TestCase):
    def test_invitation_and_database_use_installation_env_from_another_cwd(self):
        with tempfile.TemporaryDirectory() as temp:
            install = Path(temp) / "install"
            install.mkdir()
            for name in ("app.py", "citizen.py", "partners.py", "reviews.py", "references.py",
                         "messaging.py", "invite_partner.py", "storage.py"):
                shutil.copy(ROOT / name, install / name)
            shutil.copytree(ROOT / "data", install / "data")
            (install / "web").mkdir()
            shutil.copy(ROOT / "web/pmbjp.json", install / "web/pmbjp.json")
            (install / ".env").write_text(
                "DAWAGHAR_DB=state/partners.sqlite3\nDAWAGHAR_PUBLIC_URL=https://clinic.example\n", encoding="utf8")
            env = {k: v for k, v in os.environ.items() if not k.startswith(("DAWAGHAR_", "GEMINI_", "WA_"))
                   and k != "PYTHON_DOTENV_DISABLED"}
            def issue():
                output = subprocess.check_output([sys.executable, str(install / "invite_partner.py")],
                                                 cwd=temp, env=env, text=True)
                return output.splitlines()[-1].split("#")[0]

            self.assertEqual(issue(), "https://clinic.example/partners.html")
            env["DAWAGHAR_PUBLIC_URL"] = "https://override.example"
            self.assertEqual(issue(), "https://override.example/partners.html")
            with closing(sqlite3.connect(install / "state/partners.sqlite3")) as db:
                self.assertEqual(db.execute("SELECT COUNT(*) FROM partners").fetchone()[0], 2)
