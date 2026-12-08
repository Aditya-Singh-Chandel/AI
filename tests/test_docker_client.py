import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from tools.docker_postgres import utility


class PostgreSQLClientSelection(unittest.TestCase):
    def test_matching_client_in_second_custom_directory(self):
        with tempfile.TemporaryDirectory() as tmp:
            folders = [Path(tmp, name) for name in ("default", "postgres16")]
            for directory, major in zip(folders, (17, 16)):
                directory.mkdir()
                for name in ("pg_dump", "pg_restore"):
                    path = directory / (name + (".cmd" if os.name == "nt" else ""))
                    label = f"{name} (PostgreSQL) {major}.15"
                    script = f"@echo off\necho {label}\n" if os.name == "nt" else f"#!/bin/sh\necho '{label}'\n"
                    path.write_text(script, encoding="ascii")
                    path.chmod(0o755)
            with patch.dict(os.environ, {"PATH":os.pathsep.join(map(str, folders))}):
                for name in ("pg_dump", "pg_restore"):
                    self.assertEqual(Path(utility(name, 16)).parent, folders[1])
                    with self.assertRaisesRegex(ValueError, "PostgreSQL 95"):
                        utility(name, 95)
