#!/usr/bin/env bash
# Baut Schaltzentrale.apk ohne Gradle. Benötigt JDK 17+, zip und ein Android SDK mit platforms;android-35 und build-tools;35.0.0.
# $KEY: Signaturschlüssel (PKCS12, Alias schaltzentrale). Er liegt nicht im Repository; Updates brauchen denselben Schlüssel.
# $TESTSERVER: nur für Tests, zum Beispiel http://10.0.2.2:8099. Ersetzt den Tuya-Server und erlaubt unverschlüsselte Verbindungen. $TESTVERMITTLER ersetzt den Vermittler für den Fernzugriff.
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_HOME:?ANDROID_HOME fehlt}; KEY=${KEY:?KEY fehlt}; PASS=${PASS:-schaltzentrale}; OUT=${OUT:-out}
CODE=${CODE:-3}; NAME=${NAME:-0.3}
BT=$SDK/build-tools/35.0.0; JAR=$SDK/platforms/android-35/android.jar
rm -rf "$OUT"; mkdir -p "$OUT"/{gen,classes,dex}
cp -r src "$OUT/src"; cp AndroidManifest.xml "$OUT/"
if [ -n "${TESTSERVER:-}" ]; then
  sed -i "s#https://ntfy.sh#${TESTVERMITTLER:-https://ntfy.sh}#" "$OUT/src/de/didi/schaltzentrale/kern/Fernzugriff.java"
  sed -i "s#https://apigw.iotbing.com#$TESTSERVER#" "$OUT/src/de/didi/schaltzentrale/kern/Tuya.java"
  sed -i 's/android:allowBackup/android:usesCleartextTraffic="true" android:debuggable="true" android:allowBackup/' "$OUT/AndroidManifest.xml"
fi
"$BT/aapt2" compile --dir res -o "$OUT/res.zip"
"$BT/aapt2" link -I "$JAR" --manifest "$OUT/AndroidManifest.xml" --min-sdk-version 23 --target-sdk-version 34 --version-code "$CODE" --version-name "$NAME" --java "$OUT/gen" -o "$OUT/base.apk" "$OUT/res.zip"
javac --release 11 -Xlint:-options -cp "$JAR" -d "$OUT/classes" $(find "$OUT/src" "$OUT/gen" -name '*.java')
"$BT/d8" --release --min-api 23 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')
(cd "$OUT/dex" && zip -q -X ../base.apk classes.dex)
"$BT/zipalign" -f 4 "$OUT/base.apk" "$OUT/aligned.apk"
"$BT/apksigner" sign --ks "$KEY" --ks-key-alias schaltzentrale --ks-pass "pass:$PASS" --out "$OUT/Schaltzentrale.apk" "$OUT/aligned.apk"
"$BT/apksigner" verify --min-sdk-version 23 "$OUT/Schaltzentrale.apk"
echo "Fertig: $OUT/Schaltzentrale.apk"
