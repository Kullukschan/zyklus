/* Kassenbon für die Steuer: Geschäft, Datum, Posten mit Preis und Summe aus dem gelesenen Text holen. Anders als beim Einkauf zählt hier jede Zeile mit einem Preis, auch Rabatt und Pfand. Ohne Oberfläche, damit es sich testen lässt. */
(function (root) {
  "use strict";
  const L = root.FL || require("./logic.js");
  const MON = ["jan", "feb", "mär", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "dez"];
  const SHOPS = ["Staples", "Office Depot", "Viking", "Müller", "Thalia", "Hugendubel", "Mayersche", "Osiander", "MediaMarkt", "Media Markt", "Saturn", "Expert", "Euronics", "Conrad", "Cyberport", "Notebooksbilliger", "Alternate", "Apple", "Amazon", "IKEA", "OBI", "Bauhaus", "Hornbach", "Toom", "Hagebau", "Hellweg", "Action", "Tedi", "Woolworth", "McPaper", "Pagro", "Idee Creativmarkt", "Betzold", "Rewe", "Edeka", "Lidl", "Aldi", "Penny", "Netto", "Kaufland", "Rossmann", "dm", "Tchibo", "Deutsche Post", "Deutsche Bahn"];
  const SUM = /(gesamt(betrag|summe|preis)?|rechnungsbetrag|end(betrag|summe)|zu\s*zahlen|zahlbetrag|summe|su[mn]me|total)(?![a-zäöüß])/i, NOSUM = /zwischen|netto|mwst|ust|steuer|rabatt|ersparnis|artikel\s*:|posten/i;
  const SKIP = /\b(mwst|ust|uid|steuer|brutto|netto|tel|fax|iban|bic|beleg|bon|kasse|filiale|bediener|terminal|zwischensumme|r(ü|ue)ckgeld|gegeben|geg|bar|visa|mastercard|girocard|ec|kartenzahlung|trace|punkte|payback|uhr|datum|lieferdatum)\b/i;
  const words = s => (s.match(/[a-zäöüß]{3,}/gi) || []).join(" "), rest = s => words(s.replace(/\b(eur|euro|stk|stck|stück|st)\b/gi, " "));
  /** alle Beträge einer Zeile in Cent, ein Minus steht davor oder dahinter */
  const prices = l => [...l.matchAll(/([-−–]\s?)?(?<![\d,.])(\d{1,3}(?:\.\d{3})+|\d{1,5})\s?[,.]\s?(\d{2})(?:(?=\d$)|(?![\d%]|[,.]\d|\s?%|\s?(?:kg|g|ml|cm|mm|m|l)\b))(\s?[-−–](?![\d\w]))?/gi)].map(m => ({ c: (m[1] || m[4] ? -1 : 1) * (+m[2].replace(/\./g, "") * 100 + +m[3]), at: m.index }));
  const tidy = s => s.replace(/^\W*(?:\d{5,14}\s+)?(?:\d{1,2}\s*[x×*]\s+|\d{1,2}\s+(?=[a-zäöü]{3}))?/i, "").replace(/[|{}\[\]_~©®«»“”"'`]+/g, " ").replace(/\s\d{1,2}\s*(?:st(?:k|ck|ück)?\.?\s*(?:[x×*]|à)?|[x×*]|à)\s*$/i, "").replace(/\b(eur|euro)\b|€/gi, " ").replace(/\s+/g, " ").replace(/[\s.,:;=\-–*]+$/, "").trim().replace(/(?<![a-zäöüß\d])[A-ZÄÖÜ]{4,}(?![\d])/g, w => w[0] + w.slice(1).toLowerCase()).slice(0, 80);
  /** Datum des Bons; spätere Tage als heute sind Lesefehler oder Fristen */
  function day(t, today) {
    const D = [], ok = (y, m, d) => { const k = (String(y).length === 2 ? "20" : "") + y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0"), x = new Date(k + "T12:00:00Z"); if (!isNaN(x) && x.toISOString().slice(0, 10) === k && (!today || k <= today)) D.push(k); };
    for (const m of t.matchAll(/(?<!\d)([0-3]?\d)[.\/]\s?([01]?\d)[.\/]\s?(20\d\d|\d\d)(?!\d)/g)) ok(m[3], m[2], m[1]);
    for (const m of t.matchAll(/(?<!\d)(20\d\d)-(\d\d)-(\d\d)(?!\d)/g)) ok(m[1], m[2], m[3]);
    for (const m of t.matchAll(/(?<!\d)([0-3]?\d)\.\s?([a-zä]{3})[a-zä]*\.?\s(20\d\d)/gi)) { const i = MON.indexOf(m[2].toLowerCase().replace("mrz", "mär").replace("mae", "mär")); if (i >= 0) ok(m[3], i + 1, m[1]); }
    return D[0] || null;
  }
  function shop(lines) {
    const s = lines.slice(0, 12).join(" ") + " " + lines.slice(-6).join(" "), k = SHOPS.find(x => new RegExp("(^|[^a-zäöüß])" + x.replace(" ", "\\s?") + "([^a-zäöüß]|$)", "i").test(s)); if (k) return k;
    const l = lines.slice(0, 6).find(x => words(x).length >= 4 && !prices(x).length && !/\d{5}|str\.|stra(ß|ss)e|\b(tel|uid|rechnung|quittung|beleg|kassenbon|willkommen)\b/i.test(x)); return l ? tidy(l).slice(0, 40) : "";
  }
  /** → { store, date, total, items: [{ n, c, take }] }, Beträge in Cent */
  function parse(txt, today) {
    const A = String(txt || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean), items = []; let total = null, done = false, open = "";
    for (const l of A) {
      const P = prices(l), last = P[P.length - 1];
      if (SUM.test(l) && !NOSUM.test(l)) { if (last && last.c > 0 && total == null) total = last.c; if (last) done = true; open = ""; continue; }
      if (done) continue;
      const n = last ? tidy(l.slice(0, P[0].at)) : "", named = rest(n).length >= 3;
      if (!last) { open = !SKIP.test(l) && !/\d{5}\s+[a-zäöü]|str\.|stra(ß|ss)e/i.test(l) && rest(l).length >= 3 ? tidy(l) : ""; continue; }
      if (SKIP.test(l) && !(named && /rabatt|coupon|gutschein/i.test(l))) { if (!/[a-zäöüß]{4,}/i.test(n.replace(SKIP, ""))) { open = ""; continue; } if (/\b(mwst|ust|uid|steuer|zwischensumme|gegeben|r(ü|ue)ckgeld|kartenzahlung|mastercard|visa|girocard)\b/i.test(l)) { open = ""; continue; } }
      if (named) { if (last.c) items.push({ n, c: last.c, take: true }); open = ""; continue; }
      // Name und Preis in zwei Zeilen: "Toner HP 305" und darunter "2 x 24,99   49,98"
      if (open && last.c) { const q = l.match(/(\d{1,2})\s*(?:st(?:k|ck|ück)?\.?\s*)?[x×*]/i), kg = l.match(/(\d{1,2}[,.]\d{3})\s*kg/i), f = P.length > 1 ? 1 : kg ? L.num(kg[1]) : q ? +q[1] : 1; items.push({ n: open, c: Math.round(last.c * f), take: true }); } open = "";
    }
    items.forEach(x => { if (total && x.c > total && !items.some(y => y.c < 0)) x.chk = true; });
    return { store: shop(A), date: day(A.join("\n"), today), total, items };
  }
  /** Antwort von Claude zum Bon */
  function answer(src, today) {
    const t = String(src || ""), m = t.match(/```(?:json)?\s*([\s\S]*?)```/), s = m ? m[1] : t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1); let o;
    try { o = JSON.parse(s); } catch (e) { throw new Error("Im Text steckt kein lesbarer Bon. Kopiere bitte die ganze Antwort von Claude."); }
    const eur = v => typeof v === "number" ? Math.round(v * 100) : L.cents(v), items = (o && Array.isArray(o.posten) ? o.posten : []).slice(0, 200).map(x => ({ n: L.str(x && x.name, 80), c: eur(x && x.preis), take: true })).filter(x => x.n && x.c);
    const total = eur(o && o.summe) || null; if (!items.length && !total) throw new Error("In der Antwort stehen weder Posten noch eine Summe.");
    return { store: L.str(o.laden, 40), date: day(String(o.datum || ""), today), total, items };
  }
  const add = X => X.reduce((a, x) => a + (x.c || 0), 0);
  /** Was gilt für die Steuer, was ist privat? Die Summe auf dem Bon geht vor, falls eine Zeile nicht gelesen wurde. */
  function split(items, total) { const off = add(items.filter(x => !x.take)), all = total || add(items); return { tax: Math.max(0, all - off), off: Math.max(0, off), gap: total && items.length ? total - add(items) : 0 }; }
  /** Steuerkategorie nach dem größten Betrag; ohne Stichwort Arbeitsmittel */
  function category(items, store) { const S = {}; items.filter(x => x.take && x.c > 0).forEach(x => { const k = L.taxOf(x.n) || (/\bbuch\b|buecher|bücher|isbn/i.test(x.n) ? "Fachliteratur" : ""); if (k) S[k] = (S[k] || 0) + x.c; }); const k = Object.keys(S).sort((a, b) => S[b] - S[a])[0]; return k || (/thalia|hugendubel|mayersche|osiander|buchhandlung/i.test(store) ? "Fachliteratur" : L.taxOf(store) || "Arbeitsmittel"); }
  /** kurzer Text für die Liste, zum Beispiel "Staples: Toner HP 305, Kopierpapier" */
  function label(items, store) { const T = items.filter(x => x.take && x.c > 0).sort((a, b) => b.c - a.c), n = T.slice(0, 2).map(x => x.n).join(", ") + (T.length > 2 ? " und mehr" : ""); return ([store, n].filter(Boolean).join(": ") || "Kassenbon").slice(0, 120); }
  const api = { parse, answer, split, category, label };
  if (typeof module === "object" && module.exports) module.exports = api; else root.BELEG = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
