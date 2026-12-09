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
SUBMIT = PACKAGE.parent / "submit"
FINAL = PACKAGE.parent / "final"
TEAM = PACKAGE.parent / "voiceover"
NS = {"a": "http://schemas.openxmlformats.org/drawingml/2006/main"}


def seconds(stamp):
    hours, minutes, seconds_text = stamp.split(":")
    return int(hours) * 3600 + int(minutes) * 60 + float(seconds_text.replace(",", "."))


def playback_signature(movie):
    with av.open(str(movie)) as container:
        picture = hashlib.sha256()
        captions = {track.index: hashlib.sha256() for track in container.streams.subtitles}
        for packet in container.demux():
            if packet.stream.type == "video":
                picture.update(bytes(packet))
            elif packet.stream.index in captions:
                captions[packet.stream.index].update(bytes(packet))
        chapters = [(c["start"], c["end"], str(c["time_base"]), c["metadata"]["title"])
                    for c in container.chapters()]
        languages = [track.metadata.get("language") for track in container.streams.subtitles]
        return picture.digest(), [h.digest() for h in captions.values()], languages, chapters


def verify_redub(ffmpeg, movie, duration, language):
    with tempfile.TemporaryDirectory(prefix="dawaghar-redub-") as tmp:
        folder = Path(tmp)
        output = folder / "team.mp4"
        short = folder / "short.wav"
        with wave.open(str(short), "wb") as wav:
            wav.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
            wav.writeframes(bytes(32000))
        command = [sys.executable, str(TEAM / "voiceover.py"), language]
        options = ["--ffmpeg", str(ffmpeg)]
        result = subprocess.run(command + [str(short), str(output)] + options, capture_output=True)
        assert result.returncode and b"Export the full timeline" in result.stderr and not output.exists()
        recording = folder / "timed.wav"
        with wave.open(str(recording), "wb") as wav:
            wav.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
            wav.writeframes(bytes(2 * round(duration * 16000)))
        wrong = "hinglish" if language == "english" else "english"
        mismatch = subprocess.run(command + [str(recording), str(output), "--bed", str(TEAM / f"{wrong}-bed.m4a")] + options,
                                  capture_output=True)
        assert mismatch.returncode and b"same language" in mismatch.stderr and not output.exists()
        subprocess.run(command + [str(recording), str(output)] + options, check=True)
        assert playback_signature(output) == playback_signature(movie)
        with av.open(str(output)) as dubbed:
            assert abs(dubbed.duration / av.time_base - duration) < .1
            assert len(dubbed.streams.audio) == 1
            assert dubbed.streams.audio[0].metadata["language"] == ("mul" if language == "hinglish" else "eng")
            assert dubbed.streams.audio[0].layout.name == "stereo"
            assert sum(frame.samples for frame in dubbed.decode(audio=0)) >= (duration - .1) * 48000
        result = subprocess.run(command + [str(recording), str(output)] + options, capture_output=True)
        assert result.returncode and b"Choose a new .mp4" in result.stderr
    print(f"{language}: voice replacement preserved the picture, both subtitles and chapters; invalid inputs were rejected.")


def verify_audio(film, index, duration, subtitles):
    with av.open(str(film)) as media:
        track = media.streams.audio[index]
        assert track.codec_context.name == "aac" and track.layout.name == "stereo"
        samples = 0
        peak = 0
        audible_times = []
        for frame in media.decode(track):
            level = float(np.max(np.abs(frame.to_ndarray())))
            samples += frame.samples
            if level > .05:
                audible_times.append(float(frame.time))
            peak = max(peak, level)
        assert abs(samples / 48000 - duration) < .12
        assert .2 < peak < 1
        # A shorter conversational edit has more brief pauses. Check every spoken
        # subtitle, including the separate Hindi phone clip, for sustained audio.
        for block in subtitles.strip().split("\n\n"):
            _, interval, _ = block.split("\n", 2)
            start, end = map(seconds, interval.split(" --> "))
            active = sum(start <= time < end for time in audible_times) * 1024 / 48000
            assert active > .2 * (end-start), (start, end, active)
        return samples


def verify_deck(slides_file, pdf_file, sections, hindi=False):
    with ZipFile(slides_file) as deck:
        slides = sorted(n for n in deck.namelist() if re.fullmatch(r"ppt/slides/slide\d+\.xml", n))
        assert len(slides) == 7 and deck.testzip() is None
        for i, (slide, section) in enumerate(zip(slides, sections), start=1):
            raw = ET.fromstring(deck.read(slide))
            texts = [node.text for node in raw.findall(".//a:t", NS)]
            assert section in texts and "GUIDE" not in texts
            assert not re.search(r"voiceover\.py|replace (the |your )?narration|caption timing", " ".join(texts), re.I)
            body = " ".join(texts)
            if i == 2:
                for price in ("₹13.12", "₹76", "₹60", "₹56", "₹20", "26.3%"):
                    assert price in body, (slides_file, price)
            if i == 3:
                assert len(raw.findall(".//{http://schemas.openxmlformats.org/presentationml/2006/main}pic")) >= 2
            if i == 6:
                for field in ("36. ee", "₹36.00", "<PERSON>", "<EMAIL_ADDRESS>"):
                    assert field in body, (slides_file, field)
            if i == 5 and not hindi:
                slide_text = " ".join(texts).casefold()
                for key in ("pilot", "price", "pickup", "cost", "queue", "replay"):
                    assert key in slide_text, key
            note = ET.fromstring(deck.read(f"ppt/notesSlides/notesSlide{i}.xml"))
            note_text = "".join(node.text or "" for node in note.findall(".//a:t", NS))
            assert len(note_text) > 200
            if hindi:
                assert len(re.findall(r"[\u0900-\u097f]", note_text)) > 100
    with fitz.open(pdf_file) as doc:
        assert len(doc) == 7
        for p, heading in zip(doc, sections):
            text = p.get_text()
            if hindi:
                assert len(re.findall(r"[\u0900-\u097f]", text)) > 30
            else:
                assert heading in text
            assert abs(p.rect.width / p.rect.height - 16/9) < .002


def english_script(original):
    edit = json.loads((PACKAGE / "english-edit.json").read_text(encoding="utf8"))
    script = []
    for scene in original:
        lines = []
        for index, row in enumerate(scene["lines"]):
            replacement = edit["replace"].get(f"{scene['id']}/{index}")
            lines.append([row[0], *replacement, row[3]] if replacement else row)
        script.append({"id": scene["id"], "lines": lines})
        for addition in edit["insert"]:
            if addition["after"] == scene["id"]:
                script.append({"id": addition["id"], "lines": [["", en, hi, ""] for en, hi in addition["lines"]]})
    return script


def verify_cut(language, script):
    english = language == "english"
    film = (FINAL if english else SUBMIT) / f"DawaGhar-{language.capitalize()}.mp4"
    with av.open(str(film)) as media:
        video = media.streams.video[0]
        assert (video.codec_context.name, video.width, video.height) == ("h264", 1920, 1080)
        assert float(video.average_rate) == 24
        assert [s.metadata.get("language") for s in media.streams.audio] == ["mul" if language == "hinglish" else "eng"]
        assert [s.metadata.get("language") for s in media.streams.subtitles] == ["eng", "hin"]
        duration = media.duration / av.time_base
        assert 180 <= duration <= 300
        chapters = media.chapters()
        assert len(chapters) == len(script) == (21 if english else 19) and chapters[0]["start"] == 0
        assert all(c["metadata"].get("title") and c["start"] < c["end"] for c in chapters)
        assert all(a["end"] == b["start"] for a, b in zip(chapters, chapters[1:]))
        assert abs(chapters[-1]["end"] * float(chapters[-1]["time_base"]) - duration) < .1
        assert "lowest confirmed price" in chapters[2]["metadata"]["title"]
        assert "production" in chapters[-2]["metadata"]["title"]
        assert chapters[-1]["metadata"]["title"] == "Meera’s purchase"
        if english:
            titles = [chapter["metadata"]["title"] for chapter in chapters]
            assert titles[titles.index("Care and schemes")+1] == "Check the primary health centre list"
            assert titles[titles.index("Shelf count and district reports")+1] == "From a shelf photo to a buyer’s phone"
        video.thread_type = "AUTO"
        video.codec_context.thread_count = 4
        count = sum(1 for _ in media.decode(video=0))
        assert count == (7095 if english else 6441)
        assert abs(count / 24 - duration) <= .1
    samples = verify_audio(film, 0, duration, (TEAM / f"{language}.en.srt").read_text(encoding="utf-8-sig"))
    all_lines = [line for scene in script for line in scene["lines"]]
    assert len(all_lines) == (42 if english else 39)
    assert not re.search(r"voiceover\.py|caption timing|replace (?:the |your )?narration|record your (?:own|team) voice",
                         " ".join(text for line in all_lines for text in line), re.I)
    voice_scene = next(scene for scene in script if scene["id"] == "voice")
    phone = all_lines.index(voice_scene["lines"][0])
    for track_index, (caption_language, index) in enumerate((("en", 1), ("hi", 2))):
        text = (TEAM / f"{language}.{caption_language}.srt").read_text(encoding="utf-8-sig")
        blocks = text.strip().split("\n\n")
        assert len(blocks) == len(all_lines) + 2
        with av.open(str(film)) as media:
            embedded = []
            stream = media.streams.subtitles[track_index]
            for packet in media.demux(stream):
                data = bytes(packet)
                size = int.from_bytes(data[:2], "big")
                if size:
                    embedded.append((float(packet.pts * stream.time_base), float((packet.pts + packet.duration) * stream.time_base), data[2:2+size].decode("utf8")))
        assert len(embedded) == len(blocks)
        lines = [entry[2] for entry in embedded]
        assert lines[phone + 1] == ("Paracetamol, five hundred milligrams." if index == 1 else "पैरासिटामोल पाँच सौ मिलीग्राम।")
        lines[phone:phone+3] = [lines[phone] + " " + lines[phone+2]]
        assert lines == [line[index] for line in all_lines]
        previous_end = 0
        for packed, block in zip(embedded, blocks):
            _, times, caption = block.split("\n", 2)
            start, end = map(seconds, times.split(" --> "))
            assert previous_end <= start < end <= duration
            assert caption == packed[2] and abs(packed[0]-start) < .006 and abs(packed[1]-end) < .006
            previous_end = end
    team_script = (TEAM / f"{language.capitalize()}-script.md").read_text("utf8")
    assert len(re.findall(r"^\*\*\d+:\d{2}\.\d{2}–\d+:\d{2}\.\d{2}\*\*", team_script, re.M)) == len(all_lines) + 1
    assert "Leave " in team_script and "phone recording" in team_script
    print(f"{language}: {count} HD frames, {samples} stereo samples, {len(blocks)} timed subtitles in each language and {len(chapters)} chapters across {duration:.3f}s.", flush=True)
    return film, duration


def verify_archive(archive, directory, required, excluded, skip=()):
    with ZipFile(archive) as portable:
        members = set(portable.namelist())
        assert portable.testzip() is None and required <= members and not members.intersection(excluded)
        for member in members.difference(skip):
            path = directory / member
            packaged, checked_out = portable.read(member), path.read_bytes()
            if path.suffix in {".html", ".js", ".css", ".md", ".srt", ".py"}:
                packaged = packaged.replace(b"\r\n", b"\n")
                checked_out = checked_out.replace(b"\r\n", b"\n")
            assert packaged == checked_out, member


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ffmpeg", type=Path, help="Exercise both team voice replacement workflows.")
    args = parser.parse_args()
    assert {p.name for p in FINAL.iterdir() if not p.name.startswith("~$")} == {"DawaGhar-English.mp4", "DawaGhar.pptx"}
    script = json.loads((PACKAGE / "narration.json").read_text(encoding="utf8"))
    cuts = {"hinglish": verify_cut("hinglish", script), "english": verify_cut("english", english_script(script))}
    assert abs(cuts["hinglish"][1]-cuts["english"][1]) > 1
    sections = ["DawaGhar", "Use case and outcome", "Innovation and differentiation",
                "Architecture and AI features", "Scalability and path to production",
                "Responsible AI", "Limitations and challenges"]
    verify_deck(FINAL / "DawaGhar.pptx", PACKAGE / "DawaGhar-final.pdf", sections)
    verify_deck(PACKAGE / "DawaGhar-final-Hindi.pptx", PACKAGE / "DawaGhar-final-Hindi.pdf",
                ["दवाघर", "उपयोग और नतीजा", "क्या अलग है", "तकनीक और एआई", "वास्तविक सेवा तक का रास्ता",
                 "जवाबदेह एआई", "सीमाएँ और चुनौतियाँ"], hindi=True)
    verify_archive(PACKAGE / "DawaGhar-demo-kit.zip", PACKAGE, {"START-HERE.txt", "DawaGhar-demo.html",
                   "offline-brand-index.zip", "case.js", "case.css", "case-comparison.js", "case-motion.js"},
                   {"voiceover.py", "music-and-cues.m4a", "README.md", "English-script.md", "Hinglish-script.md"}, {"START-HERE.txt"})
    verify_archive(TEAM / "DawaGhar-recording-kit.zip", TEAM, {"README.md", "voiceover.py", "English-script.md",
                   "Hinglish-script.md", "english-bed.m4a", "hinglish-bed.m4a", "english.hi.srt", "hinglish.en.srt"}, {})
    print("English and Hindi slides, notes, PDFs, standalone product replay and separate recording kit passed.", flush=True)
    if args.ffmpeg:
        for language, (film, duration) in cuts.items():
            verify_redub(args.ffmpeg, film, duration, language)


if __name__ == "__main__":
    main()
