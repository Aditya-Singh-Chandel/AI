"""Run real on-phone OCR on the disposable Android emulator with Wi-Fi and mobile data disabled."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import uuid
import zipfile

ROOT = Path(__file__).resolve().parents[1]
IMAGE = "ghcr.io/cirruslabs/android-sdk@sha256:54e4ef10f19c211052851736dfb783ee26935a089b06bb1f9019a311cdc38af0"


def verify_assets(apk):
    models = {"eng": "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2",
              "hin": "4c73ffc59d497c186b19d1e90f5d721d678ea6b2e277b719bee4e2af12271825"}
    with zipfile.ZipFile(apk) as package:
        for language, digest in models.items():
            data = package.read(f"assets/tessdata/{language}.traineddata")
            if hashlib.sha256(data).hexdigest() != digest:
                raise ValueError(f"Unexpected {language} OCR model")
        for abi in ("arm64-v8a", "armeabi-v7a", "x86", "x86_64"):
            for library in ("tesseract", "leptonica", "jpeg", "pngx"):
                with package.open(f"lib/{abi}/lib{library}.so") as native:
                    if native.read(4) != b"\x7fELF":
                        raise ValueError(f"Invalid {abi} {library} library")


def verify(apk, container, serial, papers=None):
    sys.path.insert(0, str(ROOT))
    from handwriting_check import REFERENCE, fetch_missing_papers, score_draft, source_crops
    verify_assets(apk)
    if not serial.startswith("emulator-"):
        raise ValueError("Choose a disposable emulator")
    adb = ["docker", "exec", container, "adb", "-s", serial]

    def run(*arguments, capture=False, timeout=600):
        result = subprocess.run(arguments, check=True, capture_output=capture, text=True,
                                encoding="utf-8", errors="replace", timeout=timeout)
        return (result.stdout or "").strip()

    if run(*adb, "shell", "getprop", "ro.kernel.qemu", capture=True) != "1":
        raise ValueError("A disposable emulator is required")
    wifi = run(*adb, "shell", "settings", "get", "global", "wifi_on", capture=True) == "1"
    data = run(*adb, "shell", "settings", "get", "global", "mobile_data", capture=True) == "1"
    remote = f"/tmp/dg-ocr-{uuid.uuid4().hex}.apk"
    with tempfile.TemporaryDirectory() as tmp:
        if papers is None:
            papers = ROOT / ".local/handwriting-papers"
            fetch_missing_papers(papers)
        crops = Path(tmp) / "crops"
        crops.mkdir()
        for label, image in source_crops(papers):
            (crops / (label + ".png")).write_bytes(image)
        run("docker", "run", "--rm",
            "--mount", f"type=bind,source={ROOT/'tests/android/offline-ocr'},target=/source,readonly",
            "--mount", f"type=bind,source={ROOT/'.local/android-signing'},target=/signing,readonly",
            "--mount", f"type=bind,source={Path(tmp).resolve()},target=/output", IMAGE, "bash", "/source/build.sh")
        try:
            for binary in (apk, Path(tmp)/"OfflineOcr.apk"):
                run("docker", "cp", str(binary), f"{container}:{remote}")
                run(*adb, "install", "-r", remote)
            run(*adb, "shell", "svc", "wifi", "disable")
            run(*adb, "shell", "svc", "data", "disable")
            output = run(*adb, "shell", "am", "instrument", "-w", "-r", "in.dawaghar.offlineqa/.OfflineOcr",
                         capture=True, timeout=1800)
            marker = "INSTRUMENTATION_RESULT: handwriting="
            print("\n".join(line for line in output.splitlines() if not line.startswith(marker)), flush=True)
            if "INSTRUMENTATION_CODE: -1" not in output or "\nPASS\n" not in output or "\nFAIL\n" in output:
                raise RuntimeError("Offline OCR journey failed")
            drafts = json.loads(next(line[len(marker):] for line in output.splitlines() if line.startswith(marker)))
            cases = json.loads(REFERENCE.read_text(encoding="utf8"))["cases"]
            if drafts.keys() != cases.keys():
                raise AssertionError("The Android reader did not review every published excerpt")
            scores = [score_draft(drafts[key], case) for key, case in cases.items() if case["fields"]]
            exact = sum(row["all_reference_fields_on_one_line"] for row in scores)
            print(f"Android handwriting: {sum(bool(v) for v in drafts.values())}/{len(drafts)} drafts, {exact}/{len(scores)} exact.")
            for field in ("name", "strength", "form"):
                fields = [row["fields"][field] for row in scores if field in row["fields"]]
                print(f"  {field}: {fields.count('reference present')}/{len(fields)}")
        finally:
            run(*adb, "shell", "svc", "wifi", "enable" if wifi else "disable")
            run(*adb, "shell", "svc", "data", "enable" if data else "disable")
            run("docker", "exec", container, "rm", "-f", remote)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apk", type=Path, default=ROOT/"web/downloads/DawaGhar.apk")
    parser.add_argument("--container", default="dawacare-emulator")
    parser.add_argument("--serial", default="emulator-5554")
    parser.add_argument("--papers", type=Path, help="Directory containing the three checksum-verified public PDFs")
    args = parser.parse_args()
    verify(args.apk.resolve(strict=True), args.container, args.serial, args.papers)
