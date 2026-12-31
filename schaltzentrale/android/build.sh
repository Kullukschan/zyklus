#!/usr/bin/env bash
# Baut Schaltzentrale.apk ohne Gradle. Benötigt JDK 17+, zip und ein Android SDK mit platforms;android-35 und build-tools;35.0.0.
# $KEY: Signaturschlüssel (PKCS12, Alias schaltzentrale). Er liegt nicht im Repository; Updates brauchen denselben Schlüssel.
# Die Spracherkennung (Vosk und JNA, Apache-Lizenz) lädt es einmal von Maven und prüft sie. $ABIS: Prozessoren, für den Emulator zusätzlich x86_64.
# $TESTSERVER: nur für Tests, zum Beispiel http://10.0.2.2:8099. Ersetzt den Tuya-Server und erlaubt unverschlüsselte Verbindungen. $TESTVERMITTLER ersetzt den Vermittler für den Fernzugriff.
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_HOME:?ANDROID_HOME fehlt}; KEY=${KEY:?KEY fehlt}; PASS=${PASS:-schaltzentrale}; OUT=${OUT:-out}
CODE=${CODE:-5}; NAME=${NAME:-0.4.1}
BT=$SDK/build-tools/35.0.0; JAR=$SDK/platforms/android-35/android.jar
ABIS=${ABIS:-"arm64-v8a armeabi-v7a"}; LIBS=${LIBS:-$HOME/.cache/schaltzentrale}; MAVEN=${MAVEN:-https://repo1.maven.org/maven2}
hol() { [ -f "$LIBS/$1" ] || { mkdir -p "$LIBS"; curl -fsSL -o "$LIBS/$1.neu" "$MAVEN/$2"; mv "$LIBS/$1.neu" "$LIBS/$1"; }; echo "$3  $LIBS/$1" | sha256sum -c --quiet; }
hol vosk.aar com/alphacephei/vosk-android/0.3.75/vosk-android-0.3.75.aar ab2f8b91ac8051561aa325546b35fed9a68b36b8121bac5c6fb927525c4adfad
hol jna.aar net/java/dev/jna/jna/5.18.1/jna-5.18.1.aar 7f053e3ec99e14dd71259c82c1c8a02738d64a13c31226b2acc170f3060951e0
rm -rf "$OUT"; mkdir -p "$OUT"/{gen,classes,dex,vosk,jna,dex/lib}
unzip -q "$LIBS/vosk.aar" -d "$OUT/vosk"; unzip -q "$LIBS/jna.aar" -d "$OUT/jna"
for a in $ABIS; do mkdir -p "$OUT/dex/lib/$a"; cp "$OUT/vosk/jni/$a/libvosk.so" "$OUT/jna/jni/$a/libjnidispatch.so" "$OUT/dex/lib/$a/"; done
BIB=$OUT/vosk/classes.jar:$OUT/jna/classes.jar
cp -r src "$OUT/src"; cp AndroidManifest.xml "$OUT/"
if [ -n "${TESTSERVER:-}" ]; then
  sed -i "s#https://ntfy.sh#${TESTVERMITTLER:-https://ntfy.sh}#" "$OUT/src/de/didi/schaltzentrale/kern/Fernzugriff.java"
  sed -i "s#https://apigw.iotbing.com#$TESTSERVER#" "$OUT/src/de/didi/schaltzentrale/kern/Tuya.java"
  cp ../test/Mikrofon.java "$OUT/src/de/didi/schaltzentrale/app/"; sed -i "s#https://huggingface.co/[^\"]*#$TESTSERVER/modell.zip#" "$OUT/src/de/didi/schaltzentrale/app/Ohr.java"
  sed -i 's/android:allowBackup/android:usesCleartextTraffic="true" android:debuggable="true" android:allowBackup/' "$OUT/AndroidManifest.xml"
fi
"$BT/aapt2" compile --dir res -o "$OUT/res.zip"
"$BT/aapt2" link -I "$JAR" --manifest "$OUT/AndroidManifest.xml" --min-sdk-version 23 --target-sdk-version 34 --version-code "$CODE" --version-name "$NAME" --java "$OUT/gen" -o "$OUT/base.apk" "$OUT/res.zip"
javac --release 11 -Xlint:-options -cp "$JAR:$BIB" -d "$OUT/classes" $(find "$OUT/src" "$OUT/gen" -name '*.java')
"$BT/d8" --release --min-api 23 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class') "$OUT/vosk/classes.jar" "$OUT/jna/classes.jar"
(cd "$OUT/dex" && zip -q -X ../base.apk classes.dex; zip -q -X -r ../base.apk lib)
"$BT/zipalign" -f 4 "$OUT/base.apk" "$OUT/aligned.apk"
"$BT/apksigner" sign --ks "$KEY" --ks-key-alias schaltzentrale --ks-pass "pass:$PASS" --out "$OUT/Schaltzentrale.apk" "$OUT/aligned.apk"
"$BT/apksigner" verify --min-sdk-version 23 "$OUT/Schaltzentrale.apk"
echo "Fertig: $OUT/Schaltzentrale.apk"
