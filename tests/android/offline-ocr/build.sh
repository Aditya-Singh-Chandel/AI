#!/usr/bin/env bash
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
bt="$ANDROID_HOME/build-tools/35.0.0"
android="$ANDROID_HOME/platforms/android-35/android.jar"
"$bt/aapt2" link -I "$android" -A /output/crops -o probe.apk --manifest /source/AndroidManifest.xml
mkdir classes dex
javac -encoding UTF-8 --release 8 -classpath "$android" -d classes /source/OfflineOcr.java
jar cf probe.jar -C classes .
"$bt/d8" --min-api 26 --lib "$android" --output dex probe.jar
(cd dex && zip -q -0 ../probe.apk classes.dex)
"$bt/zipalign" -f 4 probe.apk aligned.apk
"$bt/apksigner" sign --ks /signing/evaluation.jks --ks-key-alias evaluation --ks-pass pass:android --out /output/OfflineOcr.apk aligned.apk
