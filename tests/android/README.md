# Native Android verification

The stock journey selects PMBI code 701 alongside a priced paracetamol pack. It checks the pending-price label and the partial offline total. Use an APK built from the candidate source for this check.

Pass `--cloud` to `verify_android.py` together with `--service-image` to exercise the device’s explicit Gemini button with the synthetic printed label. The isolated API container receives the configured key for that run. The OCR journey checks the name, strength and form and requires a citizen selection before adding the reading.

Run `python tests/verify_offline_ocr.py --container dawacare-emulator --apk PATH --papers .local/handwriting-papers` with an evaluation-signed build and its matching local evaluation key. With Wi-Fi and mobile data disabled, the instrumentation exercises English and Hindi printed controls and the same 13 checksum-verified published handwriting excerpts used in the desktop tests. It reports fields against the existing annotations and checks that each candidate starts unchecked. The excerpts are packaged only in the temporary instrumentation APK.

The instrumentation APK operates the separately signed application through Android accessibility. The private cabinet uses synthetic records. The connected checks start an unexposed API container with a temporary database, seed two synthetic counters, and submit the printed fixture to local OCR. The harness places the fixture in the disposable emulator’s Download directory and opens it through Android’s system file picker. It verifies pack matching in the SDK container before the device journeys.

From PowerShell in the repository root, start a dedicated emulator in Docker Desktop’s Linux backend.

```powershell
$qaBoot = (Resolve-Path tests/android/start-avd.sh).Path
$qaImage = 'ghcr.io/cirruslabs/android-sdk@sha256:54e4ef10f19c211052851736dfb783ee26935a089b06bb1f9019a311cdc38af0'
docker run -d --name dawacare-emulator --mount "type=bind,source=$qaBoot,target=/start-avd.sh,readonly" $qaImage bash /start-avd.sh
docker exec dawacare-emulator adb wait-for-device
docker exec dawacare-emulator adb shell getprop sys.boot_completed
```

Continue once the last command returns `1`. If the Docker Linux backend exposes KVM, including on Windows with nested virtualization, pass `--device /dev/kvm` to `docker run` when starting the emulator. The first software-only boot can take considerably longer.

```powershell
$qaApkDir = Join-Path (Get-Location) '.local\android-qa'
.\mobile\build.ps1 -OutputDirectory $qaApkDir
docker build -t dawacare-native-qa:local .
.\.pilot\Scripts\python.exe tests/verify_android.py --container dawacare-emulator --service-image dawacare-native-qa:local --apk "$qaApkDir\DawaGhar.apk" --screenshot docs/screenshots/android-guide-hi.png
docker rm -f dawacare-emulator
```

Use `--modes guide records` to select journeys. Pass `--apk PATH` to check a specific signed artifact. The verifier reports the shipped file’s SHA-256. The optional screenshot captures the public Hindi list of medicine categories. Personal record visits and image selections are checked through the accessible controls. The software AVD exercises typed input when Android has no speech recognizer. Physical microphone accuracy and handset audio require a device.
