"use strict";
/* Daten aus Google Fit übernehmen, exportiert mit Google Takeout (ZIP oder einzelne Dateien). FIMP liest nur. Alles bleibt auf diesem Gerät.
   Genutzt werden die Tagesübersicht (CSV: Schritte, Gewicht), die Sitzungen (JSON) und Aktivitäten (TCX), dazu Gewicht und Größe aus den Rohdaten. Die GPS-Punkte und die übrigen Rohdaten bleiben ungelesen. */
const FIMP = (() => {
  const SPX = typeof require === "function" && typeof module === "object" ? require("./sport.js") : SP, L = typeof require === "function" && typeof module === "object" ? require("./logic.js") : FL;
  /** Bezeichnungen von Google Fit → eigene Sportart; null: kein Sport */
  const MAP = [[/^(still|unknown|tilting|in_vehicle|.*sleep.*|meditation|guided_breathing|breathing)/, null], [/(biking|cycling)\.?_?(stationary|spinning)|spinning/, "heimrad"], [/e.?bik/, "ebike"], [/bik|cycl/, "rad"], [/hik/, "wander"], [/run|jog/, "lauf"], [/walk|on_foot/, "geh"], [/swim/, "schwimm"], [/strength|weight|kettlebell/, "kraft"], [/circuit|interval|crossfit|calisthenics|aerobics|boot|hiit|p90x|exercise_class/, "zirkel"], [/elliptical/, "cross"], [/row/, "rudern"], [/yoga|pilates|stretch/, "yoga"], [/football|soccer|basketball|volleyball|handball|rugby/, "ball"], [/tennis|badminton|squash/, "tennis"], [/danc|zumba/, "tanz"], [/climb(?!.*stair)/, "kletter"], [/skat/, "skate"], [/ski|snowboard/, "ski"]];
  const kindOf = s => { s = String(s || "").toLowerCase().replace(/[ -]/g, "_"); if (!s) return "sonst"; if (/stair/.test(s)) return "sonst"; const m = MAP.find(x => x[0].test(s)); return m ? m[1] : "sonst"; };
  const COL = { d: /^(date|datum|tag)$/, t: /^(start time|startzeit|beginn)/, st: /^(step count|steps|schritte|schrittzahl|schrittanzahl|anzahl (der )?schritte)/, kg: /^(average weight|durchschnittliches gewicht|durchschnittsgewicht|gewicht \(durchschnitt|gewicht.*durchschnitt)/ };
  const nr = s => { s = String(s == null ? "" : s).trim(); if (/^-?\d+,\d+$/.test(s)) s = s.replace(",", "."); return s && !isNaN(+s) ? +s : null; };
  /** Tagesübersicht: eine Zeile je Tag, oder Viertelstunden eines Tages, dessen Datum im Dateinamen steht → { day: { days: { tag: { st, kg } }, quarter } }, sonst null */
  function daily(text, name) {
    const R = String(text).replace(/^\ufeff/, "").split(/\r?\n/).filter(l => l.trim()), H0 = R[0] || "", sep = H0.split(";").length > H0.split(",").length ? ";" : ",", cut = l => { const o = []; let c = "", q = false; for (const x of l) { if (x === '"') q = !q; else if (x === sep && !q) { o.push(c); c = ""; } else c += x; } o.push(c); return o; };
    const H = cut(H0).map(x => x.trim().toLowerCase()), at = k => H.findIndex(h => COL[k].test(h)), d = at("d"), st = at("st"), kg = at("kg"), nm = /(\d{4}-\d\d-\d\d)\.csv$/i.exec(name || ""), quarter = d < 0; if (st < 0 && kg < 0 || quarter && !nm) return null;
    const days = {}, w = {}; R.slice(1).forEach(l => { const c = cut(l); let k = quarter ? nm[1] : (c[d] || "").trim(); const g = /^(\d\d?)\.(\d\d?)\.(\d{4})$/.exec(k); if (g) k = g[3] + "-" + g[2].padStart(2, "0") + "-" + g[1].padStart(2, "0"); if (!L.isDay(k)) return; const o = days[k] = days[k] || {}, s = st < 0 ? null : nr(c[st]), z = kg < 0 ? null : nr(c[kg]); if (s > 0) o.st = Math.round((o.st || 0) + s); if (z > 20 && z < 400) (w[k] = w[k] || []).push(z); });
    Object.keys(w).forEach(k => { days[k].kg = Math.round(w[k].reduce((a, b) => a + b, 0) / w[k].length * 10) / 10; }); return { days, quarter };
  }
  const ms = s => { const t = typeof s === "number" ? s : Date.parse(s); return t > 0 ? t : null; };
  /** Eine Sitzung (oder mehrere) → [{ a, b, k, km, kc, mv }], Schlaf und Stillstand als { skip } */
  function session(text) {
    let o; try { o = JSON.parse(text); } catch (e) { return []; } return (Array.isArray(o) ? o : [o]).filter(x => x && typeof x === "object" && (x.fitnessActivity || x.startTime && x.endTime && x.aggregate)).map(x => {
      const k = kindOf(x.fitnessActivity), a = ms(x.startTime), b = ms(x.endTime); if (!k) return { skip: /sleep/.test(x.fitnessActivity) ? "sleep" : "still" }; if (!a || !b || b <= a || b - a > 2 * 864e5) return { skip: "bad" };
      const ag = n => { const e = (x.aggregate || []).find(z => String(z.metricName || "").includes(n)); const v = e && (e.floatValue != null ? e.floatValue : e.intValue); return v > 0 ? +v : null; }, du = parseFloat(x.duration), r = { a, b, k }, km = ag("distance.delta"), kc = ag("calories.expended"); if (km) r.km = Math.round(km); if (kc) r.kc = Math.round(kc); if (du > 0 && du * 1e3 <= b - a + 1e3) r.mv = Math.round(du); return r;
    });
  }
  /** Eine Aktivität im TCX-Format; Höhenmeter mit derselben Glättung wie bei der eigenen Aufzeichnung */
  function tcx(text) {
    const out = []; for (const m of String(text).matchAll(/<Activity\b([^>]*)>([\s\S]*?)<\/Activity>/g)) {
      const sp = (/Sport="([^"]*)"/.exec(m[1]) || [])[1] || "", X = m[2], laps = X.split(/<Lap\b/).slice(1), T = [...X.matchAll(/<Time>([^<]+)<\/Time>/g)].map(x => ms(x[1])).filter(Boolean), a = ms((/<Id>([^<]+)<\/Id>/.exec(X) || [])[1]) || ms((/StartTime="([^"]+)"/.exec(X) || [])[1]) || T[0], sum = t => laps.reduce((s, l) => { const h = l.split(/<Track\b/)[0] + (l.split("</Track>").pop() || ""), v = new RegExp("<" + t + ">([\\d.]+)<").exec(h); return s + (v ? +v[1] : 0); }, 0);
      const sec = sum("TotalTimeSeconds"), b = Math.max(T.length ? Math.max(T[T.length - 1], T[0]) : 0, a + sec * 1e3); if (!a || !(b > a) || b - a > 2 * 864e5) continue; const k = /^other$/i.test(sp) ? "sonst" : kindOf(sp); if (!k) continue; const r = { a, b, k }, km = sum("DistanceMeters"), kc = sum("Calories"); if (km > 0) r.km = Math.round(km); if (kc > 0) r.kc = Math.round(kc); if (sec > 0) r.mv = Math.round(Math.min(sec, (b - a) / 1e3));
      const C = SPX.climb(30, 12); let n = 0; for (const p of X.matchAll(/<Trackpoint>([\s\S]*?)<\/Trackpoint>/g)) { const t = ms((/<Time>([^<]+)/.exec(p[1]) || [])[1]), h = nr((/<AltitudeMeters>([^<]+)/.exec(p[1]) || [])[1]); if (t && h != null) { C.add(t, h); n++; } } if (n > 20) { r.up = Math.round(C.up); r.dn = Math.round(C.dn); } out.push(r);
    } return out;
  }
  /** Eine TCX-Datei von Google Fit ist eine Aktivität, auch wenn darin viele Bewegungsabschnitte stehen. Zeitraum und Art stehen im Dateinamen, Strecke, Kalorien und Höhenmeter ergeben sich aus der Summe. Andere TCX-Dateien bleiben, wie sie sind. */
  function ride(text, name) {
    const A = tcx(text), m = /^(\d{4}-\d\d-\d\d)T(\d\d)[_:](\d\d)(?:[_:](\d\d(?:\.\d+)?))?([+-]\d\d)[_:]?(\d\d)_PT(?:(\d+)H)?(?:(\d+)M)?(?:([\d.]+)S)?_(.+)\.tcx$/i.exec(String(name || "").split("/").pop()); if (!m) return A;
    const a = Math.round(Date.parse(m[1] + "T" + m[2] + ":" + m[3] + ":00" + m[5] + ":" + m[6]) + (+m[4] || 0) * 1e3), len = (+m[7] || 0) * 3600 + (+m[8] || 0) * 60 + (+m[9] || 0), b = Math.round(a + len * 1e3); if (!(a > 0) || !(len > 0) || len > 2 * 86400) return A;
    let k = kindOf(m[10]); if (!k) return []; if (k === "sonst" && A.length) { const by = {}; A.forEach(x => { by[x.k] = (by[x.k] || 0) + x.b - x.a; }); k = Object.keys(by).sort((x, y) => by[y] - by[x])[0]; }
    const r = { a, b, k }; ["km", "kc", "up", "dn", "mv"].forEach(z => { const X = A.filter(x => x[z] != null); if (X.length) r[z] = X.reduce((s, x) => s + x[z], 0); }); if (r.mv) r.mv = Math.min(r.mv, Math.round(len)); return [r];
  }
  /** Wie SP.fresh, aber auch bei vielen tausend Einträgen schnell: Verglichen wird nur, was sich zeitlich berührt */
  function fresh(N, old) {
    const A = N.map(x => [x, 1]).concat(old.map(x => [x, 0])).sort((x, y) => x[0].a - y[0].a), take = []; let dup = 0, C = [], end = 0;
    const flush = () => { const r = SPX.fresh(C.filter(c => c[1]).map(c => c[0]), C.filter(c => !c[1]).map(c => c[0])); take.push(...r.take); dup += r.dup; C = []; }; A.forEach(c => { if (C.length && c[0].a >= end) { flush(); end = 0; } C.push(c); end = Math.max(end, c[0].b); }); if (C.length) flush(); return { take, dup };
  }
  /** Rohdaten zu Gewicht (kg) oder Größe (m) → [[Zeit, Wert]] */
  function points(text) { let o; try { o = JSON.parse(text); } catch (e) { return []; } return ((o && o["Data Points"]) || []).map(p => { const v = ((p.fitValue || [])[0] || {}).value || {}; return [Math.round(+p.endTimeNanos / 1e6 || +p.startTimeNanos / 1e6), +v.fpVal]; }).filter(p => p[0] > 0 && p[1] > 0); }
  /** Welche Dateien des Archivs werden gebraucht? */
  function want(name) {
    const f = name.split("/").pop(); if (/^(raw|derived)_/i.test(f)) return /com\.google\.(weight|height)/i.test(f) && /\.json$/i.test(f) ? "p" : ""; if (/\.csv$/i.test(f)) return /^\d{4}-\d\d-\d\d\.csv$/i.test(f) ? "q" : "c"; if (/\.tcx$/i.test(f)) return "t"; return /\.json$/i.test(f) ? "s" : "";
  }
  /** Sammelt alle Teile. TCX und Sitzung derselben Aktivität werden zu einer. */
  function collect() {
    const D = {}, Q = {}, S = [], T = [], P = {}, skip = { sleep: 0, still: 0, bad: 0 }; let files = 0, h = null, unread = "";
    return {
      add(kind, name, text) {
        if (kind === "c" || kind === "q") { const r = daily(text, name); if (!r) { if (!unread && kind === "c") unread = text.split(/\r?\n/)[0].slice(0, 120); return; } files++; Object.assign(r.quarter ? Q : D, r.days); }
        if (kind === "s") { const r = session(text); if (r.length) files++; r.forEach(x => x.skip ? skip[x.skip]++ : S.push(x)); } if (kind === "t") { const r = ride(text, name); if (r.length) files++; T.push(...r); }
        if (kind === "p") { const r = points(text); if (r.length) files++; if (/height/i.test(name)) r.forEach(p => { if (p[1] > .8 && p[1] < 2.3 && (!h || p[0] >= h[0])) h = p; }); else r.forEach(p => { if (p[1] > 20 && p[1] < 400) { const k = L.keyOf(new Date(p[0])); if (!P[k] || p[0] >= P[k][0]) P[k] = p; } }); }
      },
      done() {
        const st = {}, w = {}; [Q, D].forEach(X => Object.keys(X).forEach(k => { if (X[k].st) st[k] = X[k].st; if (X[k].kg) w[k] = X[k].kg; })); Object.keys(P).forEach(k => { w[k] = Math.round(P[k][1] * 10) / 10; });
        const by = {}, dy = t => Math.floor(t / 864e5), put = s => { for (let d = dy(s.a); d <= dy(s.b); d++) (by[d] = by[d] || []).push(s); }, seek = t => { for (let d = dy(t.a); d <= dy(t.b); d++) { const s = (by[d] || []).find(x => SPX.same(x, t)); if (s) return s; } }; S.forEach(put);
        T.forEach(t => { const s = seek(t); if (!s) { S.push(t); put(t); } else ["km", "kc", "up", "dn", "mv"].forEach(z => { if (s[z] == null && t[z] != null) s[z] = t[z]; }); }); const s1 = []; let short = 0; S.sort((a, b) => a.a - b.a).forEach(x => { const m = (x.b - x.a) / 6e4; if (m < 5 || x.k === "geh" && m < 10) short++; else s1.push(x); });
        return { files, st, w, h: h ? Math.round(h[1] * 100) : null, s: s1, short, skip, unread };
      }
    };
  }
  const api = { kindOf, daily, session, tcx, ride, fresh, points, want, collect }; if (typeof module === "object" && module.exports) module.exports = api; return api;
})();

/** ZIP-Dateien stückweise lesen, damit auch sehr große Archive auf dem Handy gehen */
const ZIPR = (() => {
  async function list(file) {
    const cut = async (a, b) => new DataView(await file.slice(a, b).arrayBuffer()), n0 = Math.max(0, file.size - 66000), t = await cut(n0, file.size); let e = -1; for (let i = t.byteLength - 22; i >= 0; i--) if (t.getUint32(i, true) === 0x06054b50) { e = i; break; } if (e < 0) return null;
    let size = t.getUint32(e + 12, true), at = t.getUint32(e + 16, true); if (at === 0xffffffff || size === 0xffffffff || t.getUint16(e + 10, true) === 0xffff) { if (e < 20 || t.getUint32(e - 20, true) !== 0x07064b50) return null; const z = Number(t.getBigUint64(e - 12, true)), d = await cut(z, z + 56); size = Number(d.getBigUint64(40, true)); at = Number(d.getBigUint64(48, true)); }
    if (size > 3e8) throw new Error("Das Archiv enthält zu viele Dateien."); const d = await cut(at, at + size), out = [], dec = new TextDecoder(); let i = 0;
    while (i + 46 <= d.byteLength && d.getUint32(i, true) === 0x02014b50) {
      const nl = d.getUint16(i + 28, true), xl = d.getUint16(i + 30, true), cl = d.getUint16(i + 32, true), f = { n: dec.decode(new Uint8Array(d.buffer, i + 46, nl)), m: d.getUint16(i + 10, true), size: d.getUint32(i + 20, true), full: d.getUint32(i + 24, true), at: d.getUint32(i + 42, true) };
      for (let x = i + 46 + nl, end = x + xl; x + 4 <= end;) { const id = d.getUint16(x, true), len = d.getUint16(x + 2, true); if (id === 1) { let y = x + 4; for (const k of ["full", "size", "at"]) if (f[k] === 0xffffffff && y + 8 <= x + 4 + len) { f[k] = Number(d.getBigUint64(y, true)); y += 8; } } x += 4 + len; } out.push(f); i += 46 + nl + xl + cl;
    } return out;
  }
  async function text(file, f) { const h = new DataView(await file.slice(f.at, f.at + 30).arrayBuffer()), s = f.at + 30 + h.getUint16(26, true) + h.getUint16(28, true), b = file.slice(s, s + f.size); return f.m === 0 ? b.text() : new Response(b.stream().pipeThrough(new DecompressionStream("deflate-raw"))).text(); }
  return { list, text };
})();
if (typeof module === "object" && module.exports) module.exports.ZIPR = ZIPR;

if (typeof document !== "undefined") window.FITUI = (() => {
  const G = () => HEALTH.data(), full = k => k.split("-").reverse().join("."), num = n => n.toLocaleString("de-DE"), one = (n, a, b) => n === 1 ? a : num(n) + " " + b; let run = 0;
  const here = () => NATIVE ? "" : window.OWN && OWN.on() ? "<p>Was du hier importierst, erscheint auch auf deinen anderen Geräten.</p>" : '<p class="late"><b>Du bist gerade im Browser.</b> Importierte Daten bleiben erst einmal hier. Unter „Mehr“, „Meine Geräte“ schaltest du ein, dass sie auch auf deinen anderen Geräten erscheinen.</p>';
  function open() {
    const B = (G().fimp || []).slice().reverse();
    sheet(`<h2>Aus Google Fit importieren</h2><ol class="steps"><li>Öffne takeout.google.com, tippe auf „Auswahl aufheben“ und hake nur „Fit“ an.</li><li>Exportiere als ZIP. Google schickt dir einen Link, das kann einige Stunden dauern.</li><li>Wähle die ZIP-Datei hier aus. Du musst sie nicht entpacken. Bei mehreren Teilen wähle alle zusammen.</li></ol>${here()}<div class="row"><label class="btn main">Datei auswählen<input type="file" id="u1" multiple accept=".zip,.csv,.json,.tcx,application/zip,application/x-zip-compressed,text/csv,application/json,application/octet-stream"></label></div><p id="u3" role="status"></p><p id="u2" class="late" role="alert"></p>
      ${B.length ? `<h3>Frühere Importe</h3><ul class="list">${B.map(x => `<li><span class="body">${esc(L.wdm(L.keyOf(new Date(+x.b))))}, ${esc(time(+x.b))}<small>${esc(what(x))}</small></span><button class="btn small" data-ub="${esc(x.b)}">Rückgängig</button></li>`).join("")}</ul>` : ""}<div class="row"><button class="btn" data-x>Schließen</button></div>`, s => {
      $("u1").onchange = async e => { const F = [...e.target.files], my = ++run; e.target.value = ""; if (!F.length) return; $("u2").textContent = ""; const say = t => { if (my === run && $("u3")) $("u3").textContent = t; }; const awake = y => { if (NATIVE && NATIVE.keepOn) NATIVE.keepOn(y); }; say("Die Datei wird geöffnet …"); awake(true); try { const R = await read(F, say, () => my === run && !!$("u3")); if (R && my === run && $("u3")) preview(R); } catch (x) { say(""); if ($("u2")) $("u2").textContent = x.message || "Die Datei ließ sich nicht lesen."; } finally { if (my === run) awake(false); } };
      s.querySelectorAll("[data-ub]").forEach(b => { b.onclick = () => undo(b.dataset.ub); });
    });
  }
  const what = x => [x.ids.length ? one(x.ids.length, "eine Aktivität", "Aktivitäten") : "", Object.keys(x.st).length ? "Schritte für " + one(Object.keys(x.st).length, "einen Tag", "Tage") : "", x.w.length ? one(x.w.length, "ein Gewicht", "Gewichte") : ""].filter(Boolean).join(", ");
  async function read(F, say, alive) {
    const C = FIMP.collect(), jobs = []; for (const f of F) {
      if (/\.(tgz|gz|tar)$/i.test(f.name)) throw new Error("Das ist ein TGZ-Archiv. Wähle bei Google Takeout als Dateityp ZIP, oder entpacke es am Computer."); const head = new Uint8Array(await f.slice(0, 2).arrayBuffer());
      if (head[0] !== 0x50 || head[1] !== 0x4b) { const k = FIMP.want(f.name); if (k && f.size < 1e8) jobs.push([k, f.name, () => f.text()]); continue; }
      const E = await ZIPR.list(f); if (!E) throw new Error("Das ZIP-Archiv ist unvollständig. Lade es bitte noch einmal herunter."); const fit = E.filter(x => /(^|\/)(google[ _]?)?fit\//i.test(x.n)); (fit.length ? fit : E).forEach(x => { const k = FIMP.want(x.n); if (k && x.full < 1e8) jobs.push([k, x.n, () => ZIPR.text(f, x)]); });
    }
    // Gibt es die Tagesübersicht, sind die vielen Dateien mit Viertelstunden überflüssig
    let J = jobs.filter(j => j[0] !== "q"), n = 0; const go1 = async A => { for (const j of A) { if (!alive()) return; if (n++ % 25 === 0) { say("Gelesen: " + num(n - 1) + " von " + num(J.length) + " Dateien" + (J.length > 3000 ? ". Das kann einige Minuten dauern. Lass die App so lange offen." : "")); await new Promise(r => setTimeout(r)); } C.add(j[0], j[1], await j[2]()); } }; await go1(J); let R = C.done(); if (!Object.keys(R.st).length) { J = jobs.filter(j => j[0] === "q"); n = 0; await go1(J); R = C.done(); } if (!alive()) return null;
    if (!R.files) throw new Error("Darin sind keine Daten aus Google Fit. Wähle die ZIP-Datei von Google Takeout, in der „Fit“ enthalten ist." + (R.unread ? " Gefunden wurde eine Tabelle mit den Spalten „" + R.unread + "“." : "")); return R;
  }
  /** Schritte: fehlende Tage ergänzen. Steht dort nur der Stand aus Sleep Cycle, zählt der höhere Wert, weil der bis zum Zubettgehen reicht. Eigene Werte und Health Connect bleiben. */
  function stepsNew(st) { const g = G(), sc = {}; (g.simp || []).forEach(b => Object.keys(b.st).forEach(k => { if (g.steps[k] === b.st[k]) sc[k] = 1; })); return Object.keys(st).filter(k => k < today() && (g.steps[k] == null || sc[k] && st[k] > g.steps[k])); }
  function preview(R) {
    const X = FIMP.fresh(R.s, SPORT.list()), S1 = stepsNew(R.st), b = SPORT.body(), W = Object.keys(R.w).filter(k => b.w[k] == null), K = SP.KINDS.filter(k => X.take.some(x => x.k === k[0])), any = X.take.length || S1.length || W.length, rng = A => { const s = A.slice().sort(); return full(s[0]) + (s.length > 1 ? " bis " + full(s[s.length - 1]) : ""); }, ck = (id, t, s) => `<label class="c"><input type="checkbox" id="${id}" checked> <span>${t}<small>${s}</small></span></label>`;
    const left = [X.dup ? one(X.dup, "Eine Aktivität ist", "Aktivitäten sind") + " schon vorhanden." : "", R.short ? one(R.short, "Ein sehr kurzer Eintrag bleibt", "sehr kurze Einträge bleiben") + " weg (Gehen unter zehn, anderes unter fünf Minuten)." : "", R.skip.sleep ? "Schlaf aus Google Fit wird nicht übernommen (" + num(R.skip.sleep) + "-mal gefunden), damit er nicht doppelt zu deinen Nächten kommt." : "", Object.keys(R.st).length > S1.length ? "An " + one(Object.keys(R.st).length - S1.length, "einem Tag", "Tagen") + " sind schon Schritte eingetragen oder der Tag läuft noch." : ""].filter(Boolean);
    sheet(`<h2>${any ? "Das würde eingetragen" : "Nichts Neues gefunden"}</h2>${NATIVE ? "" : here()}
      ${S1.length ? ck("fs", "Schritte für " + one(S1.length, "einen Tag", "Tage"), rng(S1)) : ""}${W.length ? ck("fw", one(W.length, "Ein Gewicht", "Gewichte"), rng(W)) : ""}${K.length ? `<h3>Aktivitäten</h3>${K.map(k => { const A = X.take.filter(x => x.k === k[0]), km = A.reduce((s, x) => s + (x.km || 0), 0); return `<label class="c"><input type="checkbox" data-fk="${k[0]}" checked> <span>${k[1]}, ${num(A.length)}-mal<small>${esc([rng(A.map(x => L.keyOf(new Date(x.a)))), NACHT.hm(A.reduce((s, x) => s + SPORT.mins(x), 0)), km ? SPORT.kmt(km) : ""].filter(Boolean).join(", "))}</small></span></label>`; }).join("")}<p class="mute">Google Fit erkennt Wege auch von selbst. Möchtest du nur bewussten Sport sehen, nimm den Haken bei „Gehen“ weg.</p>` : ""}
      ${left.length ? `<details><summary>Was wird ausgelassen?</summary>${left.map(l => `<p>${esc(l)}</p>`).join("")}<p>Kardiopunkte, Puls und die genauen GPS-Strecken liest die App nicht ein. Bewahre die ZIP-Datei deshalb auf.</p></details>` : ""}<div class="row"><button class="btn" data-x>Abbrechen</button>${any ? '<button class="btn main" id="fg">Eintragen</button>' : ""}</div>`, s => {
      if (!any) return; sheetGuard = true; $("fg").onclick = () => { const kk = new Set([...s.querySelectorAll("[data-fk]")].filter(c => c.checked).map(c => c.dataset.fk)); write(X.take.filter(x => kk.has(x.k)), $("fs") && $("fs").checked ? S1.map(k => [k, R.st[k]]) : [], $("fw") && $("fw").checked ? W.map(k => [k, R.w[k]]) : [], R.h); };
    });
  }
  function write(A, st, w, h) {
    if (!A.length && !st.length && !w.length) return toast("Wähl mindestens einen Bereich aus"); const g = G(), b = SPORT.body(), x = { b: String(Date.now()), ids: [], st: {}, w: [] }; g.sp = g.sp || {};
    A.forEach(a => { const id = a.a + "f"; g.sp[id] = Object.assign({}, a, { src: "fit" }); x.ids.push(id); }); st.forEach(([k, n]) => { x.st[k] = [g.steps[k] == null ? null : g.steps[k], n]; g.steps[k] = n; }); w.forEach(([k, n]) => { b.w[k] = n; x.w.push(k); }); if (h && !b.h) { b.h = h; x.h = h; } g.fimp = (g.fimp || []).concat(x);
    if (!HEALTH.keep()) { back(x); HEALTH.keep(); return toast("Dafür reicht der Speicher der App nicht. Es wurde nichts eingetragen. Lass zum Beispiel „Gehen“ weg.", 8000); } HEALTH.later(); closeSheet(); render(); toast("Übernommen: " + what(x), 5000);
  }
  function back(x) { const g = G(), b = SPORT.body(); x.ids.forEach(id => { delete g.sp[id]; }); Object.keys(x.st).forEach(k => { if (g.steps[k] === x.st[k][1]) { if (x.st[k][0] == null) delete g.steps[k]; else g.steps[k] = x.st[k][0]; } }); x.w.forEach(k => { delete b.w[k]; }); if (x.h && b.h === x.h) delete b.h; g.fimp = g.fimp.filter(y => y !== x); }
  function undo(i) { const x = (G().fimp || []).find(y => y.b === i); if (!x || !confirm("Diesen Import wieder entfernen, auch später geänderte Einträge daraus?")) return; back(x); HEALTH.keep(); HEALTH.later(); closeSheet(); render(); toast("Import entfernt"); }
  return { open };
})();
