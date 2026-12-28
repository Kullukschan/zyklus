"use strict";
/* Buchungen aus den Meldungen der ING-App. Der Android-Teil (Bank.java) sammelt nur deren Umsatzmeldungen; hier werden sie gelesen und als Vorschlag gezeigt.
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
  const can = () => DEMO || !!(NATIVE && NATIVE.bankState); let fake = null, more = 20;
  const demo = () => { const t = today(), at = (d, h) => new Date(L.addDays(t, d) + "T" + h).getTime(); return { on: true, ok: true, app: true, run: true, last: at(0, "09:12"), skip: 0, list: [{ i: "x1", at: at(-1, "17:42"), x: "Kartenzahlung\n87,45 € bei Rewe" }, { i: "x2", at: at(0, "08:05"), x: "Kartenzahlung\n6,80 € bei Bäckerei Sonnenschein" }, { i: "x3", at: at(0, "09:12"), x: "Kartenzahlung\n14,99 € bei Kletterhalle Nord" }] }; };
  const state = () => { if (DEMO) return fake = fake || demo(); try { return JSON.parse(NATIVE.bankState()) || {}; } catch (e) { return {}; } };
  const drop = i => { if (DEMO) state().list = state().list.filter(x => x.i !== i); else NATIVE.bankDrop(i); };
  /** Offene Meldungen, neueste zuerst. Was über „Ändern“ schon eingetragen wurde, trägt die Kennung in src.m und fällt weg. */
  const open1 = Z => { const have = new Set(all("money").map(x => x.src && x.src.m).filter(Boolean)); return (Z.list || []).filter(x => { if (!have.has(x.i)) return true; drop(x.i); return false; }).sort((a, b) => b.at - a.at); };
  const note = () => { if (!can()) return ""; const n = open1(state()).length; return n ? `<section class="hint"><h3>${badge("bank")}<span>${n === 1 ? "Eine neue Buchung" : n + " neue Buchungen"} von der ING</span></h3><p>${n === 1 ? "Sie zählt" : "Sie zählen"} erst, wenn du sie übernimmst.</p><div class="row"><button class="btn small main" data-bk>Ansehen</button></div></section>` : ""; };
  const bind = v => v.querySelectorAll("[data-bk]").forEach(b => { b.onclick = () => go("mehr", "bank"); });
  const src = x => Object.assign(SRC("bank"), { m: x.i }), num = d => d.split("-").reverse().join("."), clock = ms => { const d = new Date(+ms); return num(L.keyOf(d)) + ", " + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0") + " Uhr"; };
  const base = (x, r, M) => { const tx = r.in ? "" : L.taxGuess(r.t, M); return Object.assign({ d: r.d, c: r.back ? -r.c : r.c, t: r.t, in: r.in, cat: r.in ? "Einnahme" : L.catHit(r.t, M), who: defWho(), src: src(x) }, tx ? { tx, txp: 100 } : {}); };

  function card(x, M, D) {
    const r = BANK.read(x), raw = `<details><summary>Wortlaut der Meldung</summary><p class="bkx">${esc(x.x)}</p><p class="mute">Kontostand und Kontonummern speichert die App nicht.</p><div class="row"><button type="button" class="btn small" data-a="copy">Wortlaut kopieren</button></div></details>`, del1 = '<button type="button" class="btn small" data-a="drop">Verwerfen</button>';
    if (!r) return `<section class="md bk" data-i="${esc(x.i)}"><h3><span>Betrag nicht eindeutig</span></h3><p class="mute">${esc(clock(x.at))}</p><p class="bkx">${esc(x.x)}</p><div class="row">${del1}<button type="button" class="btn small main" data-a="edit">Von Hand eintragen</button></div>${raw}</section>`;
    const b = base(x, r, M), h = BANK.hit(M, r), u = h ? null : BANK.due(D, r), ask = !r.in && !b.cat && !u;
    return `<section class="md bk" data-i="${esc(x.i)}"><h3><span>${esc(r.t || (r.in ? "Einnahme" : "Händler nicht erkannt"))}</span><span class="${r.in ? "amt in" : ""}">${r.in ? "+" : ""}${E(b.c)}</span></h3><p class="mute">${esc([num(r.d), r.in ? "Einnahme" : r.back ? "Erstattung" : u ? "" : b.cat, wname(b.who), b.tx && !u ? "Steuer: " + b.tx : ""].filter(Boolean).join(" · "))}</p>
      ${h ? `<p class="hitn">Steht vielleicht schon in der Liste: ${esc(h.t || h.cat)}, ${num(h.d)}, ${E(h.c)}</p>` : u ? `<p class="hitn">Passt zum festen Posten „${esc(u.b.t)}“, fällig am ${num(u.d)}.</p>` : ""}
      ${ask ? `<label class="f">Wofür<select data-c>${opts([["", "Bitte wählen"]].concat(catList()), "")}</select></label>` : ""}
      <div class="row">${h ? "" : del1}<button type="button" class="btn small" data-a="edit">Ändern</button>${h ? '<button type="button" class="btn small" data-a="take">Ist eine weitere</button><button type="button" class="btn small main" data-a="same">Ja, das ist sie</button>' : u ? `<button type="button" class="btn small" data-a="take">Etwas anderes</button><button type="button" class="btn small main" data-a="due">Als bezahlt bestätigen</button>` : '<button type="button" class="btn small main" data-a="take">Übernehmen</button>'}</div>${raw}</section>`;
  }
  async function act(v, x, a, M) {
    if (!x) return; const r = BANK.read(x), y = scrollY, done = t => { drop(x.i); render(); scrollTo(0, y); if (t) toast(t, 3500); };
    if (a === "drop") return done("Verworfen"); if (a === "same") return done("Gut, es entsteht kein zweiter Eintrag");
    if (a === "copy") { try { await navigator.clipboard.writeText(x.x); toast("Kopiert"); } catch (e) { toast("Kopieren ging nicht. Halte den Finger auf den Text, um ihn zu markieren.", 4500); } return; }
    if (!r) return spendSheet(null, { c: null, t: "", d: L.keyOf(new Date(+x.at)), src: src(x) }); const b = base(x, r, M);
    if (a === "due") { const u = BANK.due(L.dues(context()), r); if (!u) return render(); const old = Object.assign({}, get(u.b.id)); delete old.id; putMany([{ id: u.b.id, type: "bill", data: old }, MLIST.pay(u.b, u.d, r.d, r.c, src(x))]); return done(u.b.t + ": " + E(r.c) + " eingetragen"); }
    const s = [...v.querySelectorAll("[data-i]")].find(e => e.dataset.i === x.i).querySelector("[data-c]"), pick1 = s && s.value; if (pick1) b.cat = pick1; if (a === "edit") return spendSheet(null, b);
    if (!r.in && !b.cat) { if (!s) return spendSheet(null, b); s.focus(); return toast("Wofür war das? Beim nächsten Mal weiß es die App.", 4000); } if (!b.t) return spendSheet(null, b);
    put("money", Object.assign(b, pick1 ? { cs: 1 } : {}), uid()); done(E(b.c) + (r.in ? " als Einnahme" : " unter „" + b.cat + "“") + " eingetragen");
  }
  /** Einrichten: Android verlangt den Zugriff von Hand, bei Apps von außerhalb des Play Store in zwei Schritten */
  function setup(Z) {
    if (Z.on && Z.ok) return `<h2>Zustand</h2><p>${Z.run ? "Die App liest die Meldungen der ING-App mit." : "Der Zugriff ist erlaubt, Android hat den Dienst aber gerade nicht gestartet. Öffne die App in einer Minute noch einmal."} ${Z.last ? "Letzte Meldung: " + esc(clock(Z.last)) + "." : "Bisher kam keine Meldung."}</p>${Z.skip ? `<p class="mute">${Z.skip === 1 ? "Eine Meldung wurde" : Z.skip + " Meldungen wurden"} nicht gespeichert, weil kein Betrag darin stand oder es um eine Freigabe ging. Zuletzt ${esc(clock(Z.lastSkip))}. Fehlt der Betrag immer, schalte in der ING-App die Umsatzdetails in den Benachrichtigungen ein.</p>` : ""}
      ${DEMO ? "" : `<h2>Damit nichts verloren geht</h2><p class="mute">Xiaomi beendet Apps im Hintergrund gern.</p><div class="row"><button class="btn" data-fx="battery">Akku: keine Einschränkungen</button><button class="btn" data-fx="auto">Autostart einschalten</button></div>`}<div class="row"><button class="btn" id="bkoff">Ausschalten</button></div>`;
    return `<h2>So schaltest du es ein</h2>${Z.app === false ? '<p class="late">Die ING-App ist auf diesem Gerät nicht installiert.</p>' : ""}<ol class="bko"><li>Prüf in der ING-App unter Service, App-Einstellungen, Benachrichtigungen, ob Umsätze mit Details gemeldet werden. Ohne Details fehlt der Betrag.</li><li>Tippe hier auf „Einschalten“ und erlaube „Familie“ den Zugriff auf Benachrichtigungen.</li><li>Ist der Schalter grau oder kommt „Eingeschränkte Einstellung“? Dann öffne die App-Info, tippe oben rechts auf die drei Punkte und auf „Eingeschränkte Einstellungen zulassen“. Danach noch einmal Schritt 2.</li></ol>
      <div class="row"><button class="btn main" id="bkon">${Z.on ? "Zugriff erlauben" : "Einschalten"}</button><button class="btn" data-fx="info">App-Info öffnen</button>${Z.on ? '<button class="btn" id="bkoff">Doch nicht</button>' : ""}</div>
      <section class="hint"><h3>Was die App dabei sieht</h3><p>Android erlaubt das nur für die Meldungen aller Apps zusammen. Die Familien-App verwirft sofort alles, was nicht von der ING-App kommt, und speichert davon nichts. In dein Konto und in die ING-App kommt sie nicht.</p><p>Von der ING behält sie nur Umsatzmeldungen, ohne Kontostand und Kontonummer. Sie bleiben auf diesem Handy, bis du sie übernimmst oder verwirfst.</p></section>`;
  }
  const PAGE = { t: "Buchungen von der ING", off: () => !can(), s: () => { const Z = state(), n = open1(Z).length; return n ? n === 1 ? "Ein Vorschlag wartet" : n + " Vorschläge warten" : Z.on && Z.ok ? "Eingeschaltet, nichts Neues" : "Aus den Meldungen der ING-App übernehmen"; }, r: v => {
    if (!can()) { v.innerHTML = "<p>Das geht nur in der Android-App auf dem Handy, auf dem die ING-App ihre Meldungen zeigt.</p>"; return; }
    const Z = state(), X = open1(Z), M = all("money").filter(x => L.real(x, today())), D = X.length ? L.dues(context()) : [];
    v.innerHTML = `${X.length ? `<p>Übernimm nur, was stimmt. Vorher zählt nichts davon.</p>${X.slice(0, more).map(x => card(x, M, D)).join("")}${X.length > more ? `<div class="row"><button class="btn" id="bkm">Weitere zeigen</button></div>` : ""}` : Z.on && Z.ok ? '<section class="hint"><h3>Nichts Neues</h3><p>Sobald die ING-App eine Zahlung meldet, steht sie hier zum Übernehmen.</p></section>' : "<p>Meldet die ING-App eine Zahlung, schlägt die Familien-App sie dir als Ausgabe vor. Du übernimmst sie mit einem Tipp.</p>"}${setup(Z)}`;
    v.querySelectorAll("[data-a]").forEach(b => { b.onclick = () => { const i = b.closest("[data-i]").dataset.i, x = X.find(z => z.i === i); act(v, x, b.dataset.a, M); }; }); if ($("bkm")) $("bkm").onclick = () => { more += 20; const y = scrollY; render(); scrollTo(0, y); };
    v.querySelectorAll("[data-fx]").forEach(b => { b.onclick = () => NATIVE && NATIVE.fix(b.dataset.fx); });
    if ($("bkon")) $("bkon").onclick = () => { NATIVE.bankSet(true); NATIVE.bankOpen(); };
    if ($("bkoff")) $("bkoff").onclick = () => { if (DEMO) return toast("In den Beispieldaten geht das nicht"); if (X.length && !confirm("Ausschalten? Die offenen Vorschläge werden dabei gelöscht.")) return; NATIVE.bankSet(false); render(); if (Z.ok) { toast("Ausgeschaltet. Nimm der App im nächsten Fenster auch den Zugriff weg.", 5000); NATIVE.bankOpen(); } };
  } };
  PAGES.bank = PAGE; return { note, bind, state };
})();
}
