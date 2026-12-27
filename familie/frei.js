"use strict";
/* Jubiläen für beliebige Anlässe und der Rauchfrei-Zähler.
   Gemeinsame Jubiläen liegen als „cfg“ mit jb:1 im Abgleich, private nur in HEALTH auf diesem Gerät. Rauchfrei liegt nur auf diesem Gerät, außer es ist für die Sicherung freigegeben. */
const JB = (() => {
  const L = typeof require === "function" && typeof module === "object" ? require("./logic.js") : FL, N = n => n.toLocaleString("de-DE");
  /** Tag plus Monate; am Monatsende der letzte vorhandene Tag */
  function mon(k, n) { const i = +k.slice(0, 4) * 12 + +k.slice(5, 7) - 1 + n, y = Math.floor(i / 12), m = i % 12, last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return String(y).padStart(4, "0") + "-" + String(m + 1).padStart(2, "0") + "-" + String(Math.min(+k.slice(8), last)).padStart(2, "0"); }
  /** Besondere Tage nach d in [from, to]: [{ k, t }]. Fallen zwei auf einen Tag, gewinnt der Zeitraum in Jahren oder Monaten. */
  function marks(d, from, to) {
    const by = {}, put = (k, t) => { if (k > d && k >= from && k <= to && !by[k]) by[k] = { k, t }; }, y0 = +d.slice(0, 4);
    for (let y = Math.max(1, +from.slice(0, 4) - y0); y <= +to.slice(0, 4) - y0; y++) put(mon(d, 12 * y), y === 1 ? "1 Jahr" : y + " Jahre");
    put(mon(d, 1), "1 Monat"); put(mon(d, 3), "3 Monate"); put(mon(d, 6), "Ein halbes Jahr"); put(L.addDays(d, 7), "1 Woche"); [100, 500].forEach(n => put(L.addDays(d, n), n + " Tage")); for (let n = Math.max(1, Math.floor(L.diff(d, from) / 1000)); n <= L.diff(d, to) / 1000; n++) put(L.addDays(d, 1000 * n), N(1000 * n) + " Tage");
    return Object.keys(by).sort().map(k => by[k]);
  }
  const next = (d, t) => marks(d, t, L.addDays(t < d ? d : t, 370))[0] || null, pl = (n, a, b) => n + " " + (n === 1 ? a : b);
  /** „3 Jahre, 2 Monate und 5 Tage“ */
  function span(d, t) { let m = 0; const y = Math.max(0, +t.slice(0, 4) - +d.slice(0, 4) - 1) * 12; for (m = y; mon(d, m + 1) <= t; m++); const X = [[Math.floor(m / 12), "Jahr", "Jahre"], [m % 12, "Monat", "Monate"], [L.diff(mon(d, m), t), "Tag", "Tage"]].filter(x => x[0]).map(x => pl(...x)); return X.length > 1 ? X.slice(0, -1).join(", ") + " und " + X[X.length - 1] : X[0] || "heute"; }
  /** Zähler: volle Tage und Stunden nach der Uhr an der Wand, damit die Zeitumstellung keine Stunde schluckt */
  function run(a, b) { const w = ms => ms - new Date(ms).getTimezoneOffset() * 6e4, h = Math.max(0, Math.floor((w(b) - w(a)) / 36e5)); return { d: Math.floor(h / 24), h: h % 24 }; }
  const saved = (a, b, cost) => Math.max(0, Math.round((b - a) / 864e5 * cost));
  /** Beginn und Unterbrechungen aus dem Gespeicherten: { start, B: [{ a, b, n }] } mit Beginn, letzter Zigarette und Anzahl.
      Gespeichert sind rauchfreie Zeiten (runs) und der Beginn der laufenden (since). Bis Version 1.34 gab es dazu Ausrutscher (slips), die den Zähler nicht verändert haben. */
  function pauses(f) {
    const R = f.runs || [], start = R.length ? R[0].a : f.since, B = R.map((r, i) => Object.assign({ a: r.b, b: i + 1 < R.length ? R[i + 1].a : f.since }, r.n ? { n: r.n } : {}));
    (f.slips || []).slice().sort((x, y) => x - y).forEach(s => { if (s < start || B.some(b => s >= b.a - 6e4 && s <= b.b + 6e4)) return; const l = B.find(b => b.old && s - b.b < 36e5 && s > b.b); if (l) l.b = s; else B.push({ a: s, b: s, old: 1 }); });
    return { start, B: join(B) };
  }
  /** Sortiert, Überschneidungen zusammengefasst */
  function join(B) { const O = []; B.slice().sort((x, y) => x.a - y.a || x.b - y.b).forEach(x => { const l = O[O.length - 1]; if (l && x.a <= l.b) { l.b = Math.max(l.b, x.b); if (x.n || l.n) l.n = Math.max(x.n || 0, l.n || 0); } else O.push(Object.assign({ a: x.a, b: x.b }, x.n ? { n: x.n } : {})); }); return O; }
  /** Beginn und Unterbrechungen zurückschreiben, so dass auch ältere Versionen sie richtig zählen */
  function withPauses(f, start, B) { let a = start; const runs = join(B).map(b => { const r = Object.assign({ a, b: b.a }, b.n ? { n: b.n } : {}); a = b.b; return r; }); return Object.assign({}, f, { since: a, runs, slips: [] }); }
  /** Bilanz seit dem Beginn: volle Tage, nicht geraucht, gespart. Ohne Anzahl zählt eine Unterbrechung mit der früheren Menge, mindestens mit einer Zigarette. */
  function sums(f, now) {
    const P = pauses(f), g = withPauses(f, P.start, P.B), S1 = g.runs.concat({ a: g.since, b: now }), rate = f.n || 0, D = ms => ms / 864e5, smoked = P.B.reduce((s, b) => s + (b.n || Math.max(1, Math.round(D(b.b - b.a) * rate))), 0), not = Math.max(0, D(now - P.start) * rate - smoked);
    return { P, since: g.since, runs: S1, days: S1.reduce((s, r) => s + run(r.a, r.b).d, 0), best: Math.max(...S1.map(r => run(r.a, r.b).d)), smoked, not: Math.floor(not), saved: rate ? Math.round(not / rate * f.cost) : S1.reduce((s, r) => s + saved(r.a, r.b, f.cost), 0) };
  }
  /** Was sich verändern kann. h: Stunden seit der letzten Zigarette, q: Quellen */
  const BODY = [
    [1 / 3, "20 Minuten", "Puls und Blutdruck sinken.", "WHO"],
    [24, "1 Tag", "Im Blut ist praktisch kein Nikotin mehr.", "CDC"],
    [48, "2 Tage", "Das Kohlenmonoxid im Blut ist nach zwölf Stunden bis wenigen Tagen so niedrig wie bei Menschen, die nicht rauchen. Riechen und Schmecken können besser werden.", "WHO, NHS, TK"],
    [72, "3 Tage", "Das Atmen kann leichter fallen, weil sich die Atemwege entspannen.", "NHS"],
    [168, "1 Woche", "Entzugserscheinungen sind meist nach einigen Tagen weitgehend verschwunden. Bei manchen dauert es länger.", "DKFZ"],
    [336, "2 bis 12 Wochen", "Der Kreislauf wird besser und die Lungenfunktion nimmt zu.", "WHO"],
    [1080, "Etwa 6 Wochen", "In einer kleinen Studie mit 28 Personen konnten die Teilnehmenden 45 Tage nach dem Aufhören Gerüche messbar besser unterscheiden und erkennen.", "Studie"],
    [2190, "1 bis 9 Monate", "Husten und Kurzatmigkeit lassen nach.", "WHO"],
    [8766, "1 Jahr", "Das Risiko für einen Herzinfarkt sinkt deutlich. Die WHO nennt für die koronare Herzkrankheit nach einem Jahr etwa die Hälfte des Risikos von Rauchenden, die CDC eine Halbierung des zusätzlichen Risikos nach drei bis sechs Jahren.", "WHO, CDC"],
    [43830, "5 bis 15 Jahre", "Das Schlaganfallrisiko sinkt auf das von Menschen, die nicht rauchen.", "WHO"],
    [87660, "10 Jahre", "Das Risiko für Lungenkrebs ist etwa halb so hoch wie bei Menschen, die weiter rauchen.", "WHO"]
  ].map(x => ({ h: x[0], n: x[1], t: x[2], q: x[3] }));
  const SRC = [["WHO", "https://www.who.int/news-room/q-a-detail/health-benefits-of-smoking-cessation"], ["CDC (USA)", "https://www.cdc.gov/tobacco/about/benefits-of-quitting.html"], ["NHS (Großbritannien)", "https://www.nhs.uk/better-health/quit-smoking/ready-to-quit-smoking/what-could-happen-when-you-quit-smoking"], ["Techniker Krankenkasse", "https://www.tk.de/techniker/gesundheit-und-medizin/behandlungen-und-medizin/sucht/rauchenentwoehnung-nach-der-letzten-zigarette-2015692"], ["Deutsches Krebsforschungszentrum", "https://www.dkfz.de/fileadmin/user_upload/Krebspraevention/Download/pdf/Infografiken_und_Faltblaetter/2026_10-hilfreiche-Tipps-damit-der-Rauchstopp-gelingt.pdf"], ["Studie zum Riechen", "https://avesis.gazi.edu.tr/yayin/f2b228b7-3222-4987-b47f-ff9c6a2550a3/smoking-cessation-improves-olfactory-functions"]];
  const api = { mon, marks, next, span, run, saved, pauses, withPauses, sums, BODY, SRC, pl }; if (typeof module === "object" && module.exports) module.exports = api; return api;
})();

if (typeof document !== "undefined") {
// ---------------------------------------------------------------- Jubiläen
window.JUBEL = (() => {
  const G = () => HEALTH.data(), list = () => all("cfg").filter(x => x.jb).concat((G().jub || []).map(x => Object.assign({ mine: true }, x))).sort((a, b) => a.t.localeCompare(b.t, "de"));
  const line = x => { const t = today(), n = JB.next(x.d, t); return x.d > t ? "in " + JB.span(t, x.d) : [x.d === t ? "heute" : "seit " + JB.span(x.d, t).replace(/Monate(?!n)/, "Monaten").replace(/Jahre(?!n)/, "Jahren").replace(/Tage(?!n)/, "Tagen"), n && (n.k === t ? "heute " + n.t : n.t + " am " + L.dm(n.k) + n.k.slice(0, 4))].filter(Boolean).join(", "); };
  function edit(x) {
    const o = x || { t: "", d: today(), show: false };
    form(x ? "Jubiläum ändern" : "Neues Jubiläum", `<label class="f">Was<input type="text" name="t" required maxlength="80" autocomplete="off" value="${esc(o.t)}" placeholder="z. B. In der neuen Wohnung"></label><label class="f">Seit wann, oder an welchem Tag<input type="date" name="d" required value="${esc(o.d)}"></label><label class="c"><input type="checkbox" name="show"${o.show ? " checked" : ""}> <span>Jeden Tag auf „Heute“ mitzählen<small>Sonst erscheint es dort nur an besonderen Tagen.</small></span></label><label class="c"><input type="checkbox" name="mine"${o.mine ? " checked" : ""}> <span>Nur für mich<small>Bleibt auf diesem Gerät und wird nicht abgeglichen.</small></span></label>`, d => {
      const y = { t: d.t.trim(), d: d.d, show: !!d.show }; if (!y.t || !L.isDay(y.d)) return false; if (x) drop(x); if (d.mine) { G().jub = (G().jub || []).concat(Object.assign({ id: x && x.mine ? x.id : "jb" + uid() }, y)); HEALTH.keep(); render(); } else put("cfg", Object.assign({ jb: 1 }, y), x && !x.mine ? x.id : "jb" + uid()); toast("Gespeichert");
    }, x ? () => { drop(x, true); render(); } : null);
  }
  /** Beim Wechsel zwischen privat und gemeinsam die alte Fassung entfernen */
  function drop(x, gone) { if (x.mine) { G().jub = (G().jub || []).filter(y => y.id !== x.id); HEALTH.keep(); } else if (gone || $("ff") && $("ff").elements.mine.checked) del(x.id); }
  PAGES.jubel = { t: "Jubiläen", s: () => { const n = list().length; return n ? n === 1 ? "Ein Anlass" : n + " Anlässe" : "Runde Tage und Jahrestage mitzählen"; }, r: v => {
    const X = list(); v.innerHTML = `<div class="row"><button class="btn main" id="jn">Neues Jubiläum</button></div>${X.length ? `<ul class="list">${X.map(x => `<li><button class="body" data-j="${esc(x.id)}">${esc(x.t)}<small>${esc(line(x))}${x.mine ? ", nur für dich" : ""}</small></button></li>`).join("")}</ul>` : '<p class="empty">Zum Beispiel der Tag, an dem ihr zusammengekommen seid, der Einzug oder ein neuer Anfang.</p>'}
      <p class="mute">Die App meldet sich nach 1 Woche, nach 1, 3 und 6 Monaten, nach 100 und 500 Tagen, alle 1.000 Tage und zu jedem Jahrestag. Diese Tage stehen auch im Kalender der App. Geburtstage trägst du am besten weiter als Termin ein.</p>`;
    $("jn").onclick = () => edit(null); v.querySelectorAll("[data-j]").forEach(b => { b.onclick = () => edit(list().find(x => x.id === b.dataset.j)); });
  } };
  const marksOn = k => list().flatMap(x => x.d === k && k > today() ? [{ x, t: "" }] : JB.marks(x.d, k, k).map(m => ({ x, t: m.t })));
  const row = (a, b) => `<button class="hint jub" data-open="mehr:jubel">${badge("jubel")}<span><b>${esc(a)}</b><small>${esc(b)}</small></span></button>`;
  return {
    onDay: k => marksOn(k).map(m => row(m.x.t, m.t ? m.t : "Heute ist es so weit")).join(""),
    card: () => { const t = today(), M = marksOn(t), on = new Set(M.map(m => m.x.id)); return M.map(m => row(m.x.t, "Heute: " + m.t)).concat(list().filter(x => x.show && !on.has(x.id)).map(x => row(x.t, line(x)))).join(""); },
    rem: days => { const t = today(); return list().flatMap(x => JB.marks(x.d, t, L.addDays(t, days)).map(m => ({ id: x.id, at: at0(m.k, "09:00"), t: x.t, x: "Heute: " + m.t, go: "mehr:jubel" }))); },
    restore: a => { let n = 0; (Array.isArray(a) ? a : []).forEach(x => { if (x && /^jb[\w-]+$/.test(x.id) && L.isDay(x.d) && x.t && !(G().jub || []).some(y => y.id === x.id)) { G().jub = (G().jub || []).concat({ id: x.id, t: String(x.t).slice(0, 80), d: x.d, show: !!x.show }); n++; } }); return n; }
  };
})();

// ---------------------------------------------------------------- Rauchfrei
window.FREI = (() => {
  const G = () => HEALTH.data(), F = () => { const f = G().sf; if (f && f.since && (f.slips || []).length) { const P = JB.pauses(f); G().sf = JB.withPauses(f, P.start, P.B); HEALTH.keep(); } return G().sf; }, keep = () => HEALTH.keep(), on = () => !!(F() && F().since && !F().off), dt = ms => { const d = new Date(ms); return L.keyOf(d) + "T" + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
  const runs = () => on() ? (F().runs || []).concat({ a: F().since, b: Date.now() }) : [], sums = () => JB.sums(F(), Date.now());
  const since = () => { const r = JB.run(F().since, Date.now()); return (r.d ? JB.pl(r.d, "Tag", "Tagen") + (r.d < 14 && r.h ? " und " : "") : "") + (r.d < 14 && (r.h || !r.d) ? JB.pl(r.h, "Stunde", "Stunden") : ""); };
  /** Tage, die ganz in einer rauchfreien Zeit liegen */
  const days = () => runs().flatMap(r => { const out = [], end = L.keyOf(new Date(r.b)), open = r.b > Date.now() - 6e4; for (let k = L.addDays(L.keyOf(new Date(r.a)), 1); k < end || open && k === end; k = L.addDays(k, 1)) out.push(k); return out; }), covers = k => days().includes(k);
  function edit() {
    const f = F() || {}, P = f.since ? JB.pauses(f) : { B: [] }, s = P.start || new Date(today() + "T00:00").getTime();
    form(on() ? "Zähler ändern" : "Rauchfrei begleiten", `<p class="mute">Mit welcher Zigarette hast du aufgehört? Ungefähr reicht.${P.B.length ? " Unterbrechungen danach änderst du im Verlauf." : ""}</p><div class="two"><label class="f">Tag<input type="date" name="a" required value="${dt(s).slice(0, 10)}"></label><label class="f">Uhrzeit<input type="time" name="at" required value="${dt(s).slice(11)}"></label></div><div class="two"><label class="f">Ausgaben pro Tag in €<input type="text" inputmode="decimal" name="c" required value="${esc(((f.cost == null ? 700 : f.cost) / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 }))}"></label><label class="f">Zigaretten pro Tag<input type="number" inputmode="numeric" name="n" min="0" max="100" value="${f.n == null ? 20 : f.n}"></label></div>
      <label class="c"><input type="checkbox" name="card"${f.card === false ? "" : " checked"}> Auf „Heute“ anzeigen</label><label class="c"><input type="checkbox" name="rem"${f.rem === false ? "" : " checked"}> <span>An besonderen Tagen melden<small>Auf dem Sperrbildschirm steht nicht, worum es geht.</small></span></label><p class="mute">Bleibt auf diesem Gerät, solange du es nicht unter „Sicherung“ freigibst.</p>`, d => {
      const a = new Date(d.a + "T" + d.at).getTime(), c = L.cents(d.c); if (!(a <= Date.now())) { toast("Der Zeitpunkt liegt noch in der Zukunft"); return false; } if (c == null || c < 0) { toast("Bitte einen Betrag eintragen"); return false; } if (P.B.length && a > P.B[0].a) { toast("Das liegt nach deiner ersten Unterbrechung. Ändere zuerst die im Verlauf.", 5000); return false; }
      G().sf = Object.assign(JB.withPauses(f, a, P.B), { cost: c, n: +d.n || 0, card: !!d.card, rem: !!d.rem }); keep(); if (d.rem) REMIND.need(); REMIND.soon(); render(); toast("Gespeichert");
    });
  }
  const when = ms => { const k = L.keyOf(new Date(ms)); return (k === today() ? "heute" : k === L.addDays(today(), -1) ? "gestern" : L.wdm(k)) + ", " + time(ms) + " Uhr"; }, lasts = ms => { const m = Math.max(0, Math.floor(ms / 6e4)); return m < 60 ? JB.pl(m, "Minute", "Minuten") : m < 2880 ? JB.pl(Math.floor(m / 60), "Stunde", "Stunden") : JB.pl(Math.floor(m / 1440), "Tag", "Tage"); };
  /** Tag und Uhrzeit getrennt und mit Knöpfen, denn die gemeinsame Auswahl von Datum und Uhrzeit ließ sich nicht auf jedem Gerät verstellen */
  const whenField = (id, label, ms) => { const x = dt(ms); return `<div id="${id}" class="when"><h3>${label}</h3><div class="chips wrap">${[["0", "Heute"], ["1", "Gestern"], ["2", "Vorgestern"]].map(c => `<button type="button" class="chip" data-wd="${c[0]}">${c[1]}</button>`).join("")}</div><div class="two"><label class="f">Tag<input type="date" data-w="d" required value="${x.slice(0, 10)}"></label><label class="f">Uhrzeit<input type="time" data-w="t" required value="${x.slice(11)}"></label></div><div class="chips step4">${[[-60, "−1 Std."], [-10, "−10 Min."], [10, "+10 Min."], [60, "+1 Std."]].map(c => `<button type="button" class="chip" data-wm="${c[0]}">${c[1]}</button>`).join("")}</div></div>`; };
  const whenRead = id => { const q = k => $(id).querySelector(`[data-w="${k}"]`).value; return q("d") && q("t") ? new Date(q("d") + "T" + q("t")).getTime() : NaN; };
  function whenBind(id, up) {
    const box = $(id), D = box.querySelector('[data-w="d"]'), T = box.querySelector('[data-w="t"]'), show = () => { box.querySelectorAll("[data-wd]").forEach(b => b.setAttribute("aria-pressed", D.value === L.addDays(today(), -b.dataset.wd))); up(); };
    box.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.wd) D.value = L.addDays(today(), -b.dataset.wd); else { const ms = whenRead(id), x = dt((isNaN(ms) ? Date.now() : ms) + b.dataset.wm * 6e4); D.value = x.slice(0, 10); T.value = x.slice(11); } show(); }); box.addEventListener("input", show); box.addEventListener("change", show); show();
  }
  /** Tage, an denen in einer Unterbrechung geraucht wurde */
  const daysOf = B => { const X = new Set(); B.forEach(b => { for (let k = L.keyOf(new Date(b.a)), i = 0; k <= L.keyOf(new Date(b.b)) && i < 400; k = L.addDays(k, 1), i++) X.add(k); }); return X; };
  /** Unterbrechungen speichern. Das Tagesprotokoll zieht mit: „Geraucht“ steht an diesen Tagen auf Ja und verschwindet wieder, wenn die Unterbrechung verschwindet. */
  function write(start, B, msg) { const was = daysOf(JB.pauses(F()).B), is = daysOf(B), f1 = k => (((G().days || {})[k] || {}).f || {}).rauch; G().sf = JB.withPauses(F(), start, B); was.forEach(k => { if (!is.has(k) && f1(k) === 1) NACHT.setFact(k, "rauch", null); }); is.forEach(k => { if (!was.has(k)) NACHT.setFact(k, "rauch", 1); }); keep(); HEALTH.later(); REMIND.soon(); render(); toast(msg, 5000); }
  /** Unterbrechung eintragen oder ändern. k: Tag aus dem Tagesprotokoll, i: Nummer einer vorhandenen */
  function slip(k, i) {
    const now = Date.now(), P = JB.pauses(F()), x = i == null ? null : P.B[i], at = x ? x.a : k && k !== today() ? new Date(k + "T20:00").getTime() : now, long = !!x && x.b > x.a;
    sheet(`<h2>${x ? "Unterbrechung ändern" : "Du hast geraucht"}</h2>${x ? "" : "<p>Das passiert vielen und macht die rauchfreie Zeit davor nicht ungeschehen.</p>"}<form id="sf1">${whenField("w1", "Wann war das?", at)}
      <label class="c"><input type="checkbox" id="sl"${long ? " checked" : ""}> <span>Es ging über längere Zeit<small>Dann trägst du auch ein, wann die letzte Zigarette war.</small></span></label><div id="wx"${long ? "" : ' class="hidden"'}>${whenField("w2", "Letzte Zigarette", x ? x.b : now)}</div>
      <label class="f">Wie viele Zigaretten? (freiwillig)<input type="number" inputmode="numeric" id="sn" min="1" max="2000" value="${x ? x.n || "" : ""}"></label><p id="sm" role="status"></p><div class="row stick">${x ? '<button type="button" class="btn bad" id="sd">Löschen</button>' : ""}<button type="button" class="btn" data-x>Abbrechen</button><button class="btn main">Speichern</button></div></form>`, () => {
      const rest = P.B.filter((y, j) => j !== i), get1 = () => { const a = whenRead("w1"), b = $("sl").checked ? whenRead("w2") : a, t = Date.now(); return { a, b, err: isNaN(a) || isNaN(b) ? "Bitte Tag und Uhrzeit eintragen." : a > t || b > t ? "Der Zeitpunkt liegt noch in der Zukunft." : b < a ? "Die letzte Zigarette liegt vor dem Beginn." : a < P.start ? "Dein Zähler beginnt erst " + when(P.start) + ". Liegt der Beginn früher, ändere ihn zuerst unter „Zähler ändern“." : "" }; };
      const up = () => { if (!$("sm")) return; $("wx").classList.toggle("hidden", !$("sl").checked); const z = get1(); $("sm").className = z.err ? "late" : ""; const last = z.err ? 0 : Math.max(z.b, ...rest.map(y => y.b)); $("sm").textContent = z.err || (last > z.b ? "Danach steht schon eine spätere Unterbrechung im Verlauf. Gezählt wird ab " + when(last) + "." : "Gezählt wird dann ab " + when(last) + ", also seit " + JB.pl(...(m => m < 60 ? [m, "Minute", "Minuten"] : m < 2880 ? [Math.floor(m / 60), "Stunde", "Stunden"] : [Math.floor(m / 1440), "Tag", "Tagen"])(Math.floor((Date.now() - last) / 6e4))) + "."); };
      whenBind("w1", up); whenBind("w2", up); $("sl").onchange = up; if (x) $("sd").onclick = () => { if (!confirm("Diese Unterbrechung löschen? Die Zeit zählt dann wieder als rauchfrei.")) return; closeSheet(); write(P.start, rest, "Gelöscht"); };
      $("sf1").onsubmit = e => { e.preventDefault(); const z = get1(); if (z.err) { up(); return toast(z.err, 5000); } const n = Math.max(0, Math.round(+$("sn").value || 0)); closeSheet(); write(P.start, rest.concat(Object.assign({ a: z.a, b: z.b }, n ? { n } : {})), "Eingetragen. Gezählt wird ab " + when(Math.max(z.b, ...rest.map(y => y.b))) + "."); };
    });
  }
  function urge() {
    sheet(`<h2>Es geht vorbei</h2><p>Ein starkes Verlangen dauert meist nur einige Minuten, höchstens etwa eine Viertelstunde. Das hilft vielen:</p><ul class="adv"><li><b>Aufschieben:</b> Warte zehn Minuten und entscheide dann neu.</li><li><b>Ausweichen:</b> Geh aus der Situation, in der du sonst geraucht hast.</li><li><b>Abhauen:</b> Verlass den Raum, wenn andere rauchen.</li><li><b>Ablenken:</b> Trink ein Glas Wasser, geh ein paar Schritte, ruf jemanden an.</li></ul><button class="btn main wide" id="u1">Geschafft</button><div class="row"><a class="btn" href="tel:08008313131">Beratung anrufen</a><button class="btn" data-x>Schließen</button></div><p class="mute">Die Rauchfrei-Beratung des Bundesinstituts für Öffentliche Gesundheit ist kostenlos: 0800 8313131, montags bis donnerstags 10 bis 22 Uhr, freitags bis sonntags 10 bis 18 Uhr.</p>`, () => { $("u1").onclick = () => { F().won = (F().won || 0) + 1; keep(); closeSheet(); render(); toast("Stark. Das war Nummer " + F().won + "."); }; });
  }
  function note(i) {
    const N = F().notes || [], x = N[i]; form(x ? "Beobachtung ändern" : "Was fällt dir auf?", `<label class="f">Beobachtung<textarea name="t" rows="3" required maxlength="500">${esc(x ? x.t : "")}</textarea></label><label class="f">Tag<input type="date" name="d" required max="${today()}" value="${x ? x.d : today()}"></label><p class="mute">Zum Beispiel Gerüche, Geschmack, Schlaf, Husten, Stimmung oder Appetit.</p>`, d => { const y = { d: d.d, t: d.t.trim() }; F().notes = (x ? N.map((z, j) => j === i ? y : z) : N.concat(y)).sort((a, b) => a.d < b.d ? -1 : 1); keep(); render(); }, x ? () => { F().notes = N.filter((z, j) => j !== i); keep(); render(); } : null);
  }
  const dayNo = d => L.diff(L.keyOf(new Date(F().since)), d);
  PAGES.rauchfrei = { t: "Rauchfrei", s: () => on() ? "Seit " + since() : "Beim Aufhören begleiten, nur für dich", r: v => {
    if (!on()) { const old = F() && F().since; v.innerHTML = `<p>Der Zähler zeigt dir, wie lange du schon nicht mehr rauchst, was du gespart hast und was sich im Körper verändern kann.</p><button class="btn main wide" id="fe">${old ? "Wieder einschalten" : "Einschalten"}</button><p class="mute">Alles bleibt auf diesem Gerät, solange du es nicht unter „Sicherung“ freigibst.</p>`; $("fe").onclick = () => { if (!old) return edit(); F().off = false; keep(); REMIND.soon(); render(); toast("Der Zähler läuft weiter"); }; return; }
    const f = F(), now = Date.now(), r = JB.run(f.since, now), H = (now - f.since) / 36e5, nx = JB.BODY.find(b => b.h > H), m = JB.next(L.keyOf(new Date(f.since)), today()), N = f.notes || [], hm = time(f.since), Z = sums(), B = Z.P.B;
    v.innerHTML = `<div class="big" style="margin-top:16px">${r.d}<small> ${r.d === 1 ? "Tag" : "Tage"} </small>${r.h}<small> Std. rauchfrei</small></div><p>Seit ${esc(L.wdm(L.keyOf(new Date(f.since))))}, ${hm} Uhr. ${r.h || !r.d ? `Um ${hm} Uhr ${r.d === 0 ? "ist der erste Tag" : "sind es " + (r.d + 1) + " volle Tage"}${r.d === 0 ? " geschafft" : ""}.` : ""}</p>
      ${B.length ? `<p>Seit dem Beginn am ${esc(L.wdm(L.keyOf(new Date(Z.P.start))))} sind es insgesamt ${JB.pl(Z.days, "voller rauchfreier Tag", "volle rauchfreie Tage")}, mit ${B.length === 1 ? "einer Unterbrechung" : B.length + " Unterbrechungen"}.</p>` : ""}
      <div class="nums"><div><b>${L.euro(Z.saved)}</b><small>gespart</small></div>${f.n ? `<div><b>${Z.not.toLocaleString("de-DE")}</b><small>Zigaretten nicht geraucht</small></div>` : ""}<div><b>${f.won || 0}-mal</b><small>Verlangen überstanden</small></div></div>
      ${m ? `<p>Als Nächstes: <b>${esc(m.t)}</b> ${esc(rel(m.k))}</p>` : ""}<div class="row"><button class="btn main" id="fu">Ich habe Verlangen</button><button class="btn" id="fs">Ich habe geraucht</button></div>
      ${B.length ? `<h2>Verlauf</h2><ul class="list">${Z.runs.flatMap((x, j) => [`<li><span class="body">${j === Z.runs.length - 1 ? "Rauchfrei seit " + esc(when(x.a)) : lasts(x.b - x.a) + " rauchfrei"}<small>${j === Z.runs.length - 1 ? "läuft, bisher " + lasts(x.b - x.a) : esc(when(x.a)) + " bis " + esc(when(x.b))}</small></span></li>`, B[j] ? `<li><button class="body" data-sp="${j}">Geraucht: ${esc(when(B[j].a))}${B[j].b > B[j].a ? " bis " + esc(when(B[j].b)) : ""}<small>${B[j].n ? JB.pl(B[j].n, "Zigarette", "Zigaretten") + ", " : ""}zum Ändern oder Löschen antippen</small></button></li>` : ""]).reverse().join("")}</ul><p class="mute">Längste Zeit am Stück: ${JB.pl(Z.best, "voller Tag", "volle Tage")}. Beim Gesparten und den nicht gerauchten Zigaretten sind die Unterbrechungen abgezogen.</p>` : ""}
      <h2>Deine Beobachtungen</h2>${N.length ? `<ul class="list">${N.map((x, i) => `<li><button class="body" data-nt="${i}">${esc(x.t)}<small>${esc(L.wdm(x.d))}${dayNo(x.d) >= 0 ? ", Tag " + (dayNo(x.d) || 1) : ""}</small></button></li>`).reverse().join("")}</ul>` : '<p class="empty">Halte fest, was du an dir bemerkst, zum Beispiel dass du Gerüche stärker wahrnimmst.</p>'}<div class="row"><button class="btn" id="fn">Beobachtung eintragen</button></div>
      <h2>Was sich im Körper verändern kann</h2><ul class="list steps">${JB.BODY.map(b => `<li class="${b.h <= H ? "ok" : b === nx ? "nx" : ""}"><i aria-hidden="true">${b.h <= H ? "✓" : ""}</i><span class="body">${esc(b.n)}${b === nx ? " <em>als Nächstes</em>" : ""}<small>${esc(b.t)}</small><small class="mute">${esc(b.q)}</small></span></li>`).join("")}</ul>
      <p class="mute">Das sind Durchschnittswerte. Bei dir kann es früher, später oder anders sein. Der Appetit nimmt oft zu, weil der Körper laut Techniker Krankenkasse etwa 200 Kilokalorien weniger am Tag verbraucht. Geht es dir nicht gut, sprich mit einer Arztpraxis.</p><p class="mute">Quellen: ${JB.SRC.map(s => `<a href="${s[1]}" target="_blank" rel="noopener">${esc(s[0])}</a>`).join(", ")}</p>
      <div class="row"><button class="btn" id="fe">Zähler ändern</button><button class="btn" id="fx">Ausschalten</button></div>`;
    $("fe").onclick = edit; $("fu").onclick = urge; $("fs").onclick = () => slip(); v.querySelectorAll("[data-sp]").forEach(b => { b.onclick = () => slip(null, +b.dataset.sp); }); $("fn").onclick = () => note(-1); v.querySelectorAll("[data-nt]").forEach(b => { b.onclick = () => note(+b.dataset.nt); });
    $("fx").onclick = () => { if (!confirm("Zähler ausschalten? Beginn, Verlauf und Beobachtungen bleiben gespeichert, du kannst ihn jederzeit wieder einschalten.")) return; f.off = true; keep(); REMIND.soon(); render(); };
  } };
  return {
    covers, days, slip,
    card: () => { if (!on() || F().card === false) return ""; const m = JB.marks(L.keyOf(new Date(F().since)), today(), today())[0]; return `<button class="hint jub" data-open="mehr:rauchfrei">${badge("rauchfrei")}<span><b>Rauchfrei seit ${esc(since())}</b><small>${esc(L.euro(sums().saved))} gespart${m ? ", heute um " + time(F().since) + " Uhr: " + esc(m.t) : ""}</small></span></button>`; },
    bind: () => { }, rem: days => { if (!on() || F().rem === false) return []; const t = today(); return JB.marks(L.keyOf(new Date(F().since)), t, L.addDays(t, days)).map(m => ({ id: "jbf", at: Math.max(at0(m.k, "09:00"), Math.min(F().since + L.diff(L.keyOf(new Date(F().since)), m.k) * 864e5, at0(m.k, "20:00"))), t: m.t + " geschafft", x: "Schau dir an, was sich getan hat.", go: "mehr:rauchfrei" })); },
    restore: s => { if (!s || typeof s !== "object" || F()) return 0; const ms = x => typeof x === "number" && x >= 0 && x <= Date.now(); if (!ms(s.since) || typeof s.cost !== "number") return 0; G().sf = { since: s.since, cost: s.cost, n: +s.n || 0, off: !!s.off, card: s.card !== false, rem: s.rem !== false, won: +s.won || 0, runs: (s.runs || []).filter(r => r && ms(r.a) && ms(r.b)).map(r => Object.assign({ a: r.a, b: r.b }, +r.n > 0 ? { n: +r.n } : {})), slips: (s.slips || []).filter(ms), notes: (s.notes || []).filter(x => x && L.isDay(x.d)).map(x => ({ d: x.d, t: String(x.t).slice(0, 500) })) }; return 1; }
  };
})();
}
