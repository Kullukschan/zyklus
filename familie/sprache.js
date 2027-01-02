"use strict";
/* Sprachknopf: ein gesprochener oder getippter Satz wird mit festen Regeln auf dem Gerät zu einem ausgefüllten Entwurf.
   Gespeichert wird nie von selbst. Der Entwurf öffnet sich in derselben Maske, mit der man auch von Hand einträgt. */
const SPR = (() => {
  const L = typeof window === "undefined" ? require("./logic.js") : window.FL;
  // ---------------------------------------------------------------- Zahlwörter
  const ONE = { null: 0, ein: 1, eins: 1, eine: 1, einen: 1, einem: 1, einer: 1, zwei: 2, zwo: 2, drei: 3, vier: 4, fünf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwölf: 12, dreizehn: 13, vierzehn: 14, fünfzehn: 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19 };
  const TEN = { zwanzig: 20, dreißig: 30, dreissig: 30, vierzig: 40, fünfzig: 50, sechzig: 60, siebzig: 70, achtzig: 80, neunzig: 90 };
  /** „dreihundertfünfundzwanzig“ → 325, sonst null */
  function word(w) {
    w = String(w).toLowerCase(); if (!w) return null; if (Object.prototype.hasOwnProperty.call(ONE, w)) return ONE[w]; if (TEN[w]) return TEN[w];
    const cut = (s, f) => { const i = w.indexOf(s); if (i < 0) return null; const a = i ? word(w.slice(0, i)) : 1, r = w.slice(i + s.length).replace(/^und/, ""), b = r ? word(r) : 0; return a == null || b == null || a < 1 || b >= f || a >= (f === 100 ? 20 : 1000) ? null : a * f + b; };
    if (w.includes("tausend")) return cut("tausend", 1000); if (w.includes("hundert")) return cut("hundert", 100);
    const m = /^(.+)und(.+)$/.exec(w); return m && TEN[m[2]] && ONE[m[1]] > 0 && ONE[m[1]] < 10 ? TEN[m[2]] + ONE[m[1]] : null;
  }
  const ORD = { er: 1, drit: 3, sieb: 7, ach: 8 }, ordinal = w => { const m = /^(.+?)(sten|ste|ten|te)$/i.exec(w); if (!m) return null; const s = m[1].toLowerCase(); const n = ORD[s] || word(s); return n >= 1 && n <= 31 ? n : null; };
  const MONTHS = "januar|jänner|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember", monthNo = m => m === "jänner" ? 1 : MONTHS.split("|").indexOf(m) + (MONTHS.split("|").indexOf(m) ? 0 : 1);
  const DAYS = "montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag", dayNo = d => { const i = DAYS.split("|").indexOf(d); return i > 5 ? i - 1 : i; };
  /** Einheitliche Schreibweise: Zahlwörter nur dort als Ziffern, wo eine Zahl gemeint ist */
  function tidy(s) {
    s = " " + String(s || "").normalize("NFC").replace(/[„“”"»«]/g, " ").replace(/€/g, " Euro ").replace(/%/g, " Prozent ").replace(/[!?;]/g, " ").replace(/:(?!\d)/g, " ").replace(/\s[–-]\s/g, " bis ").replace(/(\d)\s*[–-]\s*(?=\d)/g, "$1 bis ").replace(/,(?!\d)/g, " , ").replace(/\.(?=\s*$)/, " ").replace(/([a-zäöüß]{3})\.(?=\s)/gi, "$1 ").replace(/(\d)\.(\d\d)(?=\s+(Euro|Uhr))/gi, (m, a, b, c) => a + (/uhr/i.test(c) ? ":" : ",") + b).replace(/(\d)(euro|uhr|cent|prozent)\b/gi, "$1 $2") + " ";
    const T = s.split(/\s+/).filter(Boolean), low = T.map(t => t.toLowerCase()), after = /^(euro|uhr|cent|prozent|tage?n?|wochen?|monate?n?|jahre?n?|stunden?|minuten?|bis|vor|nach)$/, before = /^(um|halb|von|bis|alle|in|gegen|ab|viertel|dreiviertel|euro|uhr)$/;
    return " " + T.map((t, i) => {
      const n = /^[a-zäöüß]+$/i.test(t) ? word(t) : null, nx = low[i + 1] || "", pv = low[i - 1] || "";
      if (n != null) { const art = /^(eine?|einen|einem|einer)$/i.test(t); if (after.test(nx) && !(art && /^(bis|vor|nach)$/.test(nx))) return String(n); if (before.test(pv) && !art) return String(n); if (/^(vor|nach)$/.test(pv) && !art && /^(viertel|\d+|[a-zäöüß]+)$/.test(low[i - 2] || "") && (low[i - 2] === "viertel" || word(low[i - 2]) != null || /^\d+$/.test(low[i - 2]))) return String(n); }
      if (/^[a-zäöüß]+$/i.test(t) && new RegExp("^(" + MONTHS + ")$").test(nx)) { const o = ordinal(t); if (o) return o + "."; }
      return t;
    }).join(" ").replace(/(\d+) Uhr (\d\d)(?= (?!Euro|Cent|Prozent|Minuten|Stunden)| *$)/gi, "$1:$2 Uhr") + " ";
  }
  const hm = (h, m) => String(h).padStart(2, "0") + ":" + String(m || 0).padStart(2, "0"), PARTS = { früh: 8, morgens: 8, vormittag: 10, vormittags: 10, mittag: 12, mittags: 12, nachmittag: 15, nachmittags: 15, abend: 19, abends: 19, nacht: 22, nachts: 22 };
  /** Satz mit Schnitten: take(Muster) nimmt einen Fund heraus und liefert ihn */
  function reader(s) {
    let t = tidy(s);
    return { take: re => { const m = new RegExp("\\s(?:" + re + ")(?=\\s)", "i").exec(t); if (m) t = t.slice(0, m.index) + " " + t.slice(m.index + m[0].length); return m; }, see: re => new RegExp("\\s(?:" + re + ")(?=\\s)", "i").test(t), get rest() { return t.replace(/\s+/g, " ").trim(); }, set rest(x) { t = " " + x + " "; } };
  }
  /** Datum, Uhrzeit und Wiederholung herausnehmen. o: { today, past: lieber zurück, loose: Zahlen ohne „Uhr“ erlaubt } */
  function when(R, o) {
    const r = {}, t = o.today, y = +t.slice(0, 4), iso = (Y, M, D) => { const k = Y + "-" + String(M).padStart(2, "0") + "-" + String(D).padStart(2, "0"); return L.isDay(k) ? k : null; }; let m, part = "";
    // Wiederholung
    if ((m = R.take("(?:an )?jede[nr]? (" + DAYS + ")"))) { r.rep = { u: "w", n: 1, wd: [dayNo(m[1].toLowerCase())] }; r.d = L.addDays(t, (r.rep.wd[0] - L.wday(t) + 7) % 7); }
    else if ((m = R.take("(täglich|jeden tag|wöchentlich|jede woche|monatlich|jeden monat|jährlich|jedes jahr)"))) { const w = m[1].toLowerCase(), u = /tag|täg/.test(w) ? "d" : /woch|wöch/.test(w) ? "w" : /monat/.test(w) ? "m" : "y"; r.rep = { u, n: 1 }; }
    else if ((m = R.take("alle (\\d{1,2}) (tage|wochen|monate|jahre)"))) r.rep = { u: { t: "d", w: "w", m: "m", j: "y" }[m[2][0].toLowerCase()], n: Math.max(1, +m[1]) };
    // Tag
    const D = "(?:am |zum |bis zum |bis |den |vom |ab )*";
    if ((m = R.take(D + "(\\d{1,2})\\.? (" + MONTHS + ")(?: (\\d{4}))?"))) r.md = [monthNo(m[2].toLowerCase()), +m[1], m[3]];
    else if ((m = R.take(D + "(\\d{1,2})\\.(\\d{1,2})\\.?(\\d{4}|\\d{2})?"))) r.md = [+m[2], +m[1], m[3]];
    if (r.md) { const [M, T, Y] = r.md; delete r.md; if (Y) r.d = iso(Y.length === 2 ? 2000 + +Y : +Y, M, T); else { r.d = iso(y, M, T) || iso(y + 1, M, T); if (r.d && o.past && r.d > t) r.d = iso(y - 1, M, T); if (r.d && !o.past && r.d < t) r.d = iso(y + 1, M, T); } if (!r.d) r.bad = true; }
    else if ((m = R.take("(?:in|vor) (\\d{1,3}) (tag|woche|monat)(?:en|e|n)?"))) { const n = +m[1] * (/^\s*vor/i.test(m[0]) ? -1 : 1); if (m[2][0].toLowerCase() === "m") { const ym = L.mAdd(t.slice(0, 7), n); r.d = iso(+ym.slice(0, 4), +ym.slice(5), +t.slice(8)) || L.addDays(L.mAdd(ym, 1) + "-01", -1); } else r.d = L.addDays(t, n * (m[2][0].toLowerCase() === "w" ? 7 : 1)); }
    else if ((m = R.take("(?:bis |ab )?(vorgestern|gestern|heute|übermorgen)(?: (früh|morgen|vormittag|mittag|nachmittag|abend|nacht))?"))) { r.d = L.addDays(t, { vorgestern: -2, gestern: -1, heute: 0, übermorgen: 2 }[m[1].toLowerCase()]); part = (m[2] || "").toLowerCase().replace("morgen", "früh"); }
    else if ((m = R.take("(?:(?:am|bis|bis zum|zum|ab) )*(?:(nächste[nr]?|kommende[nr]?|diese[nr]?|letzte[nr]?|vergangene[nr]?) )?(?:(nächste|kommende) woche )?(" + DAYS + ")(früh|morgen|vormittag|mittag|nachmittag|abend)?(?: (früh|morgen|vormittag|mittag|nachmittag|abend))?(?: (nächste|kommende) woche)?"))) {
      const w = dayNo(m[3].toLowerCase()), back = /^(letzte|vergangene)/i.test(m[1] || "") || o.past && !m[1]; r.d = m[2] || m[6] ? L.addDays(L.monday(t), 7 + w) : back ? L.addDays(t, -((L.wday(t) - w + 7) % 7 || (o.past && !m[1] ? 0 : 7))) : L.addDays(t, (w - L.wday(t) + 7) % 7 || 7); part = (m[4] || m[5] || "").toLowerCase().replace("morgen", "früh");
    } else if ((m = R.take("(?:bis |ab )?morgen(?: (früh|vormittag|mittag|nachmittag|abend|nacht))?"))) { r.d = L.addDays(t, 1); part = (m[1] || "").toLowerCase(); }
    else if (R.take("(?:nächste|kommende) woche")) r.d = L.addDays(L.monday(t), 7);
    // Tageszeit und Uhrzeit
    if ((m = R.take("(?:am )?(morgens|früh|vormittags?|mittags?|nachmittags?|abends?|nachts)")) && !part) part = m[1].toLowerCase();
    const late = /^(nachmittag|abend)/.test(part), early = /^(früh|morgens|vormittag|nacht)/.test(part), H = (h, mi, full) => { h = +h; mi = +(mi || 0); if (h > 24 || mi > 59) return null; if (h === 24) h = 0; if (!full && h < 12 && (late || !early && h >= 1 && h <= 6)) h += 12; return hm(h, mi); };
    const N = "(\\d{1,2})(?::(\\d{2}))?";
    if ((m = R.take("(von |ab )?" + N + "( uhr)? bis (?:um )?" + N + "( uhr)?")) && (m[1] || m[3] || m[4] || m[6] || m[7] || o.loose)) { r.t1 = H(m[2], m[3], !late && (+m[2] > 6 || !!m[3])); r.t2 = H(m[5], m[6], true); if (r.t1 && r.t2 && r.t2 <= r.t1 && +m[5] < 12) r.t2 = hm(+m[5] + 12, m[6]); }
    else if ((m = R.take("(?:um |gegen |ab )?(halb|viertel nach|viertel vor|dreiviertel) (\\d{1,2})(?: uhr)?"))) { const k = m[1].toLowerCase(), h = +m[2] % 12, a = (h * 60 + { halb: -30, "viertel nach": 15, "viertel vor": -15, dreiviertel: -15 }[k] + 720) % 720; r.t1 = H(Math.floor(a / 60), a % 60) ; if (!late && !early && Math.floor(a / 60) === 0) r.t1 = hm(12, a % 60); }
    else if ((m = R.take("(?:um |gegen |ab )?(\\d{1,2}) (?:minuten )?(vor|nach) (\\d{1,2})(?: uhr)?")) && +m[1] < 60) { const a = ((+m[3] % 12) * 60 + (m[2].toLowerCase() === "vor" ? -1 : 1) * +m[1] + 720) % 720; r.t1 = H(Math.floor(a / 60), a % 60); }
    else if ((m = R.take("(?:um |gegen |ab |bis )?" + N + " uhr")) || (m = R.take("(?:um |gegen |ab )?(\\d{1,2}):(\\d{2})")) || (m = R.take("(?:um|gegen) (\\d{1,2})()"))) r.t1 = H(m[1], m[2], !late && !!m[2]);
    else if (part && PARTS[part] && !o.loose) { r.t1 = hm(PARTS[part]); r.about = true; }
    if ((m = R.take("(?:für |dauer |dauert |etwa )*(\\d{1,2}(?:,\\d{1,2})?) stunden?(?: (?:und )?(\\d{1,2}) minuten?)?")) || (m = R.take("(?:für |dauer |dauert |etwa )*()(\\d{1,3}) minuten?"))) { r.min = Math.round((L.num(m[1]) || 0) * 60) + +(m[2] || 0); if (r.t1 && !r.t2) { const e = +r.t1.slice(0, 2) * 60 + +r.t1.slice(3) + r.min; if (e < 1440) r.t2 = hm(Math.floor(e / 60), e % 60); } }
    return r;
  }
  // ---------------------------------------------------------------- Bereiche
  const AREAS = [
    ["steuer", "Steuer", "steuer", "steuern?(?:erklärung)?", "Ausgabe 30 Euro Zeichenmaterial"], ["ausgabe", "Ausgabe", "ausgabe", "ausgaben?|einnahmen?|geld", "12 Euro 50 Bäcker"], ["termin", "Termin", "kal", "termine?|kalender", "Zahnarzt am Dienstag um halb vier"],
    ["todo", "To-do", "todo", "to-?do'?s?|to do|tudu|aufgaben?|zu tun", "Paket abholen bis Freitag"], ["einkauf", "Einkauf", "einkauf", "einkaufsliste|einkaufszettel|einkaufen|einkauf|einkäufe", "2 Liter Milch, Brot und Butter"], ["erinnern", "Erinnerung", "erinnern", "erinnerung(?:en)?|erinner[en]?(?: mich| uns)?", "Müll rausstellen jeden Montag um 19 Uhr"],
    ["arbeit", "Arbeitszeit", "arbeit", "arbeitszeit(?:en)?|arbeitstag|arbeit", "heute von 8 bis 12 Uhr Unterricht"], ["pflanzen", "Gießen", "pflanzen", "gießen|giessen|gegossen|pflanzen?", "Monstera"], ["essen", "Essen", "essen", "essensplan|essen|mahlzeit|gericht", "Freitag Abend Nudelauflauf"], ["haushalt", "Haushalt", "haushalt", "haushalt", "Bad putzen alle 7 Tage"]];
  const POLITE = "(?:bitte |ja |also |ähm? |hey |neue[rs]? |mach |trag(?:e)? |ein |einen |eine )*";
  /** Bereich am Satzanfang, oder am Ende bei „… auf die Einkaufsliste“ */
  function area(s) {
    let t = tidy(s); let m = /^(.*) (?:auf|in) (?:die|den|unsere) (?:einkaufsliste|einkaufszettel)(?: setzen| schreiben)? *$/i.exec(t); if (m) return { k: "einkauf", rest: m[1].replace(/^\s*(?:bitte |setze? |schreibe? )*/i, "").trim() };
    m = /^ (?:ich habe |habe )?(?:die |den |das )?(.+?) gegossen *$/i.exec(t); if (m && !/^(steuer|termin)/i.test(m[1])) return { k: "pflanzen", rest: m[1] };
    for (const a of AREAS) { m = new RegExp("^ " + POLITE + "(" + a[3] + ")(?=\\s)", "i").exec(t); if (m) { const rest = t.slice(m[0].length).replace(/^[\s,]+/, "").trim(); return { k: a[0], word: m[1].toLowerCase(), rest: a[0] === "erinnern" ? rest.replace(/^(?:bitte )?(?:mich |uns )?(?:bitte )?(?:an |daran,? )/i, "") : rest }; } }
    return { k: "", rest: t.trim() };
  }
  const flat = s => L.fold(String(s || "").toLowerCase().replace(/ı/g, "i").normalize("NFD").replace(/([aou])\u0308/g, "$1e").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss"));
  const near = (a, b) => { if (a === b) return true; if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false; let i = 0; while (i < a.length && a[i] === b[i]) i++; const x = a.slice(i), y = b.slice(i); return x.slice(1) === y.slice(1) || x === y.slice(1) || x.slice(1) === y || x.length > 1 && x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2); };
  /** Person herausnehmen: am Anfang, nach „für“ oder mit any überall. undefined: keine genannt, null: gemeinsam */
  function who(R, o, any) {
    const T = R.rest.split(" "), P = o.persons || [], hit = w => { const f = flat(w); if (!f) return undefined; if (/^(gemeinsam|beide|zusammen)$/.test(f)) return null; if (f === "ich" || f === "mich" || f === "mir") return o.me; const X = P.map(p => ({ id: p.id, N: [p.name].concat(p.also || []).map(flat) })), e = X.find(p => p.N.includes(f)); if (e) return e.id; const n = X.filter(p => p.N.some(x => near(x, f))); return n.length === 1 ? n[0].id : undefined; };
    for (let i = 0; i < T.length; i++) { const f = i > 0 && /^(für|von)$/i.test(T[i - 1]), fuer = f && /^für$/i.test(T[i - 1]); if (i > 0 && !fuer && !any) continue; let w = hit(T[i]), n = 1; if (w === undefined && fuer && /^(uns)$/i.test(T[i])) { w = null; if (/^beide$/i.test(T[i + 1] || "")) n = 2; } if (w === undefined || !fuer && /^(ich|mich|mir)$/i.test(T[i]) && i > 0) continue; T.splice(i - (f ? 1 : 0), n + (f ? 1 : 0)); R.rest = T.join(" "); return w; }
    return undefined;
  }
  function amount(R, bare) {
    let m = R.take("(\\d[\\d.]*(?:,\\d{1,2})?) euro(?: (?:und )?(\\d{1,2})(?: cent)?(?! (?:x|stück|blatt|uhr|prozent|liter|kilo|gramm)))?"); if (m) { const c = L.cents(m[1]); return c == null ? null : c + (m[2] && !/,/.test(m[1]) ? +m[2] : 0); }
    m = R.take("(\\d{1,3}) cent"); if (m) return +m[1]; if (!bare) return null; m = R.take("(\\d[\\d.]*(?:,\\d{1,2})?)"); return m ? L.cents(m[1]) : null;
  }
  /** Übrig gebliebenes als Titel: Füllwörter am Rand weg, erster Buchstabe groß */
  function title(s) { let x = s.replace(/ ,/g, ",").replace(/^[\s,]+|[\s,]+$/g, ""), y; do { y = x; x = x.replace(/^(?:und|am|um|für|den|dass|ist|bitte|mit dem titel|,)\s+/i, "").replace(/\s+(?:und|am|um|für|bis|von|ab|bitte|eintragen|,)$/i, "").trim(); } while (x !== y); return x ? x[0].toUpperCase() + x.slice(1) : ""; }
  /** Einkauf in einzelne Zeilen teilen. Ohne Komma endet jede Ware beim nächsten großgeschriebenen Wort. */
  const UNIT = [["milliliter", "ml"], ["liter", "l"], ["kilogramm|kilo", "kg"], ["gramm", "g"], ["packungen|päckchen", "Packung"], ["stücke?", "Stück"]], UW = /^(ml|l|kg|g|packung|stück|dosen?|glas|gläser|bund|becher|flaschen?|kiste|kästen|kasten|netz|tüten?|tafeln?|x)$/i;
  function goods(s) {
    const W = s.split(/\s*,\s*|\s+und\s+/i).flatMap(p => { const T = p.split(" ").filter(Boolean).map(w => { const u = UNIT.find(x => new RegExp("^(?:" + x[0] + ")$", "i").test(w)); return u ? u[1] : w; }); const out = []; let a = []; T.forEach(w => { a.push(w); if (/^[A-ZÄÖÜ]/.test(w) && !UW.test(w) && word(w) == null) { out.push(a); a = []; } }); if (a.length) { if (out.length && a.every(w => !/\d/.test(w) && word(w) == null)) out[out.length - 1].push(...a); else out.push(a); } return out; });
    return W.map(a => { if (/^(noch|bitte|auch)$/i.test(a[0])) a.shift(); if (/^(eine?|einen)$/i.test(a[0] || "")) a[0] = a.length > 2 && UW.test(a[1]) ? "1" : ""; else { const n = word(a[0] || ""); if (n != null && a.length > 1) a[0] = String(n); } return a.filter(Boolean).join(" "); }).filter(x => /[a-zäöü]/i.test(x));
  }
  /** Satz → { k, …Angaben, warn: [] }. k ist "", wenn der Bereich unklar bleibt. o: { today, now, persons: [{ id, name, also }], me, money, plants, places, area } */
  function read(s, o) {
    const a = area(s); let k = a.k || o.area || "", word1 = a.k ? a.word || "" : "", text = a.k ? a.rest : tidy(s).trim(); const warn = [];
    // Bereich schon gewählt, dann ist „Ausgabe“ am Anfang nur die Art des Eintrags
    if (o.area === "steuer" && a.k === "ausgabe") k = "steuer"; if (k === "steuer" && a.k === "steuer") { const b = area(text); if (b.k === "ausgabe") { text = b.rest; word1 = b.word; } }
    if (!k) { const R = reader(text), w = when(R, { today: o.today }); if (/ euro| cent/i.test(tidy(text))) k = "ausgabe"; else if (w.d || w.t1) k = "termin"; else return { k: "", text }; }
    if (!text) return { k, text: "", empty: true }; const R = reader(text), out = { k, text };
    if (k === "steuer" || k === "ausgabe") {
      const inc = /^einnahme/.test(word1); out.c = amount(R); const w = when(R, { today: o.today, past: true }); out.d = w.d && w.d <= o.today ? w.d : o.today; if (w.bad) warn.push("Das Datum habe ich nicht verstanden.");
      const p = R.take("(\\d{1,3}) prozent"); if (p && +p[1] >= 1 && +p[1] <= 100) out.txp = +p[1]; if (R.take("(?:mit beleg|beleg vorhanden|beleg ja)")) out.bl = "ja"; else if (R.take("(?:ohne beleg|kein beleg)")) out.bl = "nein";
      if (out.c == null) out.c = amount(R, true); out.who = who(R, o, true); if (k === "steuer" && !inc) { const T = L.TAX.filter(t => t[0] !== "Sonstiges").map(t => t[0]).sort((x, y) => y.length - x.length).find(t => R.see(t.replace(/[()§]/g, "."))); out.t = title(R.rest); const g = T || L.taxGuess(out.t, o.money) || (/schul|unterricht|klasse|lehr|material|stifte?|papier|bastel|kopie/i.test(out.t) ? "Arbeitsmittel" : "Sonstiges"); out.tx = g; if (!T && !(o.money || []).some(m => m.tx === g && L.norm(m.t) === L.norm(out.t))) warn.push(g === "Sonstiges" ? "Den Steuerbereich konnte ich nicht erkennen, bitte wähle ihn." : "Steuerbereich „" + g + "“ ist geschätzt."); }
      else { out.t = title(R.rest); if (!inc) { const g = L.taxGuess(out.t, o.money); if (g) out.tx = g; } }
      out.in = inc; out.cat = L.catHit(out.t, o.money); if (out.c == null) warn.unshift("Der Betrag fehlt noch."); if (!out.t) warn.push("Wofür fehlt noch.");
    } else if (k === "einkauf") { out.items = goods(text); if (!out.items.length) warn.push("Ich habe keine Ware erkannt."); }
    else if (k === "pflanzen") { const f = flat(text.replace(/\b(die|den|das|der|ist|sind|habe|ich|wurden?)\b/gi, " ")), P = (o.plants || []).map(p => ({ id: p.id, n: flat(p.n) })); const X = P.filter(p => p.n === f), Y = X.length ? X : P.filter(p => f && (p.n.includes(f) || f.includes(p.n) || p.n.split(" ").some(w => w.length > 3 && f.split(" ").some(v => near(w, v))))); out.ids = Y.map(p => p.id); }
    else {
      const past = k === "arbeit", w = when(R, { today: o.today, past, loose: past }); Object.assign(out, { d: w.d, t1: w.t1, t2: w.t2, min: w.min, rep: w.rep }); if (w.bad) warn.push("Das Datum habe ich nicht verstanden."); if (w.about) warn.push("Die Uhrzeit ist geschätzt.");
      if (k !== "essen" && k !== "haushalt") out.who = who(R, o, false);
      if (k === "arbeit") { const P = (o.places || []).slice().sort((x, y) => y.n.length - x.n.length), r = " " + flat(R.rest) + " ", p = P.find(x => flat(x.n) && r.includes(" " + flat(x.n) + " ")) || /homeoffice|home office|zu hause|zuhause/i.test(R.rest) && (P.find(x => x.kind === "home") || { n: "Zu Hause", kind: "home" }); if (p) { out.place = p; const esc = String(p.n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s"); R.take("(?:in der |im |in |an der |bei der |bei )?" + esc); if (p.kind === "home") R.take("(?:im |von )?(?:homeoffice|home office|zu hause|zuhause)"); } if (!w.d) out.d = o.today; if (!w.t1 && w.min == null) warn.push("Beginn und Ende fehlen noch."); else if (w.t1 && !w.t2) warn.push("Das Ende fehlt noch."); if (!p) warn.push("Der Ort fehlt noch."); }
      if (k === "essen") { const m = R.take("(frühstück|mittagessen|mittag|snack|abendessen|abendbrot|abend|obst(?= )|süßes)"); out.slot = m ? { f: "Frühstück", m: "Mittag", s: /^s[üu]/i.test(m[1]) ? "Süßes" : "Snack", a: "Abend", o: "Obst" }[m[1][0].toLowerCase()] : w.t1 ? w.t1 < "10:30" ? "Frühstück" : w.t1 < "15:00" ? "Mittag" : w.t1 < "17:00" ? "Snack" : "Abend" : "Abend"; const i = warn.indexOf("Die Uhrzeit ist geschätzt."); if (i >= 0) warn.splice(i, 1); if (!w.d) out.d = o.today; }
      if (k === "termin" && !w.d) { out.d = o.today; if (!w.rep) warn.push("Ich habe keinen Tag gehört und heute eingesetzt."); } if (k === "termin" && w.rep && !(w.rep.n === 1 || w.rep.u === "w" && w.rep.n === 2)) { out.rep = null; warn.push("Diesen Abstand kann ein Termin nicht. Nimm dafür eine Erinnerung."); }
      if (k === "erinnern") { if (!w.d) { out.d = o.today; if (w.t1 && w.t1 <= (o.now || "00:00")) out.d = L.addDays(o.today, 1); } if (!w.t1) warn.push("Bitte prüf die Uhrzeit."); }
      out.t = title(R.rest); if (!out.t && k !== "arbeit") warn.push("Der Text fehlt noch.");
    }
    out.warn = warn; return out;
  }
  return { AREAS, word, tidy, area, read, goods, near, flat, when: (s, o) => { const R = reader(s), w = when(R, o); w.rest = R.rest; return w; } };
})();
if (typeof module === "object" && module.exports) module.exports = SPR;

if (typeof document !== "undefined") {
window.VOICE = (() => {
  const KEY = "familie-sprache"; let C = {}; try { C = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* ohne Speicher gilt die Vorgabe */ }
  const keep = x => { Object.assign(C, x); try { localStorage.setItem(KEY, JSON.stringify(C)); } catch (e) { /* gilt dann nur jetzt */ } };
  const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/></svg>';
  // ---------------------------------------------------------------- Knopf
  const SIZE = 56; let drag = null;
  const room = () => { const t = $("tabs"), a = t ? t.getBoundingClientRect().height : 70; return { w: Math.max(1, document.documentElement.clientWidth - SIZE - 12), h: Math.max(1, innerHeight - a - SIZE - 14) }; };
  /** Platz als Anteil der Fläche, damit er auch nach dem Drehen passt */
  function place() { const b = $("mic"); if (!b) return; const r = room(), x = C.x == null ? 1 : C.x, y = C.y == null ? 1 : C.y; b.style.left = 6 + x * r.w + "px"; b.style.top = 6 + y * r.h + "px"; }
  function show() {
    let b = $("mic"); if (C.off || BG) { if (b) b.remove(); document.body.classList.remove("voice"); return; } document.body.classList.add("voice"); if (b) return place();
    b = document.createElement("button"); b.id = "mic"; b.type = "button"; b.setAttribute("aria-label", "Sprechen. Verschieben mit Ziehen oder den Pfeiltasten"); b.title = "Sprechen. Ziehen verschiebt den Knopf."; b.innerHTML = MIC; document.body.appendChild(b); place();
    const set = (l, t) => { const r = room(); C.x = Math.max(0, Math.min(1, (l - 6) / r.w)); C.y = Math.max(0, Math.min(1, (t - 6) / r.h)); place(); };
    b.addEventListener("pointerdown", e => { if (e.button) return; const q = b.getBoundingClientRect(); drag = { id: e.pointerId, dx: e.clientX - q.left, dy: e.clientY - q.top, x: e.clientX, y: e.clientY, on: false }; try { b.setPointerCapture(e.pointerId); } catch (x) { /* Zeiger schon weg */ } });
    b.addEventListener("pointermove", e => { if (!drag || e.pointerId !== drag.id) return; if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return; drag.on = true; b.classList.add("drag"); set(e.clientX - drag.dx, e.clientY - drag.dy); });
    const end = () => { if (!drag) return; const was = drag.on; drag = null; b.classList.remove("drag"); if (was) { keep({}); b.dataset.moved = "1"; setTimeout(() => { delete b.dataset.moved; }, 60); } }; b.addEventListener("pointerup", end); b.addEventListener("pointercancel", end);
    b.addEventListener("click", () => { if (b.dataset.moved) return; open(""); });
    b.addEventListener("keydown", e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); const q = b.getBoundingClientRect(); set(q.left + d[0] * 24, q.top + d[1] * 24); keep({}); });
  }
  addEventListener("resize", place);

  // ---------------------------------------------------------------- Zuhören
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition, native = () => !!(NATIVE && NATIVE.listen), OPT = { langs: ["de-DE"], processLocally: true };
  const vendor = () => { const u = navigator.userAgent; return /Edg/.test(u) ? "Microsoft" : /Chrome|CriOS/.test(u) ? "Google" : /Safari/.test(u) ? "Apple" : "den Anbieter deines Browsers"; };
  /** Welche Wege es hier gibt: local (Ton bleibt auf dem Gerät), load (Sprachpaket ladbar), net (Ton geht an who) */
  async function ways() {
    if (native()) { let i = {}; try { i = JSON.parse(NATIVE.listenInfo()); } catch (e) { /* dann nur tippen */ } return { local: !!i.local && !C.nolang, load: !!i.local && !!i.load && !!C.nolang, net: !!i.net, who: i.who || "den Erkennungsdienst deines Handys, meist Google" }; }
    if (NATIVE || !SR) return { local: false, load: false, net: false, who: "" }; let a = "";
    if (SR.available) try { a = await SR.available(OPT); } catch (e) { /* Browser kann es nur über das Netz */ }
    return { local: a === "available", load: a === "downloadable" || a === "downloading", net: true, who: vendor() };
  }
  let rec = null, live = 0, ST = null; // ST: { area, last, w, how }
  const stop = () => { live++; if (rec) { const r = rec; rec = null; try { r.abort(); } catch (e) { /* war schon aus */ } } if (ST && ST.on && native()) NATIVE.listenStop(); if (ST) ST.on = false; };
  function listen(how) {
    stop(); if (!ST || !$("vq")) return; if (window.SPEAK && SPEAK.stop) SPEAK.stop(); ST.on = true; ST.how = how; state("Einen Moment …"); if (native()) return NATIVE.listen(how);
    const id = live, r = new SR(); rec = r; let done = false, part = ""; r.lang = "de-DE"; r.interimResults = true; r.continuous = false; if (how === "local") r.processLocally = true; const ok = () => id === live && !done, ev = d => { if (ok()) { if (!d.on && !d.part) done = true; event(d); } };
    r.onstart = () => ev({ on: true }); r.onresult = e => { const R = [...e.results], t = R.map(x => x[0].transcript).join(" ").replace(/\s+/g, " ").trim(); part = t; if (R.length && R[R.length - 1].isFinal) ev({ text: t }); else ev({ part: t }); };
    r.onerror = e => ev(part && /no-speech|aborted/.test(e.error) ? { text: part } : { err: { "not-allowed": "mic", "service-not-allowed": how === "local" ? "lang" : "mic", "audio-capture": "nomic", network: "net", "no-speech": "quiet", aborted: "quiet", "language-not-supported": "lang" }[e.error] || "other" }); r.onend = () => ev(part ? { text: part } : { err: "quiet" });
    try { r.start(); } catch (e) { ev({ err: "other" }); }
  }
  const ERR = { quiet: "Ich habe nichts verstanden. Tippe auf das Mikrofon und sprich noch einmal.", mic: "Das Mikrofon ist für die App nicht erlaubt. Du kannst es in den Einstellungen erlauben oder den Satz unten eintippen.", nomic: "Ich finde kein Mikrofon. Du kannst den Satz unten eintippen.", net: "Für die Spracherkennung fehlt gerade die Verbindung. Du kannst den Satz unten eintippen.", busy: "Das Mikrofon wird gerade von etwas anderem benutzt.", sleep: "Während der Schlafmessung gehört das Mikrofon der Messung. Du kannst den Satz unten eintippen.", none: "Auf diesem Gerät gibt es keine Spracherkennung. Du kannst den Satz unten eintippen.", load: "Das Sprachpaket ließ sich nicht laden.", other: "Die Spracherkennung hat nicht geklappt. Versuch es noch einmal oder tippe den Satz ein." };
  /** Meldungen der Spracherkennung, vom Browser und vom Handy gleich */
  function event(d) {
    if (d.load) { keep({ nolang: 0 }); toast("Das Handy lädt das deutsche Sprachpaket. Versuch es in ein paar Minuten noch einmal.", 6000); return; }
    if (!ST || !$("vq")) return; if (d.on) return state("Ich höre zu …", true); if (d.part) { $("vq").value = d.part; return state("Ich höre zu …", true); } ST.on = false;
    if (d.text) { $("vq").value = d.text; state(""); return use(d.text); }
    if (d.err === "lang") { if (native()) keep({ nolang: 1 }); return prepare(); } state(ERR[d.err] || ERR.other, false, true);
  }
  function state(t, on, bad) { const x = $("vs"), b = $("vm"); if (!x) return; x.textContent = t; x.className = bad ? "late" : ""; if (b) { b.classList.toggle("on", !!on); b.setAttribute("aria-label", ST && ST.on ? "Aufhören" : "Noch einmal sprechen"); } }

  // ---------------------------------------------------------------- Fenster
  const areaRow = () => `<div class="chips wrap" id="va" role="group" aria-label="Bereich">${SPR.AREAS.filter(a => a[0] !== "pflanzen" || plants().length).map(a => `<button type="button" class="chip" data-va="${a[0]}" aria-pressed="${ST.area === a[0]}">${mini(a[2])}${a[1]}</button>`).join("")}</div>`;
  const example = () => { const a = SPR.AREAS.find(x => x[0] === (ST.area || "steuer")), p = persons().find(x => x.id !== S.me) || persons()[0]; return (ST.area ? "" : a[1] + ", ") + (a[0] === "steuer" && p ? a[4].replace("Ausgabe", "Ausgabe " + p.name) : a[4]); };
  /** text: Satz, der noch einmal bearbeitet werden soll */
  function open(area, text) {
    stop(); ST = { area: area || "", on: false, w: null };
    sheet(`<h2>Was möchtest du eintragen?</h2><div class="vbox"><button type="button" id="vm" class="vm" aria-label="Sprechen">${MIC}</button><p id="vs" role="status"></p></div><div id="vi"></div><form id="vf"><label class="f">Verstanden<textarea id="vq" rows="2" maxlength="400" enterkeyhint="go" placeholder="Oder hier tippen">${esc(text || "")}</textarea></label><div class="row"><button type="button" class="btn" data-x>Abbrechen</button><button class="btn main">Weiter</button></div></form>${areaRow()}<p class="mute" id="vx"></p>`, s => {
      const q = $("vq"), go1 = () => { stop(); const t = q.value.trim(); if (!t) { state("Sprich oder tippe zuerst einen Satz.", false, true); return; } use(t); };
      $("vf").onsubmit = e => { e.preventDefault(); go1(); }; q.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); go1(); } }; q.onfocus = () => { if (ST && ST.on) { stop(); state(""); } };
      s.querySelectorAll("[data-va]").forEach(b => { b.onclick = () => { ST.area = ST.area === b.dataset.va ? "" : b.dataset.va; marks(); if (ST.area && q.value.trim() && !ST.on) go1(); }; });
      $("vm").onclick = () => { if (ST.on) { stop(); state(""); if (q.value.trim()) use(q.value.trim()); return; } q.value = ""; prepare(true); }; marks(); prepare(!text);
    });
  }
  const marks = () => { document.querySelectorAll("[data-va]").forEach(b => b.setAttribute("aria-pressed", b.dataset.va === ST.area)); if ($("vx")) $("vx").textContent = "Zum Beispiel: „" + example() + "“. Gespeichert wird erst, wenn du es bestätigst."; };
  /** Weg wählen. Geht der Ton an einen Anbieter, fragt die App vorher einmal. */
  async function prepare(start) {
    if (!ST) return; const me = ST, w = me.w = await ways(); if (ST !== me || !$("vi")) return; const box = $("vi"), net = w.net && C.net; box.innerHTML = "";
    const note = t => { box.innerHTML = `<p class="mute">${t}</p>`; };
    if (w.local) { note("Der Ton bleibt auf diesem Gerät."); if (start !== false) listen("local"); return; }
    if (net && !w.load) { note(`Der Ton geht zur Erkennung an ${esc(w.who)}.`); if (start !== false) listen("net"); return; }
    if (!w.load && !w.net) { $("vm").classList.add("hidden"); state(""); note(NATIVE && NATIVE.os === "ios" ? "Tippe in das Feld und dann auf das Mikrofon der Tastatur. So diktierst du den Satz." : "Dieses Gerät bietet der App keine Spracherkennung an. Tippe den Satz ein oder benutze das Mikrofon deiner Tastatur."); return; }
    if (net) { note(`Der Ton geht zur Erkennung an ${esc(w.who)}.`); box.insertAdjacentHTML("beforeend", '<button type="button" class="btn small" id="vl">Deutsch auf dieses Gerät laden</button>'); if (start !== false) listen("net"); }
    else { state(""); box.innerHTML = `<section class="hint"><h3>Wohin darf der Ton?</h3><p>${w.load ? "Dieses Gerät kann selbst zuhören, dann verlässt der Ton es nicht. Dafür lädt es einmal das deutsche Sprachpaket. " : "Dieses Gerät kann Deutsch nicht selbst erkennen. "}${w.net ? `${w.load ? "Oder der Ton geht" : "Beim Sprechen geht der Ton"} zur Erkennung an ${esc(w.who)}. Verarbeitet wird der Text danach nur hier.` : ""} Eintippen geht immer.</p><div class="row">${w.load ? '<button type="button" class="btn small main" id="vl">Auf dieses Gerät laden</button>' : ""}${w.net ? `<button type="button" class="btn small${w.load ? "" : " main"}" id="vn">Einverstanden, sprechen</button>` : ""}</div></section>`; }
    if ($("vn")) $("vn").onclick = () => { keep({ net: 1 }); prepare(true); };
    if ($("vl")) $("vl").onclick = async () => { stop(); if (native()) { NATIVE.listenLoad(); return; } state("Das Sprachpaket wird geladen …"); let ok = false; try { ok = await SR.install(OPT); } catch (e) { /* unten gemeldet */ } if (ST !== me || !$("vi")) return; if (ok) prepare(true); else state(ERR.load, false, true); };
  }
  /** Satz auswerten: fehlt noch etwas, weiterfragen, sonst den Entwurf öffnen */
  function use(text) {
    const r = SPR.read(text, { today: today(), now: time(Date.now()), me: S.me, area: ST.area, money: all("money"), plants: plants(), places: places(), persons: persons().map(p => ({ id: p.id, name: p.name, also: (cfg().va || {})[p.id] || [] })) });
    if (!r.k) { state("Wohin soll das? Wähle unten einen Bereich.", false, true); return; }
    if (r.empty) { ST.area = r.k; marks(); $("vq").value = ""; const w = ST.w || {}, how = w.local ? "local" : w.net && C.net ? "net" : ""; if (how) { listen(how); $("vs").dataset.t = ""; } state(SPR.AREAS.find(a => a[0] === r.k)[1] + ": Was möchtest du eintragen?", !!how); return; }
    if (r.k === "pflanzen" && !r.ids.length) { state("Diese Pflanze kenne ich nicht: " + r.text, false, true); return; }
    draft(r, text);
  }
  /** Entwurf in der gewohnten Maske; gespeichert wird dort mit „Speichern“ */
  function draft(r, text) {
    const k = r.k, W = r.who === undefined ? {} : { who: r.who }; stop();
    if (k === "steuer" || k === "ausgabe") spendSheet(null, Object.assign({ d: r.d, c: r.c, t: r.t, in: r.in, cat: r.cat, src: SRC("sprache") }, W, r.tx ? { tx: r.tx, txp: r.txp || 100, bl: r.bl || null } : {}));
    else if (k === "termin") { const e = r.t1 && !r.t2 ? endOf(r.t1) : r.t2; eventSheet(null, Object.assign({ t: r.t, d1: r.d, d2: r.d, t1: r.t1 || "", t2: e || "" }, W, r.rep ? { r: { d: "DAILY", w: "WEEKLY", m: "MONTHLY", y: "YEARLY" }[r.rep.u] + (r.rep.n === 2 ? ";INTERVAL=2" : "") } : {})); }
    else if (k === "todo") todoSheet({ title: r.t, who: r.who === undefined ? null : r.who, due: r.d || null, done: false });
    else if (k === "erinnern") remSheet(null, Object.assign({ t: r.t, d: r.d }, r.t1 ? { h: r.t1 } : r.d !== today() ? { h: "09:00" } : {}, W, r.rep ? { rep: r.rep } : {}));
    else if (k === "arbeit") { const p = r.place ? (r.place.id ? fromPlace(r.place) : { kind: "home", ort: r.place.n }) : { kind: places().length ? "aus" : "erste", ort: "" }; workSheet(Object.assign({ d: r.d, a: r.t1 || "", b: r.t2 || "", pause: 0, who: S.me }, p, r.t ? { job: r.t } : {}, !r.t1 && r.min ? { min: r.min } : {}, r.who ? { who: r.who } : {}), { neu: true }); }
    else if (k === "essen") mealSheet(null, r.d, { slot: r.slot, meal: { title: r.t } });
    else if (k === "haushalt") choreSheet(null, Object.assign({ title: r.t }, r.rep ? { every: Math.min(365, r.rep.n * { d: 1, w: 7, m: 30, y: 365 }[r.rep.u]) } : {}));
    else if (k === "einkauf") form("Auf die Einkaufsliste", `<label class="f">Eine Ware pro Zeile<textarea name="x" rows="${Math.min(10, r.items.length + 2)}">${esc(r.items.join("\n"))}</textarea></label>`, d => { const a = d.x.split("\n").map(parseItem).filter(Boolean); if (!a.length) { toast("Es steht nichts in der Liste"); return false; } addShop(a); toast(a.length === 1 ? "Eine Sache steht auf der Einkaufsliste" : a.length + " Sachen stehen auf der Einkaufsliste"); });
    else if (k === "pflanzen") { sheet(`<h2>${r.ids.length > 1 ? "Welche Pflanze?" : "Gegossen?"}</h2><div class="menu">${r.ids.slice(0, 8).map(i => `<button data-vp="${esc(i)}">${badge("pflanzen")}<span>${esc(get(i).n)}<small>Heute gegossen eintragen</small></span></button>`).join("")}</div><div class="row"><button class="btn" data-x>Abbrechen</button></div>`, s => s.querySelectorAll("[data-vp]").forEach(b => { b.onclick = () => { closeSheet(); PFLANZEN.water(b.dataset.vp); }; })); }
    const h = $("sheet").querySelector("h2"); if (!h) return; sheetGuard = k !== "pflanzen"; const warn = r.warn || [], other = r.k === "arbeit" && r.who && r.who !== S.me ? ["Das wird für " + pname(r.who) + " eingetragen."] : [];
    h.insertAdjacentHTML("afterend", `<section class="hint said"><p>Verstanden: „${esc(text)}“</p>${warn.concat(other).map(w => `<p><b>${esc(w)}</b></p>`).join("")}<div class="row"><button type="button" class="btn small" id="vr">Noch einmal sprechen</button><button type="button" class="btn small" id="vt">Satz ändern</button></div></section>`);
    const area = k; ST = null; $("vr").onclick = () => open(area); $("vt").onclick = () => open(area, text); if (!warn.length && document.activeElement && $("sheet").contains(document.activeElement)) document.activeElement.blur(); $("sheet").scrollTop = 0;
  }
  const endOf = t => { const h = +t.slice(0, 2) + 1; return h > 23 ? "23:59" : String(h).padStart(2, "0") + t.slice(2); };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && ST && ST.on) { stop(); state(""); } });

  // ---------------------------------------------------------------- Seite
  PAGES.sprache = { t: "Sprachknopf", s: () => C.off ? "Ausgeschaltet" : "Sprechen statt tippen", r: v => {
    const P = persons(), A = cfg().va || {};
    v.innerHTML = `<label class="c"><input type="checkbox" id="v1"${C.off ? "" : " checked"}> <span>Knopf auf allen Seiten zeigen<small>Gilt für dieses Gerät. Du kannst ihn mit Finger oder Maus verschieben.</small></span></label><div class="row"><button class="btn main" id="v2">Jetzt sprechen</button><button class="btn" id="v3">Knopf zurück an seinen Platz</button></div>
      <h2>Das kannst du sagen</h2><p>Nenne den Bereich und dann den Eintrag, in einem Satz oder nacheinander. Du siehst immer erst einen Entwurf.</p><ul class="list">${SPR.AREAS.map(a => `<li>${badge(a[2])}<span class="body">${esc(a[1])}<small>„${esc(a[1] + ", " + a[4])}“</small></span></li>`).join("")}</ul>
      <h2>Namen</h2><p class="mute">Versteht die Spracherkennung einen Namen falsch, trag hier ein, was sie daraus macht. Mehrere trennst du mit Komma.</p><form id="v4">${P.map((p, i) => `<label class="f">${esc(p.name)}<input type="text" name="n${i}" maxlength="120" autocomplete="off" value="${esc((A[p.id] || []).join(", "))}"></label>`).join("")}<div class="row"><button class="btn">Namen speichern</button></div></form>
      <h2>Wohin geht der Ton?</h2><p id="v5">…</p>${C.net ? '<div class="row"><button class="btn small" id="v6">Einverständnis zurücknehmen</button></div>' : ""}<p class="mute">Die App nimmt nichts auf und speichert den gesprochenen Satz nicht. Was er bedeutet, ermittelt sie mit festen Regeln auf dem Gerät, ohne KI-Dienst.</p>`;
    $("v1").onchange = () => { keep({ off: !$("v1").checked }); show(); }; $("v2").onclick = () => open(""); $("v3").onclick = () => { delete C.x; delete C.y; keep({ off: false }); $("v1").checked = true; show(); toast("Der Knopf ist wieder unten rechts"); };
    $("v4").onsubmit = e => { e.preventDefault(); const d = fd(e.target), c = cfg(); c.va = {}; P.forEach((p, i) => { const l = d["n" + i].split(",").map(x => x.trim()).filter(Boolean).slice(0, 8); if (l.length) c.va[p.id] = l; }); put("cfg", c, "cfg"); toast("Gespeichert"); };
    if ($("v6")) $("v6").onclick = () => { keep({ net: 0 }); render(); toast("Vor dem nächsten Mal fragt die App wieder"); };
    ways().then(w => { if ($("v5")) $("v5").textContent = w.local ? "Er bleibt auf diesem Gerät." : w.net ? (C.net ? "Er geht zur Erkennung an " : "Erst nach deiner Zustimmung zur Erkennung an ") + w.who + "." + (w.load ? " Dieses Gerät kann auch ein deutsches Sprachpaket laden, dann bleibt er hier. Die App bietet es beim Sprechen an." : "") : "Hier gibt es keine Spracherkennung für die App. Du kannst Sätze eintippen oder mit der Tastatur diktieren."; });
  } };
  return { show, open, stop, native: event, use: t => use(t) };
})();
}
