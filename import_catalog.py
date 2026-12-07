"""Refresh the official PMBJP product snapshot using the published annexure."""
import json
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

SOURCE = "https://www.pib.gov.in/PressReleasePage.aspx?PRID=2224371&lang=1&reg=1"

class TableReader(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows = {}
        self.cells = []
        self.cell = None

    def handle_starttag(self, tag, attrs):
        if tag == "tr": self.cells = []
        if tag == "td": self.cell = []

    def handle_data(self, data):
        if self.cell is not None: self.cell.append(data)

    def handle_endtag(self, tag):
        if tag == "td" and self.cell is not None:
            self.cells.append(" ".join(" ".join(self.cell).split()))
            self.cell = None
        if tag == "tr" and len(self.cells) == 4:
            serial, code, name, pack = self.cells
            if serial.isdecimal() and code.isdecimal() and name and pack:
                self.rows[code] = {"code":code,"name":name,"pack":pack}

if __name__ == "__main__":
    parser = TableReader()
    with urllib.request.urlopen(SOURCE, timeout=45) as response:
        parser.feed(response.read().decode("utf-8", errors="replace"))
    if len(parser.rows) < 2000:
        raise RuntimeError("Unexpected annexure layout. Previous snapshot preserved.")
    target = Path(__file__).parent / "web" / "pmbjp.json"
    temp = target.with_suffix(".tmp")
    temp.write_text(json.dumps({"source":SOURCE,"as_of":"2025-12-31","products":list(parser.rows.values())},ensure_ascii=False),encoding="utf-8")
    temp.replace(target)
    print(f"Imported {len(parser.rows)} unique product codes")
