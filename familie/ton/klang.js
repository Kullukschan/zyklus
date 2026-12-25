"use strict";
/* Läuft als eigener Hintergrundprozess. Bekommt einen kurzen Ausschnitt (16 kHz, mono, -1 bis 1) und antwortet, wonach er klingt. Der Ton verlässt das Gerät nicht. */
importScripts("../bild/ort.js");
(() => {
const at = p => new URL(p, self.location.href).href; ort.env.wasm.numThreads = 1; ort.env.wasm.wasmPaths = { mjs: at("../bild/ort-wasm.js"), wasm: at("../bild/ort-wasm.wasm") };
// Arten von Geräuschen und dazu die Nummern der Klassen des Modells, einzeln oder als Bereich
const KIND = {schnarch:[38,41],husten:[[42,45]],reden:[0,[2,9],[12,13],[15,18],[63,65]],kind:[1,10,14,[19,21],66],tv:[24,132,249,[261,262],265,[518,519]],aussen:[[93,117],[121,128],[195,196],[277,281],[283,285],[294,304],[306,347],[390,391],395,[420,430]],haus:[[46,48],[348,381],[398,410],[412,419],[432,437],[439,449],[454,455],460,463,478,480,483,[485,486]],tier:[[69,73],[75,80]],bewegt:[47,278,[467,470],473,481],wecker:[[382,389],[392,394],[475,477]]};
let model = null;
const load = () => model = model || (async () => { const r = await fetch(at("ton-1.onnx")); if (!r.ok) throw new Error("Modell fehlt"); return ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()), { executionProviders: ["wasm"] }); })().catch(e => { model = null; throw e; });
async function hear(x) {
  const s = await load(), o = (await s.run({ waveform: new ort.Tensor("float32", x, [x.length]) })).output_0, n = o.dims[0], k = o.dims[1], m = new Float32Array(k);
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) m[j] += o.data[i * k + j] / n;
  return Object.keys(KIND).map(q => { let p = 0; KIND[q].forEach(r => { const [a, b] = Array.isArray(r) ? r : [r, r]; for (let j = a; j <= b; j++) p = Math.max(p, m[j]); }); return { k: q, p: Math.round(p * 1000) / 1000 }; }).sort((a, b) => b.p - a.p).slice(0, 3);
}
let queue = Promise.resolve();
self.onmessage = e => { const { id, x } = e.data; queue = queue.then(() => hear(x)).then(list => postMessage({ id, list }), z => postMessage({ id, err: String(z && z.message || z) })); };
})();
