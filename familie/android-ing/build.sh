#!/usr/bin/env bash
# Baut den Zusatz Familie-ING.apk. SDK, KEY und PASS wie bei ../android/build.sh; derselbe Schlüssel ist Pflicht, sonst gibt der Zusatz der Familien-App nichts heraus.
set -euo pipefail
cd "$(dirname "$0")"
SDK=${SDK:?SDK fehlt}; KEY=${KEY:?KEY fehlt}; PASS=${PASS:-familie}; OUT=${OUT:-out}; BT=$SDK/android-15; JAR=$SDK/android-35/android.jar; CODE=1; NAME=1.0
rm -rf "$OUT"; mkdir -p "$OUT"/{gen,classes,dex}
"$BT/aapt2" compile --dir res -o "$OUT/res.zip"
"$BT/aapt2" link -I "$JAR" --manifest AndroidManifest.xml --min-sdk-version 26 --target-sdk-version 35 --version-code "$CODE" --version-name "$NAME" --java "$OUT/gen" -o "$OUT/base.apk" "$OUT/res.zip"
javac --release 11 -encoding UTF-8 -Xlint:-options -cp "$JAR" -d "$OUT/classes" $(find src "$OUT/gen" -name '*.java')
java -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')
(cd "$OUT/dex" && zip -q -X ../base.apk classes.dex)
"$BT/zipalign" -f 4 "$OUT/base.apk" "$OUT/aligned.apk"
java -jar "$BT/lib/apksigner.jar" sign --ks "$KEY" --ks-key-alias familie --ks-pass "pass:$PASS" --out "$OUT/Familie-ING.apk" "$OUT/aligned.apk"
java -jar "$BT/lib/apksigner.jar" verify --min-sdk-version 26 "$OUT/Familie-ING.apk"
echo "Fertig: $OUT/Familie-ING.apk"
