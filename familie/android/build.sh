#!/usr/bin/env bash
# Baut Familie.apk ohne Gradle. Benötigt JDK 17+, zip und in $SDK die entpackten Pakete
# https://dl.google.com/android/repository/platform-35_r02.zip und build-tools_r35_linux.zip.
# $KEY: Signaturschlüssel (PKCS12, Alias familie). Er liegt nicht im Repository; Updates brauchen denselben Schlüssel.
set -euo pipefail
cd "$(dirname "$0")"
SDK=${SDK:?SDK fehlt}; KEY=${KEY:?KEY fehlt}; PASS=${PASS:-familie}; OUT=${OUT:-out}; WEB=../..; BT=$SDK/android-15; JAR=$SDK/android-35/android.jar
CODE=${CODE:-54}; NAME=${NAME:-$(sed -n 's/^const VERSION = { n: "\([0-9.]*\)".*/\1/p' ../version.js)}
rm -rf "$OUT"; mkdir -p "$OUT"/{gen,classes,dex,assets/web/familie}
cp "$WEB"/{model.js,qrcode.js} "$OUT/assets/web/"
cp ../{index.html,style.css,logic.js,demo.js,zeichen.js,app.js,leute.js,geld.js,toepfe.js,ocr.js,vorrat.js,rezepte.js,plan.js,beleg.js,fahrplan.js,taetig.js,arbeit.js,import.js,kalimp.js,produkt.js,bild.js,scan.js,auto.js,sicherung.js,album.js,erinnern.js,woche.js,sport.js,fitimp.js,zeitachse.js,tags.js,health.js,nacht.js,schlafimp.js,wach.js,frei.js,geraete.js,pflanzen.js,fern.js,smart.js,etikett.js,bons.js,kassen.js,ausgaben.js,liste.js,bank.js,sprache.js,version.js,start.js,manifest.webmanifest,icon-180.png,icon-192.png} "$OUT/assets/web/familie/"
mkdir -p "$OUT/assets/web/familie/geo"; cp ../geo/gegend-1.json "$OUT/assets/web/familie/geo/"
cp -r ../ocr ../scan ../bild ../ton ../pdf "$OUT/assets/web/familie/"; rm "$OUT/assets/web/familie/bild/"{werkzeug.py,begriffe.txt,bild-1.onnx} # das Bildmodell lädt die App beim ersten Foto nach
cp ../icon-512.png res/drawable/icon.png
"$BT/aapt2" compile --dir res -o "$OUT/res.zip"
"$BT/aapt2" link -I "$JAR" --manifest AndroidManifest.xml --min-sdk-version 26 --target-sdk-version 35 --version-code "$CODE" --version-name "$NAME" -A "$OUT/assets" --java "$OUT/gen" -o "$OUT/base.apk" "$OUT/res.zip"
javac --release 11 -Xlint:-options -cp "$JAR" -d "$OUT/classes" $(find src "$OUT/gen" -name '*.java')
java -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 26 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')
(cd "$OUT/dex" && zip -q -X ../base.apk classes.dex)
"$BT/zipalign" -f 4 "$OUT/base.apk" "$OUT/aligned.apk"
java -jar "$BT/lib/apksigner.jar" sign --ks "$KEY" --ks-key-alias familie --ks-pass "pass:$PASS" --out "$OUT/Familie.apk" "$OUT/aligned.apk"
java -jar "$BT/lib/apksigner.jar" verify --min-sdk-version 26 "$OUT/Familie.apk"
# Größere Dateien lassen sich in der Claude-App auf Tablet und Handy nicht herunterladen
[ "$(stat -c %s "$OUT/Familie.apk")" -lt 25000000 ] || { echo "Familie.apk ist größer als 25 MB"; exit 1; }
echo "Fertig: $OUT/Familie.apk"
