"""Mix a full-length team recording into one DawaGhar submission cut."""

import argparse
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import wave


HERE = Path(__file__).resolve().parent


def film_duration(ffmpeg, movie):
    result = subprocess.run([ffmpeg, "-nostdin", "-hide_banner", "-i", str(movie)],
                            capture_output=True)
    match = re.search(rb"Duration:\s*(\d+):(\d+):([\d.]+)", result.stderr)
    if not match:
        raise ValueError(f"FFmpeg could not read {movie}.")
    return int(match[1]) * 3600 + int(match[2]) * 60 + float(match[3])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("language", choices=("hinglish", "english"))
    parser.add_argument("recording", type=Path, help="PCM WAV starting at film time zero")
    parser.add_argument("output", type=Path, help="New .mp4 filename")
    parser.add_argument("--film", type=Path, help="Location of the matching original judge cut")
    parser.add_argument("--bed", type=Path, help="Override the supplied language-specific music and phone track")
    parser.add_argument("--ffmpeg", default=os.environ.get("FFMPEG_EXE") or shutil.which("ffmpeg"))
    args = parser.parse_args()
    if not args.ffmpeg:
        parser.error("Install FFmpeg or provide its executable with --ffmpeg.")
    name = f"DawaGhar-{args.language.capitalize()}.mp4"
    film_folder = "final" if args.language == "english" else "submit"
    movie = args.film or HERE.parent / film_folder / name
    if not args.film and not movie.is_file():
        movie = HERE / name
    bed = args.bed or HERE / f"{args.language}-bed.m4a"
    for file in (movie, bed, args.recording):
        if not file.is_file():
            parser.error(f"File missing: {file}")
    output = args.output.resolve()
    if output.exists() or output.suffix.lower() != ".mp4" or not output.parent.is_dir():
        parser.error("Choose a new .mp4 file in an existing folder.")
    try:
        seconds = film_duration(args.ffmpeg, movie)
        bed_seconds = film_duration(args.ffmpeg, bed)
        with wave.open(str(args.recording)) as recording:
            recorded = recording.getnframes() / recording.getframerate()
        if abs(bed_seconds - seconds) > .2:
            parser.error("Choose the film and sound bed for the same language.")
        if abs(recorded - seconds) > 1:
            parser.error(f"The film lasts {seconds:.2f} seconds. The WAV lasts {recorded:.2f}. Export the full timeline.")
        graph = ("[1:a]aresample=48000,aformat=channel_layouts=stereo,apad[voice];"
                 "[2:a]aresample=48000[bed];[voice][bed]amix=inputs=2:duration=shortest:normalize=0,"
                 "loudnorm=I=-16:TP=-1.5:LRA=8[mix]")
        with tempfile.TemporaryDirectory(prefix=".dawaghar-", dir=output.parent) as temp:
            partial = Path(temp) / "mix.mp4"
            subprocess.run([args.ffmpeg, "-nostdin", "-n", "-v", "error", "-i", str(movie),
                            "-i", str(args.recording), "-i", str(bed), "-filter_complex", graph,
                            "-map", "0:v:0", "-map", "[mix]", "-map", "0:s?", "-map_metadata", "0",
                            "-map_chapters", "0", "-c:v", "copy", "-c:s", "copy", "-c:a", "aac",
                            "-ar", "48000", "-b:a", "160k", "-disposition:a:0", "default",
                            "-metadata:s:a:0", "handler_name=Team voice",
                            "-metadata:s:a:0", "language=" + ("eng" if args.language == "english" else "mul"),
                            "-movflags", "+faststart", "-movie_timescale", "1000",
                            "-video_track_timescale", "24000", str(partial)], check=True)
            # Publish the finished file without replacing a file created by another render.
            if os.name == "nt":
                partial.rename(output)
            else:
                os.link(partial, output)
    except (OSError, EOFError, ValueError, wave.Error, subprocess.CalledProcessError) as error:
        parser.exit(1, str(error) + "\n")
    print(output)


if __name__ == "__main__":
    main()
