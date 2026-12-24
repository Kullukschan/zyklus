#!/usr/bin/env bash
# Setzt die Datei zusammen, die in script.google.com eingefügt wird.
set -euo pipefail
cd "$(dirname "$0")"
{ cat backend.gs; printf '\n// ================= logic.js (gemeinsam mit der App) =================\n'; cat ../logic.js; } > Code.gs
