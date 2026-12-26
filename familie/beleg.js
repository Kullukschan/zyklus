/* Kassenbon: Geschäft, Datum, Posten mit Preis und Summe aus dem gelesenen Text holen. Anders als beim Einkauf zählt hier jede Zeile mit einem Preis, auch Rabatt und Pfand. Ohne Oberfläche, damit es sich testen lässt. */
(function (root) {
  "use strict";
  const L = root.FL || require("./logic.js");
  const MON = ["jan", "feb", "mär", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "dez"];
  const SHOPS = ["Staples", "Office Depot", "Viking", "Müller", "Thalia", "Hugendubel", "Mayersche", "Osiander", "MediaMarkt", "Media Markt", "Saturn", "Expert", "Euronics", "Conrad", "Cyberport", "Notebooksbilliger", "Alternate", "Apple", "Amazon", "IKEA", "OBI", "Bauhaus", "Hornbach", "Toom", "Hagebau", "Hellweg", "Action", "Tedi", "Mäc Geiz", "Kik", "Pfennigpfeiffer", "Woolworth", "McPaper", "Pagro", "Idee Creativmarkt", "Betzold", "Rewe", "Edeka", "Lidl", "Aldi", "Penny", "Netto", "Kaufland", "Rossmann", "dm", "Tchibo", "Deutsche Post", "Deutsche Bahn"];
  const SUM = /(gesamt(betrag|summe|preis)?|rechnungsbetrag|end(betrag|summe)|zu\s*zahlen|zahlbetrag|summe|su[mn]me|total)(?![a-zäöüß])/i, NOSUM = /zwischen|netto|mwst|ust|steuer|rabatt|ersparnis|artikel\s*:|posten/i;
  const SKIP = /\b(mwst|ust|uid|steuer|brutto|netto|tel|fax|iban|bic|beleg|bon|kasse|filiale|bediener|terminal|zwischensumme|r(ü|ue).?.?geld|gegeben|geg|bar|visa|mastercard|girocard|ec|kartenzahlung|trace|punkte|payback|uhr|datum|lieferdatum)\b/i;
  const words = s => (s.match(/[a-zäöüß]{3,}/gi) || []).join(" "), rest = s => words(s.replace(/\b(eur|euro|stk|stck|stück|st)\b/gi, " "));
  /** alle Beträge einer Zeile in Cent, ein Minus steht davor oder dahinter */
  const prices = l => [...l.matchAll(/([-−–]\s?)?(?<![\d,.])(\d{1,3}(?:\.\d{3})+|\d{1,5})\s?[,.]\s?(\d{2})(?:(?=\d$)|(?![\d%]|[,.]\d|\s?%|\s?(?:kg|g|ml|cm|mm|m|l)\b))(\s?[-−–](?![\d\w]))?/gi)].map(m => ({ c: (m[1] || m[4] ? -1 : 1) * (+m[2].replace(/\./g, "") * 100 + +m[3]), at: m.index }));
  const tidy = s => s.replace(/^\W*(?:[a-z](?=\d{8}))?(?:\d{5,14}\s+)?(?:\d{1,2}\s*[x×*]\s+|\d{1,2}\s+(?=[a-zäöü]{3}))?/i, "").replace(/[|{}\[\]_~©®«»“”"'`]+/g, " ").replace(/\s\d{1,2}\s*(?:st(?:k|ck|ück)?\.?\s*(?:[x×*]|à)?|[x×*]|à)\s*$/i, "").replace(/\b(eur|euro)\b|€/gi, " ").replace(/\s+/g, " ").replace(/[\s.,:;=\-–*]+$/, "").trim().replace(/(?<![a-zäöüß\d])[A-ZÄÖÜ]{4,}(?![\d])/g, w => w[0] + w.slice(1).toLowerCase()).slice(0, 80);
  const nr = l => (l.match(/^\W*(?:[A-Z]?(?=\d{8}))?(\d{5,14})\s/i) || [, ""])[1].slice(-8);
  /** bis auf wenige verlesene Zeichen gleich */
  const like = (a, b) => a.length > 7 && a.length === b.length && [...a].filter((c, i) => c !== b[i]).length <= a.length / 4;
  /** Datum des Bons; spätere Tage als heute sind Lesefehler oder Fristen */
  function day(t, today) {
    const D = [], ok = (y, m, d) => { const k = (String(y).length === 2 ? "20" : "") + y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0"), x = new Date(k + "T12:00:00Z"); if (!isNaN(x) && x.toISOString().slice(0, 10) === k && (!today || k <= today)) D.push(k); };
    for (const m of t.matchAll(/(?<!\d)([0-3]?\d)[.\/]\s?([01]?\d)[.\/]\s?(20\d\d|\d\d)(?!\d)/g)) ok(m[3], m[2], m[1]);
    for (const m of t.matchAll(/(?<!\d)(20\d\d)-(\d\d)-(\d\d)(?!\d)/g)) ok(m[1], m[2], m[3]);
    for (const m of t.matchAll(/(?<!\d)([0-3]?\d)\.\s?([a-zä]{3})[a-zä]*\.?\s(20\d\d)/gi)) { const i = MON.indexOf(m[2].toLowerCase().replace("mrz", "mär").replace("mae", "mär")); if (i >= 0) ok(m[3], i + 1, m[1]); }
    return D[0] || null;
  }
  function shop(lines) {
    if (/\blidl\s?plus\b|\blidl\b/i.test(lines.join(" "))) return "Lidl"; lines = lines.filter(l => !/mwst|brutto/i.test(l)); // die Steuertabelle nennt „Netto“
    const flat = z => z.replace(/ä/gi, "a").replace(/ö/gi, "o").replace(/ü/gi, "u"), s = flat(lines.slice(0, 12).join(" ") + " " + lines.slice(-6).join(" ")), k = SHOPS.find(x => new RegExp("(^|[^a-zäöüß])" + flat(x).replace(" ", "\\s?") + "([^a-zäöüß]|$)", "i").test(s)); if (k) return k;
    const l = lines.slice(0, 6).find(x => words(x).length >= 4 && !prices(x).length && !/\d{5}|str\.|stra(ß|ss)e|\b(tel|uid|rechnung|quittung|beleg|kassenbon|willkommen)\b/i.test(x)); return l ? tidy(l).slice(0, 40) : "";
  }
  /** → { store, date, total, items: [{ n, c, take }], lines }, Beträge in Cent; lines: lesbare Zeilen, die kein Posten wurden */
  const ADDR = /(?<!\d)\d{5}\s+[a-zäöü]|\bweg\s\d|mbh|:|str\.|stra(ß|ss)e|www\.|@|\.de\b|gmbh|vielen d|r(ü|u)cknahme|willkommen|umtausch|kreditkarte|kundenbeleg|\bkarte\b|zahlung/i;
  function parse(txt, today) { return rabs(parse0(txt, today)); }
  /** Mit den Rabatten als eigene Zeilen, so wie sie dastehen */
  function parse0(txt, today) {
    let r = scan(txt, today); // steht der Kartenbeleg oben, kommt die Summe vor den Posten
    if (!r.items.length && r.total) { const z = scan(txt, today, true); z.items = z.items.filter(x => x.c !== r.total && !ADDR.test(x.n)); if (z.items.length) r = Object.assign(z, { total: r.total }); }
    const has = r.items.map(x => x.n); r.lines = [...new Set(String(txt || "").split(/\r?\n/).filter(l => !SKIP.test(l) && !SUM.test(l) && !ADDR.test(l)).map(l => { const P = prices(l); return tidy(P.length ? l.slice(0, P[0].at) : l); }))].filter(n => rest(n).length >= 4 && !/(?=\S*\d)(?=\S*[a-z])\S{13,}|[bcdfghjklmnpqrstvwxz]{6,}/i.test(n) && n !== r.store && !has.includes(n) && L.norm(n) !== L.norm(r.store)).slice(0, 15);
    return r;
  }
  function scan(txt, today, past) {
    const A = String(txt || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean), items = []; let total = null, done = false, open = "", no = "";
    for (const l of A) {
      const P = prices(l), last = P[P.length - 1];
      if (SUM.test(l) && !NOSUM.test(l)) { if (last && last.c > 0 && total == null) total = last.c; if (last && !past) done = true; open = ""; continue; }
      if (done) continue;
      const n = last ? tidy(l.slice(0, P[0].at)) : "", named = rest(n).length >= 3;
      if (!last) { no = nr(l); open = !SKIP.test(l) && !/(?<!\d)\d{5}\s+[a-zäöü]|str\.|stra(ß|ss)e/i.test(l) && rest(l).length >= 3 ? tidy(l) : ""; continue; }
      if (SKIP.test(l) && !(named && /rabatt|coupon|gutschein/i.test(l))) { if (!/[a-zäöüß]{4,}/i.test(n.replace(SKIP, ""))) { open = ""; continue; } if (/\b(mwst|ust|uid|steuer|zwischensumme|gegeben|r(ü|ue)ckgeld|kartenzahlung|mastercard|visa|girocard)\b/i.test(l)) { open = ""; continue; } }
      if (named) { if (last.c) items.push({ n, c: last.c, take: true, no: nr(l) }); open = ""; continue; }
      // Name und Preis in zwei Zeilen: "Toner HP 305" und darunter "2 x 24,99   49,98"
      if (open && last.c) { const q = l.match(/(\d{1,2})\s*(?:st(?:k|ck|ück)?\.?\s*)?[x×*]/i), kg = l.match(/(\d{1,2}[,.]\d{3})\s*kg/i), f = P.length > 1 ? 1 : kg ? L.num(kg[1]) : q ? +q[1] : 1; items.push({ n: open, c: Math.round(last.c * f), take: true, no }); }
      else if (last.c && !past && !/[x×*]|kg/i.test(l) && /^\W*(\(?\w{1,2}\)?\W*)?$/.test(l.slice(0, P[0].at))) items.push({ n: "", c: last.c, take: true, no: "" }); // Preis ohne lesbaren Namen: Feld zum Ergänzen
      open = "";
    }
    // Was ohne Namen übrig ist und die Summe sprengt, war kein Posten
    if (total && add(items) !== total && add(items.filter(x => x.n)) === total) items.splice(0, items.length, ...items.filter(x => x.n));
    // Zweimal dieselbe Ware mit verschiedenem Preis: einer ist verlesen, die Summe sagt, welcher
    if (total && add(items) !== total) for (const a of items) { const b = items.find(y => y !== a && (like(a.no, y.no) || like(L.fold(a.n), L.fold(y.n))) && y.c !== a.c && add(items) - a.c + y.c === total); if (b) { a.c = b.c; break; } }
    items.forEach(x => { delete x.no; });
    items.forEach(x => { if (total && x.c > total && !items.some(y => y.c < 0)) x.chk = true; });
    return { store: shop(A), date: day(A.join("\n"), today), total, items, count: count(A.join("\n")) };
  }
  /** "Anzahl Teile: 3" oder "3 Artikel" */
  function count(t) { const m = t.match(/anzahl\s+\S{3,8}\s*[:=]?\s*(\d{1,2})\b/i) || t.match(/(?:^|\n)\W*(\d{1,2})\s+(?:artikel|teile|posten)\b/i); return m && +m[1] <= 30 ? +m[1] : 0; }
  /** Antwort von Claude zum Bon */
  function answer(src, today) {
    const t = String(src || ""), m = t.match(/```(?:json)?\s*([\s\S]*?)```/), s = m ? m[1] : t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1); let o;
    try { o = JSON.parse(s); } catch (e) { throw new Error("Im Text steckt kein lesbarer Bon. Kopiere bitte die ganze Antwort von Claude."); }
    const eur = v => typeof v === "number" ? Math.round(v * 100) : L.cents(v), items = (o && Array.isArray(o.posten) ? o.posten : []).slice(0, 200).map(x => ({ n: L.str(x && x.name, 80), c: eur(x && x.preis), take: true })).filter(x => x.n && x.c);
    const total = eur(o && o.summe) || null; if (!items.length && !total) throw new Error("In der Antwort stehen weder Posten noch eine Summe.");
    return rabs({ store: L.str(o.laden, 40), date: day(String(o.datum || ""), today), total, items });
  }
  /** Rabattzeilen wie „Lidl Plus Rabatt -0,68“. Pfand und Storno gehören nicht dazu. */
  const isRab = x => x.c < 0 && !/pfand|leergut|storno|r(ü|ue)ckgabe|retoure/i.test(x.n) && /rabatt|coupon|gutschein|nachla(ss|ß)|vorteil|ersparnis|gespart|sparpreis|aktion|bonus|treue|payback|lidl\s?plus|%/i.test(x.n);
  /** Posten behalten ihren Preis vom Regal, alle Rabatte eines Bons werden eine Summe */
  const rabs = r => { const X = r.items.filter(isRab); r.rab = (r.rab || 0) - X.reduce((a, x) => a + x.c, 0); r.items = r.items.filter(x => !isRab(x)); return r; };
  /** Früher gespeicherte Rabattposten einer Ausgabe genauso behandeln */
  const old = o => { if (!(o.pos || []).some(isRab)) return o; const r = rabs({ items: o.pos, rab: o.rab }); return Object.assign(o, { pos: r.items, rab: r.rab }); };
  /** Rabatt nach dem Ergänzen: derselbe Bon noch einmal zählt nicht doppelt */
  const moreRab = (o, items, rab) => { const n = (o.pos || []).length; return (n && join(o.pos, items).length === n ? o.rab || rab : (o.rab || 0) + (rab || 0)) || null; };
  const add = X => X.reduce((a, x) => a + (x.c || 0), 0);
  /** Was gehört zur gewählten Kategorie, was nicht? Rabatte teilen sich nach dem Preis auf. Die Summe auf dem Bon geht vor, falls eine Zeile nicht gelesen wurde. */
  function split(items, total, rab) { rab = rab || 0; const sum = add(items), off0 = Math.max(0, add(items.filter(x => !x.take))), all = total || sum - rab, part = rab && sum > 0 ? Math.min(rab, Math.round(rab * off0 / sum)) : 0; return { tax: Math.max(0, all - off0 + part), off: off0 - part, rab: rab - part, rabOff: part, gap: total && items.length && items.every(x => x.c != null) ? total - sum + rab : 0 }; }
  /** Steuerkategorie nach dem größten Betrag; ohne Stichwort Arbeitsmittel */
  function category(items, store) { const S = {}; items.filter(x => x.take && x.c > 0).forEach(x => { const k = L.taxOf(x.n) || (/\bbuch\b|buecher|bücher|isbn/i.test(x.n) ? "Fachliteratur" : ""); if (k) S[k] = (S[k] || 0) + x.c; }); const k = Object.keys(S).sort((a, b) => S[b] - S[a])[0]; return k || (/thalia|hugendubel|mayersche|osiander|buchhandlung/i.test(store) ? "Fachliteratur" : L.taxOf(store) || "Arbeitsmittel"); }
  /** kurzer Text für die Liste, zum Beispiel "Staples: Toner HP 305, Kopierpapier" */
  function label(items, store) { const T = items.filter(x => x.take && x.n && !(x.c < 0)).sort((a, b) => (b.c || 0) - (a.c || 0)), n = T.slice(0, 2).map(x => x.n).join(", ") + (T.length > 2 ? " und mehr" : ""); return ([store, n].filter(Boolean).join(": ") || "Kassenbon").slice(0, 120); }
  /** Nur ein bekanntes Geschäft, sonst "" */
  const brand = t => { const l = String(t || "").split(/\r?\n/), s = shop(l); return s === "Lidl" || SHOPS.includes(s) ? s : ""; };
  /** Wofür war der Einkauf? Erst nach dem Geschäft, sonst nach dem größten Betrag unter den Posten. "" wenn unklar */
  function what(items, store, old) {
    const s = store ? L.catHit(store, old) : "", own = s && (old || []).some(x => x.cs && x.cat === s && L.shopKey(x.t) === L.shopKey(store)); if (s && (s !== "Lebensmittel" || own)) return s;
    if (items.filter(x => x.take !== false && x.c > 0 && L.food(x.n) && !L.NONFOOD.test(x.n)).length >= 8) return "Wocheneinkauf"; if (s) return s; // so viel Essen auf einem Bon ist der große Einkauf const S = {};
    const S = {}; items.filter(x => x.take !== false && x.c > 0).forEach(x => { const k = L.catHit(x.n) || (L.food(x.n) && !L.NONFOOD.test(x.n) ? "Lebensmittel" : ""); if (k) S[k] = (S[k] || 0) + x.c; }); return Object.keys(S).sort((a, b) => S[b] - S[a])[0] || "";
  }
  /** Steht auf dem Bon, wie lange man umtauschen kann? → letzter Tag oder "" */
  function back(t, d) {
    const s = String(t || "").replace(/\s+/g, " "), w = "(?:umtausch|r(?:ü|ue|u)ckgabe|zur(?:ü|ue|u)ck)", m = s.match(new RegExp(w + "[^.!]{0,60}?(\\d{1,3})\\s*(tag(?:en|e)?|wochen?|monat(?:en|e)?)\\b", "i")) || s.match(new RegExp("(\\d{1,3})\\s*(tag(?:en|e)?|wochen?|monat(?:en|e)?)[^.!]{0,30}?" + w, "i"));
    if (m && d) { const n = +m[1] * (/^w/i.test(m[2]) ? 7 : /^m/i.test(m[2]) ? 30 : 1); if (n > 0 && n <= 400) return L.addDays(d, n); }
    const b = s.match(new RegExp(w + "[^.!]{0,30}?bis(?: zum)? (\\d{1,2})\\.(\\d{1,2})\\.(20\\d\\d)", "i")); return b ? day(b[1] + "." + b[2] + "." + b[3]) || "" : "";
  }
  /** Zu welcher vorhandenen Ausgabe passt der Bon? → [{ m, sure }], beste zuerst. sure: gleicher Betrag, am selben Tag oder wenige Tage später gebucht */
  function match(list, c, d, store) {
    const s = L.fold(store); return (list || []).filter(m => !m.in && !m.goal && m.c > 0).map(m => { const n = L.diff(d, m.d), same = m.c === c, sure = same && n >= -1 && n <= 5, shop = s.length > 1 && (" " + L.fold(m.t) + " ").includes(" " + s + " "), a = Math.abs(n), near = c && Math.abs(m.c - c) <= Math.max(100, c * .05); return { m, sure, s: sure ? a : same && a <= 31 ? 100 + a : shop && a <= 7 ? 200 + a : near && a <= 3 ? 300 + a : -1 }; }).filter(x => x.s >= 0).sort((a, b) => a.s - b.s).slice(0, 8).map(x => ({ m: x.m, sure: x.sure }));
  }
  /** Posten ergänzen; was mit Name und Preis schon dasteht, kommt nicht noch einmal dazu */
  function join(old, add1) { const K = x => L.fold(x.n) + "|" + (x.c == null ? "" : x.c), n = {}; (old || []).forEach(x => { n[K(x)] = (n[K(x)] || 0) + 1; }); return (old || []).concat((add1 || []).filter(x => { if (n[K(x)]) { n[K(x)]--; return false; } return true; })); }
  const api = { parse, answer, split, category, label, match, join, brand, what, back, prices, day, isRab, rabs, old, moreRab, raw: parse0 };
  if (typeof module === "object" && module.exports) module.exports = api; else root.BELEG = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
