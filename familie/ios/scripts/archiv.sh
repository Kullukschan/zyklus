#!/bin/sh
# Baut build/Familie.xcarchive für echte iPhones, noch ohne Apple-Unterschrift.
# Die Rechte (Apple Health) werden vorläufig eingetragen, damit der Export sie in die echte Unterschrift übernimmt.
# So braucht es weder ein Entwicklungszertifikat noch ein angemeldetes Gerät.
set -eu
cd "$(dirname "$0")/.."
xcodebuild archive -project Familie.xcodeproj -scheme Familie -destination generic/platform=iOS -archivePath build/Familie.xcarchive \
  CODE_SIGNING_ALLOWED=NO CURRENT_PROJECT_VERSION="${NUMMER:-1}" PRODUCT_BUNDLE_IDENTIFIER="${KENNUNG:-de.didi.familie}"
APP=build/Familie.xcarchive/Products/Applications/Familie.app
test -f "$APP/web/familie/index.html"
test -d "$APP/Metadata.appintents" # ohne sie bleiben die Knöpfe am klingelnden Wecker ohne Wirkung
codesign --force --sign - --entitlements Config/Familie.entitlements "$APP"
codesign -d --entitlements - "$APP" 2>&1 | grep -q healthkit
