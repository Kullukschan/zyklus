#!/usr/bin/env bash
# Baut Familie.mcpb, die Erweiterung für die Claude-App am Computer. Benötigt Node.js und zip.
# Die Liste der Werkzeuge kommt aus server/backend.gs.
set -euo pipefail
cd "$(dirname "$0")"; OUT=${OUT:-out}; rm -rf "$OUT"; mkdir -p "$OUT/b"
cp server.js icon.png "$OUT/b/"
node - "$OUT/b" <<'JS'
const fs = require("fs"), path = require("path"), vm = require("vm"), out = process.argv[2], ctx = vm.createContext({});
vm.runInContext(fs.readFileSync("../server/Code.gs", "utf8"), ctx); const T = JSON.parse(vm.runInContext("JSON.stringify(TOOLS_)", ctx)), M = JSON.parse(fs.readFileSync("manifest.json", "utf8"));
M.tools = T.map(t => ({ name: t.name, description: t.description }));
fs.writeFileSync(path.join(out, "werkzeuge.json"), JSON.stringify(T)); fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(M, null, 2));
JS
(cd "$OUT/b" && zip -q -X -r ../Familie.mcpb .)
echo "Fertig: $OUT/Familie.mcpb"
