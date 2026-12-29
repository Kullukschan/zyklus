"use strict";
/* Rezepte: ablegen, einlesen und kochen. Zu jedem Schritt stehen die Mengen, die man dort braucht.
   Gespeichert wird je Rezept ein Eintrag „recipe“:
   { title, por, min, kcal, tags: [], src, note, ing: [{ n, q, lo, u, d, grp }], steps: [{ h, x, z }] }
   lo: untere Grenze bei „2–3“. grp und h: Überschrift, ab der sie gilt („Für den Teig“). z: von Hand oder beim Einlesen festgelegte Mengen des Schritts [{ n, q, u, grp }].
   Fehlt z, sucht die App die Zutaten im Text des Schritts. Dabei rät sie nie eine Teilmenge: Was in mehreren Schritten ohne Menge vorkommt, heißt dort „insgesamt“. */
const REZ = (() => {
  const L1 = typeof window === "undefined" ? require("./logic.js") : L, norm = L1.norm, str = L1.str;
  const FR = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125 }, FC = "½¼¾⅓⅔⅛";
  const NUM = `(?:\\d+ ?[${FC}]|\\d+ \\d/\\d|\\d+/\\d+|\\d+(?:[.,]\\d+)?|[${FC}])`, SPAN = `(${NUM})(?:\\s*(?:-|–|bis)\\s*(${NUM}))?`, END = "(?![A-Za-zÄÖÜäöüß])";
  /** „1 ½“, „1/2“ und „0,5“ als Zahl */
  function val(s) {
    s = String(s == null ? "" : s).trim(); let m = /^(\d+)? ?([½¼¾⅓⅔⅛])$/.exec(s); if (m) return +(m[1] || 0) + FR[m[2]];
    m = /^(?:(\d+) )?(\d+)\/(\d+)$/.exec(s); if (m) return +m[3] ? +(m[1] || 0) + m[2] / m[3] : null; return s ? L1.num(s) : null;
  }
  const MEAS = /^(?:kg|g|mg|ml|l|dl|cl)$/i;
  /** Zahl zum Lesen: Gramm und Milliliter glatt, sonst mit Bruch */
  function nice(q, u) {
    if (q == null) return ""; if (/^(?:g|ml)$/i.test(u || "") && q >= 20) return String(Math.round(q));
    const w = Math.floor(q + 0.02), r = q - w, f = Object.keys(FR).find(k => Math.abs(FR[k] - r) < 0.02); if (Math.abs(r) < 0.021) return String(w);
    return f && !MEAS.test(u || "") ? (w || "") + f : String(Math.round(q * 100) / 100).replace(".", ",");
  }
  const amount = (q, u, lo) => [q == null ? "" : (lo != null && lo !== q ? nice(lo, u) + "–" : "") + nice(q, u), q != null && /^(?:Stück|Stk|St)$/i.test(u || "") ? "" : u].filter(Boolean).join(" ");
  const line = z => [amount(z.q, z.u, z.lo), z.n].filter(Boolean).join(" ");

  // ---------------------------------------------------------------- Zutaten lesen
  const UNIT = "kg|mg|g|ml|dl|cl|l|Liter|Gramm|EL|TL|Esslöffel|Teelöffel|Stück|Stk|St|Packung(?:en)?|Pck|Pkg|Pkt|Päckchen|Paket|Beutel|Dosen?|Gläser|Glas|Bund|Becher|Flaschen?|Kiste|Netz|Tüten?|Tafeln?|Tassen?|Prisen?|Zehen?|Scheiben?|Blatt|Blätter|Stangen?|Zweige?|Stiele?|Würfel|Msp|Messerspitzen?|Kopf|Köpfe|Knollen?|Handvoll|Spritzer|Schuss|Tropfen|Rollen?|Kugeln?|Ringe?|cm";
  const VAGUE = "etwas|wenig|reichlich|einige|evtl\\.?|eventuell|n\\. ?B\\.|nach Belieben|nach Bedarf|nach Geschmack";
  /** „Zwiebel(n)“, „Zehe/n“: Einzahl oder Mehrzahl passend zur Menge */
  const plural = (s, q) => s.replace(/([A-Za-zäöüß])(?:\((e?n|e|er|s)\)|\/(e?n|e)(?![A-Za-zäöüß]))/g, (_, a, b, c) => a + (q != null && q > 1 ? b || c : ""));
  /** Zeile einer Zutatenliste, zum Beispiel „1 ½ TL Zimt“, „2-3 Zehe/n Knoblauch“ oder „etwas Öl“ */
  function ingLine1(s) {
    s = String(s || "").replace(/[\u00a0\u2009\u202f\t]/g, " ").replace(/^\s*[-–•*·▢☐]\s+/, "").replace(/\s+/g, " ").trim(); if (!s) return null;
    let m = new RegExp("^(?:ca\\. ?|circa |etwa )?" + SPAN + "\\s*(.*)$", "i").exec(s);
    if (m && m[3]) {
      const a = val(m[1]), b = m[2] ? val(m[2]) : null, q = b != null ? Math.max(a, b) : a, lo = b != null && a !== b ? Math.min(a, b) : null; let rest = plural(m[3], q), u = "";
      const w = new RegExp("^(?:x )?(" + UNIT + ")\\.?(?:,? (gestr|geh|gestrichene?r?|gehäufte?r?)\\.?,?)?(?: |$)", "i").exec(rest);
      if (w && rest.slice(w[0].length).trim()) { u = w[1] + (w[2] ? (/^geh/i.test(w[2]) ? " gehäuft" : " gestrichen") : ""); rest = rest.slice(w[0].length); }
      return { n: str(rest.replace(/^x /i, ""), 80), q, lo: lo == null ? undefined : lo, u: u.replace(/^(el|tl)\b/i, x => x.toUpperCase()).replace(/^Gramm/i, "g").replace(/^Liter/i, "l") };
    }
    m = new RegExp("^(" + VAGUE + ") (.+)$", "i").exec(s); if (m) return { n: str(plural(m[2], 2), 80), q: null, u: /^(?:n\.|nach B)/i.test(m[1]) ? "nach Belieben" : /^ev/i.test(m[1]) ? "eventuell" : m[1].toLowerCase() };
    m = /^(Prise|Msp\.?|Schuss|Spritzer|Handvoll|Bund) (.+)$/i.exec(s); return m ? { n: str(m[2], 80), q: 1, u: m[1] } : { n: str(plural(s, 2), 80), q: null, u: "" };
  }
  const isHead = s => /^.{2,60}:$/.test(s) && !/[.!?]./.test(s), headOf = s => str(s.replace(/^#+\s*/, "").replace(/\s*:$/, ""), 60);
  /** Zutaten, eine pro Zeile. Eine Zeile mit Doppelpunkt am Ende („Für den Teig:“) beginnt eine Gruppe. */
  function ings(txt) {
    let grp = ""; const out = [];
    String(txt || "").split("\n").map(s => s.trim()).filter(Boolean).forEach(s => { if (isHead(s) || /^#/.test(s)) { grp = headOf(s); return; } const z = ingLine1(s); if (z && z.n) { if (grp) z.grp = grp; out.push(z); } });
    return out.slice(0, 80);
  }
  const ingText = I => { let g = ""; return (I || []).map(z => { const h = (z.grp || "") !== g ? (g = z.grp || "", (g || "Außerdem") + ":\n") : ""; return h + line(z); }).join("\n"); };

  // ---------------------------------------------------------------- Zubereitung gliedern
  const ABBR = /(?:^|[\s(])(?:ca|bzw|evtl|ggf|inkl|pck|pkt|pkg|max|mind|nr|gestr|geh|usw|msp|gr|z|b|u|d|h|o|ä|s|vgl)\.$/i, TIME = /(?:min|std|sek)\.$/i;
  const START = /^(?:Dann|Danach|Den|Die|Das|Der|Dem|In|Im|Mit|Anschließend|Nun|Jetzt|Zum|Zur|Inzwischen|Währenddessen|Alles|Alle|Nach|Auf|Aus|Eine?[nr]?|Zuletzt|Vor|Wenn|Sobald|Bei|Unter|Wieder|Am)\b/;
  /** Fließtext in Sätze teilen, ohne an „ca.“ oder „30 Min.“ hängen zu bleiben */
  function sentences(t) {
    const out = []; t.replace(/\s+/g, " ").trim().replace(/([.!?])\s+(?=[A-ZÄÖÜ„(\d])/g, "$1\n").split("\n").forEach(s => {
      const p = out[out.length - 1], glue = p && (ABBR.test(p) || TIME.test(p) && !START.test(s) || /\d\.$/.test(p) && /^\d/.test(s));
      if (glue) out[out.length - 1] = p + " " + s; else out.push(s);
    });
    // ganz kurze Sätze beim vorigen lassen: „Alles verrühren. Fertig.“
    return out.filter(Boolean).reduce((a, s) => { const p = a[a.length - 1]; if (p && (s.length < 24 || p.length < 24) && p.length + s.length < 140) a[a.length - 1] = p + " " + s; else a.push(s); return a; }, []);
  }
  const NOHEAD = /^(?:tipps?|hinweis|achtung|alternative?|info|wichtig|variante|zutaten)$/i;
  /** Text der Zubereitung in Schritte. split: lange Absätze in Sätze teilen und „Teig: Mehl …“ als Überschrift nehmen */
  function steps(txt, split) {
    let h = ""; const out = [];
    String(txt || "").split("\n").map(s => s.replace(/[\u00a0\t]/g, " ").trim()).filter(Boolean).forEach(s => {
      if (isHead(s) || /^#/.test(s)) { h = headOf(s); return; }
      s = s.replace(/^(?:(?:Schritt\s*)?\d{1,2}\s*[.):]\s+|[-–•*·]\s+)(?=\S)/i, ""); if (/^(?:Schritt\s*)?\d{1,2}[.):]?$/i.test(s)) return; let A = [s];
      if (split) { const m = /^([A-ZÄÖÜ][A-Za-zÄÖÜäöüß -]{2,30}):\s+(?=[A-ZÄÖÜ\d])/.exec(s); if (m && !NOHEAD.test(m[1])) { h = m[1].trim(); s = s.slice(m[0].length); } A = s.length > 110 ? sentences(s) : [s]; }
      A.forEach(x => out.push(h ? { h, x: str(x, 1200) } : { x: str(x, 1200) }));
    }); return out.slice(0, 80);
  }
  /** Schritte als { h, x, z }. Im Essensplan sind es einfache Sätze, „Teig: …“ gilt dort als Überschrift, wenn die Zutaten Gruppen haben. */
  function stepsOf(r) {
    const G = (r.ing || []).some(z => z.grp); let h = "";
    return (r.steps || []).map(s => { if (typeof s !== "string") return s; const m = G && /^([A-ZÄÖÜ][^:.!?]{1,58}): (.+)$/s.exec(s); if (m) h = m[1]; return h ? { h, x: m ? m[2] : s } : { x: s }; });
  }
  const stepText = r => { let h = ""; return stepsOf(r).map(s => { const t = (s.h || "") !== h ? (h = s.h || "", (h || "Weiter") + ":\n") : ""; return t + s.x; }).join("\n"); };

  // ---------------------------------------------------------------- Zutaten im Text finden
  /** Wortstamm: ohne Umlaute und ohne Endung der Mehrzahl */
  const stem = w => { const x = L1.fold(w).replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u").replace(/ /g, ""); if (/^ei(?:er|ern)?$/.test(x)) return "ei"; const y = x.replace(/s$/, "").replace(/(?:ern|en|er|n|e)$/, ""); return y.length >= 4 ? y : x; };
  const ADJ = /^(?:rote|grüne|gelbe|weiße|braune|schwarze|frische|große|kleine|helle|dunkle|heiße|kalte|warme|weiche|flüssige|saure|süße|neutrale|gehackte|passierte|getrocknete|geriebene|gemahlene|stückige|junge|reife|feine|grobe|bunte|gemischte|italienische|griechische|zarte)[rsnm]?$/i;
  const JUNK = /^(?:Zimmertemperatur|Raumtemperatur|Dosen?|Scheiben?|Stücke?n?|Größe|Packung|Art|TK|Bio|Zum|Zur|Zu|Für|Den|Die|Das|Der|Oder|Und|Ca|Fett|Typ|Belieben|Bedarf|Braten|Anbraten|Garnieren|Bestreuen|Bestäuben|Backen|Kochen|Form|Blech|Wahl|Gr|Std|Min|Pck|EL|TL|Kl|Rest)$/i;
  /** Teile, die an eine Zutat angehängt sein dürfen: Zwiebelringe gehören zur Zwiebel, Buttermilch nicht zur Butter */
  const TAIL = /^(?:s|n|en|er)?(?:wurfel|scheib|ring|stuck|spalt|streif|schnitz|halft|saft|schal|abrieb|blatt|zeh|flock|raspel|stift|gemisch|mischung|gelb|weiss|schnee|wass|filet|rosch|kern|pulv|mass|brosel|krumel)/;
  function keys(n) {
    const W = String(n).split(/[^A-Za-zÄÖÜäöüßéèêîâçñ]+/).filter(Boolean), good = W.filter(w => /^[A-ZÄÖÜ]/.test(w) && !ADJ.test(w) && !JUNK.test(w) && (w.length > 2 || /^(?:Ei|Öl)$/i.test(w)));
    const K = good.length ? good : W.filter(w => w.length > 2 && !ADJ.test(w) && !JUNK.test(w)).slice(0, 1); return { k: K.map(stem), full: K.map(L1.fold), adj: W.filter(w => !K.includes(w) && w.length > 2).map(stem) };
  }
  /** Passt das Wort zur Zutat? 3 genau, 2 Zusammensetzung („Zwiebelringe“), 1 Oberbegriff („Mehl“ zu „Weizenmehl“) */
  function fits(w, K) {
    const s = stem(w), low = !/^[A-ZÄÖÜ]/.test(w), f = L1.fold(w); let b = 0;
    K.k.forEach((k, i) => {
      if (low) { if (f === K.full[i]) b = 3; else if (k === "salz" && /^(?:ge|ein|nach)?salzen$/.test(f) || k === stem("Pfeffer") && /^(?:ge)?pfeffern$/.test(f)) b = 3; return; }
      if (s === k) b = 3; else if (b < 2 && s.length > k.length && s.startsWith(k) && TAIL.test(s.slice(k.length))) b = 2;
      else if (b < 1 && (s.length >= 4 || s === "ol") && k.length > s.length && (k.endsWith(s) || s.length >= 5 && k.startsWith(s) && /^(?:s|n|en)?pulv/.test(k.slice(s.length)))) b = 1;
    }); return b;
  }
  const groupHit = (grp, t) => { const G = keys(grp).k; return G.length > 0 && String(t).split(/[^A-Za-zÄÖÜäöüß]+/).some(w => /^[A-ZÄÖÜ]/.test(w) && G.includes(stem(w))); };
  const QBEFORE = new RegExp(SPAN + "\\s*(?:(" + UNIT + ")\\.?\\s+)?((?:(?:der|des|von|vom|von der|[a-zäöüß]{3,}(?:e|en|er|es|em))\\s+){0,2})$", "i"), VAGUEB = /(?:^|\s)(etwas|wenig|eine Prise|einer Prise|einen Schuss|einem Schuss|einen Spritzer)\s+(?:[a-zäöüß]+(?:e|en|er|es)\s+)?$/i;
  const PARTB = /(Hälfte|Drittel|Viertel)\s+(?:der|des|vom|von der|von)\s+(?:[a-zäöüß]+n\s+)?$/, RESTB = /(?:rest(?:liche|lichen|licher|liches)|übrige[nrs]?|Rest (?:der|des|vom|von der))\s+(?:[a-zäöüß]+[ne]\s+)?$/i, PART = { "Hälfte": 0.5, Drittel: 1 / 3, Viertel: 0.25 };
  /** Zutaten eines Textes: [{ i, q, lo, u, w, rest, at: [Beginn, Länge der Menge] }] */
  function find(x, h, I, KS, used) {
    const out = [], add = (i, o) => { const e = out.find(y => y.i === i); if (!e) return out.push(Object.assign({ i }, o)); if (o.at) e.at = (e.at || []).concat(o.at); if (o.q == null) return; if (e.q == null) { e.q = o.q; e.lo = o.lo; e.u = o.u; } else if (norm(e.u) === norm(o.u)) { if (e.lo != null || o.lo != null) e.lo = (e.lo == null ? e.q : e.lo) + (o.lo == null ? o.q : o.lo); e.q += o.q; } };
    const al = /(alle|restlichen?|übrigen?|sämtliche)\s+(?:(?:\S+)\s+)?Zutaten/i.exec(x), wide = al && I.some(z => z.grp && groupHit(z.grp, x)) ? x : h;
    if (al) { const G = I.some(z => z.grp && groupHit(z.grp, wide)); I.forEach((z, i) => { if ((!G || z.grp && groupHit(z.grp, wide)) && !(/^(?:rest|übrig)/i.test(al[1]) && used.has(i))) add(i, {}); }); }
    const R = /[A-Za-zÄÖÜäöüßéèêîâçñ]+/g; let m;
    while ((m = R.exec(x))) {
      const w = m[0]; if (JUNK.test(w) || (w.length < 3 && !/^(?:Ei|Öl)$/.test(w))) continue;
      let C = I.map((z, i) => ({ i, f: fits(w, KS[i]) })).filter(c => c.f); if (!C.length) continue; const top = Math.max(...C.map(c => c.f)); C = C.filter(c => c.f === top);
      const before = x.slice(0, m.index);
      if (C.length > 1) { // zuerst die Gruppe zur Überschrift („Butter“ im Teig, nicht die der Creme), dann „rote Zwiebel“ gegen „Zwiebel“
        const g = C.filter(c => I[c.i].grp && (groupHit(I[c.i].grp, h) || groupHit(I[c.i].grp, x))); if (g.length) C = g;
        const P = before.split(/[^A-Za-zÄÖÜäöüß]+/).filter(Boolean).slice(-2).map(stem), sc = c => KS[c.i].adj.filter(a => P.includes(a)).length, best = Math.max(...C.map(sc)); C = C.filter(c => sc(c) === best); if (!best) { const p = C.filter(c => !KS[c.i].adj.length); if (p.length) C = p; }
      }
      const a = QBEFORE.exec(before), v = VAGUEB.exec(before), p = PARTB.exec(before); let o = {};
      const okA = a && !/[\d°,./–-]$/.test(before.slice(0, a.index)) && !/(?:°|Uhr|Grad)/.test(a[0]) && !(a[4] && /(?:mit|unter|über|nach|lang|backen|kochen|braten|rühren|gehen|lassen|ziehen|köcheln)\s/i.test(a[4]));
      if (okA && C.length === 1) { const q1 = val(a[1]), q2 = a[2] ? val(a[2]) : null; o = { q: q2 == null ? q1 : Math.max(q1, q2), lo: q2 == null ? undefined : Math.min(q1, q2), u: a[3] || (MEAS.test(I[C[0].i].u) ? "" : I[C[0].i].u) || "", at: [[a.index, a[1].length + (a[2] ? a[0].slice(a[1].length).indexOf(a[2]) + a[2].length : 0)]] }; if (/^(?:el|tl)$/i.test(o.u)) o.u = o.u.toUpperCase(); }
      else if (p) o = { part: PART[p[1]] }; else if (RESTB.test(before)) o = { rest: true }; else if (v) o = { w: v[1].toLowerCase().replace(/^eine[nmr]? /, "1 ").replace("prise", "Prise").replace("schuss", "Schuss").replace("spritzer", "Spritzer") };
      C.forEach(c => add(c.i, o));
    } return out;
  }
  /** Zu jedem Schritt die Zutaten mit Beschriftung. f: Faktor der Portionen. Ergebnis je Schritt: { h, x, z: [{ i, n, a, all }], own } */
  function plan(r, f) {
    f = f || 1; const I = r.ing || [], KS = I.map(z => keys(z.n)), used = new Set(), S1 = stepsOf(r);
    const U = S1.map(s => {
      const auto = find(s.x, s.h || "", I, KS, used), at = auto.flatMap(u => u.at || []); let z = auto;
      if (s.z) z = s.z.map(y => { const K = I.map((o, i) => i).filter(i => norm(I[i].n) === norm(y.n)), i = K.find(i => norm(I[i].grp) === norm(y.grp)); return { i: i != null ? i : K.length ? K[0] : -1, n: y.n, q: y.q, u: y.u }; });
      z.forEach(u => used.add(u.i)); return { s, z, at };
    });
    const cnt = {}, gone = {}; U.forEach(o => o.z.forEach(u => { if (u.i >= 0) cnt[u.i] = (cnt[u.i] || 0) + 1; }));
    return U.map(({ s, z, at }) => ({ h: s.h || "", x: scale(s.x, f, at), own: !!s.z, z: z.map(u => {
      const g = I[u.i], tot = g ? amount(g.q == null ? null : g.q * f, g.u, g.lo == null ? null : g.lo * f) : "", n = g ? g.n : u.n; let a = tot, all = false;
      if (u.q != null) { a = amount(u.q * f, u.u, u.lo == null ? null : u.lo * f); if (g && norm(u.u) === norm(g.u)) gone[u.i] = (gone[u.i] || 0) + u.q; }
      else if (u.w) a = u.w; else if (!g) a = "";
      else if (u.part) { if (g.q != null) { a = amount(g.q * u.part * f, g.u); gone[u.i] = (gone[u.i] || 0) + g.q * u.part; } }
      else if (u.rest) { const left = g.q != null && gone[u.i] ? g.q - gone[u.i] : null; a = left != null && left > 0.001 ? amount(left * f, g.u) : tot && g.q != null ? "Rest von " + tot : "Rest"; }
      else if (cnt[u.i] > 1 && g.q != null) all = true;
      return { i: u.i, n, a, all, grp: g && g.grp || "" };
    }) }));
  }
  /** Mengen im Text mitrechnen, wenn für mehr oder weniger Personen gekocht wird. at: Mengen ohne Einheit, die zu einer Zutat gehören („2 Eier“) */
  function scale(x, f, at) {
    if (!f || Math.abs(f - 1) < 1e-6) return x; const A = (at || []).slice(), R = new RegExp(SPAN + "\\s*(kg|g|ml|dl|cl|l|EL|TL|Esslöffel|Teelöffel|Liter|Gramm)" + END, "g"); let m;
    while ((m = R.exec(x))) { const b = x.slice(0, m.index); if (/(?:je|pro|à|jeweils)\s+(?:ca\.\s*)?$/i.test(b) || /[\d,.\/]$/.test(b)) continue; const len = m[1].length + (m[2] ? m[0].slice(m[1].length).indexOf(m[2]) + m[2].length : 0); if (!A.some(a => a[0] < m.index + len && m.index < a[0] + a[1])) A.push([m.index, len, m[3]]); }
    A.sort((a, b) => b[0] - a[0]).forEach(a => { const t = x.slice(a[0], a[0] + a[1]), u = a[2] || (new RegExp("^\\s*(" + UNIT + ")" + END).exec(x.slice(a[0] + a[1])) || [])[1] || ""; x = x.slice(0, a[0]) + t.replace(new RegExp(NUM, "g"), n => nice(val(n) * f, u)) + x.slice(a[0] + a[1]); }); return x;
  }
  /** Für Essensplan und Sicherung: Schritte als einfache Sätze, Überschrift davor */
  const flat = (r, f) => { let h = ""; return plan(r, f).map(s => { const t = s.h && s.h !== h ? s.h + ": " : ""; h = s.h; return t + s.x; }); };
  const scaled = (I, f) => (I || []).map(z => Object.assign({}, z, z.q == null ? {} : { q: Math.round(z.q * f * 100) / 100 }, z.lo == null ? {} : { lo: Math.round(z.lo * f * 100) / 100 }));

  // ---------------------------------------------------------------- Einlesen: Vorlage der App, Chefkoch und andere Seiten, einfacher Text
  const TAGS1 = ["Frühstück", "Hauptgericht", "Suppe", "Salat", "Beilage", "Backen", "Dessert", "Snack", "Vegetarisch", "Vegan", "Schnell"];
  const unHtml = s => String(s == null ? "" : s).replace(/<br\s*\/?>|<\/p>|<\/li>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(+n, 0x10ffff))).replace(/&amp;/g, "&").trim();
  const arr = x => Array.isArray(x) ? x : x == null || x === "" ? [] : [x], first = x => { const v = arr(x)[0]; return v == null ? null : v; };
  const web = u => { u = String(u && typeof u === "object" ? u["@id"] || u.url || "" : u || "").trim(); return /^https?:\/\/[^\s"<>]+$/i.test(u) ? u.slice(0, 300) : ""; };
  const numIn = x => { const m = /\d+(?:[.,]\d+)?/.exec(String(x == null ? "" : x)); return m ? L1.num(m[0]) : null; };
  const isoMin = s => { const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(String(s || "")); return m && +(m[1] || 0) * 1440 + +(m[2] || 0) * 60 + +(m[3] || 0) || null; };
  const done = r => r.title && (r.ing.length || r.steps.length) ? Object.assign(r, { title: str(r.title, 160), por: r.por > 0 && r.por < 200 ? r.por : null, tags: [...new Set(arr(r.tags).map(t => str(t, 30)).filter(Boolean))].slice(0, 12) }) : null;
  /** Rezept, wie es Kochseiten für Suchmaschinen hinterlegen (schema.org) */
  function fromSchema(o) {
    const S1 = [], walk = (x, h) => arr(x).forEach(y => { if (typeof y === "string") steps(unHtml(y), true).forEach(s => S1.push(h && !s.h ? { h, x: s.x } : s)); else if (y && y.itemListElement) walk(y.itemListElement, y["@type"] === "HowToSection" ? str(unHtml(y.name), 60) : h); else if (y && (y.text || y.name)) walk(unHtml(y.text || y.name), h); });
    walk(o.recipeInstructions, ""); const n = o.nutrition || {}, ty = s => TAGS1.find(t => norm(t) === norm(s));
    return done({ title: unHtml(first(o.name)), por: numIn(first(o.recipeYield)), min: isoMin(o.totalTime) || (isoMin(o.prepTime) || 0) + (isoMin(o.cookTime) || 0) || null, kcal: numIn(n.calories), tags: arr(o.recipeCategory).concat(typeof o.keywords === "string" ? o.keywords.split(",") : arr(o.keywords)).map(ty).filter(Boolean), src: web(o.url || o.mainEntityOfPage), note: "",
      ing: ings(arr(o.recipeIngredient || o.ingredients).map(unHtml).join("\n")), steps: S1.slice(0, 80) });
  }
  /** Form der App, siehe FORMAT */
  function fromOwn(o) {
    const sub = z => typeof z === "string" ? ingLine1(z) : { n: str(z.name != null ? z.name : z.n, 80), q: val(z.menge != null ? z.menge : z.q), u: str(z.einheit != null ? z.einheit : z.u, 20) };
    const ing = arr(o.zutaten).slice(0, 80).map(z => { const y = sub(z || {}); if (y && z && typeof z === "object") { const m = /^([\d.,]+)\s*[-–]\s*([\d.,]+)$/.exec(String(z.menge || "").trim()); if (m) { y.lo = L1.num(m[1]); y.q = L1.num(m[2]); } if (z.gruppe) y.grp = str(z.gruppe, 60); if (z.abteilung) y.d = L1.dept(z.abteilung); } return y; }).filter(z => z && z.n);
    const st = arr(o.schritte != null ? o.schritte : o.zubereitung), S1 = typeof o.schritte === "string" || typeof o.zubereitung === "string" ? steps(String(st[0]), true) : st.flatMap(s => { if (typeof s === "string") return steps(s, true); if (!s || !s.text) return []; const y = { x: str(s.text, 1200) }; if (s.abschnitt) y.h = str(s.abschnitt, 60); if (Array.isArray(s.zutaten)) y.z = s.zutaten.map(z => { const k = sub(z || {}), e = { n: k && k.n, q: k && k.q, u: k && k.u || "" }; if (z && z.gruppe) e.grp = str(z.gruppe, 60); return e; }).filter(z => z.n).slice(0, 30); return [y]; });
    return done({ title: o.titel || o.title, por: numIn(o.portionen), min: numIn(o.minuten), kcal: numIn(o.kcal), tags: arr(o.tags || o.kategorie), src: web(o.quelle), note: str(o.notiz, 2000), ing, steps: S1.slice(0, 80) });
  }
  function fromAny(o, out, deep) {
    if (!o || typeof o !== "object" || deep > 8) return; if (Array.isArray(o)) return o.forEach(x => fromAny(x, out, deep + 1));
    const add = r => { if (r) out.push(r); else out.bad = (out.bad || 0) + 1; };
    if (arr(o["@type"]).includes("Recipe") || o.recipeIngredient) return add(fromSchema(o)); if ((o.titel || o.title) && (o.zutaten || o.schritte || o.zubereitung)) return add(fromOwn(o));
    ["rezepte", "@graph", "mainEntity", "recipes", "itemListElement", "item"].forEach(k => fromAny(o[k], out, deep + 1));
  }
  /** Abgetippt oder kopiert: Titel, dann „Zutaten“, dann „Zubereitung“ */
  function fromText(t) {
    const A = t.split("\n").map(s => s.trim()), z = A.findIndex(s => /^(?:#+\s*)?zutaten\b/i.test(s)), b = A.findIndex((s, i) => i > z && /^(?:#+\s*)?(?:zubereitung|anleitung|so geht'?s)\b.{0,12}$/i.test(s)); if (z < 0 || b < 0) return null;
    const top = A.slice(0, z).filter(Boolean), all = A.join("\n"), por = /(\d+)\s*(?:Portion|Person|Stück\b)/i.exec(A.slice(0, b).join(" ")), min = /(?:Gesamtzeit|Arbeitszeit|Zeit)[^\d\n]{0,20}(?:(\d+)\s*(?:Std|Stunden?|h)\b\.?)?\s*(?:(\d+)\s*(?:Min))?/i.exec(all), src = /https?:\/\/\S+/.exec(all);
    return done({ title: (top.find(s => !/^https?:/.test(s)) || "").replace(/^#+\s*/, ""), por: por ? +por[1] : null, min: min && (+(min[1] || 0) * 60 + +(min[2] || 0)) || null, kcal: null, tags: [], src: src ? web(src[0]) : "", note: "", ing: ings(A.slice(z + 1, b).filter(s => !/^(?:für )?\d+ (?:portion|person)(?:en)?:?$/i.test(s)).join("\n")), steps: steps(A.slice(b + 1).join("\n"), true) });
  }
  /** Rezepte aus einem Text oder dem Inhalt einer Datei. Ergebnis: Liste, .bad zählt Unlesbares */
  function read(src) {
    const t = String(src || "").replace(/^\ufeff/, "").replace(/\r\n?/g, "\n").trim(), out = []; if (!t) return out;
    const J = s => { try { fromAny(JSON.parse(s), out, 0); return true; } catch (e) { return false; } };
    if (/<script/i.test(t)) { for (const m of t.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) J(m[1].trim()); if (!out.length) out.bad = 1; return out; }
    if (/^[[{]/.test(t) && J(t)) return out; let any = false; for (const m of t.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)) any = J(m[1]) || any; if (any) return out;
    const a = t.indexOf("{"), b = t.lastIndexOf("}"); if (a >= 0 && b > a && J(t.slice(a, b + 1))) return out;
    const r = fromText(t); if (r) out.push(r); else out.bad = 1; return out;
  }
  const FORMAT = `Antworte mit genau einem JSON-Block in dieser Form, damit ich ihn in unsere Familien-App einfügen kann:
\`\`\`json
{"rezepte":[{"titel":"","portionen":4,"minuten":45,"kcal":0,"tags":["${TAGS1.slice(0, 3).join('","')}"],"quelle":"https://…","notiz":"","zutaten":[{"gruppe":"Teig","name":"Mehl","menge":300,"einheit":"g","abteilung":"${L1.DEPTS.join("|")}"}],"schritte":[{"abschnitt":"Teig","text":"Mehl und Butter verkneten.","zutaten":[{"name":"Mehl","menge":300,"einheit":"g"}]}]}]}
\`\`\``;
  const PROMPT = `Bereite die folgenden Rezepte für unsere Familien-App auf.
- Gliedere die Zubereitung in kurze Schritte mit je einer Handlung und fasse sie in Abschnitte zusammen, zum Beispiel Vorbereiten, Teig, Füllung, Backen.
- Nenne bei jedem Schritt unter "zutaten" genau die Zutaten und Teilmengen, die dort gebraucht werden, mit demselben Namen wie in der Zutatenliste. Wird eine Zutat auf mehrere Schritte verteilt, teile die Menge so auf, wie es im Rezept steht. Steht es dort nicht, lass "menge" weg.
- Schreib in "text" keine Mengen, die schon unter "zutaten" stehen. Zeiten und Temperaturen bleiben im Text.
- Erfinde nichts dazu. Was im Rezept fehlt, lässt du weg. "kcal" gilt pro Portion und nur, wenn es angegeben ist.
- Erlaubte Tags: ${TAGS1.join(", ")}.

${FORMAT}

Hier sind die Rezepte:
`;

  const api = { val, nice, amount, line, ingLine1, ings, ingText, sentences, steps, stepsOf, stepText, plan, scale, scaled, flat, read, TAGS1, PROMPT };
  if (typeof module === "object" && module.exports) module.exports = api;
  return api;
})();

if (typeof document !== "undefined") {
window.REZUI = (() => {
  /** Ansicht eines Rezepts: gewählte Portionen und abgehakte Schritte. Gilt nur, solange die App offen ist. */
  const now = {}, of = r => now[r.id] = now[r.id] || { por: r.por || null, ok: new Set() }, factor = r => r.por ? of(r).por / r.por : 1;
  const dep = z => { if (z.d) return z; const p = parseItem(z.n), d = p && p.d !== "Sonstiges" ? p.d : (L.food(z.n) || {}).d; return Object.assign({}, z, { d: d || "Sonstiges" }); };
  const mins = m => m ? (m >= 60 ? Math.floor(m / 60) + " Std." + (m % 60 ? " " + m % 60 + " Min." : "") : m + " Min.") : "", list = () => all("recipe").sort((a, b) => String(a.title).localeCompare(String(b.title), "de"));
  const host = u => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch (e) { return "Quelle"; } };

  // ---------------------------------------------------------------- Schritte mit Mengen, auch für den Essensplan
  const needs = s => s.z.length ? `<span class="rzq">${s.z.map(z => `<span>${z.a ? `<b>${esc((z.all ? "insgesamt " : "") + z.a)}</b> ` : ""}${esc(z.n)}</span>`).join("")}</span>` : "";
  function stepsHtml(r, f, o) {
    const P = REZ.plan(r, f), ok = o && o.ok; let h = null, n = 0;
    return P.map((s, i) => { const head1 = s.h !== h ? (h = s.h, s.h ? `<h3 class="rzh">${esc(s.h)}</h3>` : "") : ""; n++;
      return head1 + (o ? `<div class="rzs${ok.has(i) ? " ok" : ""}"><button class="rzb" data-rs="${i}" aria-pressed="${ok.has(i)}" aria-label="Schritt ${n} erledigt"><i>${n}</i></button><div>${needs(s)}<p>${esc(s.x)}</p>${o.edit ? `<button class="link" data-rm="${i}">Mengen ändern</button>` : ""}</div></div>` : `<div class="rzs"><span class="rzb"><i>${n}</i></span><div>${needs(s)}<p>${esc(s.x)}</p></div></div>`); }).join("");
  }
  const ingHtml = I => { let g = ""; return `<ul class="rzi">${I.map(z => { const h = (z.grp || "") !== g ? (g = z.grp || "", `<li class="g">${esc(g || "Außerdem")}</li>`) : ""; return `${h}<li><b>${esc(REZ.amount(z.q, z.u, z.lo))}</b><span>${esc(z.n)}</span></li>`; }).join("")}</ul>`; };

  // ---------------------------------------------------------------- Liste
  function view(v) {
    const r = V.sub ? get(V.sub) : null; if (r && S.items[V.sub].type === "recipe") return page(v, r); V.sub = "";
    const R = list(), T = [...new Set(R.flatMap(x => x.tags || []))].sort((a, b) => a.localeCompare(b, "de")); if (!T.includes(V.rtag)) V.rtag = "";
    v.innerHTML = `<div class="row"><button class="btn main" id="rn">Neues Rezept</button><button class="btn" id="rl">Rezepte einlesen</button></div>${R.length > 5 ? `<label class="f"><span class="vh">Rezepte durchsuchen</span><input type="search" id="rq" placeholder="Name oder Zutat suchen" value="${esc(V.rfind || "")}"></label>` : ""}
      ${T.length ? `<div class="chips wrap" role="group" aria-label="Nach Tag filtern">${[["", "Alle"]].concat(T.map(t => [t, t])).map(t => `<button class="chip" data-rt="${esc(t[0])}" aria-pressed="${(V.rtag || "") === t[0]}">${esc(t[1])}</button>`).join("")}</div>` : ""}
      ${R.length ? `<ul class="list rzl">${R.map(x => `<li data-find="${esc(L.fold([x.title].concat((x.ing || []).map(z => z.n), x.tags || []).join(" ")))}"${V.rtag && !(x.tags || []).includes(V.rtag) ? ' class="hidden"' : ""}><button class="body" data-r="${esc(x.id)}"><b>${esc(x.title)}</b><small>${esc([mins(x.min), x.por ? "für " + REZ.nice(x.por) : "", (x.tags || []).join(", ")].filter(Boolean).join(" · ") || (x.ing || []).length + " Zutaten")}</small></button></li>`).join("")}</ul><p class="empty hidden" id="r0">Dazu gibt es noch kein Rezept.</p>` : '<p class="empty">Noch keine Rezepte. Schreib eins auf oder lies vorhandene ein, zum Beispiel aus einer Datei.</p>'}`;
    $("rn").onclick = () => edit(null); $("rl").onclick = () => load();
    v.querySelectorAll("[data-r]").forEach(b => { b.onclick = () => go("essen", b.dataset.r); }); v.querySelectorAll("[data-rt]").forEach(b => { b.onclick = () => { V.rtag = b.dataset.rt; render(); }; });
    const find = () => { const q = L.fold(V.rfind || ""); let n = 0; v.querySelectorAll("[data-find]").forEach((x, i) => { const hide = !!(q && !x.dataset.find.includes(q) || V.rtag && !(R[i].tags || []).includes(V.rtag)); x.classList.toggle("hidden", hide); if (!hide) n++; }); if ($("r0")) $("r0").classList.toggle("hidden", n > 0); };
    if ($("rq")) $("rq").oninput = () => { V.rfind = $("rq").value; find(); }; else V.rfind = ""; find();
  }

  // ---------------------------------------------------------------- Ein Rezept
  let awake = null;
  /** Beim Kochen bleibt der Bildschirm an, solange das Rezept offen ist */
  function stayOn(el) {
    clearInterval(awake); if (!NATIVE || !NATIVE.keepOn) return; NATIVE.keepOn(true);
    awake = setInterval(() => { if (el.isConnected) return; clearInterval(awake); if (!document.querySelector(".rz1, .spd")) NATIVE.keepOn(false); }, 1500);
  }
  function page(v, r) {
    const st = of(r), f = factor(r), I = REZ.scaled(r.ing, f), por = st.por;
    v.innerHTML = `<div class="rz1"><button class="back" id="rb">‹ Alle Rezepte</button><h2>${esc(r.title)}</h2><p class="mute">${[esc([mins(r.min), r.kcal ? "ca. " + r.kcal + " kcal pro Portion" : "", (r.tags || []).join(", ")].filter(Boolean).join(" · ")), r.src ? `<a href="${esc(r.src)}" id="ra" rel="noopener noreferrer" target="_blank">${esc(host(r.src))}</a>` : ""].filter(Boolean).join(" · ")}</p>
      ${r.por ? `<div class="rzp"><button class="btn" id="p-" aria-label="Eine Portion weniger"${por <= 1 ? " disabled" : ""}>−</button><span aria-live="polite"><b>${esc(REZ.nice(por))}</b> ${por === 1 ? "Portion" : "Portionen"}${f !== 1 ? `<small>Mengen umgerechnet, im Rezept ${esc(REZ.nice(r.por))}</small>` : ""}</span><button class="btn" id="p+" aria-label="Eine Portion mehr">+</button></div>` : ""}
      ${I.length ? `<h2>Zutaten</h2>${ingHtml(I)}` : ""}${(r.steps || []).length ? `<h2>Zubereitung</h2>${f !== 1 ? '<p class="mute">Zeiten und Formgröße rechnet die App nicht um.</p>' : ""}${stepsHtml(r, f, { ok: st.ok, edit: st.edit })}` : ""}${r.note ? `<h2>Notiz</h2><p class="rzn">${esc(r.note)}</p>` : ""}
      <div class="row">${I.length ? '<button class="btn main" id="ri">Zutaten einkaufen</button>' : ""}<button class="btn" id="rp">In den Essensplan</button></div><div class="row"><button class="btn" id="re">Rezept ändern</button>${I.length && (r.steps || []).length ? `<button class="btn" id="rm">${st.edit ? "Fertig" : "Mengen je Schritt ändern"}</button>` : ""}</div></div>`;
    stayOn(v.querySelector(".rz1")); $("rb").onclick = () => go("essen"); $("re").onclick = () => edit(r);
    if ($("ra")) $("ra").onclick = e => { e.preventDefault(); openUrl(r.src); };
    const step = d => { st.por = Math.max(1, Math.min(99, d > 0 ? Math.floor(st.por + 1) : Math.ceil(st.por - 1))); render(); }; if ($("p-")) { $("p-").onclick = () => step(-1); $("p+").onclick = () => step(1); }
    v.querySelectorAll("[data-rs]").forEach(b => { b.onclick = () => { const i = +b.dataset.rs, y = !st.ok.has(i); if (y) st.ok.add(i); else st.ok.delete(i); b.setAttribute("aria-pressed", y); b.parentNode.classList.toggle("ok", y); }; });
    v.querySelectorAll("[data-rm]").forEach(b => { b.onclick = () => amounts(r, +b.dataset.rm); });
    if ($("rm")) $("rm").onclick = () => { st.edit = !st.edit; render(); }; if ($("ri")) $("ri").onclick = () => ingSheet([{ ing: I.map(dep) }]);
    $("rp").onclick = () => mealSheet(null, today(), { slot: "Abend", meal: asMeal(r, f) });
  }
  const asMeal = (r, f) => ({ title: r.title, kcal: r.kcal || null, ing: REZ.scaled(r.ing, f).map(z => { const y = dep(z); return Object.assign({ n: y.n, q: y.q, u: y.u, d: y.d }, y.grp ? { grp: y.grp } : {}); }), steps: REZ.flat(r, f) });
  /** Mengen eines Schritts von Hand festlegen */
  function amounts(r, k) {
    const I = r.ing || [], P = REZ.plan(r, 1)[k], own = REZ.stepsOf(r)[k].z;
    form("Mengen in Schritt " + (k + 1), `<p>${esc(P.x)}</p><p class="mute">Wähle, was hier gebraucht wird. Ohne Menge zeigt die App die gesamte Menge. Alles gilt für ${r.por ? REZ.nice(r.por) + (r.por === 1 ? " Portion" : " Portionen") : "das ganze Rezept"}.</p>${I.map((z, i) => { const o = P.z.find(y => y.i === i), w = own && own.find(y => L.norm(y.n) === L.norm(z.n) && L.norm(y.grp) === L.norm(z.grp)), tot = REZ.amount(z.q, z.u, z.lo), part = w ? (w.q == null ? "" : REZ.amount(w.q, w.u)) : o && !o.all && o.a !== tot && /^[\d½¼¾⅓⅔⅛]/.test(o.a) ? o.a : "";
      return `<div class="rza"><label class="c"><input type="checkbox" name="i${i}"${o ? " checked" : ""}> <span>${esc(z.n)}<small>${esc([tot, z.grp].filter(Boolean).join(" · "))}</small></span></label><input type="text" name="q${i}" value="${esc(part)}" placeholder="${esc(tot || "Menge")}" aria-label="Menge ${esc(z.n)} in diesem Schritt"></div>`; }).join("")}${own ? '<button type="button" class="link" id="rauto">Wieder automatisch erkennen</button>' : ""}`,
      d => { const z = []; let bad = ""; I.forEach((g, i) => { const t = d["q" + i].trim(); if (!d["i" + i] && !t) return; const y = t ? REZ.ingLine1(t + " x") : null; if (t && (!y || y.q == null)) { bad = g.n; return; } const unit = t && t.replace(/^[\d\s.,/½¼¾⅓⅔⅛–-]+/, "").trim(); z.push(Object.assign({ n: g.n, q: y ? y.q : null, u: y ? unit || g.u : "" }, g.grp ? { grp: g.grp } : {})); }); if (bad) { toast("Die Menge bei " + bad + " kann ich nicht lesen"); return false; } keep(r, k, z); });
    if ($("rauto")) $("rauto").onclick = () => { closeSheet(); keep(r, k, null); };
    $("ff").querySelectorAll(".rza").forEach(x => { const [c, q] = x.querySelectorAll("input"); q.oninput = () => { if (q.value.trim()) c.checked = true; }; c.onchange = () => { if (!c.checked) q.value = ""; }; });
  }
  function keep(r, k, z) { const x = get(r.id); if (!x) return; x.steps = REZ.stepsOf(x).map((s, i) => { if (i !== k) return s; const y = Object.assign({}, s); if (z) y.z = z; else delete y.z; return y; }); put("recipe", x); }

  // ---------------------------------------------------------------- Eintragen und ändern
  function edit(r, pre) {
    const x = r || Object.assign({ title: "", por: 4, ing: [], steps: [], tags: [] }, pre), T = [...new Set(REZ.TAGS1.concat(all("recipe").flatMap(o => o.tags || []), x.tags || []))], on = new Set(x.tags || []);
    form(r ? "Rezept ändern" : "Neues Rezept", `<label class="f">Name<input type="text" name="title" required maxlength="160" value="${esc(x.title)}" autocomplete="off"></label><div class="two"><label class="f">Portionen<input type="text" inputmode="decimal" name="por" value="${esc(x.por ? String(x.por).replace(".", ",") : "")}"></label><label class="f">Dauer in Minuten<input type="number" inputmode="numeric" name="min" min="1" max="9999" value="${x.min || ""}"></label></div>
      <p><b>Tags</b></p><div class="chips wrap" role="group" aria-label="Tags" id="rtg"></div><label class="f">Eigene Tags<input type="text" name="tag" placeholder="Mit Komma getrennt" autocomplete="off"></label>
      <label class="f">Zutaten, eine pro Zeile<textarea name="ing" rows="8" placeholder="Für den Teig:&#10;300 g Mehl&#10;200 g Butter">${esc(REZ.ingText(x.ing))}</textarea><small>Eine Zeile mit Doppelpunkt am Ende beginnt eine Gruppe.</small></label>
      <label class="f">Zubereitung, ein Schritt pro Zeile<textarea name="steps" rows="10" placeholder="Teig:&#10;Mehl und Butter verkneten.&#10;30 Minuten kalt stellen.">${esc(REZ.stepText(x))}</textarea><small>Auch hier beginnt eine Zeile mit Doppelpunkt am Ende einen Abschnitt.</small></label><button type="button" class="btn small" id="rsp">Fließtext in Schritte teilen</button>
      <div class="two"><label class="f">kcal pro Portion<input type="number" name="kcal" min="0" value="${x.kcal || ""}"></label><label class="f">Link zum Original<input type="text" inputmode="url" name="src" value="${esc(x.src)}"></label></div><label class="f">Notiz<textarea name="note" maxlength="2000">${esc(x.note)}</textarea></label>`,
      d => {
        const ing = REZ.ings(d.ing), pi = {}, ps = {}; (x.ing || []).forEach(z => { pi[L.norm(REZ.line(z) + "|" + (z.grp || ""))] = z; }); REZ.stepsOf(x).forEach(s => { if (s.z) ps[L.norm(s.x)] = s.z; });
        const src = d.src.trim(); if (src && !/^https?:\/\/[^\s"<>]+$/i.test(src)) { toast("Der Link muss mit https:// beginnen"); return false; } const st = REZ.steps(d.steps); if (!ing.length && !st.length) { toast("Trag Zutaten oder Schritte ein"); return false; }
        const por = REZ.val(d.por); if (d.por.trim() && !(por > 0 && por < 200)) { toast("Die Portionen kann ich nicht lesen"); return false; }
        const y = Object.assign({}, x, { title: d.title.trim(), por: por || null, min: +d.min || null, kcal: L.num(d.kcal) || null, tags: [...new Set([...on].concat(d.tag.split(",").map(t => t.trim().slice(0, 30)).filter(Boolean)))].slice(0, 12), src, note: d.note.trim(), at: x.at || Date.now(),
          ing: ing.map(z => dep(pi[L.norm(REZ.line(z) + "|" + (z.grp || ""))] || z)), steps: st.map(s => ps[L.norm(s.x)] ? Object.assign(s, { z: ps[L.norm(s.x)] }) : s) }); delete y.id;
        if (JSON.stringify(y).length > 44000) { toast("Das Rezept ist zu lang zum Speichern"); return false; } if (r) delete now[r.id]; const id = put("recipe", y, r ? r.id : uid()); V.food = "rez"; go("essen", id);
      }, r ? () => { if (confirm("„" + r.title + "“ löschen?")) { V.sub = ""; del(r.id); } } : null);
    const draw = () => { $("rtg").innerHTML = T.map(t => `<button type="button" class="chip" data-t="${esc(t)}" aria-pressed="${on.has(t)}">${esc(t)}</button>`).join(""); $("rtg").querySelectorAll("button").forEach(b => { b.onclick = () => { const y = !on.has(b.dataset.t); if (y) on.add(b.dataset.t); else on.delete(b.dataset.t); b.setAttribute("aria-pressed", y); }; }); }; draw();
    $("rsp").onclick = () => { const e = $("ff").elements.steps, a = REZ.steps(e.value).length; e.value = REZ.stepText({ steps: REZ.steps(e.value, true) }); e.dataset.typed = 1; const b = REZ.steps(e.value).length; toast(b > a ? "Jetzt sind es " + b + " Schritte" : "Hier ist nichts zu teilen"); };
  }
  /** Gericht aus dem Essensplan als Rezept behalten */
  const fromMeal = m => { const o = all("recipe").find(r => L.norm(r.title) === L.norm(m.title)); if (o) { closeSheet(); V.food = "rez"; return go("essen", o.id); } edit(null, { title: m.title, por: m.por || persons().length || null, kcal: m.kcal || null, ing: m.ing || [], steps: m.steps || [] }); };

  // ---------------------------------------------------------------- Einlesen
  function load() {
    sheet(`<h2>Rezepte einlesen</h2><p>Füge ein Rezept als Text ein oder wähle Dateien. Eingetragen wird erst nach deiner Bestätigung.</p><label class="f">Text<textarea id="rtx" rows="7" placeholder="Name&#10;Zutaten&#10;300 g Mehl&#10;…&#10;Zubereitung&#10;…"></textarea></label>
      <div class="row"><label class="btn">Dateien auswählen<input type="file" id="rfi" multiple accept=".json,.html,.htm,.txt,.md,application/json,text/html,text/plain"></label><button class="btn main" id="rgo">Text prüfen</button></div><p class="mute">Es gehen Text, die Antwort von Claude und gespeicherte Internetseiten (HTML), sofern das Rezept darin lesbar hinterlegt ist.</p>
      <details><summary>Mit Claude gliedern lassen</summary><p>Claude teilt langen Fließtext in Abschnitte und ordnet jedem Schritt seine Mengen zu. Kopiere den Auftrag, füge darunter deine Rezepte an und füge die Antwort oben ein.</p><button class="btn" id="rcl">Auftrag kopieren</button></details><div class="row"><button class="btn" data-x>Schließen</button></div>`, () => {
      $("rcl").onclick = async () => { if (await copy(REZ.PROMPT, "Kopiert. Jetzt bei Claude einfügen.")) openUrl("https://claude.ai/new"); };
      $("rgo").onclick = () => { if (!$("rtx").value.trim()) return toast("Füge zuerst ein Rezept ein"); check([$("rtx").value]); };
      $("rfi").onchange = async e => { const F = [...e.target.files]; if (!F.length) return; const big = F.filter(f => f.size > 2e7); const T = await Promise.all(F.filter(f => f.size <= 2e7).map(f => f.text().catch(() => ""))); if (big.length) toast(big.length + " Dateien sind zu groß", 5000); check(T); };
    });
  }
  function check(T) {
    const R = []; let bad = 0; T.forEach(t => { const a = REZ.read(t); bad += a.bad || (a.length ? 0 : 1); a.forEach(r => { if (JSON.stringify(r).length < 42000) R.push(r); else bad++; }); });
    if (!R.length) return toast("Darin finde ich kein Rezept. Es braucht einen Namen, „Zutaten“ und „Zubereitung“.", 6000);
    const K = {}; all("recipe").forEach(r => { K[L.norm(r.title)] = r.id; });
    sheet(`<h2>${R.length === 1 ? "Ein Rezept" : R.length + " Rezepte"} gefunden</h2>${bad ? `<p class="late">${bad === 1 ? "Ein Teil war" : bad + " Teile waren"} nicht lesbar.</p>` : ""}<form id="rcf">${R.map((r, i) => `<label class="c"><input type="checkbox" name="r${i}"${K[L.norm(r.title)] ? "" : " checked"}> <span>${esc(r.title)}<small>${r.ing.length} Zutaten, ${r.steps.length} Schritte${K[L.norm(r.title)] ? " · gibt es schon, Haken ersetzt es" : ""}</small></span></label>`).join("")}<div class="row"><button type="button" class="btn" data-x>Abbrechen</button><button class="btn main">Übernehmen</button></div></form>`, () => {
      sheetGuard = true; $("rcf").onsubmit = e => { e.preventDefault(); const d = fd(e.target), Y = R.filter((_, i) => d["r" + i]); if (!Y.length) return toast("Wähle mindestens ein Rezept");
        const out = Y.map(r => { const id = K[L.norm(r.title)] || uid(); K[L.norm(r.title)] = id; delete now[id]; return { id, type: "recipe", data: Object.assign({}, r, { at: Date.now(), ing: r.ing.map(dep) }) }; }), uniq = [...new Map(out.map(o => [o.id, o])).values()];
        closeSheet(); V.food = "rez"; V.sub = uniq.length === 1 ? uniq[0].id : ""; V.tab = "essen"; putMany(uniq); scrollTo(0, 0); toast(uniq.length === 1 ? "Rezept übernommen" : uniq.length + " Rezepte übernommen"); };
    });
  }
  return { view, stepsHtml, ingHtml, fromMeal, asMeals: () => all("recipe").map(r => asMeal(r, 1)) };
})();
}
