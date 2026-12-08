"""Check public-data refresh and model installation using isolated files and source responses."""
import io
import json
import runpy
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from import_catalog import TableReader
from tools import prepare_whisper


ROOT = Path(__file__).resolve().parents[1]


class ReferenceRefresh(unittest.TestCase):
    def test_annexure_accepts_complete_product_rows_and_preserves_nested_text(self):
        reader = TableReader()
        reader.feed("<table><tr><td>Heading</td></tr><tr><td>1</td><td>23</td>")
        reader.feed("<td>Paracetamol <b>500 mg</b> tablets</td><td>10's</td></tr>"
                    "<tr><td>2</td><td>24</td><td>Incomplete</td><td> </td></tr></table>")
        reader.close()
        self.assertEqual(reader.rows, {"23": {"code": "23", "name": "Paracetamol 500 mg tablets", "pack": "10's"}})

    def test_annexure_refresh_preserves_previous_file_below_minimum_and_publishes_at_minimum(self):
        with tempfile.TemporaryDirectory() as temp:
            install = Path(temp)
            (install / "web").mkdir()
            script = install / "import_catalog.py"
            shutil.copyfile(ROOT / "import_catalog.py", script)
            target = install / "web/pmbjp.json"
            target.write_bytes(b"previous snapshot")
            rows = [f"<tr><td>{n}</td><td>{n}</td><td>Example {n}</td><td>10's</td></tr>" for n in range(1, 2001)]
            def refresh(records):
                page = ("<table>" + "".join(records) + "</table>").encode()
                with patch("urllib.request.urlopen", return_value=io.BytesIO(page)):
                    runpy.run_path(str(script), run_name="__main__")
            with self.assertRaisesRegex(RuntimeError, "Previous snapshot preserved"):
                refresh(rows[:1999] + [rows[0]])
            self.assertEqual(target.read_bytes(), b"previous snapshot")
            refresh(rows)
            products = json.loads(target.read_bytes())["products"]
            self.assertEqual(len(products), 2000)
            self.assertEqual(products[-1], {"code": "2000", "name": "Example 2000", "pack": "10's"})
            self.assertEqual(list(target.parent.iterdir()), [target])

    def test_model_install_validates_both_hash_formats_and_retains_files_after_failed_refresh(self):
        files = {"model.bin": (3, "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"),
                 "vocabulary.txt": (6, "ce013625030ba8dba906f756967f9e9ca394464a")}
        pinned = {"fixture": ("public/example", "pinned-revision", files)}
        with tempfile.TemporaryDirectory() as temp, patch.dict(prepare_whisper.MODELS, pinned):
            cache = Path(temp) / "weights"
            with patch.object(prepare_whisper, "urlopen", side_effect=[io.BytesIO(b"abc"), io.BytesIO(b"hello\n")]) as source:
                prepare_whisper.prepare(cache, "fixture")
                self.assertEqual([call.args[0] for call in source.call_args_list], [
                    "https://huggingface.co/public/example/resolve/pinned-revision/model.bin",
                    "https://huggingface.co/public/example/raw/pinned-revision/vocabulary.txt"])
            with patch.object(prepare_whisper, "urlopen", side_effect=AssertionError("Valid cache was downloaded again")):
                prepare_whisper.prepare(cache, "fixture")
            weights = cache / "model.bin"
            weights.write_bytes(b"old")
            for reply, error in ((io.BytesIO(b"abd"), ValueError), (io.BytesIO(b"a"), ValueError), (OSError("offline"), OSError)):
                with self.subTest(error=error), patch.object(prepare_whisper, "urlopen", side_effect=[reply]):
                    with self.assertRaises(error):
                        prepare_whisper.prepare(cache, "fixture")
                    self.assertEqual(weights.read_bytes(), b"old")
                    self.assertEqual((cache / "vocabulary.txt").read_bytes(), b"hello\n")
                    self.assertEqual({p.name for p in cache.iterdir()}, set(files))

