#!/bin/sh
# Kopiert die gemeinsame Oberfläche in die App. Neue Dateien der Web-App kommen dadurch von selbst mit.
set -eu
SRC="$SRCROOT/.."; OUT="$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH/web"
rm -rf "$OUT"; mkdir -p "$OUT/familie"
cp "$SRC/../model.js" "$SRC/../qrcode.js" "$OUT/"
for f in "$SRC"/*.html "$SRC"/*.css "$SRC"/*.js "$SRC"/*.png "$SRC"/*.webmanifest; do
  case "$f" in */sw.js) ;; *) cp "$f" "$OUT/familie/";; esac
done
for d in ocr scan bild ton pdf geo; do
  if [ -d "$SRC/$d" ]; then cp -R "$SRC/$d" "$OUT/familie/"; fi
done

# Beide Erkennungen (Fotos, Geräusche) reservieren je 4 GB Adressraum. Das ist auf dem iPhone zu viel, sobald beide laufen („Out of memory“).
# 512 MB reichen: Gebraucht werden höchstens rund 100 MB.
W="$OUT/familie/bild/ort-wasm.js"
if [ -f "$W" ]; then
  sed 's/initial:256,maximum:65536,shared/initial:256,maximum:8192,shared/' "$W" > "$W.neu"; mv "$W.neu" "$W"
  grep -q 'maximum:8192,shared' "$W" || { echo "error: Speichergrenze in ort-wasm.js nicht gefunden"; exit 1; }
fi
