"use strict";
/* Geld und Budget: Ausgaben, feste Posten, Monatsbudgets und Sparziele. Rechnen steht in logic.js. */
const E = L.euro, mName = ym => MON[+ym.slice(5, 7) - 1] + " " + ym.slice(0, 4);
const EVERY = [[1, "jeden Monat"], [2, "alle 2 Monate"], [3, "alle 3 Monate"], [6, "alle 6 Monate"], [12, "einmal im Jahr"]];
const amount = c => c == null ? "" : String(c / 100).includes(".") ? (c / 100).toFixed(2).replace(".", ",") : String(c / 100);
const amountField = (name, c, label, opt) => `<label class="f">${label}<input type="text" inputmode="decimal" name="${name}"${opt ? "" : " required"} autocomplete="off" placeholder="0,00" value="${amount(c)}"></label>`;
function readAmount(s, zero) { const c = L.cents(s); if (c == null || (!c && !zero)) { toast("Bitte einen Betrag wie 12,50 eingeben"); return null; } return c; }
const kindField = x => `<label class="f">Art<select name="in">${opts([["", "Ausgabe"], ["1", "Einnahme"]], x.in ? "1" : "")}</select></label>`;
const catField = x => `<label class="f">Wofür<select name="cat">${opts(L.CATS.map(c => [c, c]), x.in ? "Sonstiges" : x.cat)}</select></label>`;
/** Bei Einnahmen gibt es keine Kategorie */
function bindKind() { const f = $("ff"), c = f.elements.cat.closest("label"), k = f.elements.in; if (!k) return; const u = () => c.classList.toggle("hidden", !!k.value); k.onchange = u; u(); }

/** Steuer: Bereich, beruflicher Anteil und Beleg. "" heißt bewusst nicht markiert, fehlt der Wert, wurde noch nichts entschieden. */
const TAXNOTE = { "Haushalt (§ 35a)": "Nur Arbeitslohn und Fahrtkosten zählen, kein Material. Bar Bezahltes erkennt das Finanzamt nicht an.", "Beruf (Anlage N)": "Nutzt du es auch privat, trag nur den beruflichen Anteil ein." };
const taxFields = x => `<div id="txw"><label class="f">Steuer<select name="tx">${opts([["", "Nicht für die Steuer"]].concat(L.TAX.map(t => [t[0], t[0]])), x.tx || "")}</select><small id="txn"></small></label><div class="two" id="txd"><label class="f">Anteil in Prozent<input type="number" name="txp" min="1" max="100" value="${x.txp == null ? 100 : x.txp}"></label><label class="f">Beleg<select name="bl">${opts([["", "noch offen"], ["ja", "vorhanden"], ["nein", "gibt es nicht"]], x.bl || "")}</select></label></div></div>`;
function bindTax(auto) {
  const F = $("ff").elements, had = $("tl") && $("tl").querySelector('[data-f=n]:not([value=""])'), up = () => { const t = L.TAX.find(z => z[0] === F.tx.value); $("txd").classList.toggle("hidden", !t); if ($("txq")) $("txq").classList.toggle("hidden", !t && !had); $("txn").textContent = t ? [t[1], TAXNOTE[t[1]]].filter(Boolean).join(". ") : ""; $("txw").classList.toggle("hidden", !!(F.in && F.in.value)); };
  let own = !auto; F.tx.onchange = () => { own = true; up(); }; F.t.addEventListener("input", () => { if (!own) { F.tx.value = L.taxGuess(F.t.value, all("money")); up(); } }); if (F.in) F.in.addEventListener("change", up); up();
}
/** Posten eines Kassenbons: beliebig viele Zeilen mit Name und, wenn man mag, Preis. Es bleibt immer eine leere Zeile zum Weiterschreiben. pick: mit Haken zum Abwählen */
const posField = '<h3>Posten</h3><p class="mute">Was war auf dem Bon? Der Preis ist freiwillig.</p><div id="tl"></div><div class="row"><button type="button" class="btn" id="tp">Posten dazu</button></div>';
const posList = X => X.filter(x => x.n.trim() || x.c).map(x => ({ n: x.n.trim().slice(0, 80) || "ohne Namen", c: x.c == null ? null : x.c }));
const posText = P => (P || []).map(x => x.n + (x.c == null ? "" : " " + amount(x.c))).join("; ");
function bindPos(X, pick, up, want) {
  const cents1 = s => { const c = L.cents(s.replace(/^\s*[-−]/, "")); return c == null ? null : /^\s*[-−]/.test(s) ? -c : c; }, box = $("tl");
  const row = (x, i) => `<div class="bon pos${pick ? "" : " nop"}${x.take ? "" : " off"}" data-i="${i}">${pick ? `<input type="checkbox" data-f="take"${x.take ? " checked" : ""} aria-label="Posten ${i + 1} zählt für die Steuer">` : ""}<div class="b2 tax"><input type="text" data-f="n" value="${esc(x.n)}" maxlength="80" aria-label="Posten ${i + 1}" placeholder="z. B. Druckerpapier" autocomplete="off" enterkeyhint="next"><input type="text" inputmode="decimal" data-f="c" value="${amount(x.c)}" aria-label="Preis von Posten ${i + 1} in Euro" placeholder="Preis" autocomplete="off" enterkeyhint="next"></div>${x.chk ? '<small class="late">Bitte den Preis prüfen.</small>' : ""}</div>`;
  const add = o => { const i = X.push(Object.assign({ n: "", c: null, take: true }, o)) - 1; box.insertAdjacentHTML("beforeend", row(X[i], i)); return box.lastElementChild.querySelector("[data-f=n]"); }, blank = () => X.length && !X[X.length - 1].n && X[X.length - 1].c == null ? null : add();
  box.innerHTML = X.map(row).join(""); while (X.length < (want || (X.length ? 0 : 3))) add(); blank();
  box.oninput = e => { const b = e.target.closest("[data-i]"), x = b && X[b.dataset.i], k = e.target.dataset.f; if (!x) return; sheetGuard = true; if (k === "take") { x.take = e.target.checked; b.classList.toggle("off", !x.take); } else if (k === "n") x.n = e.target.value; else x.c = cents1(e.target.value); blank(); if (up) up(); };
  // Eingabetaste springt ins nächste Feld, statt schon zu speichern
  box.onkeydown = e => { if (e.key !== "Enter") return; e.preventDefault(); const F = [...box.querySelectorAll("input[type=text]")], f = F[F.indexOf(e.target) + 1]; if (f) f.focus(); };
  $("tp").onclick = () => { const e = X.findIndex(x => !x.n && x.c == null); (e >= 0 ? box.querySelector(`[data-i="${e}"] [data-f=n]`) : add()).focus(); };
  /** Zeile vom Bon übernehmen: in das erste leere Feld */
  return n => { const i = X.findIndex(x => !x.n && x.c == null); if (i < 0) add({ n }); else { X[i].n = n; box.querySelector(`[data-i="${i}"] [data-f=n]`).value = n; } blank(); if (up) up(); };
}
const taxRead = (d, inc) => inc || !d.tx ? { tx: inc ? null : "", txp: null, bl: null } : { tx: d.tx, txp: Math.min(100, Math.max(1, +d.txp || 100)), bl: d.bl || null };

/** pre: Vorgaben für eine neue Ausgabe */
function spendSheet(x0, pre) {
  const x = x0 || Object.assign({ d: today(), c: null, t: "", cat: "Lebensmittel", who: S.me }, pre), X = (x.pos || []).map(p => Object.assign({ take: true }, p));
  form(x0 ? "Buchung ändern" : "Neue Ausgabe", `<div class="two">${amountField("c", x.c, "Betrag in Euro")}<label class="f">Datum<input type="date" name="d" required value="${esc(x.d)}"></label></div><label class="f">Text<input type="text" name="t" maxlength="120" value="${esc(x.t)}" placeholder="z. B. Rewe"></label>
    ${catField(x)}<div class="two">${x.goal ? "" : kindField(x)}<label class="f">Wer<select name="who">${whoOpts(x.who, "Gemeinsam")}</select></label></div>${x.goal ? "" : carField(x) + taxFields(x) + `<div id="txq">${posField}</div>`}${x.note ? `<label class="f">Notiz<textarea name="note" maxlength="1000" rows="2">${esc(x.note)}</textarea></label>` : ""}`,
    d => { const c = readAmount(d.c); if (c == null) return false; const inc = !x.goal && !!d.in, was = (x.pos || []).map(p => Object.assign({ take: true }, p)), shop = (x.t || "").split(": ")[0];
      if (was.length && d.t.trim() === x.t && x.t === BELEG.label(was, shop)) d.t = BELEG.label(X, shop); // selbst erzeugter Text folgt den Posten
      put("money", Object.assign(x, { c, d: d.d, t: d.t.trim(), in: inc, cat: inc ? "Einnahme" : d.cat, who: d.who || null }, d.note == null ? {} : { note: d.note.trim() }, x.goal ? {} : carRead(d), x.goal ? {} : taxRead(d, inc), x.goal || !x.pos && !posList(X).length ? {} : { pos: posList(X) }), x0 ? undefined : uid()); }, x0 ? () => del(x0.id) : null);
  const f = $("ff"); let own = !!x0 || !!pre; f.elements.cat.onchange = () => { own = true; }; f.elements.t.oninput = () => { if (!own && f.elements.t.value) f.elements.cat.value = L.catOf(f.elements.t.value, all("money")); };
  bindKind(); if (!x.goal) { bindPos(X); bindTax(!x0); bindCar(!x0 && !pre); } if (!x0) f.elements.c.focus();
}
function billSheet(x0, pre) {
  const x = x0 || Object.assign({ t: "", c: null, cat: "Wohnen", every: 1, due: today().slice(0, 8) + "01", who: null }, pre);
  form(x0 ? "Fester Posten" : "Neuer fester Posten", `<label class="f">Name<input type="text" name="t" required maxlength="80" value="${esc(x.t)}" placeholder="z. B. Miete, Gehalt, Kfz-Versicherung"></label><div class="two">${amountField("c", x.c, "Betrag in Euro")}${kindField(x)}</div>${catField(x)}
    <div class="two"><label class="f">Wie oft<select name="every">${opts(EVERY, x.every)}</select></label><label class="f">Wer<select name="who">${whoOpts(x.who, "Gemeinsam")}</select></label></div>
    <div class="two"><label class="f">Erstmals fällig<input type="date" name="due" required value="${esc(x.due)}"></label><label class="f">Endet am<input type="date" name="end" value="${esc(x.end)}"></label></div>${carField(x)}${taxFields(x)}
    <p class="mute">Der Posten zählt in jedem fälligen Monat automatisch mit. Ändert sich der Betrag, trag beim alten ein Ende ein und leg einen neuen an, dann bleiben frühere Monate richtig.</p>`,
    d => { const c = readAmount(d.c); if (c == null) return false; if (d.end && d.end < d.due) { toast("Das Ende liegt vor dem ersten Termin"); return false; } put("bill", Object.assign(x, { t: d.t.trim(), c, in: !!d.in, cat: d.in ? "Einnahme" : d.cat, every: +d.every, due: d.due, end: d.end || null, who: d.who || null }, carRead(d), taxRead(d, !!d.in)), x0 ? undefined : uid()); }, x0 ? () => { if (confirm("„" + x0.t + "“ ganz löschen? Der Posten verschwindet auch aus früheren Monaten.")) del(x0.id); } : null);
  bindKind(); bindTax(!x0); bindCar(!x0 && !pre);
}
function budgetSheet() {
  const B = {}; all("budget").forEach(b => { B[b.cat] = b; });
  form("Monatsbudgets", `<p class="mute">Wie viel wollt ihr höchstens im Monat ausgeben? Leer heißt ohne Budget.</p>${L.CATS.map((c, i) => amountField("b" + i, (B[c] || {}).c, esc(c), true)).join("")}`,
    d => { const N = L.CATS.map((_, i) => d["b" + i].trim()), V2 = N.map(n => n ? L.cents(n) : 0), bad = V2.indexOf(null);
      if (bad >= 0) { toast("Den Betrag bei " + L.CATS[bad] + " kann ich nicht lesen"); return false; }
      L.CATS.forEach((c, i) => { const o = B[c]; if (!V2[i]) { if (o) del(o.id); } else if (!o || o.c !== V2[i]) put("budget", { cat: c, c: V2[i] }, o ? o.id : uid()); }); });
}
function goalSheet(x0) {
  const x = x0 || { t: "", target: null, saved: 0, by: "" };
  form(x0 ? "Sparziel ändern" : "Neues Sparziel", `<label class="f">Wofür<input type="text" name="t" required maxlength="80" value="${esc(x.t)}" placeholder="z. B. Sommerurlaub"></label><div class="two">${amountField("target", x.target, "Zielbetrag in Euro")}${amountField("saved", x.saved || null, "Schon vorhanden", true)}</div><label class="f">Bis wann<input type="date" name="by" value="${esc(x.by)}"></label>`,
    d => { const g = readAmount(d.target), s = d.saved.trim() ? readAmount(d.saved, true) : 0; if (g == null || s == null) return false; put("goal", Object.assign(x, { t: d.t.trim(), target: g, saved: s, by: d.by || null }), x0 ? undefined : uid()); }, x0 ? () => del(x0.id) : null);
}
function saveSheet(g) {
  const r = L.goal(g, all("money"), today());
  sheet(`<h2>${esc(g.t)}</h2><p>${E(r.saved)} von ${E(g.target)}${r.per ? ". Mit " + E(r.per) + " im Monat schafft ihr es bis " + esc(L.wdm(g.by)) : ""}</p><form id="sg">${amountField("c", r.per || null, "Jetzt zurücklegen")}<p class="mute">Der Betrag zählt in diesem Monat als Ausgabe unter „Sparen“.</p><div class="row"><button type="button" class="btn" id="ge">Ziel ändern</button><button class="btn main">Zurücklegen</button></div></form>`, () => {
    $("ge").onclick = () => goalSheet(get(g.id)); $("sg").onsubmit = e => { e.preventDefault(); const c = readAmount(fd(e.target).c); if (c == null) return; put("money", { d: today(), c, t: g.t, cat: "Sparen", goal: g.id, who: S.me }, uid()); closeSheet(); };
  });
}

PAGES.geld = { t: "Geld und Budget", s: () => { const m = L.money(context(), today().slice(0, 7)); return m.in ? "Diesen Monat noch " + E(m.left, true) + " übrig" : m.out ? "Diesen Monat " + E(m.out, true) + " ausgegeben" : "Ausgaben, feste Kosten, Budgets, Sparziele"; }, r: v => {
  const C = context(), now = today().slice(0, 7), ym = V.ym || now, m = L.money(C, ym), B = C.bills.filter(b => !b.end || b.end >= today()), G = all("goal"), sum = f => B.filter(f).reduce((a, b) => a + L.billMonth(b), 0);
  const line = x => `<li><button class="body" data-${x.bill ? "bill" : "sp"}="${esc(x.bill || x.id)}">${esc(x.t || x.cat)}<small>${esc([x.in ? "Einnahme" : x.cat, pname(x.who), x.bill ? (x.d > C.today ? "kommt am " + L.dm(x.d) : "fester Posten") : "", x.tx ? "Steuer: " + x.tx : ""].filter(Boolean).join(" · "))}</small></button><b class="amt${x.in ? " in" : ""}">${x.in ? "+" : ""}${E(x.c)}</b></li>`;
  const days = [...new Set(m.list.map(x => x.d))], max = V.mAll ? 999 : 8; let n = 0;
  const book = days.map(d => { if (n >= max) return ""; const X = m.list.filter(x => x.d === d); n += X.length; return `<div class="dept">${esc(L.wdm(d))}</div><ul class="list">${X.map(line).join("")}</ul>`; }).join("");
  const hist = []; for (let i = -5; i <= 0; i++) { const k = L.mAdd(ym, i); hist.push({ k, out: L.money(C, k).out }); } const top = Math.max(1, ...hist.map(h => h.out));
  const who = Object.keys(m.who).filter(pname);
  v.innerHTML = `<div class="mnav"><button id="mp" aria-label="Vorheriger Monat">‹</button><button class="mid" id="mt">${esc(mName(ym))}</button><button id="mn2" aria-label="Nächster Monat">›</button></div>
    <div class="big${m.in && m.left < 0 ? " late" : ""}">${m.in ? E(m.left, true) : E(m.out, true)}<small> ${m.in ? (ym < now ? "übrig geblieben" : "noch übrig") : "ausgegeben"}</small></div>
    ${m.in && m.days && m.left > 0 ? `<p>Das sind bis Monatsende etwa ${E(m.left / m.days)} pro Tag.</p>` : ""}${!m.in ? '<p class="mute">Trag unten euer Gehalt als festen Posten ein, dann siehst du hier, was übrig bleibt.</p>' : ""}
    <div class="nums"><div><b>${E(m.in, true)}</b><small>Einnahmen</small></div><div><b>${E(m.out, true)}</b><small>Ausgaben</small></div><div><b>${E(m.soon, true)}</b><small>davon kommt noch</small></div></div>
    <form class="add" id="ms"><input type="text" id="mq" placeholder="z. B. 12,50 Rewe" autocomplete="off" aria-label="Neue Ausgabe" enterkeyhint="done"><button class="btn main">Dazu</button></form>
    <h2>Budgets</h2>${m.budgets.map(b => { const r = b.used / b.c, o = b.c - b.used; return `<button class="fr" data-bud><b>${esc(b.cat)}</b><span class="${o < 0 ? "late" : "mute"}">${o < 0 ? E(-o) + " drüber" : "noch " + E(o)}</span><small class="mute">${E(b.used)} von ${E(b.c)}</small><span></span><div class="bar"><i class="${r > 1 ? "over" : ""}" style="width:${Math.min(100, Math.round(r * 100))}%"></i></div></button>`; }).join("") || '<p class="empty">Noch keine Budgets, zum Beispiel 600 Euro für Lebensmittel.</p>'}<div class="row"><button class="btn" id="mb">Budgets festlegen</button></div>
    <h2>Buchungen</h2>${book || '<p class="empty">In diesem Monat ist nichts eingetragen.</p>'}${n < m.list.length ? `<div class="row"><button class="btn" id="ma">Alle ${m.list.length} Buchungen</button></div>` : ""}
    <h2>Feste Posten</h2>${B.length ? `<p class="mute">Im Schnitt pro Monat ${E(sum(b => b.in))} Einnahmen und ${E(sum(b => !b.in))} Ausgaben. Seltene Rechnungen sind anteilig eingerechnet.</p><ul class="list">${B.sort((a, b) => !!b.in - !!a.in || L.billMonth(b) - L.billMonth(a)).map(b => `<li><button class="body" data-bill="${esc(b.id)}">${esc(b.t)}<small>${esc([(EVERY.find(e => e[0] === +b.every) || [0, ""])[1], pname(b.who)].filter(Boolean).join(" · "))}</small></button><b class="amt${b.in ? " in" : ""}">${b.in ? "+" : ""}${E(b.c)}</b></li>`).join("")}</ul>` : '<p class="empty">Gehalt, Miete, Strom, Versicherungen und Abos. Einmal eintragen, danach zählen sie von selbst mit.</p>'}<div class="row"><button class="btn" id="mf">Fester Posten dazu</button></div>
    <h2>Sparziele</h2>${G.map(g => { const r = L.goal(g, C.money, C.today); return `<button class="fr" data-goal="${esc(g.id)}"><b>${esc(g.t)}</b><span class="mute">${r.rest ? "noch " + E(r.rest, true) : "geschafft"}</span><small class="mute">${E(r.saved, true)} von ${E(g.target, true)}${r.per ? ", " + E(r.per, true) + " im Monat nötig" : ""}</small><span></span><div class="bar"><i style="width:${Math.min(100, Math.round(r.saved / g.target * 100))}%"></i></div></button>`; }).join("")}<div class="row"><button class="btn" id="mg">Sparziel dazu</button></div>
    <h2>Ausgaben im Vergleich</h2><div class="bars">${hist.map(h => `<div class="${h.k === ym ? "now" : ""}">${E(h.out, true)}<i style="height:${Math.round(h.out / top * 100)}px"></i>${esc(MON[+h.k.slice(5) - 1].slice(0, 3))}</div>`).join("")}</div>
    ${who.length > 1 ? `<h2>Wer hat bezahlt?</h2><ul class="list">${who.map(w => `<li>${bubble(w)}<span class="body">${esc(pname(w))}</span><b class="amt">${E(m.who[w])}</b></li>`).join("")}</ul>` : ""}
    <p class="mute">Alle verbundenen Handys sehen diese Zahlen. Sie liegen in eurer Google-Tabelle. In die Morgenmail und an Claude gehen sie nicht.</p>`;
  const mv = d => { V.ym = L.mAdd(ym, d); V.mAll = false; render(); };
  $("mp").onclick = () => mv(-1); $("mn2").onclick = () => mv(1); $("mt").onclick = () => { V.ym = ""; render(); };
  $("ms").onsubmit = e => { e.preventDefault(); const x = L.parseSpend($("mq").value, C.money); if (!x) return toast("Bitte mit Betrag eingeben, zum Beispiel 12,50 Rewe", 4000); $("mq").value = ""; V.ym = ""; const tx = L.taxGuess(x.t, C.money); put("money", Object.assign({ d: today(), c: x.c, t: x.t, cat: x.cat, in: false, who: S.me }, tx ? { tx, txp: 100 } : {}), uid()); toast(E(x.c) + " unter „" + x.cat + "“ eingetragen" + (tx ? ", für die Steuer als „" + tx + "“ markiert" : ""), tx ? 4500 : 2500); };
  $("mb").onclick = budgetSheet; $("mf").onclick = () => billSheet(null); $("mg").onclick = () => goalSheet(null); if ($("ma")) $("ma").onclick = () => { V.mAll = true; render(); };
  v.querySelectorAll("[data-bud]").forEach(b => { b.onclick = budgetSheet; }); v.querySelectorAll("[data-sp]").forEach(b => { b.onclick = () => spendSheet(get(b.dataset.sp)); }); v.querySelectorAll("[data-bill]").forEach(b => { b.onclick = () => billSheet(get(b.dataset.bill)); }); v.querySelectorAll("[data-goal]").forEach(b => { b.onclick = () => saveSheet(get(b.dataset.goal)); });
} };
