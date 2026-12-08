"""Initialize the API suite with its own database and without developer credentials."""
import os
import tempfile
from pathlib import Path
from unittest.mock import patch

temporary = tempfile.TemporaryDirectory()
settings = dict(PYTHON_DOTENV_DISABLED="1", DAWAGHAR_DATABASE_URL="", DAWAGHAR_DB=str(Path(temporary.name) / "pilot.sqlite3"))
with patch.dict(os.environ, settings):
    import app
