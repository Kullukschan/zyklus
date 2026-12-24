"use strict";
/* Erkennt auf dem Gerät, was auf einem Foto zu sehen ist. Rechnet in einem Hintergrundprozess (bild/erkennung.js), der nach einer Minute Ruhe wieder beendet wird. */
const BILD = (() => {
  let w = null, rest = 0, num = 0; const wait = {};
  function end(msg) { clearTimeout(rest); if (w) w.terminate(); w = null; Object.keys(wait).forEach(k => { const f = wait[k]; delete wait[k]; f({ err: msg }); }); }
  function part(src, W, H, cut) {
    const c = document.createElement("canvas"); c.width = c.height = 224; const x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingQuality = "high";
    // große Fotos erst verkleinern, sonst gehen beim Schrumpfen Einzelheiten verloren
    x.drawImage(src, W * cut, H * cut, W * (1 - 2 * cut), H * (1 - 2 * cut), 0, 0, 224, 224); return x.getImageData(0, 0, 224, 224).data;
  }
  /** Bild auf eine Leinwand mit höchstens m Pixeln Kantenlänge, in Halbschritten */
  function shrink(src, W, H, m) {
    const k = Math.min(1, m / Math.max(W, H)), w1 = Math.max(1, Math.round(W * k)), h1 = Math.max(1, Math.round(H * k)); let s = src, w0 = W, h0 = H;
    for (; ;) { const w2 = Math.max(w1, Math.round(w0 / 2)), h2 = Math.max(h1, Math.round(h0 / 2)), c = document.createElement("canvas"); c.width = w2; c.height = h2; const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(s, 0, 0, w0, h0, 0, 0, w2, h2); s = c; w0 = w2; h0 = h2; if (w2 === w1 && h2 === h1) return c; }
  }
  /** Leinwand → { none, list: [{ n, kind, p }] }. none: Wahrscheinlichkeit, dass gar kein Gegenstand zu sehen ist */
  function read(c) {
    const s = shrink(c, c.width, c.height, 448), id = ++num;
    return new Promise((ok, no) => {
      if (!w) { w = new Worker("bild/erkennung.js"); w.onmessage = e => { const f = wait[e.data.id]; delete wait[e.data.id]; if (f) f(e.data); }; w.onerror = e => { e.preventDefault(); end("Laden"); }; }
      clearTimeout(rest); const t = setTimeout(() => end("Zeit"), 180000);
      wait[id] = d => { clearTimeout(t); if (!Object.keys(wait).length && w) { clearTimeout(rest); rest = setTimeout(() => end("Ruhe"), 60000); } d.err ? no(new Error(d.err)) : ok(d); };
      w.postMessage({ id, parts: [part(s, s.width, s.height, 0), part(s, s.width, s.height, .15)] });
    });
  }
  return { read, shrink };
})();
