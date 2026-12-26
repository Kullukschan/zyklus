/* Kassenbon: Geschäft, Datum, Posten mit Preis und Summe aus dem gelesenen Text holen. Anders als beim Einkauf zählt hier jede Zeile mit einem Preis, auch Rabatt und Pfand. Ohne Oberfläche, damit es sich testen lässt. */
(function (root) {
  "use strict";
  const L = root.FL || require("./logic.js");
  const MON = ["jan", "feb", "mär", "apr", "mai", "jun", "jul", "aug", "sep", "okt", "nov", "dez"];
  const SHOPS = ["Staples", "Office Depot", "Viking", "Müller", "Thalia", "Hugendubel", "Mayersche", "Osiander", "MediaMarkt", "Media Markt", "Saturn", "Expert", "Euronics", "Conrad", "Cyberport", "Notebooksbilliger", "Alternate", "Apple", "Amazon", "IKEA", "OBI", "Bauhaus", "Hornbach", "Toom", "Hagebau", "Hellweg", "Action", "Tedi", "Mäc Geiz", "Kik", "Pfennigpfeiffer", "Woolworth", "McPaper", "Pagro", "Idee Creativmarkt", "Betzold", "Rewe", "Edeka", "Lidl", "Aldi", "Penny", "Netto", "Kaufland", "Rossmann", "dm", "Tchibo", "Deutsche Post", "Deutsche Bahn", "Galeria", "Aral", "Esso", "Shell", "C&A", "Decathlon", "Alnatura", "Denns", "Norma", "Fressnapf", "Nanu-Nana", "Primark", "Budni"];
  const SUM = /(brutt?oumsatz|(?<![a-z])[z7]u\s*[zaé2][aäe]hl?en|gesa[mn]t(betr[aä]g|summe|preis)?|rechnungsbetrag|end(betrag|summe)|zahlbetrag|summe|su[mn]me|[sz5]{1,2}u[mn]me|total)(?![a-zäöüß])/i, NOSUM = /zwischen|netto|mwst|ust|steuer|rabatt|ersparnis|artikel\s*:|posten|vorteil|gespart/i;
  const SKIP = /\b(mwst|ust|uid|steuer|brutto|netto|tel|fax|iban|bic|beleg|bon|kasse|filiale|bediener|terminal|zwischensumme|r(ü|ue).?.?geld|gegeben|geg|bar|visa|mastercard|girocard|ec|kartenzahlung|trace|punkte|payback|uhr|datum|lieferdatum)\b/i;
  const words = s => (s.match(/[a-zäöüß]{3,}/gi) || []).join(" "), rest = s => words(s.replace(/\b(eur|euro|stk|stck|stück|st)\b/gi, " "));
  /** alle Beträge einer Zeile in Cent, ein Minus steht davor oder dahinter */
  const prices = l => [...l.matchAll(/([-−–]\s?)?(?<![\d,.])(\d{1,3}(?:\.\d{3})+|\d{1,5})\s?[,.]\s?(\d{2})(?:(?=\d$)|(?![\d%]|[,.]\d|\s?%|\s?(?:kg|KG|g|ml|ML|cm|CM|mm|MM|m|l|L)\b))(\s?[-−–](?![\d\w]))?/g)].map(m => ({ c: (m[1] || m[4] ? -1 : 1) * (+m[2].replace(/\./g, "") * 100 + +m[3]), at: m.index }));
  const tidy = s => s.replace(/^\W*(?:[a-z](?=\d{8}))?(?:\d{5,14}\s+)?(?:\d{1,2}\s*[x×*]\s+|\d{1,2}\s+(?=[a-zäöü]{3}))?/i, "").replace(/[|{}\[\]_~©®«»“”"'`]+/g, " ").replace(/(?<!,)\s\d{1,2}\s*(?:st(?:k|ck|ück)?\.?\s*(?:[x×*]|à)?|[x×*]|à)\s*$/i, "").replace(/\b(eur|euro)\b|€/gi, " ").replace(/\s+/g, " ").replace(/[\s.,:;=\-–*]+$/, "").trim().replace(/(?<![a-zäöüß\d])[A-ZÄÖÜ]{4,}(?![\d])/g, w => w[0] + w.slice(1).toLowerCase()).slice(0, 80);
  const nr = l => (l.match(/^\W*(?:[A-Z]?(?=\d{8}))?(\d{5,14})\s/i) || [, ""])[1].slice(-8);
  /** bis auf wenige verlesene Zeichen gleich */
  const like = (a, b) => a.length > 7 && a.length === b.length && [...a].filter((c, i) => c !== b[i]).length <= a.length / 4;
  /** Datum des Bons; spätere Tage als heute sind Lesefehler oder Fristen */
  function day(t, today) {
    const D = [], S = {}; let line = ""; const ok = (y, m, d) => { const k = (String(y).length === 2 ? "20" : "") + y + "-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0"), x = new Date(k + "T12:00:00Z"); if (!isNaN(x) && x.toISOString().slice(0, 10) === k && (!today || k <= today)) { D.push(k); S[k] = (S[k] || 0) + 1 + /datum/i.test(line) + /\d\d[:.]\d\d/.test(line.replace(/\d{1,2}[.,]\s?\d{1,2}[.,]\s?\d{2,4}/, "")); } };
    for (line of String(t).split(/\r?\n/)) {
      if (/\d\.\s?[-–]\s?\d|g(ü|ue)ltig|coupon|aktion|umtausch|r(ü|ue)ckgabe|einl(ö|oe)s/i.test(line)) continue; // Fristen und Werbung
      for (const m of line.matchAll(/(?<!\d)([0-3]?\d)[.\/]\s?([01]?\d)[.\/]\s?(20\d\d|\d\d)(?!\d)/g)) ok(m[3], m[2], m[1]);
      for (const m of line.matchAll(/(?<![\d,.])([0-3]\d)(?:[.,]\s?([01]\d),\s?|,\s?([01]\d)[.,]\s?|\s([01]\d)\.|-([01]\d)-)(20\d\d|\d\d)(?=\s|$)/g)) ok(m[6], m[2] || m[3] || m[4] || m[5], m[1]);
      for (const m of line.matchAll(/(?<!\d)(20\d\d)-(\d\d)-(\d\d)(?!\d(?!\d[:.\d]))/g)) ok(m[1], m[2], m[3]);
    }
    for (const m of t.matchAll(/(?<!\d)([0-3]?\d)\.\s?([a-zä]{3})[a-zä]*\.?\s(20\d\d)/gi)) { const i = MON.indexOf(m[2].toLowerCase().replace("mrz", "mär").replace("mae", "mär")); if (i >= 0) ok(m[3], i + 1, m[1]); }
    // Mehrere Tage: der am besten belegte. Fehlt vorn eine Ziffer („2.12.“ statt „22.12.“), gilt der vollständige.
    const best = [...new Set(D)].sort((a, b) => S[b] - S[a] || D.indexOf(a) - D.indexOf(b))[0]; if (!best) return null; const full = best[8] === "0" && !t.includes(best.slice(8) + ".") && D.find(k => k !== best && k.slice(0, 7) === best.slice(0, 7) && k[9] === best[9] && k[8] !== "0"); return full || best;
  }
  /** Merkmale, die auch dann noch lesbar sind, wenn das Logo es nicht ist */
  const SURE = [["Edeka", /wir\s\S{0,3}\s?lebensmittel|delikat\s?essen discounter|\bg&g\s/i], ["Rossmann", /mein drogeriemarkt|dirk ro[s5]{2}mann/i], ["dm", /\bdm-drog/i], ["H&M", /hennes\s?&|\bh\s?&\s?m\b/i], ["Rewe", /rewe[\s-](bonus|app)|www\.\s?rewe|\brewe markt/i], ["Aral", /^\W*aral\s|aral\s(ag|supercard)/im], ["Woolworth", /woolworth gmbh|w[o0]{2}l\s?wor\s?th\.\s?de/i]];
  function shop(lines) {
    const txt = lines.join("\n"); if (/\bl[i4]dl?\s?plus\b|\blidl\b|^\W*l.dl\W*$/im.test(txt)) return "Lidl"; const sure = SURE.find(s => s[1].test(txt)); if (sure) return sure[0]; lines = lines.filter(l => !/mwst|brutto|netto\W*:|:\W*netto/i.test(l)); // die Steuertabelle nennt „Netto“
    const flat = z => z.replace(/ä/gi, "a").replace(/ö/gi, "o").replace(/ü/gi, "u"), s = flat(lines.slice(0, 12).join(" ") + " " + lines.slice(-6).join(" ")), k = SHOPS.find(x => new RegExp("(^|[^a-zäöüß])" + flat(x).replace(" ", "\\s?") + "([^a-zäöüß]|$)", "i").test(s)); if (k) return k;
    const W = lines.slice(0, 5).flatMap(x => flat(x).toLowerCase().match(/[a-z]{6,}/g) || []), near = SHOPS.find(x => { const y = flat(x).toLowerCase(); return y.length > 6 && !/\s/.test(y) && W.some(z => z.length === y.length && [...z].filter((q, i) => q !== y[i]).length === 1 || z.length === y.length + 1 && [...z].some((q, i) => z.slice(0, i) + z.slice(i + 1) === y)); }); if (near) return near; // ein Buchstabe verlesen
    const l = lines.slice(0, 8).find(x => words(x).length >= 4 && /[aeiouyäöü]/i.test(x) && !/[a-zß][A-ZÄÖÜ]\s/.test(x) && !prices(x).length && !/\d{5}|str\.|stra(ß|ss)e|\b(tel|uid|rechnung|zwischenrechnung|separiert|invoice|tisch|table|netto|quittung|beleg|kassenbon|willkommen)\b|www\.|@/i.test(x)); return l ? tidy(l).slice(0, 40) : "";
  }
  /** → { store, date, total, items: [{ n, c, take }], lines }, Beträge in Cent; lines: lesbare Zeilen, die kein Posten wurden */
  const ADDR = /(?<!\d)\d{5}\s+[a-zäöü]|\bweg\s\d|mbh|:|str\.|stra(ß|ss)e|www\.|@|\.de\b|gmbh|vielen d|r(ü|u)cknahme|willkommen|umtausch|kreditkarte|kundenbeleg|\bkarte\b|zahlung/i;
  function parse(txt, today) { return rabs(parse0(txt, today)); }
  /** Mit den Rabatten als eigene Zeilen, so wie sie dastehen */
  /** cut: Der Text ist nur ein Abschnitt aus der laufenden Kamera, deshalb nichts aus der Summe erschließen */
  function parse0(txt, today, cut) {
    let r = scan(txt, today, false, cut); // steht der Kartenbeleg oben, kommt die Summe vor den Posten
    if (!r.items.length && r.total) { const z = scan(txt, today, true, cut); z.items = z.items.filter(x => x.c !== r.total && !ADDR.test(x.n)); if (z.items.length) r = Object.assign(z, { total: r.total }); }
    const has = r.items.map(x => x.n); r.lines = [...new Set(String(txt || "").split(/\r?\n/).filter(l => !SKIP.test(l) && !SUM.test(l) && !ADDR.test(l)).map(l => { const P = prices(l); return tidy(P.length ? l.slice(0, P[0].at) : l); }))].filter(n => rest(n).length >= 4 && !/(?=\S*\d)(?=\S*[a-z])\S{13,}|[bcdfghjklmnpqrstvwxz]{6,}/i.test(n) && n !== r.store && !has.includes(n) && L.norm(n) !== L.norm(r.store)).slice(0, 15);
    return r;
  }
  /** Verlesene Zeichen am Ende einer Zeile: „0:99 A“, „1799 A“, „1,50 %“ */
  const mend = l => /[€%]\s*(von|inkl)|mwst|must|steuer/i.test(l) ? l : l.replace(/(\s\d{1,3}):(\d\d)(?=\s?[AB]\W{0,3}$)/, "$1,$2").replace(/(\s\d{1,2},\d\d)[48](?=\s+\S{1,3}(\s\S{1,3})?$)/, "$1 A").replace(/(\s{2,}\d{1,2})(\d\d)(?=\s[AB]\W{0,3}$)/, "$1,$2").replace(/(\d,\d\d)\s?%(?=\W*(\s+\S{1,2})?$)/, "$1").replace(/(\s\d{1,3}[.,]\d)[cCoO](?=\W*$)/, "$10");
  /** Mengen- und Gewichtszeile zum Posten darüber: „2 Stk x 1,99“, „0,914 kg x 1,60 EUR/kg“, „10,00 l 1,919 EUR/l“ */
  const QTY = /^\W*\d{1,3}\s*(?:\d?s[a-zü]{1,4}\.?)?\s*[x×*][\W_]*\d{1,4}[,.]\s?\d\d\W*$/i, PER = /(?:eur|€)\W{0,2}\/|\/\s?kg\b/i, MINUS = /pfand|leergut|storno|r(ü|ue)ckgabe|retoure/i, LESS = /rabatt|preisvorteil|nachla(ss|ß)|coupon/i;
  function scan(txt, today, past, cut) {
    const A = String(txt || "").split(/\r?\n/).map(l => mend(l.trimEnd())).map(l => l.trim()).filter(Boolean), items = []; let total = null, done = false, open = "", no = "", wait = null, end = -1;
    for (let i = 0; i < A.length; i++) {
      let l = A[i]; const lead = l.match(/^\W*(\d{1,2})\s*[x×]\s*(\d{1,3})[,.]\s?(\d\d)\s+(?=.*[a-zäöü]{3})/i); if (lead) l = l.slice(lead[0].length); // dm: „2x 1,25 Düngestäbchen 2,50“
      const P = prices(l), last = P[P.length - 1];
      // Einzelpreis mal Menge prüft den Zeilenpreis: „0,69 x 2   1,38“
      const mul = l.match(/(\d{1,3})[,.]\s?(\d\d)\s*(?:€|eur)?\s*[x×]\s*(\d{1,2})(?=\s|$)/i), stuck = l.match(/(\d{1,3})[,.](\d\d)\s*[x×]\s*(\d)(\d{1,2})[,.](\d\d)/i);
      if (last && stuck && (+stuck[1] * 100 + +stuck[2]) * +stuck[3] === +stuck[4] * 100 + +stuck[5]) last.c = +stuck[4] * 100 + +stuck[5];
      else if (last && mul && +mul[3] > 1 && last.c > 0) { const e = +mul[1] * 100 + +mul[2], p = e * +mul[3]; if (last.c === e && P.length === 1 || last.c !== p && slip(last.c, p)) last.c = p; }
      if (SUM.test(l) && !NOSUM.test(l)) {
        if (last && last.c > 0 && total == null) total = last.c; if (last && !past) done = true;
        // Die Summe steht wegen Knicken manchmal eine Zeile höher
        if (!last && !past && items.length && /^\W*\S?\W*(\d{1,2} )?(summe|total|zu zahlen|gesamt)/i.test(l)) { const z = items[items.length - 1]; if (!z.n && z.c > 0 && z.at === i - 1) { total = z.c; items.pop(); } done = true; }
        if (done && end < 0) end = i; open = ""; continue;
      }
      if (done) continue;
      if (/urspr\S*\s*preis/i.test(l)) { const z = items[items.length - 1]; if (z && last) z.c = last.c; continue; } // davor stand der schon gesenkte Preis
      const n = last ? tidy(l.slice(0, P[0].at)) : "", named = rest(n).length >= 3;
      if (!last) {
        no = nr(l); const ok = !SKIP.test(l) && !/(?<!\d)\d{5}\s+[a-zäöü]|str\.|stra(ß|ss)e/i.test(l) && !/^\W*art\W.{0,3}ean/i.test(l) && rest(l).length >= 3; open = "";
        if (wait && ok) { wait.n = tidy(l); wait = null; continue; } if (!ok) continue; open = tidy(l);
        // Der Preis steht da, ist aber nicht lesbar
        const m = l.match(/^(.*?[a-zäöü.]{2}.*?)\s{3,}(?:[a-z\W]{1,3}\s+)?\W{0,2}([\d,.:;-]{1,6}\S?)(\s+\S{1,2}){0,2}$/i); if (m && !past && i > 3 && !/:\s*$/.test(m[1]) && (lead || /[,.:;]|^\d{2,}$/.test(m[2]))) items.push({ n: tidy(m[1]), c: lead ? +lead[1] * (+lead[2] * 100 + +lead[3]) : null, take: true, no, at: i, chk: true });
        continue;
      }
      if (!open && !past && /^\W*\d{1,3}\s*st(k|ück|uck)\.?\s*[x×]/i.test(l) && P.length && !QTY.test(l) && !PER.test(l)) { items.push(wait = { n: "", c: last.c, take: true, no: "", at: i }); continue; } // Hornbach: der Name folgt
      if (!open && (QTY.test(l) || PER.test(l) && !named)) continue; if (PER.test(l) && /\d\s?[l1]\s/.test(l) && !/\bA\b/.test(l)) continue;
      if (SKIP.test(l) && !(named && /rabatt|coupon|gutschein/i.test(l))) { if (!/[a-zäöüß]{4,}/i.test(n.replace(SKIP, ""))) { open = ""; continue; } if (/\b(mwst|ust|uid|steuer|zwischensumme|gegeben|r(ü|ue)ckgeld|kartenzahlung|mastercard|visa|girocard)\b/i.test(l)) { open = ""; continue; } }
      if (items.length && items[items.length - 1].at === i - 1 && items[items.length - 1].c == null && !named && !/[x×*]/.test(l)) items.pop();
      if (named) {
        let c = last.c; if (LESS.test(n) && !/ohne|nicht/i.test(n) && !P.some(p => p.c < 0)) c = -P[0].c; // Minus nicht gelesen, dahinter steht vielleicht der neue Preis
        if (c < 0 && LESS.test(n)) { const z = items.filter(x => x.c > 0).pop(), w = -c % 1000; if (z && -c > z.c && /^7\d\d\d$/.test(-c) && w && w <= z.c) c = -w; } // „-0,06“ als „70,06“ gelesen
        const x = { n, c, take: true, no: nr(l), at: i }; if (/^art(ikel|\.)?\W*\d*$/i.test(n)) { x.n = ""; wait = x; } if (c) items.push(x); open = ""; continue;
      }
      // Name und Preis in zwei Zeilen: "Toner HP 305" und darunter "2 x 24,99   49,98"
      if (open && last.c) { const q = l.match(/(\d{1,2})\s*(?:st(?:k|ck|ück)?\.?\s*)?[x×*]/i), kg = l.match(/(\d{1,2}[,.]\d{3})\s*kg/i), f = P.length > 1 || /\d,\d{3}\s*[x×*]/.test(l) ? 1 : kg ? L.num(kg[1]) : q ? +q[1] : 1; if (items.length && items[items.length - 1].at === i - 1 && items[items.length - 1].c == null) items.pop(); items.push({ n: open, c: Math.round(last.c * f), take: true, no, at: i }); }
      else if (last.c && !past && !/[x×*]|kg/i.test(l) && /^\W*(\(?\w{1,2}\)?\W*)?$/.test(l.slice(0, P[0].at))) items.push({ n: "", c: last.c, take: true, no: "", at: i }); // Preis ohne lesbaren Namen: Feld zum Ergänzen
      open = "";
    }
    // Ein Minus ist ein Rabatt, auch wenn das Wort davor nicht lesbar ist
    items.forEach(x => { if (x.c < 0 && !MINUS.test(x.n)) x.rab = true; });
    if (cut) items.splice(0, items.length, ...items.filter(x => x.c != null)); else if (end >= 0 || total) fix(A, end); else if (items.filter(x => x.c == null).length > 3) items.splice(0, items.length, ...items.filter(x => x.c != null));
    /** Summe und Posten müssen zusammenpassen. Was auf dem Bon noch einmal steht, hilft beim Prüfen. */
    function fix(A, end) {
      const after = A.slice(Math.max(0, end)).flatMap(l => prices(l).map(p => p.c)), n = c => after.filter(x => x === c).length, X = items.filter(x => x.c != null), s = add(X);
      if (total == null && end >= 0 && !(s > 0 && n(s))) total = [...new Set(after)].filter(c => c > 0 && n(c) > 1 && c >= s).sort((a, b) => n(b) - n(a) || b - a)[0] || null;
      if (s > 0 && s !== total && n(s) > (total == null ? 0 : 1) || s !== total && s > 0 && n(s) && (total == null || slip(s, total) || X.length > 1 && n(total) < 2)) total = s;
      else if (total && n(total) < 2) { const b = [...new Set(after)].filter(c => slip(c, total)).sort((a, b) => n(b) - n(a))[0]; if (b && n(b) > n(total)) total = b; }
      const bad = items.filter(x => x.c == null), d = total ? total - s : 0; // genau ein Preis unlesbar: Die Summe sagt, welcher es war
      if (bad.length === 1 && d && (d < 0) === LESS.test(bad[0].n)) { bad[0].c = d; if (d < 0) bad[0].rab = true; }
      if (!total || d === 0 || items.filter(x => x.c == null).length > 6) for (let i = items.length - 1; i >= 0; i--) if (items[i].c == null) items.splice(i, 1);
    }
    if (!total && !cut && items.some(x => x.n)) while (!items[items.length - 1].n) items.pop(); // ohne Summe laufen Zahlungszeilen mit
    // Was ohne Namen übrig ist und die Summe sprengt, war kein Posten
    if (total && add(items) !== total && add(items.filter(x => x.n)) === total) items.splice(0, items.length, ...items.filter(x => x.n));
    // Zweimal dieselbe Ware mit verschiedenem Preis: einer ist verlesen, die Summe sagt, welcher
    if (total && add(items) !== total) for (const a of items) { const b = items.find(y => y !== a && (like(a.no, y.no) || like(L.fold(a.n), L.fold(y.n))) && y.c !== a.c && add(items) - a.c + y.c === total); if (b) { a.c = b.c; break; } }
    items.forEach(x => { delete x.no; delete x.at; });
    items.forEach(x => { if (total && x.c > total && !items.some(y => y.c < 0)) x.chk = true; });
    const store = shop(A), cat = !SHOPS.includes(store) && !SURE.some(s => s[0] === store) && /\btisch\b|\bbewirtung|\btable\b|trinkgeld|\btip\b|taverna|\bmen(ü|u)\)/i.test(A.join("\n")) ? "Imbiss & Restaurant" : "";
    return Object.assign({ store, date: day(A.join("\n"), today), total, items, count: count(A.join("\n")) }, cat ? { cat } : {});
  }
  /** Gleich lang und nur eine Ziffer anders */
  const slip = (a, b) => { a = String(a); b = String(b); return a !== b && a.length === b.length && [...a].filter((x, i) => x !== b[i]).length === 1; };
  /** "Anzahl Teile: 3" oder "3 Artikel" */
  function count(t) { const m = t.match(/anzahl\s+\S{3,8}\s*[:=]?\s*(\d{1,2})\b/i) || t.match(/(?:^|\n)\W*(\d{1,2})\s+(?:artikel|teile|posten)\b/i); return m && +m[1] <= 30 ? +m[1] : 0; }
  /** Antwort von Claude zum Bon */
  function answer(src, today) { return answers(src, today)[0]; }
  /** Alle Bons aus einer Antwort, auch mehrere Blöcke oder eine Liste */
  function answers(src, today) {
    const t = String(src || ""), O = [], put = s => { try { const o = JSON.parse(s), l = Array.isArray(o) ? o : o && Array.isArray(o.bons) ? o.bons : [o]; O.push(...l.filter(x => x && typeof x === "object")); return true; } catch (e) { return false; } };
    for (const m of t.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)) put(m[1]);
    if (!O.length && !put(t.trim())) for (let i = 0, a = -1, d = 0, q = false; i < t.length; i++) { const c = t[i]; if (q) { if (c === "\\") i++; else if (c === '"') q = false; continue; } if (c === '"' && d) q = true; else if (c === "{") { if (!d++) a = i; } else if (c === "}" && d && !--d) put(t.slice(a, i + 1)); }
    if (!O.length) throw new Error("Im Text steckt kein lesbarer Bon. Kopiere bitte die ganze Antwort von Claude.");
    if (O.length === 1) return [bon1(O[0], today)]; const R = O.slice(0, 200).map(o => { try { return bon1(o, today); } catch (e) { return null; } }).filter(Boolean); if (!R.length) throw new Error("In der Antwort stehen weder Posten noch eine Summe."); return R;
  }
  function bon1(o, today) {
    const eur = v => typeof v === "number" ? Math.round(v * 100) : L.cents(v), items = (o && Array.isArray(o.posten) ? o.posten : []).slice(0, 200).map(x => ({ n: L.str(x && x.name, 80), c: eur(x && x.preis), take: true })).filter(x => x.n && x.c);
    const total = eur(o && o.summe) || null; if (!items.length && !total) throw new Error("In der Antwort stehen weder Posten noch eine Summe.");
    return rabs({ store: L.str(o.laden, 40), date: day(String(o.datum || ""), today), total, items });
  }
  /** Rabattzeilen wie „Lidl Plus Rabatt -0,68“. Pfand und Storno gehören nicht dazu. */
  const isRab = x => x.c < 0 && x.rab === true || x.c < 0 && !/pfand|leergut|storno|r(ü|ue)ckgabe|retoure/i.test(x.n) && /rabatt|coupon|gutschein|nachla(ss|ß)|vorteil|ersparnis|gespart|sparpreis|aktion|bonus|treue|payback|lidl\s?plus|%/i.test(x.n);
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
  /** hint: Bereich, der sich aus dem ganzen Bon ergibt, etwa „Tisch 6“ im Restaurant */
  function what(items, store, old, hint) {
    const s = store ? L.catHit(store, old) : "", own = s && (old || []).some(x => x.cs && x.cat === s && L.shopKey(x.t) === L.shopKey(store)); if (s && (s !== "Lebensmittel" || own)) return s; if (hint && !s) return hint;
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
  const api = { parse, answer, answers, split, category, label, match, join, brand, what, back, prices, day, isRab, rabs, old, moreRab, raw: parse0 };
  if (typeof module === "object" && module.exports) module.exports = api; else root.BELEG = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
