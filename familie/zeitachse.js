"use strict";
/* Zeitachse: besuchte Orte aus dem Export von Google Maps. ZA liest und rechnet nur.
   Google hat keine Schnittstelle für die Zeitachse, der Weg führt deshalb über die exportierte Datei.
   Alles liegt in der Datenbank dieses Geräts (familie-orte) und geht weder in die Google-Tabelle noch in „Meine Geräte“ oder die Sicherung. */
const ZA = (() => {
  const L = typeof require === "function" && typeof module === "object" ? require("./logic.js") : FL, DAY = 864e5;
  /** Fortbewegung bei Google → eigene Kennung */
  const MOVE = [["auto", "Auto", /VEHICLE|DRIV|TAXI|^CAR$/], ["bahn", "Bus und Bahn", /BUS|TRAIN|SUBWAY|TRAM|TRANSIT|RAIL|FUNICULAR|GONDOLA/], ["rad", "Fahrrad", /CYCLING|BICYCL|BIKING/], ["motor", "Motorrad", /MOTORCYCL/], ["fuss", "Zu Fuß", /WALK|RUN|FOOT|HIK/], ["flug", "Flugzeug", /FLY/], ["schiff", "Schiff", /FERRY|BOAT|SAIL|KAYAK|ROW/], ["weg", "Unterwegs", /./]];
  const moveOf = t => { t = String(t || "").toUpperCase(); return (/MOTORCYCL/.test(t) ? MOVE[3] : MOVE.find(m => m[2].test(t)) || MOVE[7])[0]; }, moveName = k => (MOVE.find(m => m[0] === k) || MOVE[7])[1];
  const ms = t => { const x = /^\d{12,}$/.test(t) ? +t : Date.parse(t); return x > 0 ? x : null; }, ok = (a, b) => a && b && b > a && b - a < 400 * DAY;
  /** Koordinaten in allen Schreibweisen: "51.1°, 7.2°", "geo:51.1,7.2", { latLng }, { latitudeE7, longitudeE7 } */
  function pos(v) {
    if (v && typeof v === "object") { if (v.latitudeE7 != null) return check(v.latitudeE7 / 1e7, v.longitudeE7 / 1e7); v = v.latLng; }
    const m = /^(?:geo:)?\s*(-?\d+(?:\.\d+)?)°?\s*,\s*(-?\d+(?:\.\d+)?)°?/.exec(String(v == null ? "" : v)); return m ? check(+m[1], +m[2]) : null;
  }
  const check = (a, b) => Math.abs(a) <= 90 && Math.abs(b) <= 180 && (a || b) ? [Math.round(a * 1e5) / 1e5, Math.round(b * 1e5) / 1e5] : null;
  const kindOf = s => /HOME/i.test(s || "") ? "h" : /WORK/i.test(s || "") ? "w" : "";
  /** Ein Abschnitt der Datei → Besuch { a, b, y, x, p?, t?, n? } oder Weg { a, b, m, km? }, sonst null.
      Besuche in Besuchen (hierarchyLevel ab 1, etwa ein Laden im Einkaufszentrum) bleiben weg, sonst zählte die Zeit doppelt. */
  function item(o) {
    if (!o || typeof o !== "object") return null; const V = o.visit, A = o.activity, P = o.placeVisit, S = o.activitySegment;
    if (V || A) {
      const a = ms(o.startTime), b = ms(o.endTime); if (!ok(a, b)) return null;
      if (V) { if (+V.hierarchyLevel > 0) return null; const c = V.topCandidate || {}, q = pos(c.placeLocation); return q ? visit(a, b, q, c.placeId || c.placeID, c.semanticType) : null; }
      return move(a, b, (A.topCandidate || {}).type, A.distanceMeters);
    }
    if (P || S) {
      const d = (P || S).duration || {}, a = ms(d.startTimestamp || d.startTimestampMs), b = ms(d.endTimestamp || d.endTimestampMs); if (!ok(a, b)) return null; if (S) return move(a, b, S.activityType, S.distance);
      const l = P.location || {}, q = pos(l); return q ? visit(a, b, q, l.placeId, l.semanticType, l.name || String(l.address || "").split("\n")[0]) : null;
    } return null;
  }
  const visit = (a, b, q, p, t, n) => { const v = { a, b, y: q[0], x: q[1] }, k = kindOf(t); if (p) v.p = String(p); if (k) v.t = k; if (n) v.n = String(n).slice(0, 120); return v; };
  const move = (a, b, t, d) => { const m = { a, b, m: moveOf(t) }; if (+d > 0) m.km = Math.round(+d); return m; };
  /** Liest die Datei stückweise, weil sie über 100 MB groß sein kann. Ausgewertet werden nur die Listen mit Besuchen und Wegen, Rohdaten wie WLAN-Listen überspringt es.
      Ganz außen steht entweder eine Liste (iPhone) oder ein Objekt mit der Liste darin (Android, älterer Google-Export). */
  function reader(on) {
    const WANT = /^(semanticSegments|timelineObjects)$/; let buf = "", i = 0, depth = 0, root = "", str = false, back = false, ks = -1, key = "", at = 0, take = false, start = -1, seen = false, bad = 0;
    return {
      push(t) {
        buf += t;
        for (; i < buf.length; i++) {
          const c = buf.charCodeAt(i);
          if (str) { if (back) back = false; else if (c === 92) back = true; else if (c === 34) { str = false; if (ks >= 0) { key = buf.slice(ks, i); ks = -1; } } continue; }
          if (c === 34) { str = true; if (depth === 1 && root === "{") ks = i + 1; }
          else if (c === 123 || c === 91) {
            depth++; if (depth === 1) { root = buf[i]; if (root === "[") { take = seen = true; at = 1; } } else if (depth === 2 && root === "{" && c === 91) { take = WANT.test(key); if (take) { seen = true; at = 2; } }
            if (take && c === 123 && depth === at + 1) start = i;
          } else if (c === 125 || c === 93) { depth--; if (start >= 0 && depth === at) { try { const x = item(JSON.parse(buf.slice(start, i + 1))); if (x) on(x); } catch (e) { bad++; } start = -1; } if (take && depth < at) take = false; }
        }
        const from = Math.min(start >= 0 ? start : i, ks >= 0 ? ks : i); buf = buf.slice(from); i -= from; if (start >= 0) start -= from; if (ks >= 0) ks -= from;
      },
      /** seen: enthält eine passende Liste. whole: bis zum Ende vollständig */
      end: () => ({ seen, whole: !!root && depth === 0 && !str, bad })
    };
  }
  const read = t => { const out = [], r = reader(x => out.push(x)); r.push(t); return Object.assign(r.end(), { items: out }); };
  const id = x => x.a + (x.m ? "m" : "v"), day = t => L.keyOf(new Date(t));
  const tidy = A => { const S = {}; return A.filter(x => { const k = id(x); if (S[k]) return false; return S[k] = true; }).sort((x, y) => x.a - y.a || x.b - y.b); };
  /** Neue Datei in den Bestand: Für jeden Tag, den sie enthält, gilt sie. Andere Tage bleiben, auch wenn Google sie inzwischen gelöscht hat.
      Am ersten Tag der Datei bleibt, was vor ihrem ersten Eintrag liegt, denn dort kann sie mitten am Tag beginnen. gone: von Hand gelöscht, kommt nicht wieder. */
  function merge(old, neu, gone) {
    const N = tidy(neu).filter(x => !(gone || {})[id(x)]); if (!neu.length) return { list: old, add: 0 }; const D = new Set(neu.map(x => day(x.a))), first = neu.reduce((m, x) => Math.min(m, x.a), Infinity), had = new Set(old.map(x => id(x) + x.b));
    return { list: tidy(N.concat(old.filter(x => !D.has(day(x.a)) || x.b <= first))), add: N.filter(x => !had.has(id(x) + x.b)).length };
  }
  /** Was in einen Tag fällt, auch Besuche über Mitternacht. from und to sind auf den Tag gekürzt. */
  function ofDay(list, d) { const s = new Date(d + "T00:00").getTime(), e = new Date(L.addDays(d, 1) + "T00:00").getTime(); return list.filter(x => x.a < e && x.b > s).map(x => ({ x, from: Math.max(x.a, s), to: Math.min(x.b, e) })); }
  /** Kennung eines Orts: die von Google, sonst die Koordinaten auf rund 100 Meter */
  const key = v => v.p || v.y.toFixed(3) + "," + v.x.toFixed(3);
  /** Name eines Besuchs: selbst vergeben, eigener Arbeitsort oder Zuhause in der Nähe, Name aus der Datei, sonst Zuhause oder Arbeit laut Google. Leer, wenn nichts davon passt. */
  function name(v, names, P) {
    const own = (names || {})[key(v)]; if (own) return own; let best = null; (P || []).forEach(p => { if (p.lat == null) return; const m = L.dist({ lat: v.y, lon: v.x }, p); if (m <= Math.max(100, p.r || 200) && (!best || m < best.m)) best = { m, n: p.n }; });
    return best ? best.n : v.n || (v.t === "h" ? "Zuhause" : v.t === "w" ? "Arbeit" : "");
  }
  /** Orte nach Häufigkeit: [{ n, v: letzter Besuch, c: Besuche, last, ms }]. Orte mit gleichem Namen zählen zusammen. */
  function spots(list, names, P) {
    const O = {}, N = {}; list.forEach(v => { if (v.m) return; const k = key(v), n = N[k] === undefined ? N[k] = name(v, names, P) : N[k], g = n ? "n" + L.fold(n) : "k" + k, o = O[g] = O[g] || { g, n, c: 0, ms: 0, last: 0 }; o.c++; o.ms += v.b - v.a; if (v.b > o.last) { o.last = v.b; o.v = v; } }); return Object.values(O).sort((a, b) => b.c - a.c || b.last - a.last);
  }
  const api = { moveName, moveOf, pos, item, reader, read, merge, ofDay, key, name, spots, id, day }; if (typeof module === "object" && module.exports) module.exports = api; return api;
})();

if (typeof document !== "undefined") window.ZEIT = (() => {
  const DB = "familie-orte", nf = (x, d) => x.toLocaleString("de-DE", { maximumFractionDigits: d }), km = m => m < 1000 ? m + " m" : nf(m / 1e3, m < 1e5 ? 1 : 0) + " km", full = d => L.dm(d) + d.slice(0, 4), one = (n, a, b) => n === 1 ? a : nf(n, 0) + " " + b, dur = t => { const m = Math.round(t / 6e4); return m < 60 ? m + " Min." : L.hm(m); };
  /** D: { list, names: { Ort: Name }, gone: { Eintrag: 1 }, meta: { at, n } } */
  let D = null, loading = null, err = "", view = "", find = ""; const none = () => ({ list: [], names: {}, gone: {}, meta: {} });
  const db = () => new Promise((yes, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore("o"); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
  async function tx(mode, f) { const d = await db(); try { return await new Promise((yes, no) => { const t = d.transaction("o", mode); let r; t.oncomplete = () => yes(r); t.onerror = t.onabort = () => no(t.error); f(t.objectStore("o"), x => { r = x; }); }); } finally { d.close(); } }
  const load = () => loading = loading || tx("readonly", (s, done) => { const o = none(); s.openCursor().onsuccess = e => { const c = e.target.result; if (c) { o[c.key] = c.value; c.continue(); } else done(o); }; }).then(o => { D = o; err = ""; }, () => { err = "Die gespeicherten Orte ließen sich nicht lesen."; loading = null; });
  /** Erst speichern, dann anzeigen: Schlägt das Speichern fehl, bleibt alles beim Alten */
  async function keep(ch) { if (DEMO) { Object.assign(data(), ch); return true; } try { await tx("readwrite", s => { Object.keys(ch).forEach(k => s.put(ch[k], k)); }); Object.assign(D, ch); return true; } catch (e) { toast("Der Speicher dieses Geräts reicht nicht. Es wurde nichts geändert.", 6000); return false; } }
  let demo = null; const data = () => DEMO ? demo = demo || sample() : D;
  function sample() {
    const t = today(), list = [], at = (d, h) => new Date(d + "T" + h).getTime(); for (let i = 13; i >= 0; i--) { const d = L.addDays(t, -i), work = L.wday(d) < 5, z = work ? { y: 0.012, x: 0.02, t: "w", p: "w" } : { y: 0.03, x: -.01, p: "s", n: "Stadtpark" }, b = work ? "14:10" : "12:30";
      list.push({ a: at(d, "00:00"), b: at(d, "07:25"), y: .001, x: .001, t: "h", p: "h" }, { a: at(d, "07:25"), b: at(d, "07:45"), m: work ? "auto" : "rad", km: 8200 }, Object.assign({ a: at(d, "07:45"), b: at(d, b) }, z), { a: at(d, b), b: at(d, work ? "14:32" : "12:55"), m: work ? "auto" : "rad", km: 8400 }); if (i % 3 === 0) list.push({ a: at(d, "15:10"), b: at(d, "15:45"), y: .02, x: .03, p: "u" + i % 2 }); list.push({ a: at(d, "16:05"), b: at(L.addDays(d, 1), "00:00"), y: .001, x: .001, t: "h", p: "h" }); }
    return Object.assign(none(), { list, meta: { at: Date.now() } });
  }
  const P = () => DEMO ? [] : places(), label = v => ZA.name(v, data().names, P());

  // ---------------------------------------------------------------- Einlesen
  const STEPS = `<ol class="steps"><li>Öffne am Handy die Einstellungen, dann „Standort“, „Standortdienste“ und „Zeitachse“. Bei Xiaomi können die Namen etwas abweichen.</li><li>Tippe auf „Zeitachsendaten exportieren“ und speichere die Datei.</li><li>Wähle sie hier aus.</li></ol>`;
  function importSheet() {
    if (DEMO) return toast("Mit Beispieldaten geht das nicht");
    sheet(`<h2>Google-Zeitachse einlesen</h2>${STEPS}<p>Auch ein älterer Export von takeout.google.com geht, als ZIP-Datei oder einzeln.</p>${NATIVE ? "" : '<p class="late"><b>Du bist gerade im Browser.</b> Die Orte bleiben auf dem Gerät, auf dem du sie einliest. Möchtest du sie auf dem Handy sehen, lies die Datei dort ein.</p>'}<div class="row"><label class="btn main">Datei auswählen<input type="file" id="zf" multiple accept=".json,.zip,application/json,application/zip,application/x-zip-compressed,application/octet-stream"></label></div><p id="zs" role="status"></p><p id="zx" class="late" role="alert"></p><div class="row"><button class="btn" data-x>Schließen</button></div>`, () => {
      $("zf").onchange = async e => {
        const F = [...e.target.files], mine = $("zs"), live = () => $("zs") === mine; if (!F.length) return; $("zx").textContent = ""; e.target.disabled = true;
        try { await load(); if (!D) throw new Error(err); const R = await readAll(F, t => { if (live()) mine.textContent = t; }); if (live()) preview(R); } catch (x) { if (live()) { mine.textContent = ""; $("zx").textContent = x.message || "Die Datei ließ sich nicht lesen."; $("zf").value = ""; $("zf").disabled = false; } }
      };
    });
  }
  async function readAll(F, say) {
    const items = [], total = F.reduce((s, f) => s + f.size, 0) || 1; let done = 0, seen = false, cut = false; const on = x => { items.push(x); }, close = r => { const z = r.end(); if (z.seen) { seen = true; if (!z.whole || z.bad) cut = true; } }, tell = () => say("Wird gelesen … " + Math.min(99, Math.floor(done / total * 100)) + " %");
    for (const f of F) {
      const head = new Uint8Array(await f.slice(0, 2).arrayBuffer());
      if (head[0] === 0x50 && head[1] === 0x4b) { const Z = await ZIPR.list(f); if (!Z) throw new Error("Das ZIP-Archiv ist beschädigt."); for (const z of Z.filter(z => /\.json$/i.test(z.n) && !/(^|\/)Records\.json$/i.test(z.n) && /(timeline|zeitachse|location|standort)/i.test(z.n))) { const r = ZA.reader(on); r.push(await ZIPR.text(f, z)); close(r); done += z.size; tell(); } continue; }
      const r = ZA.reader(on), dec = new TextDecoder(), N = 4 << 20; for (let i = 0; i < f.size; i += N) { const B = await f.slice(i, i + N).arrayBuffer(); r.push(dec.decode(B, { stream: true })); done += B.byteLength; tell(); await new Promise(z => setTimeout(z)); } r.push(dec.decode()); close(r);
    }
    if (!seen) throw new Error("Das ist kein Export der Google-Zeitachse. Erwartet wird die Datei aus „Zeitachsendaten exportieren“."); if (!items.length) throw new Error("In der Datei stehen keine besuchten Orte."); return { items, cut };
  }
  function preview(R) {
    const M = ZA.merge(D.list, R.items, D.gone), S = R.items.map(x => x.a).sort((a, b) => a - b), v = R.items.filter(x => !x.m).length;
    sheet(`<h2>${M.add ? "Das würde eingetragen" : "Nichts Neues gefunden"}</h2><p>Die Datei reicht vom ${full(ZA.day(S[0]))} bis ${full(ZA.day(S[S.length - 1]))} und enthält ${one(v, "einen Besuch", "Besuche")} und ${one(R.items.length - v, "einen Weg", "Wege")}. ${M.add ? one(M.add, "Ein Eintrag ist", "Einträge sind") + " neu." : "Alles davon ist schon da."}</p>${R.cut ? '<p class="late">Die Datei ist unvollständig oder an einer Stelle beschädigt. Was lesbar war, steht oben. Exportiere sie am besten noch einmal.</p>' : ""}${D.list.length && M.add ? '<p class="mute">Für Tage, die in der Datei stehen, gilt die neue Datei. Alle anderen Tage und deine Ortsnamen bleiben.</p>' : ""}<p class="mute">Die Orte bleiben auf diesem Gerät. Bewahre die Datei trotzdem auf, sie ist deine Sicherung.</p><div class="row"><button class="btn" data-x>${M.add ? "Abbrechen" : "Schließen"}</button>${M.add ? '<button class="btn main" id="zo">Eintragen</button>' : ""}</div>`, () => {
      if ($("zo")) $("zo").onclick = async () => { $("zo").disabled = true; if (!await keep({ list: M.list, meta: { at: Date.now() } })) return $("zo") && ($("zo").disabled = false); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { }); view = ZA.day(S[S.length - 1]); closeSheet(); render(); toast(one(M.add, "Ein Eintrag", "Einträge") + " übernommen", 4000); };
    });
  }

  // ---------------------------------------------------------------- Seite
  const title = v => esc(label(v) || "Ort ohne Namen"), span = o => time(o.from) + " bis " + (ZA.day(o.to) !== ZA.day(o.from) ? "24:00" : time(o.to));
  const row = o => { const x = o.x, i = esc(ZA.id(x)); return x.m ? `<li><span class="body mute">${esc(ZA.moveName(x.m))}<small>${span(o)}${x.km ? ", " + km(x.km) : ""}</small></span><span class="mute">${dur(o.to - o.from)}</span></li>` : `<li><button class="body" data-zv="${i}">${title(x)}<small>${span(o)}${label(x) ? "" : ". Tippen, um ihn zu benennen"}</small></button><b class="amt">${dur(o.to - o.from)}</b></li>`; };
  PAGES.zeitachse = { t: "Zeitachse", s: () => { const d = data(); return d && d.list.length ? "Besuchte Orte bis " + full(ZA.day(d.list[d.list.length - 1].a)) : "Besuchte Orte aus Google Maps ansehen"; }, r: v => {
    const d = data(); if (!d) { v.innerHTML = err ? `<p class="late">${esc(err)}</p>` : '<p role="status">Wird geladen …</p>'; if (!err) load().then(() => { if (V.sub === "zeitachse") render(); }); return; }
    const priv = '<p class="mute">Die Orte liegen nur auf diesem Gerät. Andere in der Familie sehen sie nicht, und sie gehen nicht in die Google-Tabelle, nicht an Claude und nicht in die Sicherung. Wer dein entsperrtes Handy in der Hand hat, kann sie hier ansehen.</p>';
    if (!d.list.length) { v.innerHTML = `<p>Hier siehst du für jeden Tag, wo du warst. Die App liest dafür den Export deiner Google-Zeitachse. Selbst abholen kann sie ihn nicht, das erlaubt Google nicht.</p>${STEPS}<button class="btn main wide" id="zi">Datei einlesen</button>${priv}`; $("zi").onclick = importSheet; return; }
    const lo = ZA.day(d.list[0].a), hi = ZA.day(d.list.reduce((m, x) => Math.max(m, x.b - 1), 0)); if (!view || view < lo || view > hi) view = view && view < lo ? lo : hi; const X = ZA.ofDay(d.list, view), W = X.filter(o => o.x.m && o.x.km), old = L.diff(hi, today());
    v.innerHTML = `<div class="mnav"><button id="zl" aria-label="Vorheriger Tag"${view <= lo ? " disabled" : ""}>‹</button><b>${esc(L.wdm(view))}<small>${view.slice(0, 4)}</small></b><button id="zr" aria-label="Nächster Tag"${view >= hi ? " disabled" : ""}>›</button></div>
      ${X.length ? `<ul class="list">${X.map(row).join("")}</ul>${W.length ? `<p class="mute">Unterwegs: ${km(W.reduce((s, o) => s + o.x.km, 0))}</p>` : ""}` : '<p class="empty">Für diesen Tag hat Google nichts aufgezeichnet.</p>'}
      <label class="f">Zu einem Tag springen<input type="date" id="zd" min="${lo}" max="${hi}" value="${view}"></label>
      <h2>Orte</h2><label class="f">Ort suchen<input type="search" id="zq" autocomplete="off" value="${esc(find)}" placeholder="z. B. Zahnarzt"></label><div id="zp"></div>
      <h2>Neue Tage nachladen</h2><p>${old > 0 ? "Die Orte reichen bis " + full(hi) + ". " : ""}Für neuere Tage exportierst du die Zeitachse am Handy noch einmal und liest die Datei hier ein.</p><div class="row"><button class="btn" id="zi">Datei einlesen</button><button class="btn bad" id="zw">Alles löschen</button></div>${priv}`;
    const to = k => { view = k; render(); }; $("zl").onclick = () => to(L.addDays(view, -1)); $("zr").onclick = () => to(L.addDays(view, 1)); $("zd").onchange = e => { if (L.isDay(e.target.value)) { delete e.target.dataset.typed; to(e.target.value < lo ? lo : e.target.value > hi ? hi : e.target.value); } }; $("zi").onclick = importSheet; $("zw").onclick = wipe;
    v.querySelectorAll("[data-zv]").forEach(b => { b.onclick = () => show(d.list.find(x => ZA.id(x) === b.dataset.zv)); });
    const A = ZA.spots(d.list, d.names, P()), draw = () => { const q = L.fold(find.trim()), M = (q ? A.filter(o => o.n && L.fold(o.n).includes(q)) : A).slice(0, 12); $("zp").innerHTML = M.length ? `<ul class="list">${M.map(o => `<li><button class="body" data-zg="${esc(o.g)}">${esc(o.n || "Ort ohne Namen")}<small>${one(o.c, "ein Besuch", "Besuche")}, zuletzt ${full(ZA.day(o.v.a))}</small></button></li>`).join("")}</ul>` : '<p class="empty">Keinen Ort mit diesem Namen gefunden. Google liefert die Namen nicht mit, gesucht wird in den Namen, die du vergeben hast.</p>'; $("zp").querySelectorAll("[data-zg]").forEach(b => { b.onclick = () => spot(A.find(o => o.g === b.dataset.zg)); }); };
    $("zq").oninput = e => { find = e.target.value; draw(); }; draw();
  } };
  /** Ein Besuch: benennen, auf der Karte ansehen, löschen */
  function show(x) {
    if (!x) return; const n = data().names[ZA.key(x)] || "", auto = ZA.name(x, {}, P());
    form(label(x) || "Welcher Ort ist das?", `<p>${esc(L.wdm(ZA.day(x.a)))}${ZA.day(x.a).slice(0, 4)}, ${time(x.a)} bis ${ZA.day(x.b) === ZA.day(x.a) ? "" : esc(L.wdm(ZA.day(x.b))) + ", "}${time(x.b)}</p><label class="f">Name<input type="text" name="n" maxlength="120" autocomplete="off" value="${esc(n)}" placeholder="${esc(auto || "z. B. Zahnarzt, Oma, Baumarkt")}"><small>Gilt für alle Besuche an diesem Ort.</small></label><div class="row"><button type="button" class="btn" id="zm">In Google Maps ansehen</button></div>`,
      f => { const N = Object.assign({}, data().names), t = f.n.trim(); if (t) N[ZA.key(x)] = t; else delete N[ZA.key(x)]; keep({ names: N }).then(render); },
      async () => { if (!confirm("Diesen Besuch löschen? In Google Maps bleibt er stehen.")) return; await keep({ list: data().list.filter(y => y !== x), gone: Object.assign({}, data().gone, { [ZA.id(x)]: 1 }) }); render(); });
    $("zm").onclick = () => openUrl("https://www.google.com/maps/search/?api=1&query=" + x.y + "," + x.x + (x.p && !DEMO ? "&query_place_id=" + encodeURIComponent(x.p) : ""));
  }
  /** Alle Besuche an einem Ort, die neuesten zuerst */
  function spot(o) {
    if (!o) return; const N = {}, L1 = data().list.filter(v => { if (v.m) return false; const k = ZA.key(v), n = N[k] === undefined ? N[k] = label(v) : N[k]; return (n ? "n" + L.fold(n) : "k" + k) === o.g; }).reverse();
    sheet(`<h2>${esc(o.n || "Ort ohne Namen")}</h2><p>${one(o.c, "Ein Besuch", "Besuche")}, zusammen ${dur(o.ms)}</p><ul class="list">${L1.slice(0, 50).map(v => `<li><button class="body" data-zt="${ZA.day(v.a)}">${esc(L.wdm(ZA.day(v.a)))}${ZA.day(v.a).slice(0, 4)}<small>ab ${time(v.a)}, ${dur(v.b - v.a)}</small></button></li>`).join("")}</ul>${L1.length > 50 ? '<p class="mute">Gezeigt werden die letzten 50.</p>' : ""}<div class="row"><button class="btn" id="zn">${o.n ? "Umbenennen" : "Benennen"}</button><button class="btn main" data-x>Schließen</button></div>`, s => { s.querySelectorAll("[data-zt]").forEach(b => { b.onclick = () => { view = b.dataset.zt; closeSheet(); render(); scrollTo(0, 0); }; }); $("zn").onclick = () => show(o.v); });
  }
  async function wipe() { if (!confirm("Alle Orte und Ortsnamen von diesem Gerät löschen? Deine Zeitachse in Google Maps bleibt.")) return; if (await keep(none())) { view = find = ""; render(); toast("Gelöscht"); } }
  return { load };
})();
