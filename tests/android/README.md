# Native Android verification

The instrumentation APK operates the separately signed application through Android accessibility. The private cabinet uses synthetic records. The connected checks start an unexposed API container with a temporary database, seed two synthetic counters, and submit the printed fixture to local OCR. The harness places the fixture in the disposable emulator’s Download directory and opens it through Android’s system file picker. It verifies pack matching in the SDK container before the device journeys.

From PowerShell in the repository root, start a dedicated emulator in Docker Desktop’s Linux backend.

```powershell
$qaBoot = (Resolve-Path tests/android/start-avd.sh).Path
$qaImage = 'ghcr.io/cirruslabs/android-sdk@sha256:54e4ef10f19c211052851736dfb783ee26935a089b06bb1f9019a311cdc38af0'
docker run -d --name dawacare-emulator --mount "type=bind,source=$qaBoot,target=/start-avd.sh,readonly" $qaImage bash /start-avd.sh
docker exec dawacare-emulator adb wait-for-device
docker exec dawacare-emulator adb shell getprop sys.boot_completed
```

Continue once the last command returns `1`. Software emulation takes several minutes on first boot. On Linux with KVM, pass `--device /dev/kvm` when starting the container.

```powershell
docker build -t dawacare-native-qa:local .
.\.pilot\Scripts\python.exe tests/verify_android.py --container dawacare-emulator --service-image dawacare-native-qa:local --screenshot docs/screenshots/android-guide-hi.png
docker rm -f dawacare-emulator
```

Use `--modes guide records` to select journeys. Pass `--apk PATH` to check a specific signed artifact. The verifier reports the shipped file’s SHA-256. The optional screenshot captures the public Hindi list of medicine categories. Personal record visits and image selections are checked through the accessible controls. The software AVD exercises typed input when Android has no speech recognizer. Physical microphone accuracy and handset audio require a device.
