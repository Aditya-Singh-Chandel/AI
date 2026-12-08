#!/usr/bin/env bash
set -euo pipefail
package="system-images;android-30;default;x86_64"
sdkmanager "emulator" "$package"
if ! test -d "$HOME/.android/avd/dawaghar-verifier.avd"; then
  echo no | avdmanager create avd -n dawaghar-verifier -k "$package"
fi
accelerator=auto
if ! test -c /dev/kvm; then
  export ANDROID_I_WANT_MY_TCG=yes
  accelerator=off
fi
exec "$ANDROID_HOME/emulator/emulator" -avd dawaghar-verifier -accel "$accelerator" \
  -no-window -no-snapshot -no-audio -no-boot-anim -gpu swiftshader_indirect -memory 1536 -cores 2
