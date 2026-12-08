"""Exercise the local Whisper HTTP endpoint with recorded English and Hindi search controls."""

import argparse
import io
import os
from pathlib import Path
import re
import tempfile
import wave

import httpx

from verify import server


FIXTURES = Path(__file__).parent / "fixtures"
FIELDS = {
    "en": {
        "medicine": r"\bvitamin\s+c\b",
        "strength and unit": r"\b(?:500|five\s+hundred)\s*(?:mg|milligrams?)\b",
        "form": r"\btablets?\b",
    },
    "hi": {
        "medicine": r"विटामिन\s*सी|\bvitamin\s+c\b",
        "strength and unit": r"(?:500|५००|पाँच\s+सौ|पांच\s+सौ)\s*(?:मिली\s*ग्राम|मिलि\s*ग्राम|एम\s*जी|mg)",
        "form": r"गोली|टैबलेट",
    },
}


def verify(model, require_exact):
    settings = {key: value for key, value in os.environ.items()
                if not key.startswith(("DAWAGHAR_", "WA_", "GEMINI_"))}
    with tempfile.TemporaryDirectory() as temp:
        settings.update(PYTHON_DOTENV_DISABLED="1", DAWAGHAR_HOST="127.0.0.1", PORT="0",
                        DAWAGHAR_DB=str(Path(temp) / "speech.sqlite3"))
        if model:
            settings["DAWAGHAR_WHISPER_MODEL"] = str(model.resolve(strict=True))
        elif os.getenv("DAWAGHAR_WHISPER_MODEL"):
            settings["DAWAGHAR_WHISPER_MODEL"] = os.environ["DAWAGHAR_WHISPER_MODEL"]
        with server(temp, settings) as base, httpx.Client(base_url=base, trust_env=False, timeout=120) as client:
            capabilities = client.get("/api/capabilities")
            capabilities.raise_for_status()
            if not capabilities.json()["whisper_configured"]:
                raise RuntimeError("Install requirements-voice.txt and prepare the pinned Whisper model first")
            path = "/api/voice/transcribe"
            headers = {"Content-Type": "audio/wav"}
            for count, detail in ((320000, "No speech detected"), (320001, "Use a mono 16 kHz WAV recording up to 20 seconds")):
                encoded = io.BytesIO()
                with wave.open(encoded, "wb") as recording:
                    recording.setparams((1, 2, 16000, 0, "NONE", ""))
                    recording.writeframes(bytes(2 * count))
                response = client.post(path, headers=headers, content=encoded.getvalue())
                assert response.status_code == 422 and response.json()["detail"] == detail, response.text
            print("Silence at 20 seconds and a recording one sample over the limit returned the expected errors.")
            missing = []
            for language, patterns in FIELDS.items():
                audio = (FIXTURES / f"voice-search-{language}.wav").read_bytes()
                response = client.post(path, params={"language": language}, headers=headers, content=audio)
                response.raise_for_status()
                draft = response.json()
                assert draft["provider"] == "whisper" and draft["language"] == language
                assert draft["review_required"] is True and draft["text"].strip()
                text = re.sub(r"[-,]", " ", draft["text"].casefold())
                fields = {field: bool(re.search(pattern, text)) for field, pattern in patterns.items()}
                print(f"{language}: {draft['text']} | {fields}", flush=True)
                missing.extend(f"{language} {field}" for field, matched in fields.items() if not matched)
            if missing and require_exact:
                raise SystemExit("Unmatched speech fields: " + ", ".join(missing))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", type=Path, help="Use this prepared Whisper model directory")
    parser.add_argument("--require-exact-fields", action="store_true", help="Fail on a missing annotated speech field")
    args = parser.parse_args()
    verify(args.model, args.require_exact_fields)
