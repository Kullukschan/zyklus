"use strict";
/* Kassenbon lesen: Foto aufbereiten und auf dem Gerät in Text umwandeln. Das Bild verlässt das Handy nicht. */
window.OCR = (() => {
  let worker = null, onP = null;
  const script = src => new Promise((ok, no) => { if (window.Tesseract) return ok(); const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => no(new Error("Die Texterkennung konnte nicht geladen werden. Beim ersten Mal braucht sie Internet.")); document.head.append(s); });
  async function start() {
    if (worker) return worker;
    await script("ocr/tesseract.min.js"); const base = new URL("ocr/", location.href).href;
    worker = await Tesseract.createWorker("deu", 1, { workerPath: base + "worker.min.js", corePath: base + "core.wasm.js", langPath: base.replace(/\/$/, ""), gzip: false, workerBlobURL: false, cacheMethod: "none", logger: m => { if (onP && m.status === "recognizing text") onP(m.progress); } });
    await worker.setParameters({ tessedit_pageseg_mode: "6", preserve_interword_spaces: "1", user_defined_dpi: "200" });
    return worker;
  }
  /** Schatten und graues Papier ausgleichen: jeder Punkt wird mit seiner Umgebung verglichen */
  function clean(cv) {
    const c = cv.getContext("2d"), w = cv.width, h = cv.height, im = c.getImageData(0, 0, w, h), d = im.data, g = new Uint8Array(w * h), I = new Float64Array((w + 1) * (h + 1));
    for (let i = 0; i < g.length; i++) g[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10;
    for (let y = 0; y < h; y++) { let r = 0; for (let x = 0; x < w; x++) { r += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + r; } }
    // dunkle Unterlage rund um den Bon: grobes Raster, vom Rand her alles Dunkle wegnehmen
    const B = Math.max(8, Math.round(w / 60)), bw = Math.ceil(w / B), bh = Math.ceil(h / B), M = new Float32Array(bw * bh), H = new Array(256).fill(0), off = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const x0 = x * B, y0 = y * B, x1 = Math.min(w, x0 + B), y1 = Math.min(h, y0 + B); const v = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0)); M[y * bw + x] = v; H[Math.min(255, Math.round(v))]++; }
    let best = 0, cut = 0, n0 = 0, s0 = 0, lo = 0, hi = 0; const N = M.length, sum = H.reduce((a, n, i) => a + n * i, 0);
    for (let i = 0; i < 256; i++) { n0 += H[i]; s0 += H[i] * i; if (!n0 || n0 === N) continue; const a = s0 / n0, b = (sum - s0) / (N - n0), q = n0 * (N - n0) * (b - a) * (b - a); if (q > best) { best = q; cut = i; lo = a; hi = b; } }
    if (hi - lo > 45) {
      const st = []; for (let x = 0; x < bw; x++) st.push(x, (bh - 1) * bw + x); for (let y = 0; y < bh; y++) st.push(y * bw, y * bw + bw - 1);
      while (st.length) { const i = st.pop(); if (off[i] || M[i] > cut) continue; off[i] = 1; const x = i % bw, y = (i - x) / bw; if (x) st.push(i - 1); if (x < bw - 1) st.push(i + 1); if (y) st.push(i - bw); if (y < bh - 1) st.push(i + bw); }
      if (off.reduce((a, b) => a + b, 0) > N * 0.85) off.fill(0); // kaum etwas übrig: lieber alles lesen
      const o2 = off.slice(); for (let i = 0; i < N; i++) if (o2[i]) { const x = i % bw; if (x) off[i - 1] = 1; if (x < bw - 1) off[i + 1] = 1; if (i >= bw) off[i - bw] = 1; if (i < N - bw) off[i + bw] = 1; }
    }
    const R = Math.max(12, Math.round(w / 40));
    for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1); for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1), m = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      const v = off[Math.floor(y / B) * bw + Math.floor(x / B)] ? 255 : Math.max(0, Math.min(255, 255 - (m - 6 - g[y * w + x]) * 255 / Math.max(28, m * 0.35))), i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = v; } }
    c.putImageData(im, 0, 0);
  }
  /** Wo auf dem Foto liegt der Bon? Größte helle Fläche vor dunklem Grund, sonst das ganze Bild. So bleibt für die Schrift mehr Auflösung. */
  function area(im) {
    const W = im.naturalWidth, H = im.naturalHeight, all = [0, 0, W, H], w = 160, h = Math.max(1, Math.round(H * w / W)), cv = document.createElement("canvas"); cv.width = w; cv.height = h; const c = cv.getContext("2d", { willReadFrequently: true }); c.drawImage(im, 0, 0, w, h);
    const d = c.getImageData(0, 0, w, h).data, N = w * h, g = new Uint8Array(N), hist = new Array(256).fill(0); for (let i = 0; i < N; i++) { g[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10; hist[g[i]]++; }
    let best = 0, cut = 0, lo = 0, hi = 0, n = 0, s = 0; const sum = hist.reduce((a, x, i) => a + x * i, 0);
    for (let i = 0; i < 256; i++) { n += hist[i]; s += hist[i] * i; if (!n || n === N) continue; const a = s / n, b = (sum - s) / (N - n), q = n * (N - n) * (b - a) * (b - a); if (q > best) { best = q; cut = i; lo = a; hi = b; } }
    if (hi - lo < 60) return all; cut = lo + (hi - lo) * .35; const seen = new Uint8Array(N); let top = null;
    for (let i = 0; i < N; i++) {
      if (seen[i] || g[i] <= cut) continue; const st = [i], b = { n: 0, x0: w, y0: h, x1: 0, y1: 0 }; seen[i] = 1;
      while (st.length) { const j = st.pop(), x = j % w, y = (j - x) / w; b.n++; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); [x && j - 1, x < w - 1 && j + 1, y && j - w, y < h - 1 && j + w].forEach(k => { if (k !== false && k > 0 && !seen[k] && g[k] > cut) { seen[k] = 1; st.push(k); } }); }
      if (!top || b.n > top.n) top = b;
    }
    // zu klein oder löchrig: dann ist es kein einzelner Bon
    const bw = top.x1 - top.x0 + 1, bh = top.y1 - top.y0 + 1; if (top.n < N * .06 || top.n < bw * bh * .5) return all;
    // Ist es gleich neben der Fläche noch hell, liegt ein Teil des Bons im Schatten: dann nichts abschneiden
    const dim = (ax, ay, bx, by) => { let e = 0, en = 0; for (let y = Math.max(0, ay); y <= Math.min(h - 1, by); y++) for (let x = Math.max(0, ax); x <= Math.min(w - 1, bx); x++) { en++; if (g[y * w + x] > lo + (hi - lo) * .22) e++; } return e > en * .4; };
    if (dim(top.x0 - 7, top.y0, top.x0 - 3, top.y1) || dim(top.x1 + 3, top.y0, top.x1 + 7, top.y1) || dim(top.x0, top.y0 - 7, top.x1, top.y0 - 3) || dim(top.x0, top.y1 + 3, top.x1, top.y1 + 7)) return all;
    const k = W / w, m = Math.round(w * .08), x = Math.max(0, (top.x0 - m) * k), y = Math.max(0, (top.y0 - m) * k); return [x, y, Math.min(W, (top.x1 + 1 + m) * k) - x, Math.min(H, (top.y1 + 1 + m) * k) - y];
  }
  /** Bildschirmfoto im dunklen Design: umkehren, damit die Schrift dunkel auf hell steht */
  function light(cv) {
    const c = cv.getContext("2d"), im = c.getImageData(0, 0, cv.width, cv.height), d = im.data; let n = 0, dark = 0; for (let i = 0; i < d.length; i += 404) { n++; if (d[i] * 3 + d[i + 1] * 6 + d[i + 2] < 900) dark++; }
    if (dark < n * .7) return; for (let i = 0; i < d.length; i += 4) { d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2]; } c.putImageData(im, 0, 0);
  }
  /** Liegt die Schrift quer? Jedes Feld des Bildes stimmt ab, ob helle und dunkle Streifen waagerecht oder senkrecht wechseln. So stören Strichcodes nicht. */
  function sideways(im, [x0, y0, iw, ih]) {
    const k = Math.min(1, 1400 / Math.max(iw, ih)), cv = document.createElement("canvas"), w = cv.width = Math.round(iw * k), h = cv.height = Math.round(ih * k), c = cv.getContext("2d", { willReadFrequently: true }); c.drawImage(im, x0, y0, iw, ih, 0, 0, w, h); clean(cv);
    const d = c.getImageData(0, 0, w, h).data, T = 80; let flat = 0, up = 0;
    for (let ty = 0; ty + T <= h; ty += T) for (let tx = 0; tx + T <= w; tx += T) {
      const R = new Float32Array(T), C = new Float32Array(T); let n = 0; for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) { const v = 255 - d[((ty + y) * w + tx + x) * 4]; R[y] += v; C[x] += v; n += v; }
      n /= T * T * 255; if (n < .03 || n > .4) continue; const m = n * T * 255, q = A => { let s = 0; for (const a of A) s += (a - m) * (a - m); return s; }, a = q(R), b = q(C); if (a > b * 1.3) flat++; else if (b > a * 1.3) up++;
    }
    cv.width = 1; return up > flat;
  }
  /** turn: um wie viele Vierteldrehungen das Bild gedreht wird */
  async function canvas(file, o, turn) {
    const url = URL.createObjectURL(file);
    try {
      const im = new Image(); im.src = url; await im.decode().catch(() => { throw new Error("Dieses Bild lässt sich nicht öffnen."); });
      const nw = im.naturalWidth, nh = im.naturalHeight, long = o && o.inv && !(nw * nh > 3e6 && Math.max(nw, nh) < 1.9 * Math.min(nw, nh)), /* Fotos sind breiter als Bildschirmfotos */ box = long ? [0, 0, im.naturalWidth, im.naturalHeight] : area(im); if (turn == null) turn = !long && sideways(im, box) ? 1 : 0; const [x0, y0, bw, bh] = box, iw = turn % 2 ? bh : bw, ih = turn % 2 ? bw : bh, w = Math.round(Math.min(1500, Math.max(1000, iw), (long ? 12000 : 3600) * iw / ih)), cv = document.createElement("canvas"); cv.width = w; cv.height = Math.round(ih * w / iw);
      const c = cv.getContext("2d", { willReadFrequently: true }); c.imageSmoothingQuality = "high"; c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height); const k = w / iw; c.translate(cv.width / 2, cv.height / 2); c.rotate(turn * Math.PI / 2); c.drawImage(im, x0, y0, bw, bh, -bw * k / 2, -bh * k / 2, bw * k, bh * k); c.setTransform(1, 0, 0, 1, 0, 0); cv.turn = turn; if (o && o.inv) light(cv); clean(cv); return cv;
    } finally { URL.revokeObjectURL(url); }
  }
  /** files: ein oder mehrere Fotos desselben Bons, von oben nach unten */
  async function read(files, progress, o) {
    const w = await start(), out = [];
    try { for (let i = 0; i < files.length; i++) { onP = p => progress && progress((i + p) / files.length); const one = async t => { const cv = await canvas(files[i], o, t), d = (await w.recognize(cv, { rotateAuto: true })).data; cv.width = 1; return { t: cv.turn, text: d.text, c: d.confidence }; }; let r = await one(); const t0 = r.t; for (const t of [2, 1, 3]) { if (r.c >= (t === 2 ? 62 : 48)) break; const z = await one((t0 + t) % 4); if (z.c > r.c) r = z; } /* kopfüber, zur Not auch quer */ out.push(r.text); if (window.OCRLOG) OCRLOG(r); } } finally { onP = null; }
    return out.join("\n");
  }
  /** Ein Bild aus der laufenden Kamera: Text und wo jede Zeile steht. Der Ausschnitt wird dabei verändert. */
  async function frame(cv) {
    const w = await start(); clean(cv); const d = (await w.recognize(cv, {}, { text: true, blocks: true })).data;
    return { text: d.text, lines: (d.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines)).map(l => ({ text: l.text, bbox: l.bbox })) };
  }
  function stop() { if (worker) worker.terminate(); worker = null; }
  return { read, frame, stop };
})();
