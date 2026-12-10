#!/usr/bin/env bash
# Baut ZyklusPartner.apk ohne Android SDK / Gradle (wie ScanBridge).
# Benötigt: JDK 17+, Python 3, zip und diese Jars in $LIBS (Maven Central):
#   org.robolectric:android-all:14-robolectric-10818077   (nur zum Kompilieren)
#   com.google.zxing:core:3.3.3
#   com.jakewharton.android.repackaged:dalvik-dx:16.0.1
#   com.android.tools.build:apksig:2.3.0
# Die Web-Oberfläche liegt im Hauptordner und wird nach assets/web kopiert.
set -euo pipefail
cd "$(dirname "$0")/.."
LIBS=${LIBS:-libs}
OUT=${OUT:-out}
WEB=${WEB:-..}
rm -rf "$OUT" && mkdir -p "$OUT/classes" "$OUT/apk/assets/web" "$OUT/signer"
javac --release 8 -nowarn -Xlint:-options \
  -cp "$LIBS/android-all-14-robolectric-10818077.jar:$LIBS/core-3.3.3.jar" \
  -d "$OUT/classes" $(find src -name '*.java')
java -cp "$LIBS/dalvik-dx-16.0.1.jar" com.android.dx.command.Main --dex --min-sdk-version=24 \
  --output="$OUT/apk/classes.dex" "$OUT/classes" "$LIBS/core-3.3.3.jar"
python3 build/axml.py AndroidManifest.xml "$OUT/apk/AndroidManifest.xml"
cp "$WEB"/{index.html,app.js,model.js,qrcode.js,style.css} "$OUT/apk/assets/web/"
(cd "$OUT/apk" && zip -q -X -r ../unsigned.apk AndroidManifest.xml classes.dex assets)
[ -f build/zyklus.jks ] || keytool -genkeypair -keystore build/zyklus.jks -storepass zyklus \
  -keypass zyklus -alias zyklus -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Zyklus Partner"
javac -cp "$LIBS/apksig-2.3.0.jar" -d "$OUT/signer" build/Sign.java
java --add-exports java.base/sun.security.x509=ALL-UNNAMED --add-exports java.base/sun.security.pkcs=ALL-UNNAMED \
  -cp "$LIBS/apksig-2.3.0.jar:$OUT/signer" Sign "$OUT/unsigned.apk" "$OUT/ZyklusPartner.apk" build/zyklus.jks
echo "Fertig: $OUT/ZyklusPartner.apk"
