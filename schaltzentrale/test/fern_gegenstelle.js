/* Wird von test_fern.py gesteuert: benutzt dieselbe Datei wie die Familie-App. Je Zeile ein JSON hinein und eines heraus. */
"use strict";
const F = require("../../familie/fern.js"), L = {}; let dev = {}, weg = {};
const auf = (n, key, off) => { L[n] = F.link(key, { server: process.argv[2], off, on: d => { dev[n] = d; }, gone: () => { weg[n] = true; } }); };
const T = {
  koppeln: async a => { const key = await F.pair(F.code(a.code), a.name, process.argv[2]); auf(a.n, key); return key; },
  auf: async a => { if (L[a.n]) L[a.n].close(); auf(a.n, a.key, a.off); },
  frage: async a => { await L[a.n].ask(a.b, a.ms); return dev[a.n]; },
  plan: async a => L[a.n].ask(a.b, a.ms),
  dev: async a => dev[a.n] || null, weg: async a => !!weg[a.n], zu: async a => L[a.n].close(),
  faecher: async a => { const k = await F.keys(Uint8Array.from(atob(a.key), c => c.charCodeAt(0))); return [k.hin, k.her]; },
  packen: async a => F.seal(await F.keys(Uint8Array.from(atob(a.key), c => c.charCodeAt(0))), a.o, a.weg), code: async a => F.code(a.t),
};
require("readline").createInterface({ input: process.stdin }).on("line", async z => {
  const a = JSON.parse(z); let r; try { r = { r: await T[a.f](a) }; } catch (e) { r = { e: e.code || "?", m: e.message }; }
  process.stdout.write(JSON.stringify(Object.assign({ nr: a.nr }, r)) + "\n");
}).on("close", () => process.exit(0));
