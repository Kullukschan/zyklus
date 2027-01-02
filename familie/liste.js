"use strict";
/* Alle Ausgaben in einer Liste: Tags, Herkunft und das Bestätigen wiederkehrender Zahlungen.
   Jede Ausgabe ist ein Eintrag „money“. Steuer, Diagramme, Auto und Geld zeigen dieselben Einträge, es gibt keine Kopien.
   src: Herkunft { k: Weg, n: Name der Liste oder Datei, at: Tag, by: Person }, sp: woher später ergänzte Posten stammen, tags: weitere Tags neben der Hauptkategorie cat. */
const MLIST = (() => {
  const L1 = typeof window === "undefined" ? require("./logic.js") : L;
  /** Weg → [Gruppe, Text] */
  const WAY = { film: ["bon", "Kassenbon gefilmt"], foto: ["bon", "Kassenbon fotografiert"], text: ["bon", "Kassenbon als Text oder von Claude"], datei: ["bon", "Kassenbon aus einer Datei"], bon: ["bon", "Kassenbon"], hand: ["hand", "Von Hand eingetragen"], sprache: ["hand", "Gesprochen oder als Satz getippt"], auto: ["hand", "Beim Auto als erledigt eingetragen"], ziel: ["hand", "Für ein Sparziel zurückgelegt"], fest: ["fest", "Wiederkehrende Zahlung, von Hand bestätigt"], import: ["import", "Import"], bank: ["bank", "Meldung der ING-App, von Hand bestätigt"] };
  const GROUPS = [["bon", "Kassenbon"], ["hand", "Von Hand"], ["bank", "Meldung der ING-App"], ["fest", "Wiederkehrend, bestätigt"], ["import", "Import"], ["alt", "Weg nicht vermerkt"]];
  const day = d => d ? d.split("-").reverse().join(".") : "", from = ms => +ms > 0 ? day(L1.keyOf(new Date(+ms))) : "";
  /** Woher ein Eintrag kommt → { g: Gruppe, t: Text, more: Text zu ergänzten Posten }. Vor Version 1.32 wurde der Weg nicht gespeichert; dann steht nur da, was sich aus dem Eintrag sicher ergibt. */
  function origin(x) {
    const s = x.src, more = x.sp ? "Posten ergänzt: " + (WAY[x.sp.k] || WAY.bon)[1] + (x.sp.at ? " am " + day(x.sp.at) : "") : ""; let g, t;
    if (s && WAY[s.k]) { g = WAY[s.k][0]; t = WAY[s.k][1] + (s.n ? ": " + s.n : ""); if (s.at) t += (s.n ? ", " : " ") + "am " + day(s.at); }
    else if (x.bon) { g = "bon"; t = "Kassenbon aus einer Datei" + (from(x.imp) ? " am " + from(x.imp) : ""); }
    else if (x.imp) { g = "import"; t = "Import" + (from(x.imp) ? " am " + from(x.imp) : "") + ", Name der Liste nicht vermerkt"; }
    else if (x.goal) { g = "hand"; t = WAY.ziel[1]; }
    else { g = "alt"; t = "In der App eingetragen, der Weg ist nicht vermerkt"; }
    return { g, t, more: more || (x.imp && !x.bon && !s && (x.pos || []).length ? "Posten später ergänzt" : "") };
  }
  /** Alle Tags, die es gibt: Kategorien und selbst vergebene, häufige zuerst */
  function own(M) { const n = {}; M.forEach(x => (x.tags || []).forEach(t => { if (!L1.CATS.includes(t)) n[t] = (n[t] || 0) + 1; })); return Object.keys(n).sort((a, b) => n[b] - n[a] || a.localeCompare(b, "de")); }
  const clean = t => String(t || "").trim().replace(/\s+/g, " ").slice(0, 30);
  /** Tag umschalten → geänderter Eintrag. „Steuer“ setzt den Steuerbereich, alte Versionen verstehen ihn ebenso. on: Zielzustand, sonst umschalten */
  function toggle(x, tag, on, M) {
    const y = Object.assign({}, x), has = L1.tagsOf(x).includes(tag); if (on == null) on = !has; if (on === has) return y;
    if (tag === "Steuer") return Object.assign(y, on ? { tx: L1.taxGuess(x.t, M) || "Sonstiges", txp: x.txp || 100 } : { tx: "", txp: null });
    if (tag === x.cat) return y; const T = (x.tags || []).filter(t => t !== tag); y.tags = on ? T.concat(tag) : T; return y;
  }
  /** Neue Hauptkategorie; sie steht nicht zusätzlich als Tag da */
  const main = (x, cat) => Object.assign({}, x, { cat, cs: 1 }, x.tags ? { tags: x.tags.filter(t => t !== cat) } : {});
  /** o: { q: Suche, per: "2026" | "2026-08" | "", tag, g: Herkunft } */
  function find(M, o) {
    const q = L1.fold(o.q || "").split(" ").filter(Boolean), cents = L1.cents(o.q || "");
    return M.filter(x => {
      if (o.per && x.d.slice(0, o.per.length) !== o.per) return false; if (o.g && origin(x).g !== o.g) return false;
      if (o.tag === "+") { if (!x.in) return false; } else if (x.in && !q.length) return false; else if (o.tag === "-") { if (x.tx || x.in) return false; } else if (o.tag && !L1.tagsOf(x).includes(o.tag)) return false;
      if (!q.length || cents != null && Math.abs(x.c) === cents) return true;
      const t = L1.fold([x.t, x.note, L1.tagsOf(x).join(" "), x.tx, (x.pos || []).map(p => p.n).join(" "), day(x.d), origin(x).t].join(" ")); return q.every(w => t.includes(w));
    }).sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : a.id < b.id ? 1 : -1);
  }
  /** Kennung einer bestätigten Zahlung. Aus Posten und Monat, damit zwei Geräte dieselbe Zahlung nicht doppelt eintragen */
  const payId = (b, d) => "fp" + String(b).slice(0, 50) + "-" + d.slice(0, 7);
  /** Bestätigte Zahlung aus einem festen Posten */
  const pay = (b, d, day1, c, src) => ({ id: payId(b.id, d), type: "money", data: Object.assign({ d: day1, c, t: b.t, in: !!b.in, cat: b.cat, cs: b.cs || undefined, who: b.who || null, bi: b.id, bd: d, src }, ["tx", "txp", "bl", "car", "ck", "tags"].reduce((o, k) => { if (b[k] != null) o[k] = b[k]; return o; }, {})) });
  return { WAY, GROUPS, origin, own, clean, toggle, main, find, pay, payId };
})();
if (typeof module === "object" && module.exports) module.exports = MLIST;

if (typeof document !== "undefined") {
/** Herkunft für einen neuen Eintrag */
window.SRC = (k, n) => Object.assign({ k, at: today(), by: S.me }, n ? { n: String(n).slice(0, 160) } : {});
/** Weitere Tags in einer Eingabemaske */
window.tagField = x => { const T = MLIST.own(all("money")), have = x.tags || []; return `<details id="tgw"${have.length ? " open" : ""}><summary>Weitere Tags</summary><p class="mute">So viele du magst. In den Diagrammen zählt nur die Kategorie oben, damit nichts doppelt vorkommt.</p><div class="chips wrap">${[...new Set(have.concat(T, L.CATS))].map(t => `<button type="button" class="chip" data-xt="${esc(t)}" aria-pressed="${have.includes(t)}">${katDot(t)}${esc(t)}</button>`).join("")}</div><label class="f">Eigener Tag<input type="text" id="tgn" maxlength="30" autocomplete="off" placeholder="z. B. Balkon"></label></details>`; };
window.tagBind = () => { $("tgw").onclick = e => { const b = e.target.closest("[data-xt]"); if (b) b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true"); }; };
window.tagRead = cat => { const T = [...$("tgw").querySelectorAll('[data-xt][aria-pressed="true"]')].map(b => b.dataset.xt).concat(MLIST.clean($("tgn").value) || []).filter(t => t !== cat && t !== "Steuer"); return { tags: [...new Set(T)] }; };

(() => {
  let back = null; const sel = new Set(), num = x => x.d.split("-").reverse().join("."), data = x => { const o = Object.assign({}, x); delete o.id; return o; };
  /** Einträge ändern und merken, wie sie vorher waren */
  function change(X, text) { back = X.map(x => S.items[x.id] ? { id: x.id, type: S.items[x.id].type, data: S.items[x.id].data } : { id: x.id, del: true }); const y = scrollY; putMany(X.map(x => x.type ? x : x.del ? x : { id: x.id, type: "money", data: data(x) })); back.forEach(b => { b.now = JSON.stringify((S.items[b.id] || {}).data); }); scrollTo(0, y); if (text) toast(text, 3500); }
  const undoRow = () => back ? '<div class="row"><button class="btn small" id="lz">Letzte Änderung zurücknehmen</button></div>' : "", bindUndo = () => { if ($("lz")) $("lz").onclick = () => { const b = back, y = scrollY; back = null; const B = b.filter(x => S.items[x.id] && JSON.stringify(S.items[x.id].data) === x.now); putMany(B.map(x => x.del ? { id: x.id, del: true } : { id: x.id, type: x.type, data: x.data })); if (!B.length) render(); scrollTo(0, y); toast(B.length === b.length ? "Zurückgenommen" : B.length + " von " + b.length + " zurückgenommen, der Rest wurde inzwischen noch einmal geändert", 4000); }; };
  const open1 = () => L.dues(context()), ahead = () => all("money").filter(x => !L.real(x, today()));
  /** Hinweis auf Zahlungen, die auf eine Bestätigung warten */
  window.dueNote = () => { const n = open1().length + ahead().length; return n ? `<section class="hint"><h3>${badge("pruefen")}<span>${n === 1 ? "Eine Zahlung ist" : n + " Zahlungen sind"} noch nicht bestätigt</span></h3><p>Feste Posten zählen erst, wenn du sagst, dass sie bezahlt sind.</p><div class="row"><button class="btn small main" data-pz>Jetzt prüfen</button></div></section>` : ""; };
  window.dueBind = v => v.querySelectorAll("[data-pz]").forEach(b => { b.onclick = () => go("mehr", "pruefen"); });

  const chip = (t, on, k) => `<button type="button" class="chip" data-${k}="${esc(t)}" aria-pressed="${on}">${katDot(t)}${esc(t)}</button>`;
  function row(x, bulk, M) {
    const O = MLIST.origin(x), op = V.lo === x.id && !bulk, T = x.tags || [], A = op ? [...new Set(T.concat(MLIST.own(M), L.CATS))].filter(t => t !== x.cat) : [];
    return `<li class="mz${op ? " op" : ""}" data-id="${esc(x.id)}"><div class="mh">${bulk ? `<input type="checkbox" data-ls aria-label="${esc(x.t || x.cat)} auswählen"${sel.has(x.id) ? " checked" : ""}>` : ""}<button class="body" data-ed>${esc(x.t || x.cat)}<small>${esc([num(x), wname(x.who), (x.pos || []).length ? x.pos.length === 1 ? "ein Posten" : x.pos.length + " Posten" : ""].filter(Boolean).join(" · "))}</small><small class="src">${esc(O.t)}${O.more ? "<br>" + esc(O.more) : ""}</small></button><b class="amt${x.in ? " in" : ""}">${x.in ? "+" : ""}${E(x.c)}</b></div>
      ${x.in || bulk ? "" : `<div class="tgs">${chip("Steuer", !!x.tx, "tt1")}<button type="button" class="chip kat" data-tg aria-expanded="${op}">${katDot(x.cat)}${esc(x.cat)}</button>${op ? "" : T.map(t => `<button type="button" class="chip kat" data-tg>${katDot(t)}${esc(t)}</button>`).join("")}<button type="button" class="chip plus" data-tg aria-label="Tags von ${esc(x.t || x.cat)} ${op ? "schließen" : "ändern"}">${op ? "Fertig" : "+ Tag"}</button></div>`}
      ${op ? `<div class="tgp"><h3>Weitere Tags</h3><div class="chips wrap">${A.map(t => chip(t, T.includes(t), "tt1")).join("")}</div><form class="add" data-nt><input type="text" maxlength="30" placeholder="Eigener Tag" aria-label="Eigener Tag" autocomplete="off"><button class="btn">Dazu</button></form>${x.goal ? "" : `<label class="f">Hauptkategorie, zählt in den Diagrammen<select data-hk>${opts(catList(x.cat), x.cat)}</select></label>`}${x.tx ? `<label class="f">Bereich in der Steuer<select data-sb1>${opts(L.TAX.map(t => [t[0], t[0]]), x.tx)}</select></label>` : ""}<label class="f">Wer<select data-wr>${whoOpts(x.who)}</select></label></div>` : ""}</li>`;
  }
  const MORE = 40;
  PAGES.liste = { t: "Alle Ausgaben", s: () => { const n = all("money").filter(x => !x.in).length, d = open1().length; return n ? n + (n === 1 ? " Eintrag" : " Einträge") + (d ? ", " + d + " Zahlungen zu prüfen" : "") : "Eine Liste für alles, mit Tags und Herkunft"; }, r: v => {
    const t = today(), M = all("money"), R = M.filter(x => L.real(x, t)), w = whoKey(V.lw), Y = [...new Set(R.map(x => x.d.slice(0, 4)).concat(t.slice(0, 4)))].sort().reverse(), per = V.lp == null ? t.slice(0, 4) : V.lp, bulk = !!V.lm; [...sel].forEach(id => { if (!S.items[id]) sel.delete(id); });
    const MM = [...new Set(R.map(x => x.d.slice(0, 7)))].sort().reverse(), tags = L.CATS.concat(MLIST.own(M)).filter(k => R.some(x => L.tagsOf(x).includes(k))); let X = [];
    v.innerHTML = `${BANKUI.note()}${dueNote()}<p class="mute">Hier steht alles, was wirklich ausgegeben wurde. Was du änderst, gilt sofort auch bei Steuer, Diagrammen und Budgets.</p>${undoRow()}<input type="search" id="lq" placeholder="Suchen: Geschäft, Posten, Betrag" aria-label="Ausgaben durchsuchen" autocomplete="off" value="${esc(V.lq || "")}">
      <div class="two"><label class="f">Zeitraum<select id="lp">${opts([["", "Alles"]].concat(Y.map(y => [y, y]), MM.map(m => [m, mName(m)])), per)}</select></label><label class="f">Wer<select id="lw">${opts([["", "Alle"]].concat(adults().map(p => [p.id, p.name]), [["g", "Gemeinsam"]]), w)}</select></label></div>
      <div class="two"><label class="f">Tag<select id="lt">${opts([["", "Alle"], ["Steuer", "Steuer"], ["-", "Ohne Steuer"]].concat(tags.map(k => [k, k]), R.some(x => x.in) ? [["+", "Nur Einnahmen"]] : []), V.lt || "")}</select></label><label class="f">Herkunft<select id="lh">${opts([["", "Alle"]].concat(MLIST.GROUPS), V.lh || "")}</select></label></div>
      <div id="lb"></div>`;
    const list = () => {
      X = MLIST.find(R.filter(x => ofWho(x, w)), { q: V.lq, per, tag: V.lt, g: V.lh }); const max = V.lx || MORE, sum = X.reduce((a, x) => a + (x.in ? 0 : x.c), 0), inn = X.reduce((a, x) => a + (x.in ? x.c : 0), 0), tax = X.reduce((a, x) => a + (x.tx ? Math.round(x.c * (x.txp == null ? 100 : x.txp) / 100) : 0), 0), P = X.filter(x => sel.has(x.id));
      $("lb").innerHTML = `<div class="big">${E(V.lt === "+" ? inn : sum)}<small> ${X.length === 1 ? "ein Eintrag" : X.length + " Einträge"}</small></div>${tax ? `<p class="mute">Davon für die Steuer: ${E(tax)}</p>` : ""}<div class="row"><button class="btn small${bulk ? " main" : ""}" id="lm" aria-pressed="${bulk}">${bulk ? "Auswahl beenden" : "Mehrere auswählen"}</button>${bulk ? `<button class="btn small" id="la">${X.length && X.every(x => sel.has(x.id)) ? "Keine" : "Alle " + X.length} auswählen</button>` : '<button class="btn small" id="ln">Neue Ausgabe</button>'}</div>
        <ul class="list ml">${X.slice(0, max).map(x => row(x, bulk, M)).join("") || '<li class="empty">Dazu gibt es keinen Eintrag.</li>'}</ul>${X.length > max ? `<div class="row"><button class="btn" id="lx">Weitere ${Math.min(100, X.length - max)} zeigen</button></div>` : ""}${X.length && !bulk ? '<div class="row"><button class="btn small" id="lc">Tabelle speichern</button></div>' : ""}
        ${bulk ? `<div class="stick row lbar"><button class="btn main" id="le"${P.length ? "" : " disabled"}>${P.length ? P.length + (P.length === 1 ? " Eintrag" : " Einträge") + " ändern" : "Nichts ausgewählt"}</button></div>` : ""}`;
      $("lm").onclick = () => { V.lm = !bulk; sel.clear(); V.lo = ""; again(); }; if ($("ln")) $("ln").onclick = () => spendSheet(null); if ($("la")) $("la").onclick = () => { const all1 = X.every(x => sel.has(x.id)); X.forEach(x => all1 ? sel.delete(x.id) : sel.add(x.id)); list(); };
      if ($("lx")) $("lx").onclick = () => { V.lx = max + 100; list(); }; if ($("le")) $("le").onclick = () => many(X.filter(x => sel.has(x.id)));
      if ($("lc")) $("lc").onclick = () => saveFile("Ausgaben" + (per ? "_" + per : "") + ".csv", L.csv([["Datum", "Text", "Betrag Euro", "Art", "Kategorie", "Weitere Tags", "Steuerbereich", "Anteil %", "Person", "Herkunft", "Posten", "Notiz"]].concat(X.map(x => [num(x), x.t || x.cat, x.c / 100, x.in ? "Einnahme" : "Ausgabe", x.in ? "" : x.cat, (x.tags || []).join(", "), x.tx || "", x.tx ? x.txp == null ? 100 : x.txp : "", wname(x.who), [MLIST.origin(x).t, MLIST.origin(x).more].filter(Boolean).join("; "), posAll(x), x.note || ""]))));
    }, again = () => { const y = scrollY; render(); scrollTo(0, y); };
    list(); bindUndo(); dueBind(v); BANKUI.bind(v); let q; $("lq").oninput = () => { clearTimeout(q); q = setTimeout(() => { if (!$("lq")) return; V.lq = $("lq").value; V.lx = 0; list(); }, 150); };
    $("lp").onchange = () => { V.lp = $("lp").value; V.lx = 0; again(); }; $("lw").onchange = () => { V.lw = $("lw").value; V.lx = 0; again(); }; $("lt").onchange = () => { V.lt = $("lt").value; V.lx = 0; again(); }; $("lh").onchange = () => { V.lh = $("lh").value; V.lx = 0; again(); };
    const of = e => { const b = e.target.closest("[data-id]"); return b && get(b.dataset.id); };
    $("lb").onclick = e => {
      const x = of(e); if (!x) return; const b = e.target.closest("button");
      if (e.target.matches("[data-ls]") || bulk && b) { if (sel.has(x.id)) sel.delete(x.id); else sel.add(x.id); return list(); } if (!b) return;
      if ("ed" in b.dataset) spendSheet(x); else if ("tg" in b.dataset) { V.lo = V.lo === x.id ? "" : x.id; list(); } else if (b.dataset.tt1) { const y = MLIST.toggle(x, b.dataset.tt1, null, M); if (y.tx && !x.tx) toast("Für die Steuer als „" + y.tx + "“. Den Bereich änderst du unter „+ Tag“.", 4000); change([y]); }
    };
    $("lb").onchange = e => { const x = of(e); if (!x) return; if ("hk" in e.target.dataset) change([MLIST.main(x, e.target.value)]); else if ("sb1" in e.target.dataset) change([Object.assign(x, { tx: e.target.value })]); else if ("wr" in e.target.dataset) change([Object.assign(x, { who: e.target.value || null })]); };
    $("lb").onsubmit = e => { e.preventDefault(); const x = of(e), t1 = MLIST.clean(e.target.querySelector("input").value); if (x && t1) change([MLIST.toggle(x, /^steuer$/i.test(t1) ? "Steuer" : L.CATS.concat(MLIST.own(M)).find(k => L.fold(k) === L.fold(t1)) || t1, true, M)]); };
  } };
  /** Viele auf einmal ändern: Nur was angetippt ist, ändert sich */
  function many(X) {
    const M = all("money"), st = {}, T = [...new Set(["Steuer"].concat(MLIST.own(M), L.CATS))], n = t => X.filter(x => L.tagsOf(x).includes(t)).length, word = t => st[t] === true ? "bei allen" : st[t] === false ? "bei keinem" : n(t) === X.length ? "bei allen" : n(t) ? "bei " + n(t) : "";
    const chips = () => T.map(t => `<button type="button" class="chip${st[t] != null ? " chg" : ""}" data-mt="${esc(t)}" aria-pressed="${st[t] != null ? st[t] : n(t) === X.length}">${esc(t)}${word(t) ? `<small>${word(t)}</small>` : ""}</button>`).join("");
    sheet(`<h2>${X.length === 1 ? "Einen Eintrag" : X.length + " Einträge"} ändern</h2><p class="mute">Tippe an, was für alle gelten soll. Alles andere bleibt, wie es ist.</p><form id="mm"><h3>Tags</h3><div class="chips wrap" id="mc1">${chips()}</div><label class="f">Eigener Tag für alle<input type="text" name="nt" maxlength="30" autocomplete="off"></label><label class="f">Bereich in der Steuer, wenn „Steuer“ dazukommt<select name="tx">${opts([["", "nach dem Text vorschlagen"]].concat(L.TAX.map(t => [t[0], t[0]])), "")}</select></label><label class="f">Hauptkategorie<select name="cat">${opts([["", "nicht ändern"]].concat(catList()), "")}</select></label><label class="f">Wer<select name="who">${opts([["-", "nicht ändern"]].concat(adults().map(p => [p.id, p.name]), [["", "gemeinsam"]]), "-")}</select></label>${POTS.own().length ? `<label class="f">Vom Monatsbetrag abziehen<select name="pt">${opts([["-", "nicht ändern"], ["", "wie bei der Person"]].concat(POTS.own().map(p => [p.id, p.n])), "-")}</select></label>` : ""}<div class="row stick"><button type="button" class="btn" data-x>Abbrechen</button><button class="btn main">Übernehmen</button></div></form>`, () => {
      $("mc1").onclick = e => { const b = e.target.closest("[data-mt]"); if (!b) return; const k = b.dataset.mt; st[k] = st[k] == null ? n(k) !== X.length : !st[k]; $("mc1").innerHTML = chips(); };
      $("mm").onsubmit = e => {
        e.preventDefault(); const d = fd(e.target), nt = MLIST.clean(d.nt); if (nt) st[/^steuer$/i.test(nt) ? "Steuer" : L.CATS.find(k => L.fold(k) === L.fold(nt)) || nt] = true; if (d.tx && st.Steuer == null) st.Steuer = true;
        if (!Object.keys(st).length && !d.cat && d.who === "-" && (d.pt == null || d.pt === "-")) return toast("Es ist noch nichts ausgewählt, was sich ändern soll", 3500);
        const Y = X.map(x => { let y = d.cat && !x.in && !x.goal ? MLIST.main(x, d.cat) : Object.assign({}, x); if (!x.in) Object.keys(st).forEach(k => { y = MLIST.toggle(y, k, st[k], M); }); if (!x.in && d.tx && y.tx) y.tx = d.tx; if (d.who !== "-") y.who = d.who || null; if (!x.in && d.pt != null && d.pt !== "-") y.pt = d.pt || null; return y; });
        closeSheet(); sel.clear(); V.lm = false; change(Y, Y.length === 1 ? "Ein Eintrag geändert" : Y.length + " Einträge geändert");
      };
    });
  }

  // ---------------------------------------------------------------- Zahlungen bestätigen
  /** Beim Bestätigen eines Postens bleibt bei den anderen stehen, was schon angehakt oder geändert ist */
  let kept = []; const keepRest = id => { kept = [...document.querySelectorAll("form.pz")].filter(f => f.dataset.b !== id && dirty(f)).map(f => [f.dataset.b, [...f.elements].filter(e => e.name).map(e => [e.name, e.value, e.checked])]); };
  PAGES.pruefen = { t: "Zahlungen prüfen", s: () => { const n = open1().length + ahead().length; return n ? n === 1 ? "Eine wartet auf deine Bestätigung" : n + " warten auf deine Bestätigung" : "Alles bestätigt"; }, r: v => {
    const D = open1(), G = [], F = ahead(), KEPT = kept; kept = []; D.forEach(x => { const g = G.find(y => y.b.id === x.b.id); if (g) g.X.push(x); else G.push({ b: x.b, X: [x] }); });
    v.innerHTML = `<p>Feste Posten wie Miete oder Abos zählen erst, wenn du bestätigst, dass sie bezahlt sind. Bestätige nur, was wirklich abgebucht wurde. Tag und Betrag kannst du vorher ändern.</p>${undoRow()}
      ${G.map((g, i) => { const O = MLIST.origin(g.b); return `<form class="md pz" data-g="${i}" data-b="${esc(g.b.id)}"><h3><span>${esc(g.b.t)}</span><span>${g.b.in ? "+" : ""}${E(g.b.c)}</span></h3><p class="mute">${esc([(EVERY.find(e => e[0] === +g.b.every) || [0, ""])[1], wname(g.b.who), g.b.in ? "Einnahme" : g.b.cat].filter(Boolean).join(" · "))}<br><small>${esc(O.t)}</small></p>
        ${g.X.map((x, j) => `<div class="pr1">${g.X.length > 1 ? `<label class="c"><input type="checkbox" name="k${j}"> <span>${esc(mName(x.d.slice(0, 7)))}</span></label>` : `<b class="c">${esc(mName(x.d.slice(0, 7)))}<input type="checkbox" name="k${j}" checked hidden></b>`}<input type="date" name="d${j}" value="${x.d}" max="${today()}" aria-label="Bezahlt am"><input type="text" inputmode="decimal" name="c${j}" value="${amount(x.b.c)}" aria-label="Betrag in Euro">${x.hit ? `<p class="hitn">Vielleicht steht sie schon in der Liste: ${esc(x.hit.t)}, ${num(x.hit)}, ${E(x.hit.c)} <button type="button" class="btn small" data-hit="${j}">Ja, das ist sie</button></p>` : ""}</div>`).join("")}
        <div class="row">${g.X.length > 1 ? '<button type="button" class="btn small" data-al>Alle anhaken</button>' : ""}<button type="button" class="btn small" data-no>${g.X.length > 1 ? "Angehakte: nicht bezahlt" : "Nicht bezahlt"}</button><button class="btn small main">${g.X.length > 1 ? "Angehakte: bezahlt" : "Bezahlt"}</button></div><button type="button" class="btn small bare" data-bi>Posten ändern oder beenden</button></form>`; }).join("")}
      ${F.length ? `<h2>Datum liegt in der Zukunft</h2><p class="mute">Diese Einträge zählen nicht mit, bis du sie bestätigst.</p><ul class="list">${F.map(x => `<li><button class="body" data-fe="${esc(x.id)}">${esc(x.t || x.cat)}<small>${esc(num(x) + " · " + MLIST.origin(x).t)}</small></button><b class="amt">${E(x.c)}</b><button class="btn small" data-fb="${esc(x.id)}">Ist bezahlt</button></li>`).join("")}</ul>` : ""}
      ${G.length || F.length ? "" : '<section class="hint"><h3>Alles geprüft</h3><p>Wird ein fester Posten fällig, steht er hier zum Bestätigen.</p></section>'}<div class="row"><button class="btn" id="pl1">Alle Ausgaben ansehen</button><button class="btn" id="pl2">Fester Posten dazu</button></div>`;
    KEPT.forEach(([b, E1]) => { const f = [...v.querySelectorAll("form.pz")].find(x => x.dataset.b === b); if (f) E1.forEach(([n, val, ch]) => { const e = f.elements[n]; if (e) { e.value = val; e.checked = ch; e.dataset.typed = 1; } }); });
    bindUndo(); $("pl1").onclick = () => go("mehr", "liste"); $("pl2").onclick = () => billSheet(null);
    v.querySelectorAll("[data-fe]").forEach(b => { b.onclick = () => spendSheet(get(b.dataset.fe)); }); v.querySelectorAll("[data-fb]").forEach(b => { b.onclick = () => { const x = get(b.dataset.fb); change([Object.assign(x, { pl: null, d: x.d > today() ? today() : x.d })], "Eingetragen"); }; });
    v.querySelectorAll("form.pz").forEach(f => {
      const g = G[f.dataset.g], on = () => g.X.map((x, j) => Object.assign({ j }, x)).filter(x => f.elements["k" + x.j].checked), none = () => toast("Hak zuerst die Monate an", 3000), bill = no => ({ id: g.b.id, type: "bill", data: Object.assign(data(get(g.b.id)), no ? { no: [...new Set((g.b.no || []).concat(no))] } : {}) });
      if (f.querySelector("[data-al]")) f.querySelector("[data-al]").onclick = () => { const a = g.X.every((_, j) => f.elements["k" + j].checked); g.X.forEach((_, j) => { f.elements["k" + j].checked = !a; }); };
      f.querySelector("[data-bi]").onclick = () => billSheet(get(g.b.id)); f.querySelector("[data-no]").onclick = () => { const X = on(); if (!X.length) return none(); keepRest(g.b.id); change([bill(X.map(x => x.d.slice(0, 7)))], g.b.t + ": " + (X.length === 1 ? "ein Monat" : X.length + " Monate") + " ohne Zahlung"); };
      f.querySelectorAll("[data-hit]").forEach(b => { b.onclick = () => { const x = g.X[b.dataset.hit]; keepRest(g.b.id); change([bill(), Object.assign(get(x.hit.id), { bi: g.b.id, bd: x.d })], "Zugeordnet, es entsteht keine zweite Buchung"); }; });
      f.onsubmit = e => {
        e.preventDefault(); const X = on(); if (!X.length) return none(); const P = [];
        for (const x of X) { const c = L.cents(f.elements["c" + x.j].value), d = f.elements["d" + x.j].value; if (!c || c < 0) { f.elements["c" + x.j].focus(); return toast("Bitte einen Betrag wie 12,50 eingeben"); } if (!d || d > today()) { f.elements["d" + x.j].focus(); return toast("Der Tag darf nicht in der Zukunft liegen"); } P.push(MLIST.pay(g.b, x.d, d, c, SRC("fest"))); }
        const H = X.filter(x => x.hit && P.some(y => y.data.bd === x.d && y.data.c === x.hit.c)); if (H.length && !confirm(H.map(x => x.hit.t + ", " + num(x.hit) + ", " + E(x.hit.c)).join("\n") + "\n\nsteht schon in der Liste. Trotzdem noch einmal eintragen? Wenn es dieselbe Zahlung ist, tippe auf „Abbrechen“ und dann auf „Ja, das ist sie“.")) return;
        keepRest(g.b.id); change([bill()].concat(P), g.b.t + ": " + (P.length === 1 ? "eine Zahlung" : P.length + " Zahlungen") + " eingetragen");
      };
    });
  } };
})();
}
