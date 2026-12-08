"""Decode the delivered media and check the actual organizer-template and caption artifacts."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import wave
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import av
import fitz
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
PACKAGE = ROOT / "docs/hackathon/submission"
NS = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}


def seconds(stamp):
    hours, minutes, seconds_text = stamp.split(":")
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds_text.replace(",", "."))


def playback_signature(movie):
    with av.open(str(movie)) as container:
        picture = hashlib.sha256()
        hindi_track = container.streams.audio[1]
        hindi_audio = hashlib.sha256()
        captions = {track.index: hashlib.sha256() for track in container.streams.subtitles}
        for packet in container.demux():
            if packet.stream.type == "video":
                picture.update(bytes(packet))
            elif packet.stream.index == hindi_track.index:
                hindi_audio.update(bytes(packet))
            elif packet.stream.index in captions:
                captions[packet.stream.index].update(bytes(packet))
        chapters = [(round(c["start"] * float(c["time_base"]), 2), c["metadata"]["title"])
                    for c in container.chapters()]
        languages = [track.metadata.get("language") for track in container.streams.subtitles]
        return picture.digest(), hindi_audio.digest(), [h.digest() for h in captions.values()], languages, chapters


def verify_redub(ffmpeg, movie, duration, recording):
    with tempfile.TemporaryDirectory(prefix="dawaghar-redub-") as tmp:
        folder = Path(tmp)
        output = folder / "team.mp4"
        short = folder / "short.wav"
        with wave.open(str(short), "wb") as wav:
            wav.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
            wav.writeframes(bytes(32000))
        command = [sys.executable, str(PACKAGE / "voiceover.py")]
        options = ["--ffmpeg", str(ffmpeg)]
        result = subprocess.run(command + [str(short), str(output)] + options, capture_output=True)
        assert result.returncode and b"Record from time zero" in result.stderr and not output.exists()
        if recording is None:
            recording = folder / "timed.wav"
            with wave.open(str(recording), "wb") as wav:
                wav.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
                wav.writeframes(bytes(2 * round(duration * 16000)))
        subprocess.run(command + [str(recording), str(output)] + options, check=True)
        assert playback_signature(output) == playback_signature(movie)
        with av.open(str(output)) as dubbed:
            assert abs(dubbed.duration / av.time_base - duration) < .1
            assert dubbed.streams.audio[0].layout.name == "stereo"
            assert sum(frame.samples for frame in dubbed.decode(audio=0)) >= (duration - .1) * 48000
        result = subprocess.run(command + [str(recording), str(output)] + options, capture_output=True)
        assert result.returncode and b"Choose a new .mp4 filename" in result.stderr
    print("Redub preserved picture, Hindi audio, captions and chapters. Short recordings and overwrites were rejected.")


def verify_audio(film, index, duration):
    with av.open(str(film)) as media:
        track = media.streams.audio[index]
        assert track.codec_context.name == "aac" and track.layout.name == "stereo"
        samples = 0
        peak = 0
        audible_seconds = 0
        for frame in media.decode(track):
            level = float(np.max(np.abs(frame.to_ndarray())))
            samples += frame.samples
            if level > .05:
                audible_seconds += frame.samples / frame.sample_rate
            peak = max(peak, level)
        assert abs(samples / 48000 - duration) < .12
        assert audible_seconds > 180 and .2 < peak < 1
        return samples


def verify_deck(title, sections, hindi=False):
    with ZipFile(PACKAGE / (title + ".pptx")) as deck:
        slides = sorted(n for n in deck.namelist() if re.fullmatch(r"ppt/slides/slide\d+\.xml", n))
        assert len(slides) == 7 and deck.testzip() is None
        for i, (slide, section) in enumerate(zip(slides, sections), start=1):
            raw = ET.fromstring(deck.read(slide))
            texts = [node.text for node in raw.findall(".//a:t", NS)]
            assert section in texts and "GUIDE" not in texts
            note = ET.fromstring(deck.read(f"ppt/notesSlides/notesSlide{i}.xml"))
            note_text = "".join(node.text or "" for node in note.findall(".//a:t", NS))
            assert len(note_text) > 200
            if hindi:
                assert len(re.findall(r"[\u0900-\u097f]", note_text)) > 100
    with fitz.open(PACKAGE / (title + ".pdf")) as doc:
        assert len(doc) == 7
        for p, heading in zip(doc, sections):
            text = p.get_text()
            if hindi:
                assert len(re.findall(r"[\u0900-\u097f]", text)) > 30
            else:
                assert heading in text
            assert abs(p.rect.width / p.rect.height - 16/9) < .002


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ffmpeg", type=Path, help="Also verify the team's replacement voiceover workflow.")
    parser.add_argument("--recording", type=Path, help="Optional timed PCM WAV for the redub test.")
    args = parser.parse_args()
    title = "DawaGhar-submission"
    film = PACKAGE / (title + ".mp4")
    with av.open(str(film)) as media:
        video = media.streams.video[0]
        assert (video.codec_context.name, video.width, video.height) == ("h264", 1920, 1080)
        assert [s.metadata.get("language") for s in media.streams.audio] == ["mul", "hin"]
        assert {s.metadata.get("language") for s in media.streams.subtitles} == {"eng", "hin"}
        duration = media.duration / av.time_base
        assert 180 <= duration <= 300
        chapters = media.chapters()
        assert len(chapters) == 18 and chapters[0]["start"] == 0
        assert all(c["metadata"].get("title") and c["start"] < c["end"] for c in chapters)
        assert all(a["end"] == b["start"] for a, b in zip(chapters, chapters[1:]))
        assert abs(chapters[-1]["end"] * float(chapters[-1]["time_base"]) - duration) < .1
        video.thread_type = "AUTO"
        video.codec_context.thread_count = 4
        count = sum(1 for _ in media.decode(video=0))
        assert abs(count / 24 - duration) <= .1
    samples = [verify_audio(film, i, duration) for i in (0, 1)]
    script = json.loads((PACKAGE / "narration.json").read_text(encoding="utf8"))
    assert len(script) == 18
    all_lines = [line for scene in script for line in scene["lines"]]
    for track_index, (language, index) in enumerate((("en", 1), ("hi", 2))):
        text = (PACKAGE / f"{title}.{language}.srt").read_text(encoding="utf-8-sig")
        blocks = text.strip().split("\n\n")
        assert len(blocks) == len(all_lines) == 37
        with av.open(str(film)) as media:
            embedded = []
            for packet in media.demux(media.streams.subtitles[track_index]):
                data = bytes(packet)
                size = int.from_bytes(data[:2], "big")
                if size:
                    embedded.append(data[2:2+size].decode("utf8"))
        assert embedded == [line[index] for line in all_lines]
        previous_end = 0
        for line, block in zip(all_lines, blocks):
            _, times, caption = block.split("\n", 2)
            start, end = map(seconds, times.split(" --> "))
            assert previous_end <= start < end <= duration
            assert caption == line[index]
            previous_end = end
    sections = ["DawaGhar", "Use case and outcome", "Innovation and differentiation",
                "Architecture and AI features", "Scalability and path to production",
                "Responsible AI", "Limitations and challenges"]
    verify_deck(title, sections)
    verify_deck("DawaGhar-Hindi", ["दवाघर", "मीरा के पर्चे का कुल खर्च", "पर्चे से अगली खरीद तक",
                "दवा की खोज कैसे काम करती है", "ज़्यादा माँग सँभालने की तैयारी", "निजता और सुरक्षित जाँच",
                "सीमाएँ और ज़मीनी जाँच"], hindi=True)
    with ZipFile(PACKAGE / "DawaGhar-demo-kit.zip") as portable:
        assert portable.testzip() is None
        assert {"START-HERE.txt", "DawaGhar-demo.html", "offline-brand-index.zip",
                "case.js", "case.css", "voiceover.py", "music-and-cues.m4a"} <= set(portable.namelist())
        for member in portable.namelist():
            if member == "START-HERE.txt":
                continue
            path = PACKAGE / member
            packaged, checked_out = portable.read(member), path.read_bytes()
            if path.suffix in {".html", ".js", ".css", ".md", ".srt", ".json", ".py", ".yaml", ".sh", ".ini"} or path.name == "Dockerfile":
                packaged = packaged.replace(b"\r\n", b"\n")
                checked_out = checked_out.replace(b"\r\n", b"\n")
            assert packaged == checked_out, member
    print(f"Decoded {count} HD video frames and both stereo soundtracks ({samples} samples) over {duration:.2f}s.")
    print("Both embedded subtitle tracks, 37 matching captions per language, both seven-slide decks with notes, both PDFs and the portable ZIP passed.")
    if args.ffmpeg:
        verify_redub(args.ffmpeg, film, duration, args.recording)


if __name__ == "__main__":
    main()
