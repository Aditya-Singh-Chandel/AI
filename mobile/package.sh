#!/usr/bin/env bash
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
bt="$ANDROID_HOME/build-tools/35.0.0"
android="$ANDROID_HOME/platforms/android-35/android.jar"
mkdir -p assets generated classes dex
cp /public/medicine-knowledge.json /public/pack-prices.json /public/up-centres.json /public/up-pins.json assets/
cp /public/knowledge-embeddings.json assets/
cp -r /source/notices assets/
download() {
  local cached="/cache/$3"
  if test -f "$cached" && echo "$3  $cached" | sha256sum --check --status; then
    cp "$cached" "$2"
    return
  fi
  curl --fail --location --silent --show-error --connect-timeout 15 --max-time 120 --retry 3 --retry-all-errors --output "$2" "$1"
  echo "$3  $2" | sha256sum --check --strict
  if test -d /cache; then
    local incoming
    incoming=$(mktemp /cache/asset.XXXXXXXX)
    cp "$2" "$incoming"
    mv -f "$incoming" "$cached"
  fi
}
download https://jitpack.io/cz/adaptech/tesseract4android/tesseract4android/4.9.0/tesseract4android-4.9.0.aar \
  reader.aar bce5d6413a1a5ae3d7240033fbbc851ba3217d0a08d9769400e17a077f42cb2a
mkdir -p assets/tessdata
download https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/eng.traineddata \
  assets/tessdata/eng.traineddata 7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2
download https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/hin.traineddata \
  assets/tessdata/hin.traineddata 4c73ffc59d497c186b19d1e90f5d721d678ea6b2e277b719bee4e2af12271825
unzip -q reader.aar classes.jar 'jni/*' -d reader
mv reader/jni lib
"$bt/aapt2" compile --dir /source/res -o res.zip
"$bt/aapt2" link -I "$android" -o linked.apk --manifest /source/AndroidManifest.xml --java generated -A assets res.zip
find /source/src generated -name '*.java' -print0 | xargs -0 javac -encoding UTF-8 --release 8 -classpath "$android:reader/classes.jar" -d classes
jar cf classes.jar -C classes .
"$bt/d8" --min-api 26 --lib "$android" --output dex classes.jar reader/classes.jar
(cd dex && zip -q -0 ../linked.apk classes.dex)
zip -q -r -9 linked.apk lib
"$bt/zipalign" -P 16 -f 4 linked.apk aligned.apk
if test -e /keys/release.jks; then
  signing=(--ks /keys/release.jks --ks-key-alias "$DAWAGHAR_SIGN_ALIAS" --ks-pass file:/keys/store.pass --key-pass file:/keys/key.pass)
else
  if ! test -e /signing/evaluation.jks; then
    keytool -genkeypair -keystore /signing/evaluation.jks -storepass android -keypass android -alias evaluation -keyalg RSA -keysize 3072 -validity 3650 -dname "CN=DawaGhar Local Evaluation"
  fi
  signing=(--ks /signing/evaluation.jks --ks-pass pass:android)
fi
"$bt/apksigner" sign "${signing[@]}" --v4-signing-enabled false --out signed.apk aligned.apk
"$bt/apksigner" verify --verbose signed.apk
"$bt/aapt" dump badging signed.apk | head -n 5
cp signed.apk /output/DawaGhar.apk
