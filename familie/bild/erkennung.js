"use strict";
/* Läuft als eigener Hintergrundprozess, damit die Oberfläche nicht stehen bleibt. Bekommt zwei Bildausschnitte (224 × 224) und antwortet mit den passendsten Begriffen. Das Foto verlässt das Gerät nicht. */
importScripts("ort.js", "begriffe.js");
(() => { // eigene Namen dürfen self.name und Ähnliches nicht überdecken, das liest ort.js
const at = p => new URL(p, self.location.href).href, MEAN = [0.48145466, 0.4578275, 0.40821073], DEV = [0.26862954, 0.26130258, 0.27577711], DIM = 512;
ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = { mjs: at("ort-wasm.js"), wasm: at("ort-wasm.wasm") };
// In der Android-App fehlt das Modell, sonst wäre die Datei zu groß zum Herunterladen. Dort wird es beim ersten Mal geholt, geprüft und behalten.
const FILE = "bild-1.onnx", SIZE = 27577914, HASH = "fd77298998ff951a724b1b078a4e6fa63c587f895f72f102e8c8b77ceff79890", SRC = ["https://kullukschan.github.io/zyklus/familie/bild/", "https://raw.githubusercontent.com/Kullukschan/zyklus/main/familie/bild/"].map(x => x + FILE);
async function pull(url) {
  const c = new AbortController(); let t = 0; const alive = () => { clearTimeout(t); t = setTimeout(() => c.abort(), 30000); }; alive();
  try {
    const r = await fetch(url, { signal: c.signal, credentials: "omit", referrerPolicy: "no-referrer" }); if (!r.ok) throw new Error("Netz"); const b = new Uint8Array(SIZE), rd = r.body.getReader(); let n = 0, last = -1;
    for (; ;) { const { done, value } = await rd.read(); if (done) break; alive(); if (n + value.length > SIZE) throw new Error("Netz"); b.set(value, n); n += value.length; const p = Math.floor(n / SIZE * 100); if (p !== last) postMessage({ load: last = p }); }
    if (n !== SIZE || [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map(x => x.toString(16).padStart(2, "0")).join("") !== HASH) throw new Error("Netz"); return b;
  } finally { clearTimeout(t); }
}
async function fetchModel() {
  const r = await fetch(at(FILE)).catch(() => null); if (r && r.ok) return new Uint8Array(await r.arrayBuffer());
  const C = await caches.open("bildmodell"), old = await C.match(SRC[0]); if (old) return new Uint8Array(await old.arrayBuffer());
  for (const u of SRC) try { const b = await pull(u); try { for (const k of await C.keys()) if (/\/bild-\d+\.onnx$/.test(k.url)) await C.delete(k); await C.put(SRC[0], new Response(b)); } catch (e) { /* kein Platz: nächstes Mal neu laden */ } return b; } catch (e) { /* nächste Quelle */ }
  throw new Error("Netz");
}
let model = null;
const load = () => model = model || (async () => {
  const s = await ort.InferenceSession.create(await fetchModel(), { executionProviders: ["wasm"] });
  const b = atob(BEGRIFFE.vec), v = new Float32Array(b.length);
  for (let i = 0; i < b.length; i += DIM) { let n = 0; for (let j = 0; j < DIM; j++) { const x = b.charCodeAt(i + j) << 24 >> 24; v[i + j] = x; n += x * x; } n = Math.sqrt(n); for (let j = 0; j < DIM; j++) v[i + j] /= n; }
  return { s, v };
})().catch(e => { model = null; throw e; });
const unit = a => { let n = 0; for (const x of a) n += x * x; n = Math.sqrt(n); return a.map(x => x / n); };
async function see(px) {
  const N = 224 * 224, t = new Float32Array(3 * N); for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) t[c * N + i] = (px[i * 4 + c] / 255 - MEAN[c]) / DEV[c];
  const { s } = await load(), o = await s.run({ pixel_values: new ort.Tensor("float32", t, [1, 3, 224, 224]) }); return unit(o.image_embeds.data);
}
async function match(parts) {
  const { v } = await load(), q = new Float32Array(DIM); for (const p of parts) (await see(p)).forEach((x, i) => { q[i] += x; }); const u = unit(q);
  let at = 0; const R = BEGRIFFE.terms.map(([n, k, m]) => { let best = -1; for (let e = at + m; at < e; at++) { let z = 0; for (let j = 0; j < DIM; j++) z += v[at * DIM + j] * u[j]; if (z > best) best = z; } return { n, kind: BEGRIFFE.kinds[k], z: best }; }).sort((a, b) => b.z - a.z);
  const sum = R.reduce((a, x) => a + Math.exp(100 * (x.z - R[0].z)), 0); R.forEach(x => { x.p = Math.exp(100 * (x.z - R[0].z)) / sum; });
  // „-“ steht für Menschen, Tiere, Räume und unscharfe Bilder
  return { none: R.reduce((a, x) => a + (x.n === "-" ? x.p : 0), 0), list: R.filter(x => x.n !== "-").slice(0, 5).map(x => ({ n: x.n, kind: x.kind, p: x.p })) };
}
let queue = Promise.resolve();
self.onmessage = e => { const { id, parts } = e.data; queue = queue.then(() => match(parts)).then(r => postMessage(Object.assign({ id }, r)), x => postMessage({ id, err: String(x && x.message || x) })); };
})();
