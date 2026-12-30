"use strict";
/* Meine Geräte: Private Angaben (Schlaf, Schritte, Sport und so weiter) zwischen den Geräten derselben Person abgleichen.
   Der Weg führt über die Google-Tabelle der Familie, verschlüsselt mit einem eigenen Schlüssel, den nur die eigenen Geräte haben. Der Familienschlüssel genügt dafür nicht.
   Jede Angabe trägt einen Zeitstempel, beim Zusammenführen gilt die neueste. Gelöschtes bleibt als leere Angabe stehen, damit es nicht zurückkommt.
   Große Bereiche (Zeitachse) liegen nicht in HEALTH.data(), sondern in ihrer eigenen Datenbank. Sie liefern { ready, rev, tok, flat, put, store } wie ZEIT.own.
   Ein neuer Bereich in PARTS kommt auf allen Geräten von selbst dazu, außer er steht in OFF.
   In der Tabelle: Einträge „share“ mit kind „own“. r: "m" Schlüsselkarte, "b" Datenblock (Bereich und Quartal, in Stücken), "q" Anfrage eines neuen Geräts. */

// ---------------------------------------------------------------- Rechnen, ohne Oberfläche
const OWNM = (() => {
  const PARTS = [["schlaf", "Schlaf", "Nächte, Phasen und Notizen, ohne Tonaufnahmen"], ["tage", "Tagesprotokoll und Schritte", ""], ["sport", "Sport, Gewicht und Größe", ""], ["wege", "Sportstrecken", "Mit genauem Standort"], ["orte", "Arbeitsorte und Standortvergleich", "Mit genauem Standort, für Ankommen, Gehen und Fahrplan"], ["zeit", "Zeitachse", "Besuchte Orte und ihre Namen, mit genauem Standort"], ["frei", "Rauchfrei", ""], ["wach", "Reaktionstest", ""], ["jub", "Private Jubiläen", ""], ["zyklus", "Zyklus", ""]], OFF = ["zyklus"];
  /** „gang“ (Schritte je Gerät und Tageszeit) gehört zu „tage“, steht aber in eigenen Blöcken. Ältere Versionen kennen den Bereich nicht und lassen ihn deshalb in Ruhe. */
  const full = P => P.filter(p => p !== "gang").concat(P.includes("tage") ? "gang" : []);
  const two = n => String(n).padStart(2, "0"), dayOf = t => { const d = new Date(+t); return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()); }, qu = d => /^\d{4}-\d\d/.test(d) ? d.slice(0, 4) + "q" + Math.ceil(+d.slice(5, 7) / 3) : "x";
  /** Alle Angaben eines Geräts als { Block: { Schlüssel: JSON } } */
  function flat(G, parts) {
    const B = {}, on = p => parts.includes(p), set = (p, q, k, v) => { if (v === undefined || v === null) return; (B[p + "-" + q] = B[p + "-" + q] || {})[k] = JSON.stringify(v); }, E = (o, f) => Object.keys(o || {}).forEach(k => f(k, o[k]));
    if (on("schlaf")) { const Q = {}; E(G.stats, (i, s) => { if (!s.s) return; Q[i] = qu(dayOf(s.s.off || s.s.to || s.s.on)); set("schlaf", Q[i], "st/" + i, s); }); E(G.nt, (i, n) => { if (Q[i]) set("schlaf", Q[i], "nt/" + i, n); }); E(G.clips, (c, x) => { const i = c.split("/")[0]; if (Q[i]) set("schlaf", Q[i], "cl/" + c, x); }); (G.simp || []).forEach(x => set("schlaf", "x", "si/" + x.b, x)); }
    if (on("tage")) { E(G.days, (d, x) => set("tage", qu(d), "dy/" + d, x)); E(G.steps, (d, n) => set("tage", qu(d), "s/" + d, n)); (G.own || []).forEach(x => set("tage", "x", "ow/" + x.id, x)); }
    if (on("gang")) E(G.sd, (g, D) => E(D, (d, x) => set("gang", qu(d), "sd/" + g + "/" + d, x)));
    if (on("orte")) { E(G.geo, (i, x) => set("orte", "x", "go/" + i, x)); E(G.wa, (g, D) => E(D, (d, x) => set("orte", "x", "wa/" + g + "/" + d, x))); }
    if (on("sport") || on("wege")) E(G.sp, (i, s) => { const q = qu(dayOf(s.a)); if (on("wege") && s.tr) set("wege", q, "tr/" + i, s.tr); if (on("sport")) { const c = Object.assign({}, s); delete c.tr; set("sport", q, "sp/" + i, c); } });
    if (on("sport")) { E(G.spx, (i, x) => set("sport", "x", "sx/" + i, x)); (G.fimp || []).forEach(x => set("sport", "x", "fi/" + x.b, x)); E(G.body, (k, v) => { if (k === "w") E(v, (d, n) => set("sport", "x", "w/" + d, n)); else set("sport", "x", "bo/" + k, v); }); }
    if (on("frei")) set("frei", "x", "sf", G.sf); if (on("wach")) (G.rt || []).forEach(x => set("wach", "x", "rt/" + x.at, x)); if (on("jub")) (G.jub || []).forEach(x => set("jub", "x", "ju/" + x.id, x)); if (on("zyklus")) set("zyklus", "x", "cyc", G.cyc);
    return B;
  }
  /** Eine Angabe in den Stand des Geräts übernehmen; j null heißt löschen. native: Nacht liegt auch als Messung auf diesem Handy */
  function put(G, key, j, native) {
    const n = key.indexOf("/"), a = n < 0 ? key : key.slice(0, n), i = n < 0 ? "" : key.slice(n + 1), v = j == null ? null : JSON.parse(j), M = (f, w) => { G[f] = G[f] || {}; if (w == null) delete G[f][i]; else G[f][i] = w; }, A = (f, id) => { const L1 = (G[f] || []).slice(), p = L1.findIndex(x => String(x[id]) === i); if (v == null) { if (p >= 0) L1.splice(p, 1); } else if (p >= 0) L1[p] = v; else L1.push(v); G[f] = L1; };
    if (a === "st") { const o = (G.stats || {})[i]; if (v == null && native && o) G.stats[i] = { n: o.n, s: null }; else M("stats", v && native && o ? Object.assign({}, v, { n: o.n }) : v); }
    else if (a === "nt") M("nt", v); else if (a === "cl") M("clips", v); else if (a === "dy") M("days", v); else if (a === "s") M("steps", v); else if (a === "go") M("geo", v); else if (a === "sd" || a === "wa") { const g = i.slice(0, i.lastIndexOf("/")), d = i.slice(i.lastIndexOf("/") + 1), o = G[a] = G[a] || {}; if (v) (o[g] = o[g] || {})[d] = v; else if (o[g]) { delete o[g][d]; if (!Object.keys(o[g]).length) delete o[g]; } } else if (a === "sx") M("spx", v);
    else if (a === "sp") { const o = (G.sp || {})[i]; M("sp", v && o && o.tr ? Object.assign(v, { tr: o.tr }) : v); } else if (a === "tr") { if (G.sp && G.sp[i]) { if (v) G.sp[i].tr = v; else delete G.sp[i].tr; } }
    else if (a === "w" || a === "bo") { const b = G.body = G.body || { w: {} }, o = a === "w" ? b.w = b.w || {} : b; if (v == null) delete o[i]; else o[i] = v; }
    else if (a === "si") A("simp", "b"); else if (a === "fi") A("fimp", "b"); else if (a === "ow") A("own", "id"); else if (a === "rt") { A("rt", "at"); G.rt.sort((x, y) => x.at - y.at); } else if (a === "ju") A("jub", "id"); else if (a === "sf") { if (v) G.sf = v; else delete G.sf; } else if (a === "cyc") G.cyc = v;
  }
  /** Zwei verschiedene Werte mit gleichem Zeitstempel, zum Beispiel beim ersten Zusammenführen. Das Ergebnis hängt nicht von der Reihenfolge ab. */
  function tie(key, a, b) {
    if (a === b) return a; if (a == null) return b; if (b == null) return a; if (a > b) { const c = a; a = b; b = c; } const f = key.split("/")[0], x = JSON.parse(a), y = JSON.parse(b);
    if (f === "s") return JSON.stringify(Math.max(x, y)); if (f === "dy" || f === "nt") return JSON.stringify(Object.assign({}, x, y, x.f || y.f ? { f: Object.assign({}, x.f, y.f) } : {})); if (f === "cyc") return (x.pd || []).length > (y.pd || []).length ? a : b;
    if (f === "sf") return !!x.off !== !!y.off ? x.off ? b : a : x.since > y.since ? a : b; return a.length > b.length ? a : b;
  }
  const join = (key, a, b) => !a ? b : !b ? a : a[0] !== b[0] ? a[0] > b[0] ? a : b : [a[0], tie(key, a[1], b[1])];
  /** Änderungen dieses Geräts in den gemerkten Stand e ({ Schlüssel: [Zeit, JSON oder null] }) übernehmen.
      init: dieser Bereich wird zum ersten Mal abgeglichen. safe: Der gemerkte Stand passt zum Gerät. Sonst gilt nichts als gelöscht, und bei Unterschieden zählt der gemerkte Stand. Liefert true, wenn sich etwas geändert hat. */
  function note(e, cur, now, init, safe) {
    let ch = false; Object.keys(cur).forEach(k => { const o = e[k], j = cur[k]; if (o && (o[1] === j || !safe)) return; ch = true; e[k] = [o ? Math.max(now, o[0] + 1) : init ? 1 : now, j]; });
    if (safe) Object.keys(e).forEach(k => { if (e[k][1] != null && cur[k] === undefined) { ch = true; e[k] = [Math.max(now, e[k][0] + 1), null]; } }); return ch;
  }
  // ---- Schritte mehrerer Geräte an einem Tag. Ein Gerät liefert Abschnitte [Beginn, Ende, Schritte], Zeiten in Minuten seit Mitternacht.
  /** Alle Abschnitte zu einer Tageszahl. Was zwei Geräte zur selben Zeit gezählt haben, sind dieselben Schritte und zählt einmal.
      Weil ein Abschnitt nur ungefähr sagt, wann die Schritte waren, gelten höchstens so viele als gemeinsam, wie jemand in der Überschneidung gehen kann. */
  function walk(D) {
    const sum = X => X.reduce((s, x) => s + x[2], 0), S = D.map(X => X.filter(x => x[2] > 0).sort((x, y) => x[1] - y[1] || x[0] - y[0])).filter(X => X.length).map(X => [sum(X), JSON.stringify(X), X]).sort((x, y) => y[0] - x[0] || (x[1] < y[1] ? -1 : 1)).map(x => x[2]);
    let U = []; S.forEach(X => {
      const left = U.map(u => u[2]), more = [], pace = x => x[2] / Math.max(1, x[1] - x[0]);
      X.forEach(y => { let n = y[2]; U.forEach((u, i) => { const o = Math.min(u[1], y[1]) - Math.max(u[0], y[0]); if (n <= 0 || o <= 0 || !left[i]) return; const t = Math.min(n, left[i], o * Math.max(120, pace(u), pace(y))); left[i] -= t; n -= t; }); if (n > 0) more.push([y[0], y[1], n]); });
      U = U.concat(more).sort((x, y) => x[1] - y[1] || x[0] - y[0]);
    }); return Math.round(sum(U));
  }
  /** Tageszahlen in G.steps aus den Abschnitten neu rechnen. Eine höhere Zahl aus einem Import oder einer älteren Version bleibt. Liefert true, wenn sich etwas geändert hat. */
  function steps(G) {
    const D = {}; Object.values(G.sd || {}).forEach(o => Object.keys(o).forEach(d => { (D[d] = D[d] || []).push(o[d].s || []); })); let ch = false; G.steps = G.steps || {};
    Object.keys(D).forEach(d => { const n = walk(D[d]); if (n > (G.steps[d] || 0)) { G.steps[d] = n; ch = true; } }); return ch;
  }
  /** Messwerte des Handys übernehmen: r.days Tageszahlen, r.seg Abschnitte je Tag, wenn die App sie liefert. Genaueres als 35 Tage zurück wird nicht gebraucht. */
  function count(G, r, name, day, now) {
    const o = (G.sd = G.sd || {})[G.dev] = G.sd[G.dev] || {}, old = new Date(day + "T12:00"); old.setDate(old.getDate() - 35); const lim = dayOf(old);
    Object.keys(r.days || {}).forEach(d => { if (d <= lim) { if (r.days[d] > (G.steps[d] || 0)) G.steps[d] = r.days[d]; return; } let s = (r.seg || {})[d]; const n = r.days[d], m = s ? s.reduce((a, x) => a + x[2], 0) : 0; if (!n) return; if (!s || !m) s = [[0, d === day ? Math.max(1, now) : 1440, n]]; else if (n > m) s = s.concat([[s[0][0], s[s.length - 1][1], n - m]]); const was = o[d] ? o[d].s.reduce((a, x) => a + x[2], 0) : 0; if (Math.max(n, m) >= was) o[d] = { n: name, s }; });
    Object.keys(G.sd).forEach(g => { Object.keys(G.sd[g]).forEach(d => { if (d <= lim) delete G.sd[g][d]; }); if (!Object.keys(G.sd[g]).length) delete G.sd[g]; }); steps(G);
  }
  const canon = e => JSON.stringify(Object.keys(e).sort().map(k => [k, e[k][0], e[k][1]])), parse = s => { const e = {}; JSON.parse(s).forEach(x => { e[x[0]] = [x[1], x[2]]; }); return e; };
  /** Nach dem Zusammenführen: Derselbe Import von zwei Geräten zählt einmal, und Importiertes weicht einem anderen Eintrag derselben Zeit. Liefert true, wenn etwas entfiel. */
  function tidy(G, same) {
    let ch = false; ["simp", "fimp"].forEach(f => { const seen = {}, L1 = (G[f] || []).slice().sort((a, b) => a.b < b.b ? -1 : 1), K = L1.filter(x => { const k = JSON.stringify([(x.ids || []).slice().sort(), Object.keys(x.st || {}).sort(), (x.w || []).slice().sort()]); if (seen[k]) return false; return seen[k] = true; }); if (K.length !== L1.length) { G[f] = K; ch = true; } });
    const drop = (A, rank, del) => { A.sort((a, b) => a.a - b.a); let C = [], end = 0; const flush = () => { for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) { const x = C[i], y = C[j]; if (x.gone || y.gone || !same(x, y)) continue; const p = rank(x), q = rank(y); if (!p && !q) continue; const z = p !== q ? p > q ? x : y : x.i > y.i ? x : y; z.gone = true; del(z.i); ch = true; } }; A.forEach(x => { if (C.length && x.a >= end) { flush(); C = []; end = 0; } C.push(x); end = Math.max(end, x.b); }); flush(); };
    drop(Object.keys(G.sp || {}).map(i => ({ i, a: G.sp[i].a, b: G.sp[i].b, s: G.sp[i].src })), x => x.s === "fit" ? 2 : x.s === "hc" ? 1 : 0, i => { delete G.sp[i]; });
    drop(Object.keys(G.stats || {}).filter(i => G.stats[i].s && G.stats[i].s.off).map(i => ({ i, a: G.stats[i].s.on, b: G.stats[i].s.off, s: G.stats[i].s.src })), x => x.s ? 1 : 0, i => { delete G.stats[i]; if (G.nt) delete G.nt[i]; }); return ch;
  }
  /** Stücke eines Blocks: vollständig und aus einem Guss? Liefert { h, L } oder null */
  function whole(X) { const z = X.find(s => s.i === 0); if (!z) return null; const L1 = X.filter(s => s.h === z.h && s.i < z.n).sort((a, b) => a.i - b.i); return L1.length === z.n ? { h: z.h, z: z.z, L: L1 } : null; }
  return { PARTS, OFF, full, walk, steps, count, flat, put, tie, join, note, canon, parse, tidy, whole, qu };
})();
if (typeof module !== "undefined") module.exports = OWNM;

// ---------------------------------------------------------------- Abgleich
if (typeof PAGES !== "undefined") window.OWN = (() => {
  const DB = "familie-geraete", MAXL = 40000, G = () => HEALTH.data(), os = () => G().os, enc = new TextEncoder(), dec = new TextDecoder(), SUB = crypto.subtle;
  const b64 = B => { let s = ""; const a = new Uint8Array(B); for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode.apply(null, a.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const key = k => SUB.importKey("raw", b64d(k), "AES-GCM", false, ["encrypt", "decrypt"]);
  const lock = async (k, B) => { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await SUB.encrypt({ name: "AES-GCM", iv }, k, B)), a = new Uint8Array(12 + c.length); a.set(iv); a.set(c, 12); return b64(a); }, unlock = async (k, t) => { const a = b64d(t); return SUB.decrypt({ name: "AES-GCM", iv: a.slice(0, 12) }, k, a.slice(12)); };
  const gz = async (B, S1) => new Uint8Array(await new Response(new Blob([B]).stream().pipeThrough(S1)).arrayBuffer()), hash = async s => b64(await SUB.digest("SHA-256", enc.encode(s))).slice(0, 22);
  const rows = r => all("share").filter(s => s.kind === "own" && s.who === S.me && s.r === r), master = () => rows("m")[0], own = () => !DEMO && !!os() && !!S.conn && !!S.me;
  const name = () => { const u = navigator.userAgent; return (NATIVE ? "App" : /Edg\//.test(u) ? "Edge" : /Firefox\//.test(u) ? "Firefox" : /Chrome\//.test(u) ? "Chrome" : /Safari\//.test(u) ? "Safari" : "Browser") + (/Android/.test(u) ? " auf Android" : /iPhone|iPad/.test(u) || NATIVE && NATIVE.os === "ios" ? " auf dem iPhone oder iPad" : /Windows/.test(u) ? " am Windows-PC" : /Mac/.test(u) ? " am Mac oder iPad" : ""); };

  // ---- Gemerkter Stand, in der Datenbank des Browsers, weil er für den normalen Speicher zu groß ist
  let B = null, tok = null; const db = () => new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore("o"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const tx = async (mode, f) => { const d = await db(); try { return await new Promise((ok, no) => { const t = d.transaction("o", mode); let r; t.oncomplete = () => ok(r); t.onerror = t.onabort = () => no(t.error); f(t.objectStore("o"), x => { r = x; }); }); } finally { d.close(); } };
  async function loadB() { const o = {}; await tx("readonly", s => { s.openCursor().onsuccess = e => { const c = e.target.result; if (c) { o[c.key] = c.value; c.continue(); } }; }); const m = o.meta || {}; delete o.meta; const kid = (os() || {}).kid; if (m.kid !== kid) { B = {}; tok = null; } else { B = o; tok = m.tok; } }
  const saveB = (ks, all1) => tx("readwrite", s => { if (all1) s.clear(); (all1 ? Object.keys(B) : ks).forEach(k => s.put(B[k], k)); s.put({ kid: os().kid, tok }, "meta"); });

  // ---- Empfangen: Der Inhalt der Datenblöcke gehört nicht in den gemeinsamen Speicher, dort bleibt nur eine Marke
  const PEND = {}; const missed = {}, skip = new Set();
  function take(i) { const d = i.data; if (!d || i.type !== "share" || d.kind !== "own" || d.r !== "b" || !d.enc) return; if (!DEMO && os() && d.who === S.me && d.kid === os().kid) PEND[i.id] = { h: d.h, enc: d.enc }; i.data = Object.assign({}, d, { enc: "" }); }
  const blocks = () => { const o = {}; rows("b").forEach(s => { if (s.kid === os().kid) (o[s.p] = o[s.p] || []).push(s); }); return o; };
  const got = w => w.L.every(s => PEND[s.id] && PEND[s.id].h === w.h);
  async function pull(kk, PP) {
    skip.clear();
    const M = blocks(), R = {}, need = []; PP.forEach(p => Object.keys(M).forEach(bk => { if (bk.split("-")[0] !== p) return; const w = OWNM.whole(M[bk]); if (!w || B[bk] && B[bk].rh === w.h) return; if (!got(w) && Date.now() - (missed[w.h] || 0) > 3e5) need.push(w.h); R[bk] = w; }));
    if (need.length) { need.forEach(h => { missed[h] = Date.now(); }); const r = await call({ a: "sync", since: 0, ops: [] }); r.items.forEach(i => { if (!i.del) take(i); }); }
    const out = {}, M2 = blocks(); for (const bk of Object.keys(R)) { const w = OWNM.whole(M2[bk] || []); if (!w || !got(w)) { skip.add(bk); continue; } try { let D = new Uint8Array(await unlock(kk, w.L.map(s => PEND[s.id].enc).join(""))); if (w.z) D = await gz(D, new DecompressionStream("gzip")); out[bk] = { h: w.h, e: OWNM.parse(dec.decode(D)) }; } catch (e) { /* unlesbar: wird unten durch den eigenen Stand ersetzt */ } } return out;
  }
  let zrev = -1, touched = true, touched2 = false, last = 0, B0 = null; const touch = () => { touched = touched2 = true; }, clear = () => { Object.keys(PEND).forEach(k => { delete PEND[k]; }); };
  let busy1 = false, again1 = false, err = "", first = false;
  /** Läuft nach jedem Abgleich mit Google, wenn der fremde Stand frisch ist. So überschreiben sich zwei Geräte kaum, und falls doch, holt es das unterlegene beim nächsten Mal nach. */
  async function run() {
    if (DEMO || !S.conn || !S.me) return; if (busy1) { again1 = true; return; } busy1 = true;
    try { await answer(); if (own()) { const alt = rows("q").filter(q => Date.now() - q.at > 864e5); if (alt.length) quiet(() => putMany(alt.map(q => ({ id: q.id, del: true })))); const m = master(); if (m && m.kid !== os().kid) stop(m.end ? "Der Abgleich deiner Geräte wurde beendet. Die Angaben auf diesem Gerät bleiben." : "Der Abgleich wurde auf einem anderen Gerät neu begonnen. Füge dieses Gerät unter „Meine Geräte“ wieder hinzu."); else { if (!m) card(); await step(); } } } catch (e) { err = e && e.name === "QuotaExceededError" ? "Der Speicher dieses Geräts reicht nicht." : navigator.onLine === false || e instanceof TypeError ? "Keine Verbindung" : e.message || "Der Abgleich hat nicht geklappt."; if (V.sub === "geraete") render(); }
    busy1 = false; if (again1) { again1 = false; run(); }
  }
  /** Bereiche, die es beim Einschalten noch nicht gab, kommen von selbst dazu. Abgewählte bleiben abgewählt. */
  const KN = () => OWNM.PARTS.map(p => p[0]); function fresh1(o) { const N = KN().filter(p => !(o.kn || KN().filter(q => q !== "zeit")).includes(p)); if (o.kn && !N.length) return; o.kn = KN(); o.parts = o.parts.concat(N.filter(p => !OWNM.OFF.includes(p) && !o.parts.includes(p))); }
  async function step() {
    if (!B) await loadB(); const o = os(); fresh1(o); o.parts = OWNM.full(o.parts); const Z = ZEIT.own, zok = o.parts.includes("zeit") && await Z.ready(), PP = o.parts.filter(p => p !== "zeit" || zok), kk = await key(o.k), R = await pull(kk, PP); if (os() !== o) return;
    if (!touched && !(zok && Z.rev() !== zrev) && !first && !Object.keys(R).length && !Object.keys(B).some(bk => B[bk].out) && B0 === B) { last = Date.now(); err = ""; return clear(); }
    // ab hier bis zum Speichern ohne Unterbrechung, damit keine Eingabe dazwischenkommt
    const g = G(), geo0 = JSON.stringify(g.geo = GEO.all()), now = Date.now(), safe = tok != null && tok === o.tok, zsafe = safe && zok && Z.tok() === o.tok, isZ = bk => bk.startsWith("zeit-"), flat = () => { const C = OWNM.flat(g, PP); return zok ? Object.assign(C, Z.flat()) : C; }, cur = flat(), dirty = new Set(), nat = new Set(HEALTH.listed().map(n => n.id)), init = p => !(o.did || []).includes(p), part = k => k.split("-")[0];
    const note1 = C => [...new Set(Object.keys(C).concat(Object.keys(B)))].forEach(bk => { if (!PP.includes(part(bk))) return; const b = B[bk] = B[bk] || { rh: "", e: {} }; if (OWNM.note(b.e, C[bk] || {}, now, init(part(bk)), isZ(bk) ? zsafe : safe || init(part(bk)))) dirty.add(bk); }); note1(cur);
    Object.keys(R).forEach(bk => { const b = B[bk] = B[bk] || { rh: "", e: {} }; Object.keys(R[bk].e).forEach(k => { const x = b.e[k], y = R[bk].e[k]; b.e[k] = init(part(bk)) && x && x[1] != null && y[1] == null ? [Math.max(x[0], y[0] + 1), x[1]] : OWNM.join(k, x, y); }); b.rh = R[bk].h; dirty.add(bk); });
    const have = {}, live = {}, dead = {}; Object.keys(cur).forEach(bk => Object.assign(have, cur[bk])); Object.keys(B).forEach(bk => { if (PP.includes(part(bk))) Object.keys(B[bk].e).forEach(k => { const x = B[bk].e[k]; if (x[1] == null) dead[k] = 1; else if (!live[k] || x[0] > live[k][0]) live[k] = x; }); });
    const ch = Object.keys(live).filter(k => have[k] !== live[k][1]).sort((a, b) => a.startsWith("tr/") - b.startsWith("tr/")), rm = Object.keys(dead).filter(k => !live[k] && have[k] !== undefined);
    const big = k => /^z[agn]\/|^zr$/.test(k), zch = {}; ch.filter(big).forEach(k => { zch[k] = live[k][1]; }); rm.filter(big).forEach(k => { zch[k] = null; }); const zn = Object.keys(zch).length, undo = zn ? Z.put(zch) : null; zrev = zok ? Z.rev() : -1;
    let snap = null; if (ch.some(k => !big(k)) || rm.some(k => !big(k))) { snap = JSON.stringify(g); ch.filter(k => !big(k)).forEach(k => OWNM.put(g, k, live[k][1], nat.has(k.slice(3)))); rm.filter(k => !big(k)).forEach(k => OWNM.put(g, k, null, nat.has(k.slice(3)))); const t1 = OWNM.tidy(g, SP.same), t2 = OWNM.steps(g); if (t1 || t2) { const C = flat(); Object.keys(B).concat(Object.keys(C)).forEach(bk => { if (!PP.includes(part(bk))) return; const b = B[bk] = B[bk] || { rh: "", e: {} }; if (OWNM.note(b.e, C[bk] || {}, now, false, true)) dirty.add(bk); }); } }
    touched2 = false; const news = snap != null || zn > 0, was = [o.tok, o.did]; if (dirty.size) o.tok = uid(); o.did = o.parts.filter(p => PP.includes(p) || (was[1] || []).includes(p));
    if ((news || dirty.size || String(was[1]) !== String(o.did)) && !HEALTH.keep()) { const x = snap ? JSON.parse(snap) : null; if (x) { Object.keys(g).forEach(k => { delete g[k]; }); Object.assign(g, x); } if (undo) undo(); B = null; HEALTH.keep(); throw new Error("Der Speicher dieses Geräts reicht nicht. Es wurde nichts übernommen."); }
    if (news && JSON.stringify(g.geo) !== geo0) { GEO.set(g.geo, true); geoPush(); FAHR.push(); }
    dirty.forEach(bk => { B[bk].out = 1; }); if (dirty.size) { tok = o.tok; try { if (zok) await Z.store(tok, zn > 0); } catch (e) { B = null; throw e; } await saveB([...dirty], was[0] == null); } else if (zok && Z.tok() !== o.tok) await Z.store(o.tok); if (news) { quiet(render); HEALTH.later(); }
    // Senden, was in der Tabelle noch anders steht
    const M = blocks(), out = []; for (const bk of Object.keys(B)) {
      if (!PP.includes(part(bk)) || !Object.keys(B[bk].e).length) continue; const w = OWNM.whole(M[bk] || []); if (skip.has(bk) || w && w.h === B[bk].rh && !B[bk].out) continue; const c = OWNM.canon(B[bk].e), h = await hash(o.k + c); if (w && w.h === h) { B[bk].rh = h; delete B[bk].out; continue; }
      let D = enc.encode(c), z = 0; if (window.CompressionStream) { D = await gz(D, new CompressionStream("gzip")); z = 1; } const t = await lock(kk, D), n = Math.ceil(t.length / MAXL), L1 = []; for (let i = 0; i < n; i++) L1.push({ op: "put", id: "own-" + o.kid + "-" + bk + "-" + i, type: "share", data: { who: S.me, kind: "own", r: "b", kid: o.kid, p: bk, i, n, h, z, enc: t.slice(i * MAXL, (i + 1) * MAXL) } });
      (M[bk] || []).filter(s => s.i >= n).forEach(s => L1.push({ op: "put", id: s.id, del: true })); out.push([bk, h, L1]);
    }
    out.sort((x, y) => x[0].startsWith("wege") - y[0].startsWith("wege")); // Strecken nie vor ihrer Aktivität
    while (out.length) {
      let L1 = [], sz = 0; const P = []; while (out.length && (!P.length || sz < 1.2e6 && L1.length + out[0][2].length < 100)) { const x = out.shift(); P.push(x); L1 = L1.concat(x[2]); sz += x[2].reduce((s, y) => s + (y.data ? y.data.enc.length : 0), 0); }
      const r = await call({ a: "sync", since: 9e15, ops: L1 }); if (r.errors.length) throw new Error(r.errors[0].msg); if (os() !== o) return; const ks = []; P.forEach(([bk, h, X]) => { B[bk].rh = h; delete B[bk].out; ks.push(bk); X.forEach(y => { if (y.del) delete S.items[y.id]; else S.items[y.id] = { type: "share", data: Object.assign({}, y.data, { enc: "" }) }; }); }); await saveB(ks); if (out.length && V.sub === "geraete") { left = out.length; render(); }
    }
    left = 0; const fin = first; first = false; err = ""; o.at = last = Date.now(); HEALTH.keep(); touched = snap != null && touched2; B0 = B; save(); clear(); if (fin) toast("Deine Angaben sind abgeglichen", 4000); if (fin || V.sub === "geraete") quiet(render);
  }
  let left = 0, t1 = null; const soon = () => { if (!own() || BG) return; clearTimeout(t1); t1 = setTimeout(() => sync(), 5000); };

  // ---- Einschalten, dazunehmen, beenden
  const card = () => { const o = os(); put("share", { who: S.me, kind: "own", r: "m", kid: o.kid, pub: o.pub }, "own-m-" + S.me); };
  async function start(parts) {
    const k = b64(crypto.getRandomValues(new Uint8Array(32))), P = await SUB.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]), old = rows("b"); G().os = { k, kid: (await hash("kid" + k)).replace(/[-_]/g, "a").slice(0, 10), pub: b64(await SUB.exportKey("raw", P.publicKey)), prv: await SUB.exportKey("jwk", P.privateKey), parts, did: [], kn: KN() };
    B = {}; tok = null; first = true; if (!HEALTH.keep()) { delete G().os; return; } if (old.length) putMany(old.map(s => ({ id: s.id, del: true }))); card(); err = ""; render(); await sync();
  }
  function stop(msg) { delete G().os; HEALTH.keep(); B = null; tok = null; tx("readwrite", s => { s.clear(); }).catch(() => { }); if (msg) toast(msg, 7000); render(); }
  function endAll() { putMany(rows("b").concat(rows("q")).map(s => ({ id: s.id, del: true }))); put("share", { who: S.me, kind: "own", r: "m", kid: "aus", end: 1 }, "own-m-" + S.me); stop("Der Abgleich ist beendet. Alle Geräte behalten ihre Angaben."); }
  /** Zahl zum Vergleichen auf beiden Geräten. Sie hängt an beiden Schlüsseln und ist absichtlich langsam zu berechnen, damit sie niemand durch Probieren trifft. */
  async function code(q, m) { const k = await SUB.importKey("raw", enc.encode(q + "|" + m), "PBKDF2", false, ["deriveBits"]), b = new DataView(await SUB.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode("familie-geraete"), iterations: 2e5 }, k, 64)); return String(b.getUint32(0) % 1e8).padStart(8, "0").replace(/(....)/, "$1 "); }
  const agree = async (prv, pub) => { const p = await SUB.importKey("jwk", prv, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]), q = await SUB.importKey("raw", b64d(pub), { name: "ECDH", namedCurve: "P-256" }, false, []); return SUB.importKey("raw", await SUB.deriveBits({ name: "ECDH", public: q }, p, 256), "AES-GCM", false, ["encrypt", "decrypt"]); };
  let ask = null, poll = null, w0 = 0, w1 = 0; const watch = () => { const n = Date.now(); if (n - w1 > 6e4) w0 = n; w1 = n; clearInterval(poll); if (n - w0 > 6e5) return; poll = setInterval(() => { if (!ask && !(V.tab === "mehr" && V.sub === "geraete")) return clearInterval(poll); if (document.visibilityState === "visible") sync(); }, 5000); };
  async function request() {
    const m = master(); if (!m || m.end) return; const P = await SUB.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]), pub = b64(await SUB.exportKey("raw", P.publicKey)); ask = { id: "own-q-" + uid(), prv: await SUB.exportKey("jwk", P.privateKey), pub, m: m.pub, kid: m.kid, code: await code(pub, m.pub) };
    put("share", { who: S.me, kind: "own", r: "q", n: name(), pub, at: Date.now() }, ask.id); render(); watch();
  }
  const cancel = () => { if (!ask) return; del(ask.id); ask = null; render(); };
  /** Antwort auf die eigene Anfrage */
  async function answer() {
    if (!ask) return; const x = get(ask.id); if (!x) { ask = null; toast("Das andere Gerät hat die Anfrage abgelehnt", 5000); return render(); } if (!x.re) return; const a = ask; ask = null;
    try { const o = JSON.parse(dec.decode(await unlock(await agree(a.prv, a.m), x.re))); if (o.kid !== a.kid) throw 0; G().os = { k: o.k, kid: o.kid, pub: o.pub, prv: o.prv, parts: o.parts, did: [], kn: o.kn }; B = {}; tok = null; first = true; if (!HEALTH.keep()) delete G().os; } catch (e) { toast("Die Freigabe ließ sich nicht lesen. Versuch es noch einmal.", 5000); } del(x.id); render();
  }
  const waiting = () => own() ? rows("q").filter(q => !q.re && Date.now() - q.at < 864e5) : [];
  async function allow(id) { const x = get(id), o = os(); if (!x || !o) return; const re = await lock(await agree(o.prv, x.pub), enc.encode(JSON.stringify({ k: o.k, kid: o.kid, pub: o.pub, prv: o.prv, parts: o.parts, kn: o.kn }))); delete x.id; put("share", Object.assign(x, { re }), id); toast("Freigegeben. Das andere Gerät holt jetzt deine Angaben.", 5000); }
  const codes = {}; const codeOf = q => { const o = os(), k = q.id + q.pub; if (!codes[k]) { codes[k] = "…"; code(q.pub, o.pub).then(c => { codes[k] = c; quiet(render); }); } return codes[k]; };
  const askHtml = () => waiting().map(q => `<section class="hint top1"><h3>Ein neues Gerät möchte deine Angaben</h3><p>${esc(q.n)}, angefragt um ${esc(time(q.at))}. Dort steht eine Zahl. Gib nur frei, wenn es dieselbe ist:</p><p class="big">${esc(codeOf(q))}</p><div class="row"><button class="btn" data-qn="${esc(q.id)}">Ablehnen</button><button class="btn main" data-qy="${esc(q.id)}">Dieselbe Zahl, freigeben</button></div></section>`).join("");
  const bindAsk = v => { v.querySelectorAll("[data-qy]").forEach(b => { b.onclick = () => { b.disabled = true; allow(b.dataset.qy); }; }); v.querySelectorAll("[data-qn]").forEach(b => { b.onclick = () => { del(b.dataset.qn); toast("Abgelehnt"); }; }); };

  // ---- Seite
  const boxes = (on, all1) => OWNM.PARTS.map(p => `<label class="c"><input type="checkbox" data-op="${p[0]}"${on.includes(p[0]) ? " checked" : ""}> <span>${p[1]}${p[2] ? `<small>${p[2]}</small>` : ""}</span></label>`).join(""), chosen = v => [...v.querySelectorAll("[data-op]")].filter(b => b.checked).map(b => b.dataset.op), withSport = P => OWNM.full(P.includes("wege") && !P.includes("sport") ? P.concat("sport") : P);
  /** Neue Bereiche kommen nicht ungefragt dazu, wenn der Abgleich schon eingeschaltet war */
  const lack = () => own() ? OWNM.PARTS.filter(p => ["wege", "orte"].includes(p[0]) && !os().parts.includes(p[0])) : [], moreHtml = always => { const X = lack(); return X.length && (always || !os().more) ? `<section class="hint"><h3>Noch nicht auf allen Geräten</h3><p>${X.map(p => p[1]).join(" und ")} bleiben bisher auf dem Gerät, auf dem sie entstanden sind. Sie enthalten genaue Standorte. Sie werden so verschlüsselt, dass nur deine eigenen Geräte sie lesen können. Tippe das auf jedem deiner Geräte an.</p><div class="row">${always ? "" : '<button class="btn small" data-mn>Nein</button>'}<button class="btn small main" data-mj>Auch abgleichen</button></div></section>` : ""; };
  const setParts = P => { const o = os(); o.parts = P; o.did = (o.did || []).filter(p => P.includes(p)); Object.keys(B || {}).forEach(bk => { if (!P.includes(bk.split("-")[0])) delete B[bk]; }); HEALTH.keep(); if (B && tok) saveB([], true).catch(() => { }); render(); sync(); };
  const bindMore = v => { v.querySelectorAll("[data-mj]").forEach(b => { b.onclick = () => { os().more = 1; setParts(withSport(os().parts.concat(lack().map(p => p[0])))); }; }); v.querySelectorAll("[data-mn]").forEach(b => { b.onclick = () => { os().more = 1; HEALTH.keep(); render(); }; }); };
  PAGES.geraete = { t: "Meine Geräte", s: () => os() ? "Private Angaben werden abgeglichen" : "Schlaf, Sport, Orte und mehr auf allen deinen Geräten", r: v => {
    const o = os(), m = master(), info = `<p class="mute">Übertragen wird über eure Google-Tabelle, dafür muss kein PC laufen. Die Angaben sind so verschlüsselt, dass nur deine eigenen Geräte sie lesen können. ${adults().length > 1 ? "Die andere Person und Google sehen nur unlesbare Zeichen." : "Google sieht nur unlesbare Zeichen."} Tonaufnahmen bleiben auf dem Handy.</p>`;
    if (DEMO || !S.conn) v.innerHTML = `<p>Hier siehst du Schlaf, Schritte, Sport und deine anderen privaten Angaben auf allen deinen Geräten.</p><p class="late">${DEMO ? "Mit Beispieldaten geht das nicht." : "Dafür muss die App mit Google verbunden sein."}</p>`;
    else if (o) {
      v.innerHTML = `${askHtml()}<p><b>Dieses Gerät gleicht deine privaten Angaben ab.</b></p><p role="status" class="${err ? "late" : "mute"}">${err ? esc(err) : left ? "Wird übertragen, noch " + left + " Teile …" : o.at ? "Zuletzt abgeglichen: " + esc(rel(L.keyOf(new Date(Math.max(last, o.at))))) + " um " + esc(time(Math.max(last, o.at))) : "Der erste Abgleich läuft …"}</p><div class="row"><button class="btn" id="on1">Jetzt abgleichen</button></div>${moreHtml(true)}
        <h2>Weiteres Gerät dazunehmen</h2><ol class="steps"><li>Öffne die App auf dem anderen Gerät und wähle dort „${esc(pname(S.me))}“ als Person.</li><li>Geh dort auf „Mehr“, „Meine Geräte“ und „Dieses Gerät dazunehmen“.</li><li>Lass diese Seite offen. Gleich erscheint hier dieselbe Zahl wie dort, und du gibst frei.</li></ol>
        <h2>Was wird abgeglichen?</h2><p class="mute">Gilt für dieses Gerät. Bekommt die App neue Bereiche, sind sie von selbst dabei.</p>${boxes(o.parts)}${info}<h2>Beenden</h2><div class="row"><button class="btn" id="on2">Auf diesem Gerät</button><button class="btn bad" id="on3">Auf allen Geräten</button></div><p class="mute">Die Angaben bleiben auf jedem Gerät, das sie schon hat. Ist ein Gerät verloren, beende auf allen und schalte neu ein.</p>`;
      $("on1").onclick = () => { err = ""; sync(true); }; $("on2").onclick = () => { if (confirm("Abgleich auf diesem Gerät beenden? Die Angaben bleiben hier.")) stop("Beendet. Die Angaben bleiben auf diesem Gerät."); }; $("on3").onclick = () => { if (confirm("Abgleich auf allen Geräten beenden und die verschlüsselten Angaben aus der Google-Tabelle löschen?")) endAll(); };
      v.querySelectorAll("[data-op]").forEach(b => { b.onchange = () => { const P = withSport(chosen(v)); if (!P.length) { b.checked = true; return toast("Mindestens ein Bereich muss bleiben"); } setParts(P); }; }); bindAsk(v); bindMore(v); watch();
    } else if (ask) {
      v.innerHTML = `<h2>Zahl vergleichen</h2><p>Öffne die App auf einem Gerät, das schon abgleicht. Dort erscheint auf „Heute“ und unter „Meine Geräte“ eine Anfrage. Steht dort dieselbe Zahl, tippe auf „Freigeben“.</p><p class="big">${esc(ask.code)}</p><p class="mute" role="status">Warte auf die Freigabe …</p><div class="row"><button class="btn" id="on4">Abbrechen</button></div>`; $("on4").onclick = cancel;
    } else if (m && !m.end) {
      v.innerHTML = `<p>Auf einem anderen Gerät von ${esc(pname(S.me))} ist der Abgleich schon eingeschaltet. Nimm dieses Gerät dazu, dann siehst du hier dieselben Angaben, und was hier schon eingetragen ist, kommt dazu.</p><p>Halte ein Gerät bereit, das schon abgleicht. Abtippen oder eine Kamera brauchst du nicht.</p><div class="row"><button class="btn main" id="on5">Dieses Gerät dazunehmen</button></div>${info}<details><summary>Kein Gerät mehr mit Zugang?</summary><p>Dann beginne hier neu. Die verschlüsselten Angaben in der Google-Tabelle werden ersetzt. Was auf deinen Geräten liegt, bleibt dort.</p><div class="row"><button class="btn bad" id="on6">Hier neu beginnen</button></div></details>`;
      $("on5").onclick = e => { e.target.disabled = true; request(); }; $("on6").onclick = () => { if (confirm("Wirklich neu beginnen? Deine anderen Geräte musst du danach wieder dazunehmen.")) start(OWNM.PARTS.map(p => p[0]).filter(p => !OWNM.OFF.includes(p))); };
    } else {
      v.innerHTML = `<p>Schlaf, Schritte, Sport und deine anderen privaten Angaben liegen bisher nur auf dem Gerät, auf dem sie eingetragen wurden. Hier schaltest du ein, dass alle deine Geräte dasselbe zeigen.</p><p>Fang mit dem Gerät an, auf dem das meiste liegt. Die anderen nimmst du danach dazu.</p><h2>Was soll abgeglichen werden?</h2>${boxes(OWNM.PARTS.map(p => p[0]).filter(p => !OWNM.OFF.includes(p)))}<div class="row"><button class="btn main" id="on7">Einschalten</button></div>${info}<p class="mute">Schalte es nur auf Geräten ein, die du allein benutzt oder auf denen jeder deine Angaben sehen darf.</p>`;
      $("on7").onclick = e => { const P = withSport(chosen(v)); if (!P.length) return toast("Wähl mindestens einen Bereich aus"); e.target.disabled = true; start(P); };
    }
  } };
  return { take, run, soon, touch, on: () => !!os(), has: p => own() && (os().parts.includes(p) || !os().kn && !OWNM.OFF.includes(p)), cardHtml: () => DEMO ? "" : askHtml() + moreHtml(), bindCard: v => { bindAsk(v); bindMore(v); }, quit: () => { if (os()) stop("Der Abgleich deiner Geräte ist hier ausgeschaltet, weil dieses Gerät jetzt eine andere Person benutzt."); } };
})();
