"use strict";
/* Buchungen aus den Meldungen der ING-App. Der Zusatz „Familie: ING-Meldungen“ (android-ing) sammelt nur deren Umsatzmeldungen; hier werden sie gelesen und als Vorschlag gezeigt.
   Nichts wird von selbst eingetragen. Der genaue Wortlaut der Meldungen ist nicht dokumentiert, deshalb sucht read() nach Betrag, Richtung und Händler, statt feste Sätze zu erwarten. */
const BANK = (() => {
  const L1 = typeof window === "undefined" ? require("./logic.js") : L;
  const NUM = "\\d{1,3}(?:\\.\\d{3})+(?:,\\d{1,2})?|\\d+,\\d{1,2}|\\d+\\.\\d{2}(?![\\d.])|\\d+", CUR = "€|EUR\\b|Euro\\b";
  const MONEY = new RegExp(`([-+−–]?)\\s*(?:(${NUM})\\s*(?:${CUR})|(?:€|\\bEUR)\\s*([-+−–]?)\\s*(${NUM}))`, "gi"), BARE = /([-+−–]?)\s*(?<![\d.,])(\d{1,3}(?:\.\d{3})+,\d{2}|\d+,\d{2})(?![\d,])/g;
  const BACK = /erstattung|erstattet|storn|rückbuchung|rücküberweisung/i, IN = /gutschrift|gutgeschrieben|eingang|eingegangen|erhalten|einzahlung|empfangen|gehalt\b/i, OUT = /zahlung|gezahlt|bezahlt|abgebucht|abbuchung|lastschrift|belastet|belastung|überwiesen|überweisung|dauerauftrag|abhebung|abgehoben|ausgabe/i;
  /** Wörter der Bank, die keinen Händler nennen */
  const GENERIC = /^(?:(?:deine?[rmn]?|ihre?[rmn]?|die|der|das|den|dem|ein|eine[rmn]?|neue?[rsn]?|auf|vom|von|zum|zur|mit|per|über|in höhe|visa|debit|card|debitcard|girocard|karten?|karte|kartenzahlung|kartenumsatz|zahlung|umsatz|umsätze|buchung|abbuchung|lastschrift|überweisung|echtzeitüberweisung|dauerauftrag|gutschrift|zahlungseingang|geldeingang|eingang|erstattung|girokonto|konto|extra-konto|ing|banking|google pay|apple pay|kontaktlos|wurden?|abgebucht|gebucht|vorgemerkt|bezahlt|gezahlt|ausgeführt|gutgeschrieben|belastet|erhalten|eingegangen|hast|du|haben|sie|es|gab|gibt|ist|bei|an|für|am|heute|gestern|um|uhr|betrag|geld|online|\[kontostand\]|\[konto\]|\[nummer\])(?![\p{L}\p{N}])\s*)+$/iu;
  const toC = s => { const m = /^(\d+)\.(\d{2})$/.exec(s); return m ? +m[1] * 100 + +m[2] : L1.cents(s); };
  const trim = s => String(s || "").replace(/\[(?:Kontostand|Konto|Nummer)\]/g, " ").replace(/\s+/g, " ").replace(/^[\s:;,.|·•*–—-]+|[\s:;,|·•*–—-]+$/g, "").trim();
  const good = s => { const t = trim(s).replace(/(?<=\p{Ll}{2})\.$/u, ""); return t && /\p{L}/u.test(t) && !GENERIC.test(t.replace(/[.,:;!]/g, "").replace(/\s+/g, " ").trim()) ? t.slice(0, 80) : ""; };
  /** Wer das Geld bekommt oder schickt */
  function shop(s) {
    const T = s.replace(MONEY, " ¤ ").replace(BARE, " ¤ "), stop = "(?=\\s*(?:¤|\\n|[!;]|,\\s|\\.(?:\\s|$)|\\s(?:über|in Höhe|wurden?|wird|mit (?:deiner|ihrer|der)|per|auf|von deinem|von ihrem|vom|hast|haben|hat|ist|bezahlt|gezahlt|abgebucht|gebucht|erhalten|eingegangen|gutgeschrieben)(?![\\p{L}\\p{N}])|\\s(?:am|um) \\d|$))";
    for (const w of ["bei", "an", "von", "durch", "für"]) for (const m of T.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${w}:?\\s+([^\\n]+?)${stop}`, "giu"))) { const g = good(m[1]); if (g && !/^(?:deine|ihre|euer|dem|der|unser)/i.test(g)) return g; }
    // sonst das, was außer dem Betrag und den Wörtern der Bank dasteht, das Letzte zuerst
    const P = T.replace(/\b\d{1,2}\.\d{1,2}\.(?:\d{2,4})?/g, " ").replace(/\b\d{1,2}[:.]\d{2}\s*Uhr/gi, " ").split(/¤|\n|: | \| | [–—-] |[!;]|\.\s/).map(good).filter(Boolean); return P.length ? P[P.length - 1] : "";
  }
  /** Meldung → { c: Cent, in, back: Erstattung, t: Händler, d: Tag, sure: Richtung steht drin } oder null, wenn kein eindeutiger Betrag zu finden ist */
  function read(x) {
    const s = String(x.x || ""), at = L1.keyOf(new Date(+x.at)); let M = [...s.matchAll(MONEY)].map(m => ({ s: m[1] || m[3] || "", c: toC(m[2] || m[4]) })); if (!M.length) M = [...s.matchAll(BARE)].map(m => ({ s: m[1], c: toC(m[2]) })); M = M.filter(m => m.c > 0);
    if (!M.length || new Set(M.map(m => m.c)).size > 1) return null; // zwei verschiedene Beträge: lieber nachfragen als falsch eintragen
    const g = (M.find(m => m.s) || M[0]).s, back = BACK.test(s), inn = !back && (g === "+" || !/[-−–]/.test(g) && IN.test(s)), D = /\b(\d{1,2})\.(\d{1,2})\.(20\d\d|\d\d(?!\d))?/.exec(s); let d = at;
    if (D) { const p = n => String(n).padStart(2, "0"), mk = y => `${y}-${p(D[2])}-${p(D[1])}`, y = D[3] ? (D[3].length === 2 ? "20" : "") + D[3] : at.slice(0, 4), k = [mk(y)].concat(D[3] ? [] : [mk(+y - 1)]).find(k => !isNaN(new Date(k)) && L1.diff(k, at) >= 0 && L1.diff(k, at) <= 14); if (k) d = k; }
    return { c: M[0].c, in: inn, back, t: shop(s), d, sure: !!g || back || IN.test(s) || OUT.test(s) };
  }
  const words = s => L1.fold(s).split(" ").filter(w => w.length > 2 && !/^(?:gmbh|markt|und|sagt|danke|www|com)$/.test(w)), alike = (a, b) => { const W = words(b); return words(a).some(w => W.includes(w)); };
  /** Steht die Buchung schon da, etwa vom Kassenbon oder vom anderen Handy? Die Bank meldet am selben Tag oder später, darum vor allem rückwärts suchen. */
  const hit = (M, r) => M.filter(m => !m.goal && !!m.in === r.in && m.c === (r.back ? -r.c : r.c)).map(m => ({ m, n: L1.diff(m.d, r.d), w: alike(m.t, r.t) })).filter(x => x.n >= -3 && x.n <= (x.w ? 10 : 6)).sort((a, b) => b.w - a.w || Math.abs(a.n) - Math.abs(b.n)).map(x => x.m)[0] || null;
  /** Gehört sie zu einem festen Posten, der noch nicht bestätigt ist? D: L.dues() */
  const due = (D, r) => r.back ? null : D.filter(x => !!x.b.in === r.in && Math.abs(L1.diff(x.d, r.d)) <= 12 && (x.b.c === r.c || alike(x.b.t, r.t) && Math.abs(x.b.c - r.c) <= x.b.c * .25)).sort((a, b) => (b.b.c === r.c) - (a.b.c === r.c) || alike(b.b.t, r.t) - alike(a.b.t, r.t) || Math.abs(L1.diff(a.d, r.d)) - Math.abs(L1.diff(b.d, r.d)))[0] || null;
  return { read, hit, due };
})();
if (typeof module === "object" && module.exports) module.exports = BANK;

if (typeof document !== "undefined") {
window.BANKUI = (() => {
  const can = () => DEMO || !!(NATIVE && NATIVE.bankState); let fake = null, more = 20; const DR = {};
  const demo = () => { const t = today(), at = (d, h) => new Date(L.addDays(t, d) + "T" + h).getTime(); return { add: true, ok: true, app: true, run: true, last: at(0, "09:12"), skip: 0, list: [{ i: "x1", at: at(-1, "17:42"), x: "Kartenzahlung\n87,45 € bei Rewe" }, { i: "x2", at: at(0, "08:05"), x: "Kartenzahlung\n6,80 € bei Bäckerei Sonnenschein" }, { i: "x3", at: at(0, "09:12"), x: "Kartenzahlung\n14,99 € bei Kletterhalle Nord" }] }; };
  const state = () => { if (DEMO) return fake = fake || demo(); try { return JSON.parse(NATIVE.bankState()) || {}; } catch (e) { return {}; } };
  const drop = i => { if (DEMO) state().list = state().list.filter(x => x.i !== i); else NATIVE.bankDrop(i); };
  /** Offene Meldungen, neueste zuerst. Was über „Ändern“ schon eingetragen wurde, trägt die Kennung in src.m und fällt weg. */
  const open1 = Z => { const have = new Set(all("money").map(x => x.src && x.src.m).filter(Boolean)); return (Z.list || []).filter(x => { if (!have.has(x.i)) return true; drop(x.i); return false; }).sort((a, b) => b.at - a.at); };
  const note = () => { if (!can()) return ""; const n = open1(state()).length; return n ? `<section class="hint"><h3>${badge("bank")}<span>${n === 1 ? "Eine neue Buchung" : n + " neue Buchungen"} von der ING</span></h3><p>${n === 1 ? "Sie zählt" : "Sie zählen"} erst, wenn du sie übernimmst.</p><div class="row"><button class="btn small main" data-bk>Ansehen</button></div></section>` : ""; };
  const bind = v => v.querySelectorAll("[data-bk]").forEach(b => { b.onclick = () => go("mehr", "bank"); });
  const src = x => Object.assign(SRC("bank"), { m: x.i }), num = d => d.split("-").reverse().join("."), clock = ms => { const d = new Date(+ms); return num(L.keyOf(d)) + ", " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0") + " Uhr"; };
  const base = (x, r, M) => { const tx = r.in ? "" : L.taxGuess(r.t, M); return Object.assign({ d: r.d, c: r.back ? -r.c : r.c, t: r.t, in: r.in, cat: r.in ? "Einnahme" : L.catHit(r.t, M), who: defWho(), src: src(x) }, tx ? { tx, txp: 100 } : {}); };

  /** Was auf einer Karte schon gewählt ist. Bleibt beim Neuzeichnen stehen, bis die Buchung eingetragen oder verworfen ist. */
  const draft = (x, b) => { const d = DR[x.i] = DR[x.i] || { to: null, tags: [], own: "", more: false, form: false }; if (!d.cs) d.cat = b.cat || ""; if (!d.ts) d.tax = !!b.tx; if (!d.to || !POTS.choices(b.in).some(c => c[0] === d.to)) d.to = POTS.keyOf(b); return d; };
  const filled = (x, b) => { const d = draft(x, b), M = all("money"); POTS.apply(b, d.to); if (b.in) return b; if (d.cat !== (b.cat || "")) b.cs = 1; b.cat = d.cat; const t = known(d.own, M), T = d.tags.concat(t && t !== "Steuer" ? t : []).filter(k => k !== b.cat), tax = d.tax || t === "Steuer"; b = Object.assign(b, T.length ? { tags: [...new Set(T)] } : {}); if (tax) { if (!b.tx) Object.assign(b, { tx: L.taxGuess(b.t, M) || "Sonstiges", txp: 100 }); } else if (b.tx) { b.tx = ""; delete b.txp; } return b; };
  /** Selbst getippter Tag; gibt es ihn schon, gilt die vorhandene Schreibweise */
  const known = (s, M) => { const t = MLIST.clean(s); return !t ? "" : ["Steuer"].concat(L.CATS, MLIST.own(M)).find(k => L.fold(k) === L.fold(t)) || t; };
  const chip = (k, v, on, t) => `<button type="button" class="chip" data-${k}="${esc(v)}" aria-pressed="${on}">${t}</button>`;
  /** Kategorie, Monatsbetrag und Tags gleich auf der Karte. Beim selben Händler schon benutzte Tags stehen vorn. */
  function fields(x, r, b, M) {
    const d = draft(x, b), to = `<div class="f"><span>${r.in ? "Für wen" : "Zählt zu"}</span><div class="chips wrap">${POTS.choices(r.in).map(c => chip("to", c[0], d.to === c[0], esc(c[1]))).join("")}</div></div>`; if (r.in) return to;
    const K = L.shopKey(r.t || ""), near = K ? M.filter(m => L.shopKey(m.t || "") === K).flatMap(m => m.tags || []) : [], A = [...new Set(d.tags.concat(near, MLIST.own(M)))].filter(t => t !== d.cat), main = A.slice(0, Math.max(8, d.tags.length)), rest = [...new Set(A.slice(main.length).concat(L.CATS))].filter(t => t !== d.cat && !main.includes(t)), tg = t => chip("tg", t, d.tags.includes(t), katDot(t) + esc(t));
    return `<label class="f">Wofür<select data-c>${opts([["", "Bitte wählen"]].concat(catList(d.cat)), d.cat)}</select></label>${to}<div class="f"><span>Tags, so viele du magst</span><div class="chips wrap">${chip("tax", "1", d.tax, "Steuer")}${main.map(tg).join("")}</div></div><div class="add"><input type="text" data-own maxlength="30" value="${esc(d.own)}" placeholder="Eigener Tag" aria-label="Eigener Tag" autocomplete="off" enterkeyhint="done"><button type="button" class="btn" data-plus>Dazu</button></div><details data-more${d.more ? " open" : ""}><summary>Weitere Tags</summary><div class="chips wrap">${rest.map(tg).join("")}</div></details>`;
  }
  /** Nur diese Karte neu zeichnen, damit nichts springt */
  function wire(box, x, r, M) {
    const b = base(x, r, M), d = draft(x, b), F = box.querySelector("[data-fx]"); if (!F) return; const re = () => { F.innerHTML = fields(x, r, b, M); wire(box, x, r, M); }, add = () => { const t = known(d.own, M); if (!t) return; d.own = ""; if (t === "Steuer") { d.tax = true; d.ts = 1; } else if (!d.tags.includes(t)) d.tags.push(t); re(); F.querySelector("[data-own]").focus(); };
    F.onclick = e => { const c = e.target.closest("button"); if (!c) return; const z = c.dataset; if (z.to) d.to = z.to; else if (z.tax) { d.tax = !d.tax; d.ts = 1; } else if (z.tg) d.tags = d.tags.includes(z.tg) ? d.tags.filter(t => t !== z.tg) : d.tags.concat(z.tg); else if ("plus" in z) return add(); else return; re(); };
    const s = F.querySelector("[data-c]"), o = F.querySelector("[data-own]"), m = F.querySelector("[data-more]"); if (s) s.onchange = () => { d.cat = s.value; d.cs = 1; re(); }; if (o) { o.oninput = () => { d.own = o.value; }; o.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); add(); } }; } if (m) m.ontoggle = () => { d.more = m.open; };
    const w = box.querySelector("[data-form]"); if (w) w.ontoggle = () => { d.form = w.open; };
  }

  function card(x, M, D) {
    const r = BANK.read(x), raw = `<details><summary>Wortlaut der Meldung</summary><p class="bkx">${esc(x.x)}</p><p class="mute">Kontostand und Kontonummern speichert die App nicht.</p><div class="row"><button type="button" class="btn small" data-a="copy">Wortlaut kopieren</button></div></details>`, del1 = '<button type="button" class="btn small" data-a="drop">Verwerfen</button>';
    if (!r) return `<section class="md bk" data-i="${esc(x.i)}"><h3><span>Betrag nicht eindeutig</span></h3><p class="mute">${esc(clock(x.at))}</p><p class="bkx">${esc(x.x)}</p><div class="row">${del1}<button type="button" class="btn small main" data-a="edit">Von Hand eintragen</button></div>${raw}</section>`;
    const b = base(x, r, M), h = BANK.hit(M, r), u = h ? null : BANK.due(D, r), fx = `<div data-fx>${fields(x, r, b, M)}</div>`;
    return `<section class="md bk" data-i="${esc(x.i)}"><h3><span>${esc(r.t || (r.in ? "Einnahme" : "Händler nicht erkannt"))}</span><span class="${r.in ? "amt in" : ""}">${r.in ? "+" : ""}${E(b.c)}</span></h3><p class="mute">${esc([num(r.d), r.in ? "Einnahme" : r.back ? "Erstattung" : ""].filter(Boolean).join(" · "))}</p>
      ${h ? `<p class="hitn">Steht vielleicht schon in der Liste: ${esc(h.t || h.cat)}, ${num(h.d)}, ${E(h.c)}</p>` : u ? `<p class="hitn">Passt zum festen Posten „${esc(u.b.t)}“, fällig am ${num(u.d)}.</p>` : ""}
      ${h || u ? `<details data-form${draft(x, b).form ? " open" : ""}><summary>${h ? "Angaben, falls es eine weitere ist" : "Angaben, falls es etwas anderes ist"}</summary>${fx}</details>` : fx}
      <div class="row">${h ? "" : del1}<button type="button" class="btn small" data-a="edit">Ändern</button>${h ? '<button type="button" class="btn small" data-a="take">Ist eine weitere</button><button type="button" class="btn small main" data-a="same">Ja, das ist sie</button>' : u ? `<button type="button" class="btn small" data-a="take">Etwas anderes</button><button type="button" class="btn small main" data-a="due">Als bezahlt bestätigen</button>` : '<button type="button" class="btn small main" data-a="take">Übernehmen</button>'}</div>${raw}</section>`;
  }
  async function act(v, x, a, M) {
    if (!x) return; const r = BANK.read(x), y = scrollY, done = t => { drop(x.i); delete DR[x.i]; render(); scrollTo(0, y); if (t) toast(t, 3500); };
    if (a === "drop") return done("Verworfen"); if (a === "same") return done("Gut, es entsteht kein zweiter Eintrag");
    if (a === "copy") { try { await navigator.clipboard.writeText(x.x); toast("Kopiert"); } catch (e) { toast("Kopieren ging nicht. Halte den Finger auf den Text, um ihn zu markieren.", 4500); } return; }
    if (!r) return spendSheet(null, { c: null, t: "", d: L.keyOf(new Date(+x.at)), src: src(x) }); const b = base(x, r, M);
    if (a === "due") { const u = BANK.due(L.dues(context()), r); if (!u) return render(); const old = Object.assign({}, get(u.b.id)); delete old.id; putMany([{ id: u.b.id, type: "bill", data: old }, MLIST.pay(u.b, u.d, r.d, r.c, src(x))]); return done(u.b.t + ": " + E(r.c) + " eingetragen"); }
    filled(x, b); if (a === "edit") return spendSheet(null, b); const box = [...v.querySelectorAll("[data-i]")].find(e => e.dataset.i === x.i), s = box.querySelector("[data-c]"), w = box.querySelector("[data-form]");
    if (!r.in && !b.cat) { if (w) w.open = true; s.focus(); return toast("Wofür war das? Beim nächsten Mal weiß es die App.", 4000); } if (!b.t) return spendSheet(null, b);
    put("money", b, uid()); const left = r.in ? "" : POTS.after(b); done(E(b.c) + (r.in ? " als Einnahme" : " unter „" + b.cat + "“") + " eingetragen" + (left ? ". " + left : ""));
  }
  /** Mitlesen darf nur ein eigener Zusatz: Stünde der Benachrichtigungszugriff in dieser App, sperrte Play Protect jede Installation */
  function setup(Z) {
    if (Z.err) return '<h2>Zustand</h2><p class="late">Der Zusatz antwortet gerade nicht. Öffne ihn einmal und schalte dort „Autostart“ ein.</p><div class="row"><button class="btn main" id="bkon">Zusatz öffnen</button></div>';
    if (Z.ok) return `<h2>Zustand</h2><p>${Z.run ? "Die Meldungen der ING-App werden mitgelesen." : "Der Zugriff ist erlaubt, Android hat den Zusatz aber gerade nicht gestartet. Öffne ihn einmal."} ${Z.last ? "Letzte Meldung: " + esc(clock(Z.last)) + "." : "Bisher kam keine Meldung."}</p>${Z.skip ? `<p class="mute">${Z.skip === 1 ? "Eine Meldung wurde" : Z.skip + " Meldungen wurden"} nicht gespeichert, weil kein Betrag darin stand oder es um eine Freigabe ging. Zuletzt ${esc(clock(Z.lastSkip))}. Fehlt der Betrag immer, schalte in der ING-App die Umsatzdetails in den Benachrichtigungen ein.</p>` : ""}${DEMO ? "" : '<div class="row"><button class="btn" id="bkon">Zusatz öffnen</button></div>'}`;
    return `<h2>So schaltest du es ein</h2><ol class="bko"><li>Prüf in der ING-App unter Service, App-Einstellungen, Benachrichtigungen, ob Umsätze mit Details gemeldet werden. Ohne Details fehlt der Betrag.</li>${Z.add ? "<li>Öffne den Zusatz und erlaube ihm den Zugriff auf Benachrichtigungen. Er führt dich hin.</li>" : "<li>Installiere den Zusatz <b>Familie-ING.apk</b> aus eurem Claude-Projekt auf diesem Handy. Wie das geht, steht in der Anleitung unter „Buchungen aus den Meldungen der ING-App“. Aus dem Dateimanager heraus sperrt Google Play Protect ihn.</li><li>Öffne ihn und erlaube den Zugriff auf Benachrichtigungen.</li>"}</ol>${Z.add ? '<div class="row"><button class="btn main" id="bkon">Zusatz öffnen</button></div>' : ""}
      <section class="hint"><h3>Was der Zusatz dabei sieht</h3><p>Android erlaubt das nur für die Meldungen aller Apps zusammen. Der Zusatz verwirft sofort alles, was nicht von der ING-App kommt. Er hat keinen Zugang zum Internet und gibt Buchungen nur an diese App weiter. In dein Konto und in die ING-App kommt er nicht.</p><p>Von der ING behält er nur Umsatzmeldungen, ohne Kontostand und erkannte Kontonummern. Sie bleiben auf diesem Handy, bis du sie übernimmst oder verwirfst.</p></section>`;
  }
  const PAGE = { t: "Buchungen von der ING", off: () => !can(), s: () => { const Z = state(), n = open1(Z).length; return n ? n === 1 ? "Ein Vorschlag wartet" : n + " Vorschläge warten" : Z.ok ? "Eingeschaltet, nichts Neues" : "Aus den Meldungen der ING-App übernehmen"; }, r: v => {
    if (!can()) { v.innerHTML = "<p>Das geht nur in der Android-App auf dem Handy, auf dem die ING-App ihre Meldungen zeigt.</p>"; return; }
    const Z = state(), X = open1(Z), M = all("money").filter(x => L.real(x, today())), D = X.length ? L.dues(context()) : [];
    v.innerHTML = `${X.length ? `<p>Wähle Kategorie, Monatsbetrag und Tags gleich hier. Erst mit „Übernehmen“ zählt die Buchung.</p>${X.slice(0, more).map(x => card(x, M, D)).join("")}${X.length > more ? `<div class="row"><button class="btn" id="bkm">Weitere zeigen</button></div>` : ""}` : Z.ok ? '<section class="hint"><h3>Nichts Neues</h3><p>Sobald die ING-App eine Zahlung meldet, steht sie hier zum Übernehmen.</p></section>' : "<p>Meldet die ING-App eine Zahlung, schlägt die Familien-App sie dir als Ausgabe vor. Du übernimmst sie mit einem Tipp.</p>"}${setup(Z)}`;
    v.querySelectorAll("[data-a]").forEach(b => { b.onclick = () => { const i = b.closest("[data-i]").dataset.i, x = X.find(z => z.i === i); act(v, x, b.dataset.a, M); }; }); v.querySelectorAll(".bk").forEach(b => { const x = X.find(z => z.i === b.dataset.i), r = x && BANK.read(x); if (r) wire(b, x, r, M); }); if ($("bkm")) $("bkm").onclick = () => { more += 20; const y = scrollY; render(); scrollTo(0, y); };
    if ($("bkon")) $("bkon").onclick = () => NATIVE.bankOpen();
  } };
  PAGES.bank = PAGE; return { note, bind, state };
})();
}
