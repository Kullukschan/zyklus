#!/bin/sh
# Kopiert die gemeinsame Oberfläche in die App. Neue Dateien der Web-App kommen dadurch von selbst mit.
set -eu
SRC="$SRCROOT/.."; OUT="$TARGET_BUILD_DIR/$UNLOCALIZED_RESOURCES_FOLDER_PATH/web"
rm -rf "$OUT"; mkdir -p "$OUT/familie"
cp "$SRC/../model.js" "$SRC/../qrcode.js" "$OUT/"
for f in "$SRC"/*.html "$SRC"/*.css "$SRC"/*.js "$SRC"/*.png "$SRC"/*.webmanifest; do
  case "$f" in */sw.js) ;; *) cp "$f" "$OUT/familie/";; esac
done
for d in ocr scan bild ton; do
  if [ -d "$SRC/$d" ]; then cp -R "$SRC/$d" "$OUT/familie/"; fi
done
