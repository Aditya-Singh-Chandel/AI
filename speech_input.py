"""Bounded offline Whisper inference for short, explicitly submitted medicine searches."""
from functools import lru_cache
from importlib.util import find_spec
import io
import os
from pathlib import Path
from threading import Lock
import wave

from fastapi import HTTPException


_worker = Lock()


def model_directory():
    configured_path = os.getenv("DAWAGHAR_WHISPER_MODEL")
    if configured_path:
        return Path(configured_path)
    local = Path(__file__).parent/".local"
    turbo = local/"whisper-turbo"
    return turbo if all((turbo/name).is_file() for name in ("model.bin","tokenizer.json","vocabulary.json","preprocessor_config.json","config.json")) else local/"whisper-small"


def configured():
    directory = model_directory()
    has_vocabulary = (directory/"vocabulary.txt").is_file() or (directory/"vocabulary.json").is_file()
    return (has_vocabulary and all((directory/name).is_file() for name in ("model.bin","tokenizer.json","config.json"))
            and find_spec("faster_whisper") is not None)


def pcm_recording(raw):
    try:
        with wave.open(io.BytesIO(raw), "rb") as wav:
            count = wav.getnframes()
            if wav.getparams()[:3] != (1,2,16000) or not 1 <= count <= 320000:
                raise ValueError()
            frames = wav.readframes(count)
            if len(frames) != count*2:
                raise ValueError()
    except (EOFError,ValueError,wave.Error):
        raise HTTPException(422,"Use a mono 16 kHz WAV recording up to 20 seconds")
    return frames


@lru_cache(maxsize=1)
def load_model(directory):
    from faster_whisper import WhisperModel
    return WhisperModel(str(directory), device="cpu", compute_type="int8", cpu_threads=4, local_files_only=True)


def transcribe(raw, language):
    frames = pcm_recording(raw)
    if not any(frames):
        raise HTTPException(422, "No speech detected")
    if not configured():
        raise HTTPException(503, "Whisper is unavailable")
    if not _worker.acquire(blocking=False):
        raise HTTPException(429, "Voice reader busy", headers={"Retry-After":"3"})
    try:
        import numpy as np
        samples = np.frombuffer(frames,dtype="<i2").astype(np.float32)/32768
        segments, info = load_model(model_directory()).transcribe(samples, language=None if language=="auto" else language,
            task="transcribe", beam_size=3, vad_filter=True, condition_on_previous_text=False, temperature=0)
        text = " ".join(s.text.strip() for s in segments if s.text.strip()).strip()
    except (RuntimeError,OSError,ImportError,ValueError) as exc:
        raise HTTPException(503, "Voice reader unavailable") from exc
    finally:
        _worker.release()
    if not text or len(text)>1500:
        raise HTTPException(422, "No usable speech found")
    return {"text":text,"language":info.language,"provider":"whisper","review_required":True}
