#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
bt="$ANDROID_HOME/build-tools/35.0.0"
platform="$ANDROID_HOME/platforms/android-35/android.jar"
mkdir -p "$work/classes" "$work/pack-check" "$work/dex"
javac -encoding UTF-8 --release 8 -d "$work/pack-check" PackLookup.java PackLookupCheck.java
java -cp "$work/pack-check" in.dawaghar.care.PackLookupCheck
javac -encoding UTF-8 --release 8 -classpath "$platform" -d "$work/classes" Journey.java
jar cf "$work/classes.jar" -C "$work/classes" .
"$bt/d8" --min-api 26 --lib "$platform" --output "$work/dex" "$work/classes.jar"
"$bt/aapt2" link -I "$platform" --manifest AndroidManifest.xml -o "$work/linked.apk"
(cd "$work/dex" && zip -q -0 ../linked.apk classes.dex)
"$bt/zipalign" -f 4 "$work/linked.apk" "$work/verify.apk"
if ! test -f verifier.jks; then
  keytool -genkeypair -keystore verifier.jks -storepass android -keypass android -alias verifier \
    -keyalg RSA -validity 365 -dname "CN=Isolated UI Verifier"
fi
"$bt/apksigner" sign --ks verifier.jks --ks-pass pass:android --out verifier.apk "$work/verify.apk"
