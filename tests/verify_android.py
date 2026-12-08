"""Drive the signed native app on a dedicated Docker Android emulator. Uses synthetic records only."""

import argparse
from contextlib import contextmanager
from hashlib import sha256
from pathlib import Path
import subprocess
import sys
import time
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
HARNESS = "in.dawaghar.care.qa/.Journey"


def run(*args, input_bytes=None, timeout=240):
    result = subprocess.run(list(map(str, args)), input=input_bytes, stdout=subprocess.PIPE,
                            stderr=subprocess.STDOUT, timeout=timeout)
    output = result.stdout.decode("utf8", errors="replace").strip()
    if result.returncode:
        raise RuntimeError(output)
    return output


@contextmanager
def isolated_service(image, container):
    if not image:
        yield ""
        return
    name = "dawacare-android-qa-" + uuid4().hex[:10]
    run("docker", "run", "--rm", "-d", "--name", name, "--network", "container:" + container,
        "--read-only", "--tmpfs", "/tmp:rw,size=160m", "-e", "PORT=18742", "-e", "PYTHON_DOTENV_DISABLED=1",
        "-e", "DAWAGHAR_DB=/tmp/synthetic.sqlite3", image, "uvicorn", "app:app",
        "--host", "0.0.0.0", "--port", "18742", "--access-log")
    try:
        for attempt in range(25):
            try:
                run("docker", "exec", name, "python", "-c",
                    "import urllib.request; urllib.request.urlopen('http://127.0.0.1:18742/healthz',timeout=3)")
                break
            except RuntimeError:
                if attempt == 24:
                    raise
                time.sleep(1)
        run("docker", "exec", "-i", name, "python", "-", input_bytes=(ROOT / "tests/android/seed.py").read_bytes())
        yield "http://10.0.2.2:18742"
    finally:
        try:
            logs = run("docker", "logs", name).splitlines()
            native_requests = [line for line in logs if "POST /citizen-api/basket " in line or "POST /api/read-label?" in line]
            for line in native_requests:
                print("Native service", line.split('"')[-2:], flush=True)
        finally:
            run("docker", "stop", name)


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="backslashreplace")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--container", required=True, help="Dedicated, disposable Android SDK container with a booted AVD")
    parser.add_argument("--serial", default="emulator-5554")
    parser.add_argument("--apk", type=Path, default=ROOT / "web/downloads/DawaGhar.apk")
    parser.add_argument("--service-image", help="Local DawaGhar image for the isolated real OCR and partner-stock checks")
    parser.add_argument("--modes", nargs="+", choices=["guide", "records", "stock", "ocr"])
    parser.add_argument("--screenshot", type=Path, help="Capture the public Hindi guide category page")
    args = parser.parse_args()
    adb = ["docker", "exec", args.container, "adb", "-s", args.serial]
    if not args.serial.startswith("emulator-") or run(*adb, "shell", "getprop", "ro.kernel.qemu") != "1":
        raise RuntimeError("Choose a dedicated emulator serial.")
    if run(*adb, "shell", "getprop", "sys.boot_completed") != "1":
        raise RuntimeError("Wait for the AVD to complete startup.")
    modes = args.modes or (["guide", "records", "stock", "ocr"] if args.service_image else ["guide", "records", "stock"])
    if "ocr" in modes and not args.service_image:
        raise ValueError("Use --service-image to exercise the real synthetic image through local OCR.")
    work = "/tmp/dawacare-qa"
    run("docker", "exec", args.container, "mkdir", "-p", work)
    for file in ("AndroidManifest.xml", "build.sh", "Journey.java", "PackLookupCheck.java"):
        run("docker", "cp", ROOT / "tests/android" / file, args.container + ":" + work + "/" + file)
    run("docker", "cp", ROOT / "mobile/src/in/dawaghar/care/PackLookup.java",
        args.container + ":" + work + "/PackLookup.java")
    run("docker", "cp", ROOT / "samples/synthetic-label-500mg.png",
        args.container + ":" + work + "/synthetic-label-500mg.png")
    build = run("docker", "exec", args.container, "bash", work + "/build.sh")
    print("\n".join(line for line in build.splitlines() if "catalogue checks passed" in line), flush=True)
    expected = sha256(args.apk.read_bytes()).hexdigest()
    try:
        paths = run(*adb, "shell", "pm", "path", "in.dawaghar.care").splitlines()
        base = next((row[8:] for row in paths if row.startswith("package:") and row.endswith("/base.apk")), "")
        installed_hash = run(*adb, "shell", "sha256sum", base).split()[0] if base else ""
    except RuntimeError:
        installed_hash = ""
    if installed_hash != expected:
        run("docker", "cp", args.apk, args.container + ":" + work + "/under-test.apk")
        print(run(*adb, "install", "--no-incremental", "-r", work + "/under-test.apk"), flush=True)
    print("Native app SHA-256", expected, flush=True)
    print(run(*adb, "install", "--no-incremental", "-r", work + "/verifier.apk"), flush=True)
    run(*adb, "shell", "wm", "dismiss-keyguard")
    if "ocr" in modes:
        sample="/sdcard/Download/dawaghar-qa-label.png"
        run(*adb, "push", work + "/synthetic-label-500mg.png", sample)
        run(*adb, "shell", "am", "broadcast", "-a", "android.intent.action.MEDIA_SCANNER_SCAN_FILE",
            "-d", "file://" + sample)
    failures = []
    with isolated_service(args.service_image, args.container) as server:
        for mode in modes:
            extras = ["-e", "mode", mode]
            if server:
                extras += ["-e", "server", server, "-e", "stockLabel", "QA%20Pharmacy%20East"]
            if mode == "guide" and args.screenshot:
                extras += ["-e", "screenshot", "yes"]
            print("Native UI:", mode, flush=True)
            try:
                output = run(*adb, "shell", "am", "instrument", "-w", *extras, HARNESS, timeout=720)
            except (RuntimeError, subprocess.TimeoutExpired) as error:
                print(error, flush=True)
                failures.append(mode)
                continue
            print(output, flush=True)
            if "INSTRUMENTATION_RESULT: result=" + mode + " passed" not in output:
                failures.append(mode)
                continue
            if mode == "guide" and args.screenshot:
                capture = subprocess.run([*adb, "exec-out", "run-as", "in.dawaghar.care.qa",
                                          "cat", "files/guide-hi.png"], check=True, stdout=subprocess.PIPE)
                if not capture.stdout.startswith(b"\x89PNG\r\n\x1a\n"):
                    raise RuntimeError("Public guide capture was unavailable.")
                args.screenshot.parent.mkdir(parents=True, exist_ok=True)
                args.screenshot.write_bytes(capture.stdout)
    if failures:
        raise RuntimeError("Native journeys requiring attention: " + ", ".join(failures))


if __name__ == "__main__":
    main()
