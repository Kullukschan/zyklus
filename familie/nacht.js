"use strict";
/* Nacht- und Tagesprotokoll: Arten von Geräuschen, Angaben zu Tagen, Rückblick über Woche bis Jahr.
   TB rechnet nur und kennt weder Seite noch Speicher. Alle Daten liegen in HEALTH auf diesem Gerät und werden nicht abgeglichen. */
const TB = (() => {
  const L = typeof require === "function" && typeof module === "object" ? require("./logic.js") : FL;
  const FACT = [["alk", "Alkohol getrunken", "mit Alkohol", "ohne"], ["rauch", "Geraucht", "mit Rauchen", "ohne"], ["sport", "Sport gemacht", "mit Sport", "ohne"], ["sozial", "Freunde oder Familie getroffen", "mit Treffen", "ohne"], ["kaffee", "Kaffee oder Tee am Abend", "mit Kaffee am Abend", "ohne"], ["spaet", "Spät gegessen", "mit spätem Essen", "ohne"], ["stress", "Stressiger Tag", "mit Stress", "ohne"], ["krank", "Krank gefühlt", "krank", "gesund"], ["schirm", "Bildschirm im Bett", "mit Bildschirm im Bett", "ohne"], ["nick", "Mittagsschlaf", "mit Mittagsschlaf", "ohne"]];
  const CAT = [["schnarch", "Schnarchen"], ["husten", "Husten oder Niesen"], ["bewegt", "Bewegung"], ["tv", "Fernseher oder Musik an"], ["aussen", "Geräusche von außen"], ["haus", "Geräusche im Haus"], ["reden", "Reden"], ["kind", "Kind"], ["tier", "Haustier"], ["wecker", "Handy oder Wecker"], ["bad", "Zur Toilette"], ["traum", "Schlecht geträumt"], ["warm", "Zu warm"], ["kalt", "Zu kalt"], ["hell", "Zu hell"], ["woanders", "Woanders geschlafen"]], SOUND = 10;
  // ---- Zeiträume
  const KINDS = [["w", "Woche"], ["m", "Monat"], ["q", "Quartal"], ["h", "Halbjahr"], ["y", "Jahr"]], LEN = { m: 1, q: 3, h: 6, y: 12 }, MO = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  const kw = mon => { const th = L.addDays(mon, 3); return Math.floor(L.diff(th.slice(0, 4) + "-01-01", th) / 7) + 1; };
  /** off: 0 ist der laufende Zeitraum, -1 der davor */
  function period(kind, off, today) {
    if (kind === "w") { const a = L.addDays(L.monday(today), 7 * off), b = L.addDays(a, 6); return { from: a, to: b, label: "Woche " + kw(a), sub: L.dm(a) + " bis " + L.dm(b) + b.slice(0, 4) }; }
    const n = LEN[kind], i = Math.floor((+today.slice(0, 4) * 12 + +today.slice(5, 7) - 1) / n) + off, m0 = i * n, y = Math.floor(m0 / 12), m = m0 % 12, iso = k => Math.floor(k / 12) + "-" + String(k % 12 + 1).padStart(2, "0") + "-01";
    return { from: iso(m0), to: L.addDays(iso(m0 + n), -1), label: kind === "m" ? MO[m] + " " + y : kind === "q" ? (m / 3 + 1) + ". Quartal " + y : kind === "h" ? (m / 6 + 1) + ". Halbjahr " + y : String(y), sub: "" };
  }
  /** Teile für das Diagramm: Tage, Wochen oder Monate */
  function parts(kind, p) {
    const out = []; let a = p.from;
    while (a <= p.to) { let b = a, l, t; if (kind === "w") { l = L.WD[L.wday(a)]; t = L.wdm(a); } else if (kind === "m") { l = String(+a.slice(8)); t = L.wdm(a); } else if (kind === "q") { b = L.addDays(L.monday(a), 6); if (b > p.to) b = p.to; l = String(kw(L.monday(a))); t = "Woche " + l; } else { const m = +a.slice(5, 7); b = L.addDays((m === 12 ? +a.slice(0, 4) + 1 + "-01" : a.slice(0, 5) + String(m + 1).padStart(2, "0")) + "-01", -1); l = MO[m - 1].slice(0, 3); t = MO[m - 1]; } out.push({ from: a, to: b, l, t }); a = L.addDays(b, 1); }
    return out;
  }
  // ---- Zusammenfassen
  const avg = b => { const a = b.filter(x => x != null); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; }, clock = (ms, from) => { const d = new Date(ms); return (d.getHours() * 60 + d.getMinutes() - from + 1440) % 1440; };
  /** Der Abend, zu dem eine Nacht gehört. Wer nach Mitternacht einschläft, gehört noch zum Vortag. */
  const eve = n => L.keyOf(new Date(n.on - 432e5));
  /** Tag, zu dem ein Schlafabschnitt zählt: Liegt seine Mitte nach 18 Uhr, ist es schon der nächste */
  const dayOf = (on, off) => L.keyOf(new Date((on + off) / 2 + 216e5));
  const GAP = 144e5;
  /** Alle Abschnitte eines Tages zusammen. Die Dauer zählt alles. Einschlafen und Aufwachen gelten für die Nacht: der längste Abschnitt und was höchstens vier Stunden davor oder danach liegt, ein Mittagsschlaf also nicht. */
  function perDay(nights) {
    const by = {}; nights.forEach(n => { (by[n.day] = by[n.day] || []).push(n); });
    return Object.keys(by).sort().map(k => {
      const P = by[k].slice().sort((a, b) => a.on - b.on), main = P.reduce((a, b) => b.asleep > a.asleep ? b : a), i = P.indexOf(main); let a = i, b = i; while (a > 0 && P[a].on - P[a - 1].off <= GAP) a--; while (b < P.length - 1 && P[b + 1].on - P[b].off <= GAP) b++;
      return Object.assign({}, main, { on: P[a].on, off: P[b].off, asleep: P.reduce((s, x) => s + x.asleep, 0), snore: P.some(x => x.snore != null) ? P.reduce((s, x) => s + (x.snore || 0), 0) : null, cats: [...new Set(P.flatMap(x => x.cats || []))], parts: P });
    });
  }
  /** Eine Messung in Abschnitte teilen, wenn jemand zwischendurch mindestens 20 Minuten wach war. st hat ein Zeichen je halbe Minute: w wach, l leicht, d ruhig */
  function segs(n) {
    const s = n.st || "", N = s.length; if (!N || n.from == null) return [{ on: n.on, off: n.off, asleep: n.asleep, a: 0, b: 0 }]; const at = i => Math.round(n.from + (n.to - n.from) * i / N), out = []; let a = -1, last = -1;
    for (let i = 0; i <= N; i++) { if (i < N && s[i] !== "w") { if (a < 0) a = i; last = i; } else if (a >= 0 && (i === N || i - last >= 40)) { out.push({ a, b: last + 1 }); a = -1; } }
    return out.filter(x => x.b - x.a >= 10).map(x => ({ a: x.a, b: x.b, on: at(x.a), off: at(x.b), asleep: Math.round([...s.slice(x.a, x.b)].filter(c => c !== "w").length / 2) }));
  }
  /** Grobe Phasen in Minuten, i: nur dieser Abschnitt. Die Aufwachphase beginnt nach der letzten ruhigen Strecke von mindestens fünf Minuten. */
  function phases(n, i) {
    const s = n.st || "", S = segs(n); if (!s || !S.length) return null; const x = i == null ? { a: S[0].a, b: S[S.length - 1].b } : S[i], k = i == null ? S.length - 1 : i, start = i ? S[i - 1].b : 0, end = k === S.length - 1 ? s.length : x.b, m = (s.length ? (n.to - n.from) / 6e4 / s.length : .5) || .5;
    let wake = x.b; for (let j = x.b - 1, run = 0; j >= x.a; j--) { run = s[j] === "d" ? run + 1 : 0; if (run >= 10) { wake = j; while (s[wake] === "d" && wake < x.b) wake++; break; } } wake = Math.max(wake, x.b - 120);
    const c = { w: 0, l: 0, d: 0 }; for (let j = x.a; j < wake; j++) c[s[j]]++; const fd1 = s.indexOf("d", x.a); return { fall: Math.round((x.a - start) * m), light: Math.round(c.l * m), deep: Math.round(c.d * m), awake: Math.round(c.w * m), rise: Math.round((end - wake) * m), first: fd1 >= 0 && fd1 < x.b ? Math.round((fd1 - x.a) * m) : null };
  }
  /** Zeilen für das Bild der Schlafzeiten: jede geht von 18 bis 18 Uhr, x und w in Teilen davon. Gerechnet wird mit der Uhrzeit, damit die Zeitumstellung nichts verschiebt. */
  function times(nights, last, n) {
    const rows = []; for (let i = n - 1; i >= 0; i--) rows.push({ day: L.addDays(last, -i), bars: [] }); const by = Object.fromEntries(rows.map(r => [r.day, r]));
    nights.forEach(x => segs(x).forEach(g => { let a = g.on; for (let j = 0; j < 3 && a < g.off; j++) { const day = L.keyOf(new Date(a + 216e5)), end = Math.min(g.off, new Date(day + "T18:00").getTime()), p = clock(a, 1080) / 1440, q = end === g.off ? clock(end, 1080) / 1440 || 1 : 1; if (end <= a) break; if (by[day]) by[day].bars.push({ x: p, w: Math.max(.002, q - p), id: x.id }); a = end; } }));
    return rows;
  }
  /** nights: [{ day, on, off, asleep, q, snore, cats: [] }], steps: { tag: zahl }, days: { tag: { f: { alk: 1|0 } } } */
  function sum(D, from, to, today) {
    const N = perDay(D.nights).filter(n => n.day >= from && n.day <= to), S = Object.keys(D.steps).filter(k => k >= from && k <= to && k !== today && D.steps[k] > 0).map(k => D.steps[k]), f = {}, cats = {}, X = (D.sport || []).filter(x => x.day >= from && x.day <= to);
    Object.keys(D.days).filter(k => k >= from && k <= to).forEach(k => { const x = D.days[k].f || {}; Object.keys(x).forEach(i => { const c = f[i] = f[i] || { yes: 0, no: 0 }; if (x[i]) c.yes++; else c.no++; }); });
    N.forEach(n => (n.cats || []).forEach(c => { cats[c] = (cats[c] || 0) + 1; }));
    const bed = avg(N.map(n => clock(n.on, 720))), up = avg(N.map(n => clock(n.off, 0)));
    return { n: N.length, asleep: avg(N.map(n => n.asleep)), bed: bed == null ? null : (bed + 720) % 1440, up, q: avg(N.map(n => n.q)), snore: avg(N.map(n => n.snore)), steps: avg(S), stepDays: S.length, sport: X.length ? X.reduce((s, x) => s + x.min, 0) : null, km: X.some(x => x.km) ? X.reduce((s, x) => s + x.km, 0) : null, f, cats };
  }
  /** Schlaf nach Abenden mit und ohne eine Angabe; erst ab fünf Nächten auf jeder Seite */
  function link(D, keys, from) {
    const N = perDay(D.nights).filter(n => n.day >= from);
    return keys.map(k => { const g = [[], []]; N.forEach(n => { const x = (D.days[eve(n)] || {}).f || {}; if (x[k] != null) g[x[k] ? 1 : 0].push(n); }); return g[0].length < 5 || g[1].length < 5 ? null : { k, yes: avg(g[1].map(n => n.asleep)), no: avg(g[0].map(n => n.asleep)), ny: g[1].length, nn: g[0].length }; }).filter(Boolean);
  }
  // ---- Vorschläge aus dem Kalender
  const W = {
    sport: /(^|[^a-zäöüß])(sport(?!wagen)|fitness|gym(?!nas)|jogg|laufen|lauftreff|training|yoga|pilates|schwimm|fu(ß|ss)ball|handball|volleyball|basketball|tennis|badminton|kletter|bouldern|turnen|radtour|wander|tanzen|tanzkurs|zumba|crossfit|reiten)/i,
    sozial: /treffen|besuch|geburtstag|feier(?!tag|abend)|party|grillen|stammtisch|hochzeit|spieleabend|familienessen|essen mit|kaffee mit|kino mit|verabred/i,
    alk: /(^|[^a-zäöüß])(party|stammtisch|weihnachtsmarkt|glühwein|weinprobe|weinfest|kneipe|bar(?![a-zäöü])|cocktail|hochzeit|silvester|oktoberfest|biergarten|sektempfang|weihnachtsfeier)/i
  };
  /** events: Termine dieses Tages, die die Person selbst betreffen → [{ k, t: Terminname }] */
  function guess(events, friends) {
    const out = [], hit = (k, t) => { if (!out.some(x => x.k === k)) out.push({ k, t }); };
    events.forEach(e => { const t = e.t || ""; if (/abgesagt|fällt aus|entfällt/i.test(t)) return; if (W.sport.test(t)) hit("sport", t); if (W.sozial.test(t) && !/elternsprech|kundenbesuch|arbeitstreffen/i.test(t) || (friends || []).some(f => f && L.hasWord(t, [f.toLowerCase()]))) hit("sozial", t); if (W.alk.test(t)) hit("alk", t); });
    return out;
  }
  // ---- Ton
  /** WAV mit 16 kHz, mono, 16 Bit oder µ-law → Werte von -1 bis 1 */
  function wav(buf) {
    const d = new DataView(buf), id = o => String.fromCharCode(d.getUint8(o), d.getUint8(o + 1), d.getUint8(o + 2), d.getUint8(o + 3)); let o = 12, fmt = 0;
    while (o + 8 <= d.byteLength) {
      const k = id(o), n = d.getUint32(o + 4, true); o += 8; if (k === "fmt ") fmt = d.getUint16(o, true);
      if (k === "data") { const len = Math.min(n, d.byteLength - o); if (fmt === 1) { const x = new Float32Array(len >> 1); for (let i = 0; i < x.length; i++) x[i] = d.getInt16(o + i * 2, true) / 32768; return x; }
        if (fmt === 7) { const x = new Float32Array(len); for (let i = 0; i < len; i++) { const u = ~d.getUint8(o + i) & 255, v = (((u & 15) << 3) + 132 << (u >> 4 & 7)) - 132; x[i] = (u & 128 ? -v : v) / 32768; } return x; } return null; }
      o += n + n % 2;
    }
    return null;
  }
  /** Leise Aufnahmen vor dem Erkennen anheben, höchstens auf das Zwanzigfache */
  const louder = x => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); const g = m ? Math.min(20, .5 / m) : 1; return g > 1 ? x.map(v => v * g) : x; };
  const api = { FACT, CAT, SOUND, KINDS, period, parts, sum, link, guess, eve, perDay, dayOf, segs, phases, times, wav, louder, clock };
  if (typeof module === "object" && module.exports) module.exports = api; return api;
})();

if (typeof document !== "undefined") {
/** Erkennt die Art eines Geräuschs in einem Hintergrundprozess, der nach einer halben Minute Ruhe endet */
window.TON = (() => {
  let w = null, rest = 0, num = 0; const wait = {}, end = m => { clearTimeout(rest); if (w) w.terminate(); w = null; Object.keys(wait).forEach(k => { const f = wait[k]; delete wait[k]; f({ err: m }); }); };
  return x => new Promise((ok, no) => {
    if (!w) { w = new Worker("ton/klang.js"); w.onmessage = e => { const f = wait[e.data.id]; delete wait[e.data.id]; if (f) f(e.data); }; w.onerror = e => { e.preventDefault(); end("Laden"); }; }
    clearTimeout(rest); const id = ++num, t = setTimeout(() => end("Zeit"), 90000);
    wait[id] = d => { clearTimeout(t); if (!Object.keys(wait).length && w) rest = setTimeout(() => end("Ruhe"), 30000); d.err ? no(new Error(d.err)) : ok(d.list); }; w.postMessage({ id, x });
  });
})();

window.NACHT = (() => {
  const G = () => HEALTH.data(), keep = () => HEALTH.keep(), own = t => (G().own || []).filter(x => x.t === t), cats = () => TB.CAT.concat(own("n").map(x => [x.id, x.n])), facts = () => TB.FACT.concat(own("d").map(x => [x.id, x.n, "mit „" + x.n + "“", "ohne"])), catName = k => (cats().find(c => c[0] === k) || [0, "Gelöschte Kategorie"])[1];
  const hm = m => { m = Math.round(m); return ((m >= 60 ? Math.floor(m / 60) + " Std. " : "") + (m % 60 || m < 60 ? m % 60 + " Min." : "")).trim(); }, clk = m => { m = Math.round(m) % 1440; return Math.floor(m / 60) + ":" + String(m % 60).padStart(2, "0"); }, num1 = n => Math.round(n).toLocaleString("de-DE"), mb = b => b >= 1e6 ? (b / 1048576).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB";
  const V1 = { k: "w", off: 0, m: "asleep" };

  // ---------------------------------------------------------------- Kategorien einer Nacht
  const clip = (id, f) => (G().clips || {})[id + "/" + f] || {}, setClip = (id, f, o) => { const g = G(); g.clips = g.clips || {}; g.clips[id + "/" + f] = Object.assign({}, clip(id, f), o); keep(); };
  /** Gezählt wird, was von Hand gewählt oder an einer Aufnahme bestätigt ist, dazu gemessenes Schnarchen ab fünf Minuten. Von Hand Abgewähltes zählt nie. */
  function catsOf(n) { const g = G(), k = ((g.nt || {})[n.id] || {}).k || {}, out = new Set(Object.keys(k).filter(x => k[x])); Object.keys(g.clips || {}).forEach(x => { if (x.startsWith(n.id + "/") && g.clips[x].k && k[g.clips[x].k] !== 0) out.add(g.clips[x].k); }); if (n.snore >= 5 && k.schnarch !== 0) out.add("schnarch"); return [...out]; }
  const full = () => ({ nights: HEALTH.nights().map(n => Object.assign({}, n, { cats: catsOf(n) })), steps: G().steps, days: withFree(), sport: SPORT.days() });
  /** Während der Zähler läuft, gilt ein Tag ohne eigene Angabe als rauchfrei */
  const free = k => window.FREI && FREI.covers(k), withFree = () => { const o = Object.assign({}, G().days); if (window.FREI) FREI.days().forEach(k => { const x = o[k] || {}, f = x.f || {}; if (f.rauch == null) o[k] = Object.assign({}, x, { f: Object.assign({}, f, { rauch: 0 }) }); }); SPORT.days().forEach(z => { if (z.walk || z.min < 10) return; const x = o[z.day] || {}, f = x.f || {}; if (f.sport == null) o[z.day] = Object.assign({}, x, { f: Object.assign({}, f, { sport: 1 }) }); }); return o; };

  function sheetNight(id, i) {
    const n = HEALTH.nights().find(x => x.id === id), C = (HEALTH.listed().find(x => x.id === id) || {}).clips || []; if (!n) return; if (n.man && !n.src) return add(n.day, n); const S1 = TB.segs(n); if (S1.length < 2) i = null;
    const paint = () => {
      const on = catsOf(n), sug = new Set(C.filter(c => !clip(id, c.f).k && (clip(id, c.f).p || []).length).map(c => clip(id, c.f).p[0])); if (n.wakes >= 8) sug.add("bewegt"); on.forEach(k => sug.delete(k)); const no = ((G().nt || {})[id] || {}).k || {}; Object.keys(no).forEach(k => { if (no[k] === 0) sug.delete(k); });
      $("nc").innerHTML = cats().map(c => `<button type="button" class="chip${sug.has(c[0]) ? " sug" : ""}" data-c="${esc(c[0])}" aria-pressed="${on.includes(c[0])}">${esc(c[1])}${sug.has(c[0]) ? "<small>Vorschlag</small>" : ""}</button>`).join("") + '<button type="button" class="chip edit" id="nn2">Eigene …</button>';
      $("nc").querySelectorAll("[data-c]").forEach(b => { b.onclick = () => { const g = G(), k = b.dataset.c, was = on.includes(k); g.nt = g.nt || {}; const x = g.nt[id] = g.nt[id] || {}; x.k = Object.assign({}, x.k, { [k]: was ? 0 : 1 }); keep(); paint(); }; });
      $("nn2").onclick = () => { const t = (prompt("Wie heißt die Kategorie?") || "").trim().slice(0, 40); if (!t) return; const g = G(), k = "o" + uid().slice(0, 8); g.own = (g.own || []).concat({ id: k, t: "n", n: t }); g.nt = g.nt || {}; const x = g.nt[id] = g.nt[id] || {}; x.k = Object.assign({}, x.k, { [k]: 1 }); keep(); paint(); };
    };
    const clipRow = c => { const x = clip(id, c.f); return `<div class="clip" data-f="${esc(c.f)}"><div><b>${time(c.t)}</b><select data-k aria-label="Was ist zu hören?">${opts([["", (x.p || []).length ? "Klingt nach: " + catName(x.p[0]) : "Was ist zu hören?"]].concat(cats().filter((k, i) => i < TB.SOUND || i >= TB.CAT.length).map(k => [k[0], k[1]]), [["nichts", "Nichts Besonderes"]]), x.k || "")}</select>${!x.k && (x.p || []).length ? '<button type="button" class="btn small" data-ok>Stimmt</button>' : ""}<button type="button" class="btn small bad" data-del aria-label="Aufnahme von ${time(c.t)} löschen">Löschen</button></div><audio controls preload="none" src="/native/clip/${esc(id)}/${esc(c.f)}"></audio></div>`; };
    sheet(`<h2>Nacht auf ${esc(L.wdm(n.day))}</h2>${S1.length > 1 ? `<div class="chips wrap" role="group" aria-label="Abschnitt">${[["", "Alles zusammen"]].concat(S1.map((g, j) => [j, time(g.on) + " bis " + time(g.off)])).map(a => `<button type="button" class="chip" data-sg="${a[0]}" aria-pressed="${String(i == null ? "" : i) === String(a[0])}">${a[1]}</button>`).join("")}</div>` : ""}${i == null ? HEALTH.nightHtml(n) : `<div class="big">${Math.floor(S1[i].asleep / 60)}<small> Std. </small>${S1[i].asleep % 60}<small> Min. geschlafen</small></div>`}${phaseHtml(n, i)}<h3>Was war in dieser Nacht?</h3><div class="chips wrap" id="nc" role="group"></div><label class="f">Notiz<input type="text" id="nm" maxlength="300" autocomplete="off" value="${esc(((G().nt || {})[id] || {}).note)}"></label>
      ${C.length ? `<h3>Aufnahmen</h3><p class="mute" id="nt" role="status">Zusammen ${mb(C.reduce((a, c) => a + (c.b || 0), 0))}. ${OD.ready() ? "Nach zwei Monaten liegen sie nur noch in OneDrive." : "Sie bleiben auf diesem Handy, bis du sie löschst."}</p><div id="nl">${C.map(clipRow).join("")}</div>` : ""}${OD.nightHtml()}<div class="row"><button class="btn" id="ne">Angaben zum Tag davor</button></div><div class="row"><button class="btn bad" id="nd">Nacht löschen</button><button class="btn main" data-x>Fertig</button></div>`, s => {
      s.querySelectorAll("[data-sg]").forEach(b => { b.onclick = () => sheetNight(id, b.dataset.sg === "" ? null : +b.dataset.sg); }); paint(); $("nm").onchange = () => { const g = G(); g.nt = g.nt || {}; g.nt[id] = Object.assign({}, g.nt[id], { note: $("nm").value.trim() }); keep(); }; $("ne").onclick = () => sheetDay(TB.eve(n));
      $("nd").onclick = () => { if (!confirm("Diese Nacht mit allen Aufnahmen und Angaben löschen?")) return; HEALTH.dropNight(id); closeSheet(); render(); };
      OD.bindNight(n, clipList().filter(c => c.id === id).map(c => ODM.clipPath(c.n))); if (!C.length) return; const box = $("nl");
      const redo = f => { const e = box.querySelector(`[data-f="${f}"]`), c = C.find(x => x.f === f); if (!e || !c) return; const t = document.createElement("div"); t.innerHTML = clipRow(c); e.firstElementChild.replaceWith(t.firstChild.firstElementChild); };
      box.onchange = e => { if ("k" in e.target.dataset) { const f = e.target.closest("[data-f]").dataset.f; setClip(id, f, { k: e.target.value }); redo(f); paint(); } };
      box.onclick = e => { const r = e.target.closest("[data-f]"), f = r && r.dataset.f; if (!f) return; if ("ok" in e.target.dataset) { setClip(id, f, { k: clip(id, f).p[0] }); redo(f); paint(); } if ("del" in e.target.dataset && confirm("Diese Aufnahme löschen? Die Kategorie der Nacht bleibt.")) { dropClip(id, f); C.splice(C.findIndex(c => c.f === f), 1); r.remove(); } };
      // Noch nicht eingeordnete Aufnahmen nacheinander anhören lassen, solange das Fenster offen ist
      (async () => { const open = C.filter(c => { const x = clip(id, c.f); return !x.k && !x.p; }); for (const c of open) { if (!box.isConnected) return; $("nt").textContent = "Die App hört sich die Aufnahmen auf diesem Handy an …"; try { const x = TB.wav(await (await fetch("/native/clip/" + id + "/" + c.f)).arrayBuffer()); if (!x || x.length < 8000) continue; const R = await TON(TB.louder(x)); setClip(id, c.f, { p: R.filter(r => r.p >= .12).slice(0, 2).map(r => r.k) }); if (!box.isConnected) return; redo(c.f); paint(); } catch (e) { break; } } if (open.length && box.isConnected) $("nt").textContent = "Die Einordnung ist ein Vorschlag. Tippe auf „Stimmt“ oder wähle etwas anderes."; })();
    });
  }
  /** Aufnahme löschen; was sie über die Nacht gesagt hat, bleibt stehen */
  function dropClip(id, f) { const g = G(), k = clip(id, f).k; if (k && k !== "nichts") { g.nt = g.nt || {}; const x = g.nt[id] = g.nt[id] || {}; if (!x.k || x.k[k] == null) x.k = Object.assign({}, x.k, { [k]: 1 }); } if (g.clips) delete g.clips[id + "/" + f]; keep(); if (NATIVE && NATIVE.deleteClip) NATIVE.deleteClip(id, f); }
  /** Nur den Ton vom Gerät nehmen, wenn er sicher in OneDrive liegt. Kategorie und Notizen bleiben. */
  function away(id, f) { const n = HEALTH.listed().find(x => x.id === id); if (!n || !NATIVE || !NATIVE.deleteClip) return; NATIVE.deleteClip(id, f); n.clips = (n.clips || []).filter(c => c.f !== f); }
  const allClips = () => HEALTH.listed().filter(n => n.done).flatMap(n => (n.clips || []).map(c => Object.assign({ id: n.id }, c)));
  const space = () => { const C = allClips(); return C.length ? `<p>${C.length === 1 ? "1 Aufnahme belegt" : C.length + " Aufnahmen belegen"} ${mb(C.reduce((a, c) => a + (c.b || 0), 0))}. ${OD.ready() ? "Nach zwei Monaten verschwinden sie von hier, wenn sie sicher in OneDrive liegen." : "Die App löscht nichts von selbst."}</p>${NATIVE && NATIVE.deleteClip ? '<div class="row"><button class="btn small" id="sr1">Aufnahmen aufräumen</button></div>' : ""}` : ""; };
  function tidy() {
    const O = [["30", "die älter als ein Monat sind"], ["91", "die älter als drei Monate sind"], ["365", "die älter als ein Jahr sind"], ["0", "alle"]], pick = d => { const C = allClips(), t = Date.now() - d * 864e5; return C.filter(c => c.t < t); };
    sheet(`<h2>Aufnahmen aufräumen</h2><p>Gelöscht wird nur der Ton. Schlafzeiten, Kategorien und Auswertungen bleiben.</p><label class="f">Welche Aufnahmen?<select id="td">${opts(O, "91")}</select></label><p id="tn" role="status"></p><div class="row"><button class="btn" data-x>Abbrechen</button><button class="btn bad" id="tk">Löschen</button></div>`, () => {
      const up = () => { const C = pick(+$("td").value); $("tn").textContent = C.length ? C.length + (C.length === 1 ? " Aufnahme, " : " Aufnahmen, ") + mb(C.reduce((a, c) => a + (c.b || 0), 0)) : "Davon gibt es keine."; $("tk").disabled = !C.length; }; $("td").onchange = up; up();
      $("tk").onclick = () => { const C = pick(+$("td").value); if (!confirm(C.length + (C.length === 1 ? " Aufnahme" : " Aufnahmen") + " endgültig löschen?")) return; C.forEach(c => dropClip(c.id, c.f)); closeSheet(); render(); toast("Aufgeräumt"); };
    });
  }

  // ---------------------------------------------------------------- Angaben zu einem Tag
  const mineOn = k => L.dayEvents(S.events, k).filter(e => { const w = evWho(e); return !w || w === S.me; });
  const guesses = k => { const f = ((G().days || {})[k] || {}).f || {}; return TB.guess(mineOn(k), all("friend").map(x => x.name)).filter(x => f[x.k] == null); };
  const setFact = (k, f, v) => { const g = G(); g.days = g.days || {}; const x = g.days[k] = Object.assign({}, g.days[k]); x.f = Object.assign({}, x.f); if (v == null) delete x.f[f]; else x.f[f] = v; if (!Object.keys(x.f).length && !x.note) delete g.days[k]; keep(); };
  function sheetDay(k) {
    const g = G(), t = today(), x = (g.days || {})[k] || {}, f = Object.assign({}, x.f), auto = f.rauch == null && free(k), hide = g.hide || [], Q = guesses(k), AB = TB.perDay(HEALTH.nights()), n = AB.find(z => TB.eve(z) === k), own1 = AB.find(z => z.day === k), st = g.steps[k], sp1 = f.sport == null ? SPORT.did(k) : ""; if (auto) f.rauch = 0; if (sp1) f.sport = 1;
    sheet(`<div class="mnav"><button id="d0" aria-label="Tag davor">‹</button><b>${esc(k === t ? "Heute" : rel(k) === "gestern" ? "Gestern" : L.wdm(k))}</b><button id="d9" aria-label="Tag danach"${k >= t ? " disabled" : ""}>›</button></div><p class="mute" style="text-align:center">${esc([st != null ? num1(st) + " Schritte" : "", n ? "danach " + hm(n.asleep) + " geschlafen" : ""].filter(Boolean).join(", ") || "Trag ein, was an diesem Tag war.")}</p>
      ${own1 ? `<h3>Geschlafen bis zu diesem Tag</h3>${partList(own1)}` : ""}<div class="row" style="margin-top:0"><button class="btn small" id="da">Schlaf nachtragen</button></div>
      <div class="facts">${facts().filter(a => !hide.includes(a[0])).map(a => { const q = Q.find(z => z.k === a[0]); return `<div role="group" aria-label="${esc(a[1])}"><span>${esc(a[1])}${q ? `<small>Im Kalender: ${esc(q.t)}</small>` : a[0] === "rauch" && auto ? "<small>Laut Rauchfrei-Zähler</small>" : a[0] === "sport" && sp1 ? `<small>Aufgezeichnet: ${esc(sp1)}</small>` : ""}</span><button type="button" class="chip" data-f="${esc(a[0])}|1" aria-pressed="${f[a[0]] === 1}">Ja</button><button type="button" class="chip" data-f="${esc(a[0])}|0" aria-pressed="${f[a[0]] === 0}">Nein</button></div>`; }).join("")}</div>
      <div class="row"><button class="btn small" id="dr">Rest auf Nein</button><button class="btn small" id="dc">Liste anpassen</button></div><label class="f">Notiz<input type="text" id="dn" maxlength="300" autocomplete="off" value="${esc(x.note)}"></label><div class="row"><button class="btn main" data-x>Fertig</button></div>`, s => {
      const move = d => sheetDay(L.addDays(k, d)); $("d0").onclick = () => move(-1); $("d9").onclick = () => move(1); $("dc").onclick = () => tune(k); $("da").onclick = () => add(k); bindParts(s);
      s.querySelectorAll("[data-f]").forEach(b => { b.onclick = () => { const [a, v] = b.dataset.f.split("|"), same = b.getAttribute("aria-pressed") === "true"; if (a === "rauch" && v === "1" && !same && free(k)) return FREI.slip(k); setFact(k, a, same ? null : +v); s.querySelectorAll(`[data-f^="${a}|"]`).forEach(y => y.setAttribute("aria-pressed", !same && y === b)); render(); }; });
      $("dr").onclick = () => { const y = ((G().days || {})[k] || {}).f || {}; facts().forEach(a => { if (!hide.includes(a[0]) && y[a[0]] == null) setFact(k, a[0], 0); }); sheetDay(k); render(); };
      $("dn").onchange = () => { const h = G(); h.days = h.days || {}; h.days[k] = Object.assign({}, h.days[k], { note: $("dn").value.trim() }); keep(); };
    });
  }
  // ---- Schlafabschnitte
  /** Zeilen für alle Abschnitte eines Tages, auch für die innerhalb einer Messung */
  const partList = d => { const R = d.parts.flatMap(n => { const S = TB.segs(n); return S.map((g, i) => ({ n, g, i: S.length > 1 ? i : "" })); }); return `<ul class="list">${R.map((r, i) => `<li><button class="body" data-pt="${esc(r.n.id)}|${r.i}">${R.length > 1 ? i + 1 + ". Abschnitt: " : ""}${time(r.g.on)} bis ${time(r.g.off)}<small>${esc(hm(r.g.asleep))}${r.n.src ? ", aus Sleep Cycle" : r.n.man ? ", nachgetragen" : ""}</small></button></li>`).join("")}</ul>${R.length > 1 ? `<p class="mute">Zusammen ${esc(hm(d.asleep))}</p>` : ""}`; };
  const bindParts = v => v.querySelectorAll("[data-pt]").forEach(b => { b.onclick = () => { const [id, i] = b.dataset.pt.split("|"); sheetNight(id, i === "" ? null : +i); }; });
  /** Schlaf von Hand eintragen oder ändern, zum Beispiel einen Mittagsschlaf */
  function add(k, old) {
    const v = ms => { const d = new Date(ms); return L.keyOf(d) + "T" + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
    form(old ? "Schlaf ändern" : "Schlaf nachtragen", `<label class="f">Eingeschlafen<input type="datetime-local" name="a" required value="${old ? v(old.on) : k + "T13:00"}"></label><label class="f">Aufgewacht<input type="datetime-local" name="b" required value="${old ? v(old.off) : k + "T13:30"}"></label><p class="mute">Zählt mit, wenn du dich noch einmal hingelegt oder die Messung vergessen hast. Phasen gibt es dafür nicht.</p>`, d => {
      const a = new Date(d.a).getTime(), b = new Date(d.b).getTime(); if (!(b > a) || b - a > 72e6) { toast("Prüf die Zeiten: Aufwachen muss nach dem Einschlafen liegen"); return false; } if (b > Date.now()) { toast("Das liegt noch in der Zukunft"); return false; }
      if (HEALTH.nights().some(n => (!old || n.id !== old.id) && TB.segs(n).some(g => g.on < b && g.off > a))) { toast("In dieser Zeit ist schon Schlaf aufgezeichnet"); return false; }
      HEALTH.addSleep(old ? old.id : "", a, b); toast("Gespeichert"); setTimeout(() => sheetDay(TB.dayOf(a, b)), 0); render();
    }, old ? () => { HEALTH.dropNight(old.id); render(); } : null);
  }
  // ---- Bild der Schlafzeiten und geschätzte Phasen
  const c5 = m => m < 3 ? "unter 5 Min." : "etwa " + (m < 60 ? Math.max(5, Math.round(m / 5) * 5) + " Min." : hm(Math.round(m / 5) * 5));
  function phaseHtml(n, i) {
    const p = TB.phases(n, i); if (!p) return ""; const R = [["fall", i ? "Wach davor" : "Einschlafen", "var(--acc)"], ["light", "Leichter Schlaf", "var(--link)"], ["deep", "Tiefer, ruhiger Schlaf", "#4a62b8"], ["awake", "Zwischendurch wach", "var(--acc)"], ["rise", "Aufwachphase", "var(--link)"]].filter(r => p[r[0]] > 0);
    return `<h3>Phasen, grob geschätzt</h3><ul class="list ph1">${R.map(r => `<li><i style="background:${r[2]}"></i><span class="body">${r[1]}${r[0] === "deep" && p.first != null ? `<small>zum ersten Mal ${esc(c5(p.first))} nach dem Einschlafen</small>` : r[0] === "rise" ? "<small>unruhigerer Schlaf am Ende bis zum Beenden, höchstens die letzte Stunde Schlaf</small>" : ""}</span><b class="amt">${esc(c5(p[r[0]]))}</b></li>`).join("")}</ul><p class="mute">Das Handy schließt nur aus Bewegung auf die Phasen. Traumschlaf erkennt es nicht, und „tief“ heißt hier: lange ganz ruhig gelegen.</p>`;
  }
  function timesHtml(n, D) {
    const t = today(), R = TB.times(D, t, n), by = Object.fromEntries(TB.perDay(D).map(x => [x.day, x])), rh = n <= 7 ? 34 : n <= 14 ? 28 : n <= 31 ? 20 : 11, big = n <= 14, x0 = 78, x1 = big ? 566 : 632, y0 = 28, H = y0 + rh * R.length + 6, X = p => x0 + p * (x1 - x0); let g = "";
    [[0, 18], [.25, 0], [.5, 6], [.75, 12], [1, 18]].forEach(a => { g += `<line x1="${X(a[0])}" x2="${X(a[0])}" y1="${y0}" y2="${H - 4}" class="gr"/><text x="${X(a[0])}" y="18" text-anchor="middle">${a[1]}</text>`; });
    R.forEach((r, i) => { const y = y0 + i * rh, d = by[r.day], lab = big || L.wday(r.day) === 0; if (lab) g += `<text x="${x0 - 10}" y="${y + rh / 2 + 6}" text-anchor="end"${r.day === t ? ' class="nw"' : ""}>${big ? L.WD[L.wday(r.day)] + " " + +r.day.slice(8) + "." : L.dm(r.day)}</text>`; const h = Math.max(6, rh * .62); r.bars.forEach(b => { g += `<rect class="br" x="${X(b.x)}" y="${y + (rh - h) / 2}" width="${Math.max(3, b.w * (x1 - x0))}" height="${h}" rx="${Math.min(4, h / 2)}"/>`; }); if (big && d) g += `<text x="${W1}" y="${y + rh / 2 + 6}" text-anchor="end">${Math.floor(d.asleep / 60)}:${String(d.asleep % 60).padStart(2, "0")}</text>`; g += `<rect class="hit" x="0" y="${y}" width="${W1}" height="${rh}" data-tr="${r.day}"><title>${esc(L.wdm(r.day) + ": " + (d ? d.parts.flatMap(TB.segs).map(s => time(s.on) + " bis " + time(s.off)).join(", ") + ", zusammen " + hm(d.asleep) : "nichts aufgezeichnet"))}</title></rect>`; });
    return `<svg class="tbc" viewBox="0 0 ${W1} ${H}" role="img" aria-label="Schlafzeiten der letzten ${n} Tage">${g}</svg>`;
  }
  const W1 = 640; let nT = 7;
  const times = () => { const D = HEALTH.nights(); return D.length ? `<h2>Schlafzeiten</h2><div class="chips wrap" role="group" aria-label="Wie viele Tage?">${[7, 14, 30, 90].map(n => `<button class="chip" data-tn="${n}" aria-pressed="${nT === n}">${n} Tage</button>`).join("")}<button class="chip edit" id="tn9">${[7, 14, 30, 90].includes(nT) ? "Andere Zahl …" : nT + " Tage"}</button></div>${timesHtml(nT, D)}<p class="mute" id="tnt" role="status">Farbig ist, wann du geschlafen hast, von 18 Uhr bis 18 Uhr. Tippe einen Tag an.</p>` : ""; };
  function bindTimes(v) {
    v.querySelectorAll("[data-tn]").forEach(b => { b.onclick = () => { nT = +b.dataset.tn; render(); }; }); if ($("tn9")) $("tn9").onclick = () => { const n = Math.round(+prompt("Wie viele Tage zurück?", nT)); if (n >= 2 && n <= 366) { nT = n; render(); } else if (n) toast("Möglich sind 2 bis 366 Tage"); };
    v.querySelectorAll("[data-tr]").forEach(r => { r.onclick = () => sheetDay(r.dataset.tr); r.onpointerenter = e => { if (e.pointerType === "mouse") $("tnt").textContent = r.querySelector("title").textContent; }; });
  }
  function tune(k) {
    const g = G(), hide = g.hide || [];
    sheet(`<h2>Was möchtest du festhalten?</h2><form id="uf">${facts().map(a => `<label class="c"><input type="checkbox" name="${esc(a[0])}"${hide.includes(a[0]) ? "" : " checked"}> ${esc(a[1])}</label>`).join("")}<label class="f">Eigene Angabe dazu<input type="text" name="neu" maxlength="40" autocomplete="off" placeholder="z. B. Medikament genommen"></label><div class="row"><button type="button" class="btn" id="ub">Zurück</button><button class="btn main">Übernehmen</button></div></form>`, () => {
      $("ub").onclick = () => sheetDay(k); $("uf").onsubmit = e => { e.preventDefault(); const d = fd(e.target); g.hide = facts().map(a => a[0]).filter(a => !d[a]); const t = d.neu.trim(); if (t) g.own = (g.own || []).concat({ id: "o" + uid().slice(0, 8), t: "d", n: t }); keep(); sheetDay(k); };
    });
  }
  /** Für „Heute“: höchstens zwei Fragen zu gestern aus dem Kalender */
  function ask() {
    const k = L.addDays(today(), -1), Q = guesses(k).filter(q => !(G().hide || []).includes(q.k)).slice(0, 2); if (!Q.length) return "";
    const W = { sport: "Hast du Sport gemacht?", sozial: "Hast du Freunde oder Familie getroffen?", alk: "Hast du Alkohol getrunken?" };
    return `<div class="asks">${Q.map(q => `<div><span>${W[q.k]}<small>Gestern im Kalender: ${esc(q.t)}</small></span><button class="chip" data-ask="${q.k}|1">Ja</button><button class="chip" data-ask="${q.k}|0">Nein</button></div>`).join("")}</div>`;
  }
  const bindAsk = v => v.querySelectorAll("[data-ask]").forEach(b => { b.onclick = () => { const [a, x] = b.dataset.ask.split("|"); setFact(L.addDays(today(), -1), a, +x); render(); }; });

  // ---------------------------------------------------------------- Rückblick
  const MET = [["asleep", "Schlafdauer", hm], ["bed", "Eingeschlafen", clk], ["up", "Aufgewacht", clk], ["q", "Schlafwert", x => Math.round(x) + " von 100"], ["snore", "Schnarchen", x => Math.round(x) + " Min."], ["steps", "Schritte", num1], ["sport", "Sport zusammen", hm], ["km", "Strecke beim Sport", x => x.toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " km"]];
  const isTime = m => m === "bed" || m === "up";
  function chart(D, p, kind, met) {
    const P = TB.parts(kind, p), t = today(), M = MET.find(x => x[0] === met), S0 = P.map(a => TB.sum(D, a.from, a.to, a.from === t ? "" : t)[met]), val = S0.map(x => x == null ? null : met === "bed" ? (x + 720) % 1440 : x), X = val.filter(x => x != null); if (!X.length) return '<p class="empty">Für diesen Zeitraum ist noch nichts aufgezeichnet.</p>';
    let lo = 0, hi = Math.max(...X), step; if (isTime(met)) { lo = Math.floor(Math.min(...X) / 60) * 60; hi = Math.ceil(Math.max(...X) / 60) * 60; if (hi - lo < 120) hi = lo + 120; step = Math.ceil((hi - lo) / 240) * 60; hi = lo + Math.ceil((hi - lo) / step) * step; }
    else if (met === "asleep") { step = 120; hi = Math.max(480, Math.ceil(hi / 120) * 120); } else if (met === "q") { hi = 100; step = 50; } else { const r = Math.pow(10, Math.floor(Math.log10(Math.max(1, hi)))); step = [1, 2, 5, 10].map(m => m * r / 2).find(m => hi / m <= 4) || r; step = Math.max(1, step); hi = Math.max(step, Math.ceil(hi / step) * step); }
    const W = 640, H = 230, x0 = 88, y0 = 12, h = H - 40, w = (W - x0) / P.length, y = v => y0 + h - (v - lo) / (hi - lo) * h, ax = v => met === "asleep" ? v / 60 + " Std." : met === "sport" ? v + " Min." : met === "km" ? v + " km" : isTime(met) ? clk(met === "bed" ? v + 720 : v) : num1(v), every = kind === "m" ? 7 : 1; let g = "";
    for (let v = lo; v <= hi + .01; v += step) g += `<line x1="${x0}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="gr"/><text x="${x0 - 8}" y="${y(v) + 5}" text-anchor="end">${ax(v)}</text>`;
    P.forEach((a, i) => { const cx = x0 + w * (i + .5), v = val[i], bw = Math.max(4, Math.min(38, w - (w > 12 ? 6 : 2))); if (v != null) { const top = y(v), r = Math.min(4, bw / 2, y0 + h - top); g += isTime(met) ? `<circle cx="${cx}" cy="${top}" r="6" class="dt"/>` : v > lo ? `<path class="br" d="M${cx - bw / 2} ${y0 + h}V${top + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y0 + h}z"/>` : ""; }
      if (i % every === 0) g += `<text x="${cx}" y="${H - 6}" text-anchor="middle"${a.from <= t && t <= a.to ? ' class="nw"' : ""}>${esc(a.l)}</text>`; g += `<rect class="hit" x="${x0 + w * i}" y="0" width="${w}" height="${H}" data-b="${i}"><title>${esc(a.t + ": " + (v == null ? "nichts aufgezeichnet" : M[2](S0[i])))}</title></rect>`; });
    return `<svg class="tbc" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(M[1] + ", " + p.label)}">${g}</svg><p class="mute" id="cb" role="status">Tippe in das Diagramm für einzelne Werte.</p><details><summary>Als Liste</summary><ul class="list">${P.map((a, i) => S0[i] == null ? "" : `<li><span class="body">${esc(a.t)}</span><b class="amt">${esc(M[2](S0[i]))}</b></li>`).join("")}</ul></details>`;
  }
  const lead = { w: "zur Woche davor", m: "zum Monat davor", q: "zum Quartal davor", h: "zum Halbjahr davor", y: "zum Jahr davor" };
  function tile(met, a, b) {
    const M = MET.find(x => x[0] === met), v = a[met]; if (v == null) return ""; let c = ""; if (b[met] != null) { let d = Math.round(v - b[met]); if (isTime(met)) d = (d + 2160) % 1440 - 720; const u = isTime(met) || met === "asleep" || met === "snore" || met === "sport", n = Math.abs(d), t = u ? n >= 60 && met !== "snore" ? hm(n) : n + " Min." : num1(n) + (met === "km" ? " km" : ""); c = !d ? "wie davor" : t + (isTime(met) ? d > 0 ? " später" : " früher" : d > 0 ? " mehr" : " weniger"); } return `<div><b>${esc(M[2](v))}</b><small>${M[1]}</small>${c ? `<small class="mute">${esc(c)}</small>` : ""}</div>`;
  }
  PAGES.rueck = { t: "Rückblick", s: () => { const n = HEALTH.nights().length; return n ? n === 1 ? "Eine Nacht aufgezeichnet" : n + " Nächte aufgezeichnet" : "Schlaf, Schritte und Tage auswerten"; }, r: v => {
    HEALTH.read(); const D = full(), t = today(), p = TB.period(V1.k, V1.off, t), q = TB.period(V1.k, V1.off - 1, t), a = TB.sum(D, p.from, p.to, t), b = TB.sum(D, q.from, q.to, t), F = facts(), LK = TB.link(D, F.map(x => x[0]), L.addDays(t, -365)), days = V1.k === "w" || V1.k === "m" ? TB.parts("w", { from: p.from, to: p.to < t ? p.to : t }).reverse() : [];
    const cnt = (o, z, name, unit) => { const K = Object.keys(o).filter(k => (o[k].yes != null ? o[k].yes : o[k])).sort((x, y) => (o[y].yes != null ? o[y].yes - o[x].yes : o[y] - o[x])); return K.length ? `<ul class="list">${K.map(k => { const n = o[k].yes != null ? o[k].yes : o[k], w = z[k] ? z[k].yes != null ? z[k].yes : z[k] : 0, all1 = o[k].yes != null ? o[k].yes + o[k].no : a.n; return `<li><span class="body">${esc(name(k))}<small>davor ${w}</small></span><b class="amt">${n} von ${all1}</b></li>`; }).join("")}</ul><p class="mute">${unit}</p>` : ""; };
    v.innerHTML = `<div class="per" role="group" aria-label="Zeitraum">${TB.KINDS.map(k => `<button data-k="${k[0]}" aria-pressed="${V1.k === k[0]}">${k[1]}</button>`).join("")}</div>
      <div class="mnav"><button id="r0" aria-label="Zurückblättern">‹</button><b>${esc(p.label)}${p.sub ? `<small>${esc(p.sub)}</small>` : ""}</b><button id="r9" aria-label="Vorblättern"${V1.off >= 0 ? " disabled" : ""}>›</button></div>
      <div class="row"><button class="btn main" id="rt">${V1.off === 0 ? "Heute eintragen" : "Tag eintragen"}</button><button class="btn" id="rg">Gestern eintragen</button></div>
      ${a.n || a.stepDays || a.sport ? `<div class="nums">${MET.map(m => tile(m[0], a, b)).join("")}</div>${a.n || a.stepDays ? `<p class="mute">Durchschnitt aus ${a.n === 1 ? "einer Nacht" : a.n + " Nächten"}${a.stepDays ? " und " + (a.stepDays === 1 ? "einem Tag" : a.stepDays + " Tagen") + " mit Schritten" : ""}${b.n || b.stepDays ? ", im Vergleich " + lead[V1.k] : ""}.${a.sport ? " Sportzeit und Strecke sind zusammengezählt." : ""}</p>` : ""}` : ""}
      <div class="chips" role="group" aria-label="Was zeigt das Diagramm?">${MET.map(m => `<button class="chip" data-m="${m[0]}" aria-pressed="${V1.m === m[0]}">${m[1]}</button>`).join("")}</div>${chart(D, p, V1.k, V1.m)}
      ${Object.keys(a.cats).length ? `<h2>Nächte nach Kategorie</h2>${cnt(a.cats, b.cats, catName, "Gezählt werden Nächte, nicht einzelne Geräusche.")}` : ""}
      ${Object.keys(a.f).some(k => a.f[k].yes) ? `<h2>Tage</h2>${cnt(a.f, b.f, k => (F.find(x => x[0] === k) || [0, "Gelöschte Angabe"])[1], "Gezählt nur an Tagen, zu denen du Ja oder Nein eingetragen hast.")}` : ""}
      ${LK.length ? `<h2>Schlafdauer im Vergleich</h2><ul class="list">${LK.map(x => { const f = F.find(y => y[0] === x.k); return `<li><span class="body">${esc(f[1])}<small>${esc(hm(x.yes))} ${esc(f[2])} (${x.ny} Nächte), ${esc(hm(x.no))} ${esc(f[3])} (${x.nn} Nächte)</small></span></li>`; }).join("")}</ul><p class="mute">Aus den letzten zwölf Monaten. Das zeigt nur, was zusammen vorkam, nicht die Ursache.</p>` : ""}
      ${days.length ? `<h2>Einzelne Tage</h2><ul class="list">${days.map(d => { const n = TB.perDay(D.nights).find(x => TB.eve(x) === d.from), s1 = D.steps[d.from], x = (D.days[d.from] || {}).f || {}, y = F.filter(z => x[z[0]]).map(z => z[1]); return `<li><button class="body" data-d="${d.from}">${esc(L.wdm(d.from))}<small>${esc([s1 != null ? num1(s1) + " Schritte" : "", n ? "danach " + hm(n.asleep) + " Schlaf" + (n.parts.length > 1 ? " in " + n.parts.length + " Abschnitten" : "") : ""].concat(y).filter(Boolean).join(", ") || "Noch nichts eingetragen")}</small></button></li>`; }).join("")}</ul>` : ""}
      <h2>Aufbewahren</h2><p>Alles hier bleibt auf diesem Gerät, solange du es nicht unter „Sicherung“ freigibst, und wird nicht von selbst gelöscht. Geht das Handy verloren, hilft nur eine Sicherungsdatei. Darin sind auch Sport mit Strecken, Körperdaten, Rauchfrei, Reaktionstest und private Jubiläen, aber kein Zyklus. Die Tonaufnahmen speicherst du unter „Mehr“, „Sicherung“.</p><div class="row"><button class="btn" id="rs">Sicherung speichern</button><label class="btn">Sicherung laden<input type="file" id="rl" accept="application/json,.json"></label></div><div class="row"><button class="btn" id="rc">Als Tabelle speichern</button></div>`;
    v.querySelectorAll("[data-k]").forEach(x => { x.onclick = () => { V1.k = x.dataset.k; V1.off = 0; render(); }; }); v.querySelectorAll("[data-m]").forEach(x => { x.onclick = () => { V1.m = x.dataset.m; render(); }; }); v.querySelectorAll("[data-d]").forEach(x => { x.onclick = () => sheetDay(x.dataset.d); });
    $("r0").onclick = () => { V1.off--; render(); }; $("r9").onclick = () => { V1.off++; render(); }; $("rt").onclick = () => sheetDay(V1.off === 0 ? t : p.to); $("rg").onclick = () => sheetDay(L.addDays(t, -1));
    v.querySelectorAll("[data-b]").forEach(r => { const f = () => { $("cb").textContent = r.querySelector("title").textContent; v.querySelectorAll(".hit.on").forEach(x => x.classList.remove("on")); r.classList.add("on"); }; r.onclick = f; r.onpointerenter = f; });
    $("rs").onclick = () => saveFile("Schlaf-und-Tage_" + t + ".json", dump()); $("rl").onchange = e => load(e.target); $("rc").onclick = () => saveFile("Schlaf-und-Tage_" + t + ".csv", csv(D));
  } };

  // ---------------------------------------------------------------- Sicherung von Hand
  const dump = () => { const g = G(); return JSON.stringify({ app: "Familien-App", art: "schlaf-und-tage", version: 1, tag: today(), stats: g.stats, nt: g.nt || {}, clips: g.clips || {}, days: g.days || {}, steps: g.steps, own: g.own || [], hide: g.hide || [], sf: g.sf || null, rt: g.rt || [], jub: g.jub || [], sp: g.sp || {}, body: g.body || null }); };
  function load(inp) {
    const f = inp.files[0]; inp.value = ""; if (!f) return; if (DEMO) return toast("Mit Beispieldaten geht das nicht");
    f.text().then(restore);
  }
  function restore(t) {
      let o; try { o = JSON.parse(t.replace(/^\ufeff/, "")); } catch (e) { /* unten gemeldet */ } if (!o || o.art !== "schlaf-und-tage" || !o.stats) return toast("Das ist keine Sicherung von Schlaf und Tagen", 5000);
      const g = G(); let n = 0; const mix = (k, ok) => { g[k] = g[k] || {}; Object.keys(o[k] || {}).forEach(i => { if (g[k][i] == null && ok(i, o[k][i])) { g[k][i] = o[k][i]; n++; } }); }, obj = (i, x) => x && typeof x === "object";
      mix("stats", (i, x) => /^\d{8,16}$/.test(i) && obj(i, x) && (!x.s || L.isDay(x.s.day) && (!x.s.man || x.s.off > x.s.on) && x.s.on > 0 && x.s.off > 0 && x.s.asleep >= 0 && /^[wld]*$/.test(x.s.st || ""))); mix("nt", (i, x) => /^\d{8,16}$/.test(i) && obj(i, x)); mix("clips", (i, x) => /^\d{8,16}\/\d+\.wav$/.test(i) && obj(i, x)); mix("days", (i, x) => L.isDay(i) && obj(i, x)); mix("steps", (i, x) => L.isDay(i) && x >= 0 && typeof x === "number"); mix("sp", (i, x) => /^\d{10,14}[fh]?$/.test(i) && obj(i, x) && x.a > 0 && x.b > x.a && SP.KINDS.some(k => k[0] === x.k) && ["mv", "km", "up", "dn", "kc", "mx", "pa"].every(k => x[k] == null || x[k] >= 0) && (x.tr == null || Array.isArray(x.tr) && x.tr.every(Number.isFinite)) && (x.note == null || typeof x.note === "string"));
      if (o.body && typeof o.body === "object") { const b = SPORT.body(), w = o.body.w || {}; Object.keys(w).forEach(k => { if (L.isDay(k) && w[k] > 20 && w[k] < 400 && b.w[k] == null) { b.w[k] = +w[k]; n++; } }); ["h", "y"].forEach(k => { if (!b[k] && o.body[k] > 0) b[k] = +o.body[k]; }); if (!b.s && /^[mw]$/.test(o.body.s)) b.s = o.body.s; }
      g.own = (g.own || []).concat((o.own || []).filter(x => x && /^o[0-9a-f]+$/.test(x.id) && !(g.own || []).some(y => y.id === x.id)).map(x => ({ id: x.id, t: x.t === "d" ? "d" : "n", n: String(x.n).slice(0, 40) }))); n += FREI.restore(o.sf) + WACH.restore(o.rt) + JUBEL.restore(o.jub); const pl = (Array.isArray(o.pl) ? o.pl : []).filter(p => p && /^[\w-]{1,24}$/.test(p.id) && typeof p.n === "string" && p.n && ["erste", "home", "aus"].includes(p.kind) && !places().some(q => q.id === p.id || L.fold(q.n) === L.fold(p.n))); if (pl.length) { setPlaces(places().concat(pl)); n += pl.length; } keep(); render(); toast(n ? n + " Angaben zurückgeholt" : "Hier fehlt nichts aus dieser Sicherung", 5000);
  }
  function csv(D) {
    const N = {}; TB.perDay(D.nights).forEach(n => { N[TB.eve(n)] = n; }); const F = facts(), K = [...new Set(Object.keys(N).concat(Object.keys(D.steps), Object.keys(D.days)))].sort();
    return L.csv([["Tag", "Schritte", "Eingeschlafen", "Aufgewacht", "Schlaf Minuten", "Schlafwert", "Schnarchen Minuten", "Nacht"].concat(F.map(f => f[1]), "Notiz Tag", "Notiz Nacht")].concat(K.map(k => { const n = N[k], d = D.days[k] || {}, f = d.f || {}; return [k.split("-").reverse().join("."), D.steps[k] == null ? "" : D.steps[k], n ? time(n.on) : "", n ? time(n.off) : "", n ? n.asleep : "", n ? n.q : "", n ? n.snore : "", n ? n.cats.map(catName).join(", ") : ""].concat(F.map(x => f[x[0]] === 1 ? "ja" : f[x[0]] === 0 ? "nein" : ""), d.note || "", n ? ((G().nt || {})[n.id] || {}).note || "" : ""); })));
  }
  /** Tonaufnahmen mit lesbarem Namen: Nacht als Ordner, darin Zeitpunkt und Kategorie */
  const clipList = () => allClips().sort((a, b) => a.t - b.t).map(c => { const d = new Date(c.t), h = d.getHours(), k = clip(c.id, c.f).k, z = s => String(s).padStart(2, "0"); return { id: c.id, f: c.f, t: c.t, b: c.b || 0, n: "Nacht " + (h < 12 ? L.addDays(L.keyOf(d), -1) : L.keyOf(d)) + "/" + L.keyOf(d) + " " + z(h) + "-" + z(d.getMinutes()) + "-" + z(d.getSeconds()) + (k && k !== "nichts" ? " " + catName(k).replace(/[\\/:*?"<>|]/g, "") : "") + ".wav" }; });
  return { clipList, away, restore, mb, times, bindTimes, partList, bindParts, addSleep: add, hm, facts, setFact, night: sheetNight, day: sheetDay, ask, bindAsk, space, tidy, catsOf, catName };
})();
}
