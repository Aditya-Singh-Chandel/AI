"""Replace the film narration with one timed team recording, retaining its music and picture."""

import argparse
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import wave

HERE = Path(__file__).resolve().parent


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recording", type=Path, help="Full-length PCM WAV, recorded from film time zero")
    parser.add_argument("output", type=Path, help="New MP4 filename")
    parser.add_argument("--ffmpeg", default=os.getenv("FFMPEG_EXE") or shutil.which("ffmpeg"),
                        help="FFmpeg executable; the default uses FFMPEG_EXE or PATH")
    args = parser.parse_args()
    if not args.ffmpeg:
        parser.error("Install FFmpeg or pass --ffmpeg PATH_TO_FFMPEG.")
    if args.output.exists() or args.output.suffix.lower() != ".mp4":
        parser.error("Choose a new .mp4 filename.")
    movie = HERE / "DawaGhar-submission.mp4"
    music = HERE / "music-and-cues.m4a"
    if not all(p.is_file() for p in [movie, music, args.recording]):
        parser.error("Keep the submission film and music beside this script and provide an existing WAV.")
    info = subprocess.run([args.ffmpeg, "-hide_banner", "-i", str(movie)], capture_output=True)
    match = re.search(rb"Duration:\s*(\d+):(\d+):([\d.]+)", info.stderr)
    if not match:
        parser.error("Could not read the film duration.")
    seconds = int(match[1]) * 3600 + int(match[2]) * 60 + float(match[3])
    try:
        with wave.open(str(args.recording)) as wav:
            recorded = wav.getnframes() / wav.getframerate()
    except (OSError, wave.Error) as exc:
        parser.error(f"Use a PCM WAV recording: {exc}")
    if abs(recorded - seconds) > 2:
        parser.error(f"Record from time zero against the {seconds:.2f}-second film. The WAV is {recorded:.2f} seconds.")
    output = args.output.resolve()
    partial = output.with_name(output.stem + ".partial.mp4")
    if partial.exists():
        parser.error("An unfinished render already exists beside the chosen output.")
    filters = ("[1:a]aresample=48000,aformat=channel_layouts=stereo,apad[v];"
               "[2:a]aresample=48000[bed];[v][bed]amix=inputs=2:duration=longest:"
               "normalize=0,loudnorm=I=-16:TP=-1.5:LRA=8[mix]")
    try:
        subprocess.run([args.ffmpeg, "-nostdin", "-n", "-v", "error", "-i", str(movie),
                        "-i", str(args.recording), "-i", str(music), "-filter_complex", filters,
                        "-map", "0:v:0", "-map", "[mix]", "-map", "0:a:1?", "-map", "0:s?",
                        "-map_metadata", "0", "-map_chapters", "0", "-c:v", "copy", "-c:s", "copy",
                        "-c:a:0", "aac", "-ar:a:0", "48000", "-b:a:0", "160k", "-c:a:1", "copy",
                        "-metadata:s:a:0", "handler_name=Team voice", "-metadata:s:a:0", "language=mul",
                        "-disposition:a:0", "default", "-t", str(seconds),
                        "-movflags", "+faststart", "-movie_timescale", "1000",
                        "-video_track_timescale", "24000", str(partial)], check=True)
        partial.rename(output)
    finally:
        partial.unlink(missing_ok=True)
    print(output)


if __name__ == "__main__":
    main()
