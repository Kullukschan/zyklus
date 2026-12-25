"use strict";
/* Vorhandene Arbeitszeiten und Steuer-Ausgaben übernehmen: aus Excel oder CSV mit Spaltenzuordnung, oder aus Protokollen, die Claude in unser Format bringt. Alles wird auf dem Gerät gelesen. */

// ------------------------------------------------------------------ Lesen und Deuten (ohne Oberfläche, testbar)
const IMP = (L => {
  const p2 = n => String(n).padStart(2, "0"), blank = v => v == null || String(v).trim() === "";
  const FIELDS = [["", "nicht verwenden"], ["note", "Notiz"], ["d", "Datum"], ["a", "Beginn"], ["b", "Ende"], ["h", "Stunden"], ["pause", "Pause"], ["ort", "Ort"], ["kind", "Art (Schule, Homeoffice …)"], ["job", "Tätigkeit"], ["zweck", "Anlass"], ["km", "Kilometer"], ["c", "Betrag"], ["t", "Bezeichnung der Ausgabe"], ["tx", "Steuer-Kategorie"], ["txp", "Anteil in Prozent"], ["bl", "Beleg"]];
  const WORDS = [["d", /^(datum|tag|date|am)\b|datum/], ["a", /^(beginn|start|anfang|von|kommen|arbeitsbeginn|uhrzeit|zeit|zeitraum)\b|beginn/], ["b", /^(ende|bis|schluss|gehen|arbeitsende)\b|ende$|\bbis$/], ["h", /^(dauer|stunden|arbeitszeit|std)\b/], ["pause", /pause/], ["h", /stunden|dauer|arbeitszeit|^(std|h)\b|std\.?$/], ["km", /\bkm\b|kilometer|entfernung|strecke/], ["c", /betrag|kosten|preis|summe|euro|€|brutto|ausgabe/], ["bl", /beleg|quittung|rechnung vorh/], ["txp", /anteil|prozent|%/], ["tx", /kategorie|steuer|rubrik|werbungskosten|anlage/], ["kind", /^art\b|homeoffice|arbeitsform|ortstyp|präsenz/], ["ort", /ort\b|adresse|wo\b|stätte|standort|ziel/], ["zweck", /anlass|zweck|grund/], ["job", /tätigkeit|aufgabe|projekt|fach\b|arbeit\b/], ["t", /bezeichnung|artikel|gegenstand|beschreibung|text|händler|was\b/], ["note", /notiz|bemerkung|kommentar|anmerkung|hinweis/]];

  /** Datum als JJJJ-MM-TT; auch unformatierte Excel-Zahlen. year hilft bei "23.12." */
  function day(v, year) {
    if (blank(v)) return null; const ok = (y, m, d) => { const k = y + "-" + p2(m) + "-" + p2(d), x = new Date(k + "T12:00"); return +y >= 1990 && +y < 2100 && !isNaN(x) && x.getDate() === +d && x.getMonth() + 1 === +m ? k : null; };
    if (typeof v === "number") return v > 32000 && v < 73000 ? new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 864e5).toISOString().slice(0, 10) : null;
    const s = String(v); let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return ok(m[1], m[2], m[3]);
    m = s.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4}|\d{2})?(?!\d)/) || s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) { const y = m[3] ? (m[3].length === 2 ? "20" + m[3] : m[3]) : year; return y ? ok(y, m[2], m[1]) : null; }
    m = s.toLowerCase().match(/(\d{1,2})\.?\s+([a-zä]{3,9})\.?\s*(\d{4})?/); if (m) { const i = ["jan", "feb", "mär", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "dez"].indexOf(m[2].slice(0, 3)); const y = m[3] || year; if (i >= 0 && y) return ok(y, i + 1, m[1]); } return null;
  }
  /** Uhrzeiten in einer Zelle, auch "7:40 - 13:10" */
  function clocks(v) {
    if (blank(v)) return []; if (typeof v === "number") { if (v >= 0 && v < 1 && v % 1) { const n = Math.round(v * 1440); return [p2(Math.floor(n / 60) % 24) + ":" + p2(n % 60)]; } if (v % 1 === 0 && v > 0 && v < 24) return [p2(v) + ":00"]; if (v < 24 && v > 0 && Math.round(v * 100) % 100 < 60) return [p2(Math.floor(v)) + ":" + p2(Math.round(v * 100) % 100)]; return []; }
    const s = String(v).replace(/\d{4}-\d\d-\d\d[T ]?/g, ""), r = [...s.matchAll(/(?<![\d.])([01]?\d|2[0-4])[:.]([0-5]\d)(?!\d|\.\d)/g)].map(m => p2(m[1] % 24) + ":" + m[2]); if (r.length) return r;
    return [...s.matchAll(/(?<!\d)([01]?\d|2[0-3])(?=\s*(?:uhr|h\b|-|–|bis|$))/gi)].map(m => p2(m[1]) + ":00").slice(0, 2);
  }
  const nmb = v => { if (typeof v === "number") return v; let s = String(v == null ? "" : v).replace(/[€\s]|eur(o)?|km|std\.?|stunden|h$|%|min(uten)?\.?/gi, ""); if (/,\d+$/.test(s)) s = s.replace(/\./g, "").replace(",", "."); else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ""); return /^-?\d+(\.\d+)?$/.test(s) ? +s : null; };
  /** Dauer in Minuten: "7:30", 7,5 oder "7 Std. 30 Min." */
  function minutes(v, isPause) {
    if (blank(v)) return null; const m = String(v).match(/^\s*(\d{1,3}):([0-5]\d)(?::\d\d)?\s*(h|std\.?)?\s*$/i) || String(v).match(/^\s*(\d{1,2})\s*(?:h|std\.?|stunden?)\s*(\d{1,2})\s*(?:m|min\.?|minuten)?\s*$/i); if (m) return +m[1] * 60 + +m[2];
    const n = nmb(v); if (n == null || n < 0) return null; if (/min/i.test(String(v)) || (isPause && n >= 5)) return Math.round(n); return n <= 24 ? Math.round(n * 60) : null;
  }
  const NOORT = "Ohne Ortsangabe", SUM = /^\s*(summe|gesamt(summe|zeit|dauer)?|total|zwischensumme|übertrag)(?![a-zäöüß])/i, OFF = /urlaub|krank|ferien|feiertag|\bfrei\b|abwesend/i;
  /** Art des Arbeitsorts aus Text; "" wenn unklar */
  function kindOf(s) { const x = L.norm(s); return /home|zu ?hause|daheim|heimarbeit|^ho$|häuslich/.test(x) ? "home" : /außerhalb|auf dem weg|^(im|in der) (bus|bahn|zug)|^unterwegs|auswärt|extern|dienstreise|fortbildung|tagung|ausflug|klassenfahrt|exkursion/.test(x) ? "aus" : /schule|gymnasium|büro|betrieb|erste t|präsenz|dienststelle|vor ort|kolleg|lehrerzimmer|sekretariat|verwaltung|^(raum )?[a-z]{0,2}\d{2,3}\b/.test(x) ? "erste" : ""; }
  /** Nachnamen anderer Personen kürzen, denn die Einträge landen in der gemeinsamen Tabelle */
  const shortNames = s => String(s == null ? "" : s).replace(/\b(Frau|Herrn?|Hr\.|Fr\.)(\s+(?:Dr\.\s+)?)([A-ZÄÖÜ])[a-zäöüß]+(?:-([A-ZÄÖÜ])[a-zäöüß]+)*(?=[^a-zäöüß]|$)/g, (m, a, g, c) => a + g + c + ".").replace(/\.\.(?!\.)/g, ".");
  function taxCat(s, t) { const x = L.norm(s), h = L.TAX.find(c => x && (x.includes(L.norm(c[0])) || L.norm(c[0]) === x)); return h ? h[0] : L.taxOf(s) || (/fahrt|reise/.test(x) ? "Reisekosten" : /handwerk/.test(x) ? "Handwerker" : /haushaltsnah/.test(x) ? "Haushaltshilfe und Garten" : /spende/.test(x) ? "Spenden und Beiträge" : /versicher/.test(x) ? "Versicherungen" : /kinder/.test(x) ? "Kinderbetreuung" : /gesundheit|krankheit|pflege/.test(x) ? "Gesundheitskosten" : "") || L.taxOf(t) || "Sonstiges"; }
  const proof = v => { const x = L.norm(v); return !x || /offen|\?|fehlt/.test(x) ? null : /^(nein|n|no|0|false|kein)/.test(x) ? "nein" : "ja"; };

  /** Kopfzeile finden und Spalten vorbelegen */
  function guess(rows) {
    let best = 0, top = -1; rows.slice(0, 25).forEach((r, i) => { const n = r.filter(c => typeof c === "string" && c.length < 60 && WORDS.some(w => w[1].test(L.norm(c)))).length; if (n > top) { top = n; best = i; } });
    const head = top >= 2 ? best : -1, w = Math.max(0, ...rows.slice(0, 500).map(r => r.length)), H = head >= 0 ? rows[head] : [], body = rows.slice(head + 1), used = {}, map = [];
    const smp = i => body.map(r => r[i]).filter(v => !blank(v)).slice(0, 30);
    for (let i = 0; i < w; i++) {
      const h = L.norm(H[i]), S = smp(i), okd = S.length && S.filter(v => day(v, 2000)).length > S.length * 0.6; let f = "";
      const hit = h && WORDS.find(x => x[1].test(h) && !used[x[0]] && (x[0] !== "d" || okd) && !(x[0] === "a" && S.length && !S.some(v => clocks(v).length)) && !(x[0] === "c" && S.length && !S.some(v => nmb(v) != null))); if (hit) f = hit[0]; else if (!h && okd && !used.d) f = "d";
      if (f && f !== "note") used[f] = 1; map.push(f);
    }
    if (!used.d) { for (let i = 0; i < w; i++) { const S = smp(i); if (S.length && S.filter(v => day(v)).length > S.length * 0.6) { map[i] = "d"; break; } } }
    return { head, map, width: w, oneWay: map.some((f, i) => f === "km" && /einfach|entfernung/.test(L.norm(H[i]))) };
  }
  /** Zeilen in Einträge umwandeln. o: head, map, who, year, kinds {Text: Art}, defKind, defOrt, oneWay, auto, tag */
  function convert(rows, o) {
    const work = [], money = [], bad = [], unknown = {}, H = o.head >= 0 ? rows[o.head] : []; let last = null, empty = 0; const neg = [];
    const col = {}; o.map.forEach((f, i) => { if (f) (col[f] = col[f] || []).push(i); });
    // Zeilen ohne Datum, Zeit und Betrag gehören zum Eintrag darüber
    if (col.a || col.h) {
      let base = -1; const has = (r, f) => (col[f] || []).some(c => !blank(r[c])), T = ["ort", "job", "zweck", "note"].flatMap(f => col[f] || []); rows = rows.slice();
      rows.forEach((r, i) => {
        if (i <= o.head || r.every(blank)) return; if (["d", "a", "b", "h", "c"].some(f => has(r, f)) || r.some(v => typeof v === "string" && SUM.test(v))) { base = (clocks(r[(col.a || [])[0]]).length || has(r, "h")) && !has(r, "c") ? i : -1; return; } if (base < 0 || !T.some(c => !blank(r[c]))) return;
        const B = rows[base] = rows[base].slice(); T.forEach(c => { const v = blank(r[c]) ? "" : String(r[c]).trim(); if (!v) return; const w = blank(B[c]) ? "" : String(B[c]).trim(); if (!w.split(/, |; /).includes(v)) B[c] = w ? w + (col.ort && col.ort.includes(c) ? ", " : "; ") + v : v; }); rows[i] = [];
      });
    }
    rows.forEach((r, i) => {
      if (i <= o.head) return; const val = f => { for (const c of col[f] || []) if (!blank(r[c])) return r[c]; return null; }, txt = f => (col[f] || []).map(c => r[c]).filter(v => !blank(v)).map(v => String(v).trim()).join(", ").slice(0, 800);
      if (r.every(blank)) return; const no = (why) => bad.push({ row: i + 1, why, text: r.filter(v => !blank(v)).map(v => String(v)).join(" · ").slice(0, 160) });
      if (r.some(v => typeof v === "string" && SUM.test(v))) { empty++; return; }
      const hasD = !blank(val("d")); let d = day(val("d"), o.year || (last && last.slice(0, 4))); if (d && last && !o.year && !/\d{4}|\.\d\d$/.test(String(val("d"))) && d < last && last.slice(5, 7) - d.slice(5, 7) > 6) d = +d.slice(0, 4) + 1 + d.slice(4); const A = clocks(val("a")), a = A[0] || null, b = col.b ? clocks(val("b"))[0] || null : A[1] || null, mins = minutes(val("h")), am = nmb(val("c")), art = txt("kind"), ort = txt("ort"), all = r.join(" ");
      if (!d && !hasD && ((a && b) || mins)) d = last; if (d) last = d;
      const timed = (a && b) || mins, money0 = am != null && am !== 0;
      if (!timed && !money0) { if (OFF.test(all)) { empty++; return; } if (!art && !ort) { if (hasD && !d) no("Datum nicht lesbar"); else if (a || b) no("Beginn oder Ende fehlt"); else if (col.c && !blank(val("c")) && am == null) no("Betrag nicht lesbar"); else empty++; return; } }
      if (!d) return no(hasD ? "Datum nicht lesbar" : "Datum fehlt");
      const note = (col.note || []).filter(c => !blank(r[c])).map(c => (blank(H[c]) || (col.note.length === 1 && /notiz|bemerk|komment|anmerk/i.test(H[c])) ? "" : String(H[c]).trim() + ": ") + String(r[c]).trim()).join(" · ").slice(0, 1000);
      if (timed || !money0) {
        const key = art || ort || (col.ort || col.kind ? NOORT : ""), pick = String((o.kinds || {})[key] || ""), pl = (o.places || []).find(p => pick ? "p:" + p.id === pick : L.fold(p.n) === L.fold(ort)); let k = pick.startsWith("p:") ? pl && pl.kind || "" : pick || kindOf(art) || (pl && pl.kind) || kindOf(ort); if (key && !(pl && !art) && !(o.kinds || {})[key]) unknown[key] = Object.assign(unknown[key] || { n: 0 }, { guess: k }); if (key && unknown[key]) unknown[key].n++; const sure = !!k; k = k || (key ? "aus" : o.defKind || "erste");
        if (!timed && !sure && !(o.kinds || {})[key]) return no("Keine Zeit und unklar, was für ein Ort");
        const job0 = txt("job"), km0 = nmb(val("km")), pz = minutes(val("pause"), true) || 0; let km = km0 && km0 > 0 ? km0 : null; if (km) km = L.r2(k === "home" ? 0 : k === "erste" ? (o.oneWay ? km : km / 2) : o.oneWay ? km * 2 : km) || null; if (!km && pl && pl.kind === k && k !== "home") km = pl.km || null; if (!km && k === "erste") km = o.defKm || null;
        const w = { d, a: a && b ? a : "", b: a && b ? b : null, pause: a && b ? pz : 0, who: o.who, kind: k, ort: (pick.startsWith("p:") && pl ? pl.n : ort || (key && key !== NOORT ? key : "")).slice(0, 120) || (k === "erste" ? o.defOrt : "") || { erste: "Betrieb", home: "Zu Hause", aus: "Auswärts" }[k], job: (job0.length > 80 ? "" : job0) || (pl && pl.job) || "", zweck: k === "aus" ? txt("zweck") : "", km, auto: k === "aus" && !!km && (km0 ? !!o.auto : !!(pl && pl.auto)), extra: false, h8: false, nd: k === "home" && !!o.nd, note: [pick.startsWith("p:") && pl && ort && L.fold(ort) !== L.fold(pl.n) ? ort : "", k === "aus" ? "" : txt("zweck"), job0.length > 80 ? job0 : "", note].filter(Boolean).join(" · ").slice(0, 1000) }; if (!(a && b)) w.min = mins || 0;
        const m = L.workMin(w); if (timed && !m) return no("Beginn, Ende und Pause passen nicht zusammen"); if (m > 16 * 60) return no("Mehr als 16 Stunden an einem Tag"); w.h8 = k === "aus" && m > 480; work.push(w);
      }
      if (money0) { const t = txt("t") || txt("zweck") || txt("job") || txt("tx") || "Ausgabe", tx = o.tag ? taxCat(txt("tx"), t) : ""; const pr = nmb(val("txp")); const x = { d, c: Math.round(Math.abs(am) * 100), t: t.slice(0, 120), cat: L.catOf(t, []), in: false, who: o.who, tx, txp: tx ? Math.min(100, Math.max(1, Math.round(pr == null ? 100 : pr <= 1 && pr > 0 ? pr * 100 : pr))) : null, bl: tx ? proof(val("bl")) : null, note }; if (am < 0) neg.push({ x, i, r }); else money.push(x); }
    });
    // Ausgaben mit Minus geschrieben: gemischt sind Minusbeträge vermutlich Erstattungen
    if (neg.length > money.length) neg.forEach(n => money.push(n.x)); else neg.forEach(n => bad.push({ row: n.i + 1, why: "Minusbetrag, vielleicht eine Erstattung", text: n.x.t }));
    return { work, money, bad: bad.sort((x, y) => x.row - y.row), empty, unknown };
  }
  /** Tagesprotokolle: "• 08:55–09:15 Uhr (20 Min.), Raum: Text" unter einer Überschrift mit Datum, "Eintrag 1 / Uhrzeit: …" oder {datum, eintraege: [{von, bis, …}]} */
  function protocol(s, j, o) {
    const work = [], bad = [], J = j && !Array.isArray(j) ? [j] : j || [], JOB = t => /\bIT\b/.test(t) ? "IT-Betreuung" : "";
    const add = (d, a, b, pause, min, ort, text, job) => {
      const t = shortNames(text).replace(/\s+/g, " ").trim(), pl = shortNames(ort).replace(/^Raum (?=[A-Z]?\d)/, "").trim(), no = why => bad.push({ row: null, why, text: (d || "") + " " + [pl, t].filter(Boolean).join(": ").slice(0, 200) }); if (!d) return no("Datum fehlt"); if (!(a && b) && !min) return no("Beginn oder Ende fehlt");
      const mp = (o.places || []).find(p => L.fold(p.n) === L.fold(pl)), k = mp ? mp.kind : kindOf(pl) || "erste", w = { d, a: a && b ? a : "", b: a && b ? b : null, pause: a && b ? pause || 0 : 0, who: o.who, kind: k, ort: pl.slice(0, 120) || { erste: o.defOrt || "Betrieb", home: "Zu Hause", aus: "Auswärts" }[k], job, zweck: "", km: k === "home" ? null : mp && mp.km || (k === "erste" ? o.defKm : null) || null, auto: k === "aus" && !!(mp && mp.km && mp.auto), extra: false, h8: false, nd: k === "home" && !!o.nd, note: t.slice(0, 1000) }; if (!(a && b)) w.min = min;
      if (!L.workMin(w)) return no("Beginn, Ende und Pause passen nicht zusammen"); work.push(w);
    }, T = v => clocks(v)[0] || null;
    if (J.length && J.every(x => x && Array.isArray(x.eintraege))) { J.forEach(x => x.eintraege.forEach(e => add(day(x.datum), T(e.von), T(e.bis), +e.pause_min || 0, +e.dauer_min || 0, e.ort, e.kurz || e.aufgabe || e.ziel, "IT-Betreuung"))); return { work, bad }; }
    let d = null, job = "", E = null; const end = () => { if (E) add(d, E.a, E.b, 0, 0, E.ort, E.t, job); E = null; };
    s.split(/\r?\n/).forEach(l => {
      l = l.replace(/^\ufeff/, "").trim(); if (/\t\s*\*\s*(\t|$)/.test(l)) return; let m = l.match(/^[•*-]\s*(\d{1,2}:\d\d)\s*(?:–|-|bis)\s*(\d{1,2}:\d\d)\s*Uhr(?:\s*\+\s*(\d+)\s*Min\.)?(?:\s*\(([^)]*)\))?,?\s*((?:[^:(]|\([^)]*\))*):\s*(.*)$/);
      if (m) { // Ist die genannte Dauer kürzer als die Spanne, war dazwischen Pause
        const q = (m[4] || "").match(/^(?:(\d+)\s*Std\.)?\s*(?:(\d+)\s*Min\.)?/), a = T(m[1]), b = T(m[2]), span = L.workMin({ a, b, pause: 0 }), dur = q ? (+q[1] || 0) * 60 + (+q[2] || 0) - (+m[3] || 0) : 0; add(d, a, b, dur > 0 && dur < span ? span - dur : 0, 0, m[5], m[6], job); if (m[3]) add(d, null, null, 0, +m[3], m[5], m[6] + " (zusätzliche Zeit ohne Uhrzeit)", job); return; }
      m = l.match(/^(.{0,60}?)\s+am\s+(?:mo|di|mi|do|fr|sa|so)[a-z]*,\s*(\d{1,2}\.\d{1,2}\.\d{4})/i); if (m) { end(); d = day(m[2]); job = JOB(m[1]) || job; return; }
      if (/^Eintrag \d+$/.test(l)) { end(); E = { ort: "", t: "" }; return; } if (/^Gesamtdauer/.test(l)) return end(); if (!E) return; m = l.match(/^(Uhrzeit|Einsatzort|Ort|Aufgabe):\s*(.*)$/); if (!m) return; if (m[1] === "Uhrzeit") { const c = clocks(m[2]); E.a = c[0] || null; E.b = c[1] || null; } else if (m[1] === "Aufgabe") E.t = m[2]; else E.ort = m[2];
    }); end(); return { work, bad };
  }
  /** Ergebnisse mehrerer Dateien zusammenführen; derselbe Eintrag aus zwei Dateien zählt einmal */
  function join(R) { const seen = (k, l) => { const S = new Set(); return l.filter(x => !S.has(k(x)) && S.add(k(x))); }; return { work: seen(wKey, R.flatMap(r => r.work)), money: seen(x => mKey(x) + "|" + x.who, R.flatMap(r => r.money)), bills: seen(bKey, R.flatMap(r => r.bills || [])), names: [...new Set(R.flatMap(r => r.names || []))], bad: R.flatMap(r => r.bad), empty: R.reduce((a, r) => a + r.empty, 0), unknown: {}, nd: R.some(r => r.nd) }; }
  /** Familien-Datei (familie_import 2): Arbeitstage, Buchungen und feste Posten mehrerer Personen. o.whoOf(Name) liefert die Kennung, null für gemeinsam, undefined für unbekannt */
  function family(j, o) {
    const L0 = k => (Array.isArray(j[k]) ? j[k] : []).filter(x => x && typeof x === "object"), work = [], money = [], bills = [], bad = [], names = new Set();
    const SHARED = /^(gemeinsam|g|beide)$/i, who = n => { n = String(n == null ? "" : n).trim(); if (SHARED.test(n)) return null; const w = o.whoOf(n); if (w === undefined) names.add(n || "ohne Namen"); return w; };
    const no = (x, why) => bad.push({ row: null, why, text: [x.datum || x.faellig_ab, x.text || x.ort, x.betrag].filter(v => v != null && v !== "").join(" · ").slice(0, 200) });
    const tax = x => { if (x.steuer === null || x.steuer === undefined) return {}; if (!x.steuer) return { tx: "", txp: null, bl: null }; const pr = nmb(x.anteil_prozent); return { tx: taxCat(x.steuer, x.text), txp: Math.min(100, Math.max(1, Math.round(pr == null ? 100 : pr))), bl: proof(x.beleg) }; };
    const base = x => { const n = nmb(x.betrag), w = who(x.person), t = String(x.text || "").trim().slice(0, 120); if (n == null || n <= 0) { no(x, "Betrag fehlt oder ist nicht lesbar"); return null; } if (!t) { no(x, "Bezeichnung fehlt"); return null; } const inc = x.art === "einnahme"; return Object.assign({ c: Math.round(n * 100), t, in: inc, cat: inc ? "Einnahme" : L.CATS.includes(x.bereich) ? x.bereich : L.catOf(t, []), who: w === undefined ? "?" + x.person : w }, inc ? {} : tax(x)); };
    const P = {}; L0("arbeitstage").forEach(x => { (P[x.person] = P[x.person] || []).push(x); });
    Object.keys(P).forEach(n => { const w = who(n); if (w === null) return P[n].forEach(x => no(x, "Arbeitszeit ohne Person")); const r = fromText(JSON.stringify({ kein_eigener_arbeitsplatz: j.kein_eigener_arbeitsplatz === true, arbeitszeiten: P[n] }), Object.assign({}, o, { who: w === undefined ? "?" + n : w }, w === o.who ? {} : { defKm: null, defOrt: "" })); work.push(...r.work); bad.push(...r.bad); });
    L0("buchungen").forEach(x => { const d = day(x.datum); if (!d) return no(x, "Datum fehlt oder ist nicht lesbar"); const b = base(x); if (!b) return; if (x.art === "erstattung") b.c = -b.c; money.push(Object.assign({ d }, b, { note: String(x.notiz || "").slice(0, 1000) })); });
    L0("feste_posten").forEach(x => { const due = day(x.faellig_ab), end = x.endet_am ? day(x.endet_am) : null, ev = +x.alle_monate || 1; if (!due || x.endet_am && !end) return no(x, "Datum fehlt oder ist nicht lesbar"); if (![1, 2, 3, 6, 12].includes(ev)) return no(x, "Abstand in Monaten kennt die App nicht"); if (x.art === "erstattung") return no(x, "Eine Erstattung kann kein fester Posten sein"); const b = base(x); if (b) bills.push(Object.assign(b, { every: ev, due, end })); });
    (j.offen || []).filter(x => typeof x === "string").forEach(x => bad.push({ row: null, why: "Noch offen", text: x.slice(0, 300) }));
    return { work, money, bills, bad, empty: 0, unknown: {}, nd: j.kein_eigener_arbeitsplatz === true, names: [...names] };
  }
  /** Antwort von Claude im JSON-Format oder Text mit [STEUER | …]-Markierungen */
  function fromText(src, o) {
    const s = String(src || ""), a = s.search(/[{[]\s*[{"]/), z = Math.max(s.lastIndexOf("}"), s.lastIndexOf("]")); let j = null; if (a >= 0 && z > a) try { j = JSON.parse(s.slice(a, z + 1)); } catch (e) { if (/"(arbeitszeiten|ausgaben|familie_import)"/.test(s)) throw new Error("Die Antwort ist unvollständig. Kopiere den ganzen JSON-Block."); }
    if (j && j.familie_import != null) { if (j.familie_import !== 2) throw new Error("Diese Importdatei ist neuer als die App. Bitte aktualisiere zuerst die App."); return family(j, o); }
    if (j && (Array.isArray(j.arbeitszeiten) || Array.isArray(j.ausgaben))) {
      const wk = ["datum", "beginn", "ende", "stunden", "pause_min", "ort", "art", "taetigkeit", "anlass", "km_gefahren", "notiz"], mk = ["datum", "betrag", "text", "kategorie", "anteil_prozent", "beleg", "notiz"];
      const R1 = (j.arbeitszeiten || []).filter(x => x && typeof x === "object"), R2 = (j.ausgaben || []).filter(x => x && typeof x === "object"), rows = (L0, k) => L0.map(x => k.map(f => typeof x[f] === "object" ? null : x[f]));
      const w = convert(rows(R1, wk), Object.assign({}, o, { head: -1, oneWay: false, auto: false, map: ["d", "a", "b", "h", "pause", "ort", "kind", "job", "zweck", "km", "note"] })), m = convert(rows(R2, mk), Object.assign({}, o, { head: -1, tag: true, map: ["d", "c", "t", "tx", "txp", "bl", "note"] }));
      // Angaben, die es nur in diesem Format gibt
      let i = 0; const skip = new Set(w.bad.map(b => b.row - 1)); R1.forEach((x, n) => { const e = w.work[i]; if (!e || skip.has(n) || day(x.datum) !== e.d) return; i++; if (e.kind === "home" && x.kein_eigener_arbeitsplatz != null) e.nd = !!x.kein_eigener_arbeitsplatz; e.extra = e.kind === "erste" && x.extra_gefahren === true; e.auto = e.kind === "aus" && x.eigenes_auto === true; });
      return { work: w.work, money: m.money, bad: w.bad.map(b => Object.assign(b, { row: null })).concat(m.bad.map(b => Object.assign(b, { row: null })), (j.offen || []).filter(x => typeof x === "string").map(x => ({ row: null, why: "Von Claude als offen gemeldet", text: x.slice(0, 300) }))), empty: 0, unknown: {}, nd: j.kein_eigener_arbeitsplatz === true };
    }
    const P = protocol(s, j, o);
    const money = [], bad = P.bad, work = P.work, Z = s.split(/\r?\n/); Z.forEach((l, li) => {
      const m = l.match(/\[\s*STEUER\s*\|([^\]]*)\]\s*(.*)/i); if (!m) return; const P = m[1].split("|").map(x => x.trim()); let t = m[2].replace(/[*_`|]+/g, " ").trim(); if (!t) for (let k = li + 1; k < li + 8 && /^\s+\S/.test(Z[k] || "") && !/STEUER\s*\|/.test(Z[k]); k++) t += (t ? " " : "") + Z[k].trim(); t = shortNames(t); if (/^JJJJ|^Jahr$/i.test(P[0])) return; let y = null, d = null, c = null, bl = null; const cat = [];
      P.forEach(p => { if (/^20\d\d$/.test(p)) y = p; else if (/^beleg/i.test(p)) bl = proof(p.replace(/^beleg\s*:?/i, "")); else if (!d && day(p, y)) d = day(p, y); else if (c == null && /\d/.test(p) && nmb(p) != null) c = nmb(p); else if (p && !/^(betrag|offen|unbekannt|-|\?)/i.test(p)) cat.push(p); });
      const ct = cat.join(" ").toLowerCase(), what = why => bad.push({ row: null, why, text: (cat.join(", ") + ": " + t + (d ? " (" + d + ")" : "")).slice(0, 300) });
      if (d && /homeoffice|tagespauschale/.test(ct)) return work.push({ d, a: "", b: null, min: 0, pause: 0, who: o.who, kind: "home", ort: /\(bus\)/.test(ct) ? "Bus" : "Zu Hause", job: "", zweck: "", km: null, auto: false, extra: false, h8: false, nd: !!o.nd, note: t.slice(0, 1000) });
      if (/einnahme|einkünfte|erstattung|freibetrag/.test(ct)) return what("Keine Ausgabe, bitte selbst prüfen"); if (/entfernungspauschale/.test(ct) && !c) return what("Rechnet die App aus deinen Tagen im Betrieb");
      if (!d || !c) return bad.push({ row: null, why: !d ? "Datum fehlt" : "Kein Betrag", text: (cat.join(", ") + ": " + t + (d ? " (" + d + ")" : "")).slice(0, 300) });
      money.push({ d, c: Math.round(Math.abs(c) * 100), t: (t.split(/(?<=[a-zß)])\. |: /)[0].length > 12 ? t.split(/(?<=[a-zß)])\. |: /)[0] : t || cat.join(", ") || "Ausgabe").slice(0, 120), cat: L.catOf(t, []), in: false, who: o.who, tx: taxCat(cat.join(" "), t), txp: 100, bl, note: "" });
    });
    return money.length || bad.length || work.length ? { work, money, bad, empty: 0, unknown: {} } : null;
  }
  const wKey = w => [w.d, w.min != null ? w.kind + w.min + L.fold(w.ort) + L.fold(w.job) : w.a + w.b, w.who].join("|"), mKey = m => m.ik || [m.d, m.c, L.fold(m.t), m.in ? "in" : ""].join("|");
  const bKey = b => [L.fold(b.t), b.who || "", b.every, !!b.in].join("|");
  /** Schon Vorhandenes aussortieren. Gleiche Zeilen innerhalb der Datei bleiben, wenn es sie noch nicht gibt. */
  function fresh(list, old, key) { const n = {}; old.forEach(x => { const k = key(x); n[k] = (n[k] || 0) + 1; }); return list.filter(x => { const k = key(x); if (n[k]) { n[k]--; return false; } return true; }); }
  /** CSV oder aus Excel kopierte Zellen */
  function parseCsv(s) {
    s = s.replace(/^\ufeff/, ""); const l1 = s.split(/\r?\n/).slice(0, 10).join("\n"), n = c => l1.split(c).length, sep = ["\t", ";", ","].sort((a, b) => n(b) - n(a))[0], R = [[]]; let c = "", q = false;
    for (let i = 0; i < s.length; i++) { const x = s[i]; if (q) { if (x === '"') { if (s[i + 1] === '"') { c += x; i++; } else q = false; } else c += x; } else if (x === '"' && !c) q = true; else if (x === sep) { R[R.length - 1].push(c); c = ""; } else if (x === "\n") { R[R.length - 1].push(c); c = ""; R.push([]); } else if (x !== "\r") c += x; }
    R[R.length - 1].push(c); return R.filter(r => r.some(v => v.trim())).map(r => r.map(v => v.trim()));
  }
  return { FIELDS, day, clocks, minutes, nmb, kindOf, taxCat, guess, convert, fromText, protocol, join, shortNames, NOORT, fresh, wKey, mKey, bKey, parseCsv };
})(typeof window === "undefined" ? require("./logic.js") : window.FL);
if (typeof module !== "undefined") module.exports = IMP;

// ------------------------------------------------------------------ Excel-Datei (.xlsx) ohne fremde Bibliothek
async function unzip(buf) {
  const d = new DataView(buf), u8 = new Uint8Array(buf); let e = buf.byteLength - 22; while (e >= 0 && d.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error("Das ist keine lesbare Excel-Datei.");
  const F = {}; let p = d.getUint32(e + 16, true); for (let i = d.getUint16(e + 10, true); i > 0; i--) { const nl = d.getUint16(p + 28, true), name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl)).replace(/^\//, ""); F[name] = { m: d.getUint16(p + 10, true), size: d.getUint32(p + 20, true), full: d.getUint32(p + 24, true), at: d.getUint32(p + 42, true) }; p += 46 + nl + d.getUint16(p + 30, true) + d.getUint16(p + 32, true); }
  return { names: Object.keys(F), text: async n => { const f = F[n]; if (!f) return null; if (f.full > 1.5e8) throw new Error("Die Tabelle ist zu groß."); const s = f.at + 30 + d.getUint16(f.at + 26, true) + d.getUint16(f.at + 28, true), raw = u8.subarray(s, s + f.size); if (f.m === 0) return new TextDecoder().decode(raw); return new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text(); } };
}
async function readXlsx(buf) {
  if (typeof DecompressionStream === "undefined") throw new Error("Dieses Gerät kann Excel-Dateien nicht öffnen. Speichere die Tabelle als CSV oder kopiere die Zellen hier hinein.");
  const z = await unzip(buf), xml = async n => { const t = await z.text(n); return t == null ? null : new DOMParser().parseFromString(t, "application/xml"); }, T = (n, t) => n ? [...n.getElementsByTagNameNS("*", t)] : [];
  const wb = await xml("xl/workbook.xml"); if (!wb) throw new Error(z.names.includes("EncryptedPackage") ? "Die Tabelle ist mit einem Kennwort geschützt." : "Das ist keine Excel-Tabelle im Format .xlsx."); const rel = {}; T(await xml("xl/_rels/workbook.xml.rels"), "Relationship").forEach(r => { const t = r.getAttribute("Target"); rel[r.getAttribute("Id")] = t[0] === "/" ? t.slice(1) : "xl/" + t; });
  const SS = T(await xml("xl/sharedStrings.xml"), "si").map(si => T(si, "t").filter(t => t.parentNode.localName !== "rPh").map(t => t.textContent).join("")), st = await xml("xl/styles.xml"), fmt = {}; T(st, "numFmt").forEach(f => { fmt[f.getAttribute("numFmtId")] = f.getAttribute("formatCode"); });
  const xf = T(T(st, "cellXfs")[0], "xf").map(x => { const i = +x.getAttribute("numFmtId"), c = (fmt[i] || "").replace(/"[^"]*"|\\.|\[(?!h|m|s)[^\]]*\]/gi, ""); return /\[h+\]|\[m+\]/i.test(c) || i === 46 ? "dur" : (i >= 14 && i <= 22) || i === 45 || i === 47 || /[dyhjt]|m{1,4}/i.test(c) && !/[0#?]/.test(c.replace(/\.0+/g, "")) ? "date" : ""; });
  const off = T(wb, "workbookPr").some(w => /^(1|true)$/.test(w.getAttribute("date1904") || "")) ? 1462 : 0, p2 = n => String(n).padStart(2, "0"), out = [];
  for (const s of T(wb, "sheet")) {
    const id = [...s.attributes].find(a => a.localName === "id" && a.prefix), doc = await xml(rel[id && id.value]); if (!doc) continue; const rows = [];
    T(doc, "row").forEach((r, ri) => { const n = (+r.getAttribute("r") || ri + 1) - 1; if (n > 20000) return; const R = rows[n] = []; T(r, "c").forEach((c, ci) => {
      const ref = (c.getAttribute("r") || "").replace(/\d/g, ""), i = ref ? [...ref].reduce((a, x) => a * 26 + x.charCodeAt(0) - 64, 0) - 1 : ci; if (i > 200) return; const t = c.getAttribute("t"), v = T(c, "v")[0]; let x = null;
      if (t === "inlineStr") x = T(c, "t").map(y => y.textContent).join(""); else if (v) { const y = v.textContent; if (t === "s") x = SS[+y]; else if (t === "str" || t === "d") x = y; else if (t === "b") x = y === "1" ? "ja" : "nein"; else if (t === "e") x = null; else { x = +y; const k = xf[+c.getAttribute("s") || 0]; if (k && isFinite(x)) { const m = Math.round(x * 1440); if (k === "dur") x = Math.floor(m / 60) + ":" + p2(m % 60); else { const day = Math.floor(m / 1440) + off, h = p2(Math.floor(m % 1440 / 60)) + ":" + p2(m % 60); x = x < 1 ? h : new Date(Date.UTC(1899, 11, 30) + day * 864e5).toISOString().slice(0, 10) + (m % 1440 ? " " + h : ""); } } } }
      R[i] = typeof x === "string" ? x.trim() : x; }); });
    const full = Array.from(rows, r => Array.from(r || [], x => x === undefined ? null : x)); if (full.some(r => r.some(x => x != null && x !== ""))) out.push({ name: s.getAttribute("name"), rows: full });
  }
  if (!out.length) throw new Error("In der Tabelle steht nichts."); return out;
}

// ------------------------------------------------------------------ Oberfläche
const ASK = `Ich möchte alles, was wir in diesem Projekt an Arbeitszeiten und steuerlich Relevantem dokumentiert haben, in meine Familien-App übernehmen. Geh dafür alle Protokolle, Dateien und Chats dieses Projekts durch, auch Markierungen wie [STEUER | …] und Sammeldateien wie steuer-relevant_JJJJ.md. Antworte mit genau einem JSON-Block:
\`\`\`json
{"arbeitszeiten":[{"datum":"JJJJ-MM-TT","beginn":"HH:MM","ende":"HH:MM","pause_min":0,"stunden":0,"ort":"","art":"erste Tätigkeitsstätte|Homeoffice|auswärts","taetigkeit":"","anlass":"","km_gefahren":0,"eigenes_auto":false,"extra_gefahren":false,"kein_eigener_arbeitsplatz":false,"notiz":""}],
"ausgaben":[{"datum":"JJJJ-MM-TT","betrag":0.00,"text":"","kategorie":"KATS","anteil_prozent":100,"beleg":"ja|nein|offen","notiz":""}],
"offen":["Was sich nicht eindeutig zuordnen lässt, mit Datum"]}
\`\`\`
Regeln: Nichts erfinden und nichts schätzen. Was nicht dokumentiert ist, lass weg oder leer. "stunden" nur, wenn Beginn und Ende fehlen. "km_gefahren" ist hin und zurück. "kein_eigener_arbeitsplatz" ist true, wenn ich zu Hause gearbeitet habe, weil im Betrieb kein eigener Arbeitsplatz dafür da ist. Nachnamen anderer Personen kürzt du auf den Anfangsbuchstaben. "extra_gefahren" ist true, wenn ich eigens hingefahren bin. Jeden Eintrag nur einmal nennen, auch wenn er an mehreren Stellen steht. Ausgaben ohne Datum oder Betrag kommen nach "offen".`;
const batches = () => { const B = {}; Object.keys(S.items).forEach(k => { const b = S.items[k].data && S.items[k].data.imp; if (b) (B[b] = B[b] || []).push(k); }); return Object.keys(B).sort((a, b) => b - a).map(b => ({ b, ids: B[b] })); };

function importSheet() {
  const B = batches().slice(0, 3);
  sheet(`<h2>Daten importieren</h2><h3>Aus Dateien</h3><p>Du kannst mehrere Dateien auf einmal wählen. Eingetragen wird erst nach deiner Bestätigung, die Dateien selbst bleiben unverändert.</p><ul class="adv"><li>Arbeitszeiten und Ausgaben: Excel (.xlsx), CSV, Protokolle als Text oder JSON</li><li>Termine: Kalenderdateien (.ics) und die Tagesmails von Cozi (.eml)</li></ul><div class="row"><label class="btn main">Dateien auswählen<input type="file" id="i1" multiple accept=".xlsx,.csv,.txt,.md,.json,.ics,.eml,text/calendar,message/rfc822,application/octet-stream,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label></div>
    <details><summary>So bekommst du die Termine aus Cozi</summary><ol class="steps"><li>Melde dich am Computer auf my.cozi.com an und geh auf „Settings“, dann „Shared Cozi Calendars“.</li><li>Stell „All“ auf „Shared“, tippe auf „View or send Cozi URL“ und kopiere die Adresse.</li><li>Öffne die Adresse im Browser. Er lädt eine Datei herunter, die auf .ics endet.</li><li>Wähle diese Datei hier aus. Stell die Freigabe in Cozi danach wieder ab, wenn du sie nicht mehr brauchst.</li></ol></details>
    <h3>Aus Sleep Cycle</h3><div class="row"><button class="btn" id="isc">Schlafdaten importieren</button></div>
    <h3>Aus Claude</h3><p>Kopiere den Auftrag in jedes Claude-Projekt, in dem du etwas dokumentiert hast. Die Antwort fügst du hier ein. Steuer-Markierungen und aus Excel kopierte Zellen gehen auch.</p><div class="row"><button class="btn" id="ic">Auftrag kopieren</button><button class="btn" id="io">Claude öffnen</button></div><label class="f">Einfügen<textarea id="it" rows="4"></textarea></label><p id="ie" class="late" role="alert"></p>
    ${B.length || KAL.runs().length ? `<h3>Frühere Importe</h3><ul class="list">${KAL.past()}${B.map(x => `<li><span class="body">${esc(L.wdm(L.keyOf(new Date(+x.b))))}, ${esc(time(+x.b))}<small>${x.ids.length === 1 ? "ein Eintrag" : x.ids.length + " Einträge"}</small></span><button class="btn small" data-ib="${esc(x.b)}">Rückgängig</button></li>`).join("")}</ul>` : ""}
    <div class="row"><button class="btn" data-x>Schließen</button><button class="btn main" id="iw">Weiter</button></div>`, s => {
    const err = m => { if ($("ie")) $("ie").textContent = m; };
    const text = t => { if (/BEGIN:VCALENDAR/i.test(t.slice(0, 400))) return void KAL.files([new File([t], "Kalender.ics")], err); const sc = SIMP.read(t); if (sc && sc.nights.length) { if (DEMO) throw new Error("Mit Beispieldaten geht das nicht."); return SLIMP.show([sc]); } const r = IMP.fromText(t, impOpts()); if (r) return previewSheet(r, null); const rows = IMP.parseCsv(t); if (rows.length < 2 || Math.max(...rows.map(x => x.length)) < 2) throw new Error("Darin erkenne ich weder eine Tabelle noch Einträge."); mapSheet([{ name: "", rows }], 0); };
    $("ic").onclick = () => { const t = ASK.replace("KATS", L.TAX.map(x => x[0]).join("|")); navigator.clipboard.writeText(t).then(() => toast("Kopiert. Jetzt im Claude-Projekt einfügen.", 4000), () => copy(t)); }; $("io").onclick = () => openUrl("https://claude.ai/projects"); $("isc").onclick = () => DEMO ? toast("Mit Beispieldaten geht das nicht") : SLIMP.open();
    $("iw").onclick = () => { if (!$("it").value.trim()) return err("Wähle eine Datei aus oder füge etwas ein."); try { text($("it").value); } catch (e) { err(e.message); } };
    $("i1").onchange = async e => {
      const F = [...e.target.files]; if (!F.length) return; err(""); try {
        const K1 = F.filter(KAL.is); if (K1.length) { if (K1.length < F.length) throw new Error("Bitte wähle Termine und Tabellen getrennt aus."); await KAL.files(F, err); return; }
        const R = []; for (const f of F) {
          if (f.size > 3e7) throw new Error("Die Datei ist zu groß."); const buf = await f.arrayBuffer(), h = new Uint8Array(buf.slice(0, 4)); if (!$("i1")) return;
          if (h[0] === 0x50 && h[1] === 0x4b) { if (F.length > 1) throw new Error("Bitte wähle Excel-Tabellen einzeln aus."); const sh = await readXlsx(buf); if ($("i1")) mapSheet(sh, 0); return; } if (h[0] === 0xd0 && h[1] === 0xcf) throw new Error("Das ist das alte Excel-Format oder eine geschützte Datei. Speichere sie in Excel ohne Kennwort als .xlsx.");
          let t; try { t = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch (x) { t = new TextDecoder("windows-1252").decode(buf); } if (F.length === 1) return text(t);
          R.push(IMP.fromText(t, impOpts()) || { work: [], money: [], bad: [{ row: null, why: "Darin erkenne ich keine Einträge", text: f.name }], empty: 0 });
        } previewSheet(IMP.join(R), null);
      } catch (x) { err(x.message || "Die Datei ließ sich nicht lesen."); } finally { e.target.value = ""; }
    };
    s.querySelectorAll("[data-kb]").forEach(b => { b.onclick = () => KAL.undo(b.dataset.kb); });
    s.querySelectorAll("[data-ib]").forEach(b => { b.onclick = () => { const x = batches().find(y => y.b === b.dataset.ib); if (!x || !confirm("Alle " + x.ids.length + " Einträge aus diesem Import wieder entfernen, auch später geänderte?")) return; closeSheet(); putMany(x.ids.map(id => ({ id, del: true }))); toast("Import entfernt"); }; });
  });
}
const impOpts = () => { const P = places(), E1 = P.filter(p => p.kind === "erste"), e = E1.length === 1 ? E1[0] : null, h = P.find(p => p.kind === "home"); return { who: S.me, places: P, whoOf: n => { const p = persons().find(x => L.fold(x.name) === L.fold(n)); return p ? p.id : undefined; }, defKind: "erste", defOrt: e ? e.n : "", defKm: e ? e.km : null, nd: !!(h && h.nd), tag: true }; };

/** Spalten zuordnen. X: Tabellenblätter, n: gewähltes Blatt, o: schon getroffene Auswahl beim Zurückgehen */
function mapSheet(X, n, o) {
  const R = X[n].rows, g = o || Object.assign(impOpts(), IMP.guess(R), { auto: true, kinds: {} }), H = g.head >= 0 ? R[g.head] : [], ym = /20\d\d/.exec(X[n].name); if (ym && !g.year) g.year = ym[0];
  const smp = i => R.slice(g.head + 1).map(r => r[i]).filter(v => v != null && v !== "").slice(0, 2).map(v => String(v).slice(0, 28).replace(".", typeof v === "number" ? "," : ".")).join(", "), cols = g.map.map((f, i) => ({ f, i, s: smp(i) })).filter(c => c.s || c.f);
  const line = c => `<label class="mapc"><span>${esc(H[c.i] == null || H[c.i] === "" ? "Spalte " + (c.i + 1) : H[c.i])}<small>${esc(c.s)}</small></span><select data-c="${c.i}">${opts(IMP.FIELDS, c.f)}</select></label>`, rest = cols.filter(c => !c.f);
  sheet(`<h2>Was steht in welcher Spalte?</h2>${X.length > 1 ? `<label class="f">Tabellenblatt<select id="ms1">${opts(X.map((x, i) => [i, x.name]), n)}</select></label>` : ""}<label class="f">Überschriften stehen in Zeile<select id="mh">${opts([[-1, "keine Überschriften"]].concat(R.slice(0, 25).map((r, i) => [i, (i + 1) + ": " + (r.filter(v => v != null && v !== "").slice(0, 3).join(", ").slice(0, 36) || "leer")])), g.head)}</select></label>
    <p class="mute">Für Arbeitszeiten brauche ich Datum und Zeiten oder Stunden, für Ausgaben Datum und Betrag. Beides darf in derselben Tabelle stehen.</p>${cols.filter(c => c.f).map(line).join("")}${rest.length ? `<details${cols.length - rest.length < 2 ? " open" : ""}><summary>${rest.length} weitere Spalten</summary>${rest.map(line).join("")}<div class="row"><button type="button" class="btn small" id="mn3">Alle als Notiz behalten</button></div></details>` : ""}
    <div id="mk1"><h3>Kilometer</h3><label class="f">In der Tabelle steht<select id="mw">${opts([["", "hin und zurück"], ["1", "die einfache Strecke"]], g.oneWay ? "1" : "")}</select></label><label class="c"><input type="checkbox" id="mu"${g.auto ? " checked" : ""}> <span>Auswärts bin ich mit dem eigenen Auto gefahren</span></label></div>
    <label class="f">Wer<select id="mp1">${opts(persons().map(p => [p.id, p.name]), g.who)}</select></label><div id="mt1"><label class="c"><input type="checkbox" id="mg1"${g.tag ? " checked" : ""}> <span>Alle Ausgaben für die Steuer markieren</span></label></div>
    <div class="row"><button class="btn" data-x>Abbrechen</button><button class="btn main" id="mo">Vorschau</button></div>`, s => {
    sheetGuard = true; const sel = [...s.querySelectorAll("[data-c]")], up = () => { sel.forEach(x => { g.map[+x.dataset.c] = x.value; }); $("mk1").classList.toggle("hidden", !g.map.includes("km")); $("mt1").classList.toggle("hidden", !g.map.includes("c")); }; up();
    sel.forEach(x => { x.onchange = up; }); if ($("ms1")) $("ms1").onchange = () => mapSheet(X, +$("ms1").value); if ($("mn3")) $("mn3").onclick = () => { sel.forEach(x => { if (!x.value) x.value = "note"; }); up(); };
    $("mh").onchange = () => { const h = +$("mh").value, y = IMP.guess(h >= 0 ? R.slice(h) : R); mapSheet(X, n, Object.assign(g, { head: h, map: h >= 0 ? y.map : g.map })); };
    $("mo").onclick = () => { up(); if (!g.map.includes("d")) return toast("Bitte zuerst die Spalte mit dem Datum zuordnen", 4000); if (!["a", "h", "c", "ort", "kind"].some(f => g.map.includes(f))) return toast("Bitte Beginn, Stunden oder Betrag zuordnen", 4000);
      Object.assign(g, { oneWay: !!$("mw").value, auto: $("mu").checked, who: $("mp1").value, tag: $("mg1").checked }); previewSheet(IMP.convert(R, g), { X, n, g, R }); };
  });
}
/** Namen aus der Datei, die es in der App nicht gibt, einmal zuordnen */
function nameSheet(r, m) {
  sheet(`<h2>Wer ist wer?</h2><p>Diese Namen aus der Datei kenne ich nicht.</p>${r.names.map((n, i) => `<label class="f">${esc(n)}<select data-nm="${i}">${opts([["", "bitte wählen"]].concat(persons().map(p => [p.id, p.name])), "")}</select></label>`).join("")}<div class="row"><button class="btn" data-x>Abbrechen</button><button class="btn main" id="nw">Weiter</button></div>`, s => {
    $("nw").onclick = () => { const S1 = [...s.querySelectorAll("[data-nm]")]; if (S1.some(x => !x.value)) return toast("Bitte ordne zuerst alle Namen zu", 4000); const M = {}; S1.forEach(x => { M["?" + r.names[+x.dataset.nm]] = x.value; }); r.work.concat(r.money, r.bills || []).forEach(x => { if (M[x.who]) x.who = M[x.who]; }); r.names = []; previewSheet(r, m); };
  });
}
/** Zeigen, was eingetragen würde. m: Zuordnung, fehlt bei Text von Claude */
function previewSheet(r, m) {
  if (r.names && r.names.length) return nameSheet(r, m);
  const old = all("work").filter(w => !isOpen(w)), W0 = IMP.fresh(r.work, old, IMP.wKey), W = W0.filter((w, i) => w.min !== 0 || !old.concat(W0).some((x, n) => x !== w && x.d === w.d && x.kind === w.kind && x.who === w.who && (x.min !== 0 || n < old.length + i))), noKm = W.some(w => w.kind === "erste" && !w.km), H = W.filter(w => w.kind === "home"), E1 = places().filter(p => p.kind === "erste"), M = IMP.fresh(r.money, all("money"), IMP.mKey), BL = IMP.fresh(r.bills || [], all("bill"), IMP.bKey), dup = r.work.length + r.money.length + (r.bills || []).length - W.length - M.length - BL.length, U = m ? Object.keys(r.unknown).sort((a, b) => !!r.unknown[a].guess - !!r.unknown[b].guess || r.unknown[b].n - r.unknown[a].n) : [], n = W.length + M.length + BL.length, KP = [...new Set(W.filter(w => w.kind === "erste" && !w.km).map(w => w.who))], multi = new Set(r.work.concat(r.money, r.bills || []).map(x => x.who)).size > 1, byWho = X => { const T = {}; X.forEach(x => { const k = x.who || ""; T[k] = T[k] || { n: 0, c: 0 }; T[k].n++; T[k].c += x.in ? 0 : x.c || 0; }); return Object.keys(T).sort((a, b) => !a - !b).map(k => [wname(k), T[k].n, T[k].c]); }, tot = {}; M.forEach(x => { const k = x.in ? "Einnahmen" : x.tx || (multi ? "nicht für die Steuer" : "ohne Markierung"); tot[k] = (tot[k] || 0) + x.c * (x.tx ? x.txp : 100) / 100; });
  const span = a => { const d = a.map(x => x.d).sort(); return d.length ? L.dm(d[0]) + d[0].slice(0, 4) + " bis " + L.dm(d[d.length - 1]) + d[d.length - 1].slice(0, 4) : ""; }, days = k => new Set(W.filter(w => w.kind === k).map(w => w.d)).size, full = d => L.dm(d) + d.slice(0, 4);
  sheet(`<h2>${n ? "Das würde eingetragen" : "Nichts Neues gefunden"}</h2>${W.length ? `<h3>${W.length === 1 ? "Eine Arbeitszeit" : W.length + " Arbeitszeiten"}</h3><p>${esc(span(W))}, zusammen ${L.hm(W.reduce((a, w) => a + L.workMin(w), 0)).replace(/\.$/, "")}.${U.some(k => !r.unknown[k].guess) ? "" : ` Tage: ${days("erste")} im Betrieb, ${days("home")} Homeoffice, ${days("aus")} auswärts.`}</p>` : ""}
    ${multi && W.length ? `<p class="mute">${byWho(W).map(x => esc(x[0]) + ": " + x[1]).join(", ")}</p>` : ""}${noKm && !multi && E1.length > 1 ? `<label class="f">Diese Tage im Betrieb gehören zu<select id="ps">${opts([["", "keiner davon"]].concat(E1.map((p, i) => [i, p.n])), "")}</select></label>` : ""}${noKm && multi ? KP.map((k, i) => `<label class="f">Einfache Entfernung zum Betrieb in km, ${esc(pname(k))}<input type="text" inputmode="decimal" data-pk="${i}"></label>`).join("") + '<p class="mute">Gilt für alle Tage im Betrieb ohne Entfernung. Du kannst die Felder auch leer lassen.</p>' : noKm ? '<label class="f">Einfache Entfernung zum Betrieb in km<input type="text" inputmode="decimal" id="pk"><small>Gilt für alle Tage im Betrieb ohne Entfernung. Du kannst das Feld auch leer lassen.</small></label>' : ""}${H.length ? `<label class="c"><input type="checkbox" id="pn"${r.nd || H.some(w => w.nd) ? " checked" : ""}> <span>Für die Arbeit zu Hause habe ich im Betrieb keinen eigenen Arbeitsplatz<small>Dann zählen Homeoffice-Tage auch, wenn du am selben Tag dort warst.</small></span></label>` : ""}
    ${U.length ? `<details${U.some(k => !r.unknown[k].guess) ? " open" : ""}><summary>Orte zuordnen (${U.length})</summary>${U.slice(0, 60).map((k, i) => `<label class="mapc"><span>${esc(k)}<small>${r.unknown[k].n}-mal${r.unknown[k].guess ? "" : ', <b class="late">bitte wählen</b>'}</small></span><select data-u="${i}">${opts((m.g.kinds[k] || r.unknown[k].guess ? [] : [["", "wählen"]]).concat([["erste", "Betrieb"], ["home", "Homeoffice"], ["aus", "Auswärts"]], places().filter(p => p.kind !== "home").map(p => ["p:" + p.id, p.n])), m.g.kinds[k] || r.unknown[k].guess)}</select></label>`).join("")}<div class="row"><button class="btn small" id="pu">Zuordnung übernehmen</button>${U.filter(k => !r.unknown[k].guess).length > 1 ? '<button class="btn small" id="pa">Alle offenen: Betrieb</button>' : ""}</div></details>` : ""}
    ${W.length ? `<details><summary>Arbeitszeiten ansehen</summary><ul class="list">${W.slice(0, 40).map(w => `<li><span class="body">${esc(full(w.d))}, ${esc(w.ort)}<small>${multi ? esc(pname(w.who)) + " · " : ""}${esc(workLine(w))}${w.km ? ", " + String(w.km).replace(".", ",") + " km" : ""}</small></span><b class="amt">${w.min === 0 ? "" : L.hm(L.workMin(w))}</b></li>`).join("")}</ul>${W.length > 40 ? `<p class="mute">und ${W.length - 40} weitere</p>` : ""}</details>` : ""}
    ${M.length ? `<h3>${M.some(x => x.in || x.c < 0) ? (M.length === 1 ? "Eine Buchung" : M.length + " Buchungen") : M.length === 1 ? "Eine Ausgabe" : M.length + " Ausgaben"}</h3><p>${esc(span(M))}</p><ul class="list">${Object.keys(tot).map(k => `<li><span class="body">${esc(k)}</span><b class="amt">${E(tot[k])}</b></li>`).join("")}</ul><details><summary>Ausgaben ansehen</summary><ul class="list">${M.slice(0, 40).map(x => `<li><span class="body">${esc(x.t)}<small>${esc([full(x.d), multi ? wname(x.who) : "", x.tx, x.bl === "ja" ? "Beleg vorhanden" : ""].filter(Boolean).join(" · "))}</small></span><b class="amt">${E(x.c)}</b></li>`).join("")}</ul>${M.length > 40 ? `<p class="mute">und ${M.length - 40} weitere</p>` : ""}</details><p class="mute">${M.some(x => x.c < 0) ? "Erstattungen sind schon abgezogen. " : ""}Die Ausgaben zählen auch unter „Geld und Budget“ im jeweiligen Monat.</p>` : ""}
    ${multi && M.length ? `<h3>Ausgaben nach Person</h3><ul class="list">${byWho(M.filter(x => !x.in)).map(x => `<li><span class="body">${esc(x[0])}<small>${x[1] === 1 ? "eine Buchung" : x[1] + " Buchungen"}</small></span><b class="amt">${E(x[2])}</b></li>`).join("")}</ul>` : ""}${BL.length ? `<h3>${BL.length === 1 ? "Ein fester Posten" : BL.length + " feste Posten"}</h3><ul class="list">${BL.map(b => `<li><span class="body">${esc(b.t)}<small>${esc([(EVERY.find(e => e[0] === +b.every) || [0, ""])[1], wname(b.who), "ab " + full(b.due)].join(" · "))}</small></span><b class="amt">${E(b.c)}</b></li>`).join("")}</ul>` : ""}
    ${dup ? `<p>${dup === 1 ? "Ein Eintrag ist" : dup + " Einträge sind"} schon in der App und ${dup === 1 ? "wird" : "werden"} übersprungen.</p>` : ""}${r.bad.length ? `<details open><summary class="late">Nicht übernommen (${r.bad.length})</summary><ul class="list">${r.bad.slice(0, 60).map(b => `<li><span class="body">${esc(b.text)}<small>${b.row ? "Zeile " + b.row + ": " : ""}${esc(b.why)}</small></span></li>`).join("")}</ul>${r.bad.length > 60 ? `<p class="mute">und ${r.bad.length - 60} weitere</p>` : ""}</details>` : ""}${r.empty ? `<p class="mute">${r.empty === 1 ? "Eine Zeile" : r.empty + " Zeilen"} ohne Arbeitszeit und Betrag, etwa Summen oder freie Tage, habe ich ausgelassen.</p>` : ""}
    <div class="row">${m ? '<button class="btn" id="pb">Zurück</button>' : ""}<button class="btn" data-x>Abbrechen</button>${n ? `<button class="btn main" id="pi">${n === 1 ? "Eintragen" : "Alle " + n + " eintragen"}</button>` : ""}</div>`, s => {
    sheetGuard = n > 0; const read = () => { let ch = false; s.querySelectorAll("[data-u]").forEach(x => { const k = U[+x.dataset.u]; if (x.value && m.g.kinds[k] !== x.value) { ch = ch || x.value !== (r.unknown[k].guess || ""); m.g.kinds[k] = x.value; } }); return ch; }, again = () => previewSheet(IMP.convert(m.R, m.g), m);
    if ($("pb")) $("pb").onclick = () => mapSheet(m.X, m.n, m.g); if ($("ps")) $("ps").onchange = () => { const p = E1[$("ps").value]; $("pk").value = $("ps").value !== "" && p.km ? String(p.km).replace(".", ",") : ""; }; if ($("pa")) $("pa").onclick = () => { s.querySelectorAll("[data-u]").forEach(x => { if (!r.unknown[U[+x.dataset.u]].guess) x.value = "erste"; }); read(); again(); }; if ($("pu")) $("pu").onclick = () => { read(); again(); };
    if ($("pi")) $("pi").onclick = () => { if ([...s.querySelectorAll("[data-u]")].some(x => !x.value)) { read(); s.querySelector("[data-u]").scrollIntoView({ block: "center" }); return toast("Bitte ordne zuerst alle Orte zu", 4000); } if (m && U.length && read()) { toast("Die Orte sind zugeordnet. Bitte prüf die Vorschau noch einmal.", 4000); return again(); } const km = $("pk") ? L.num($("pk").value) : null, nd = $("pn") && $("pn").checked; if ($("pk") && $("pk").value.trim() && !(km > 0 && km < 1000)) return toast("Die Entfernung kann ich nicht lesen"); const PK = {}; let badKm = false; s.querySelectorAll("[data-pk]").forEach(x => { const v = L.num(x.value); if (x.value.trim() && !(v > 0 && v < 1000)) badKm = true; PK[KP[+x.dataset.pk]] = v; }); if (badKm) return toast("Die Entfernung kann ich nicht lesen"); W.forEach(w => { const k1 = km || PK[w.who]; if (w.kind === "erste" && !w.km && k1) w.km = k1; if (w.kind === "home") w.nd = !!nd; }); const b = String(Date.now()); closeSheet(); putMany(W.map(w => ({ id: uid(), type: "work", data: Object.assign(w, { imp: b }) })).concat(M.map(x => ({ id: uid(), type: "money", data: Object.assign(x, { imp: b, ik: IMP.mKey(x) }) })), BL.map(x => ({ id: uid(), type: "bill", data: Object.assign(x, { imp: b }) })))); toast(n === 1 ? "Ein Eintrag übernommen" : n + " Einträge übernommen", 4000); };
  });
}
