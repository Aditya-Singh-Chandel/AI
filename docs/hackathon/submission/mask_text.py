"""Apply the separately installed team model to text from standard input."""

import json
import sys

sys.path.insert(0, sys.argv[1])
from indic_pii import create_analyzer
from presidio_anonymizer import AnonymizerEngine

text = sys.stdin.buffer.read().decode()
spans = create_analyzer().analyze(text=text, language="en")
masked = AnonymizerEngine().anonymize(text=text, analyzer_results=spans)
print(json.dumps({"text": masked.text, "entities": [r.entity_type for r in sorted(spans, key=lambda r: r.start)]}))
