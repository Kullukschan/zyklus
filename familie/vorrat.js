"use strict";
/* Speisekammer: Bon scannen, Vorrat, Kochen, Essen, Verluste und ungefähre Kalorien. Rechnen und Bon-Zerlegung stehen in logic.js. */
const MANY = { Packung: "Packungen", Dose: "Dosen", Glas: "Gläser", Flasche: "Flaschen" }, Q = (q, u) => L.fmtQ(q, q > 1 && MANY[u] || u), kc = n => n.toLocaleString("de-DE") + " kcal", nq = q => q == null ? "" : String(q).replace(".", ",");
const LOST = { bad: "verdorben", leak: "ausgelaufen", gone: "sonst verloren" }, KINDS = [["eat", "Gegessen oder getrunken"], ["cook", "Zum Kochen verwendet"], ["bad", "War schlecht"], ["leak", "Ausgelaufen"], ["gone", "Sonst verloren gegangen"], ["fix", "Menge stimmt nicht, nur berichtigen"]];
const UNIT = ["g", "ml", "kg", "l", "Stück", "Packung", "Dose", "Glas", "Flasche", "Bund"];
const unitOpts = u => opts((UNIT.some(x => L.norm(x) === L.norm(u)) || !u ? UNIT : [u].concat(UNIT)).map(x => [x, x]), UNIT.find(x => L.norm(x) === L.norm(u)) || u);
const personOpts = () => persons().map(p => [p.id, p.name]);

/** Menge aus dem Vorrat nehmen. Liefert, was fürs Rückgängigmachen nötig ist. */
function takeStock(id, q) {
  const s = get(id); if (!s) return null; const n = Math.min(s.q, q), left = L.r2(s.q - n), snap = Object.assign({}, s); delete snap.id;
  if (left <= 0.001) del(id); else put("stock", Object.assign({}, s, { q: left }), id);
  return { sid: id, n: s.n, q: L.r2(n), u: s.u, snap, empty: left <= 0.001 };
}
function giveBack(list) { (list || []).forEach(x => { const s = get(x.sid); if (s && L.norm(s.u) === L.norm(x.u)) put("stock", Object.assign({}, s, { q: L.r2(s.q + x.q) }), x.sid); else put("stock", Object.assign({}, x.snap, { q: x.q }), s ? uid() : x.sid); }); }
/** Aufgebrauchtes gleich für den Einkauf anbieten */
function offerShop(list) {
  const E0 = list.filter(x => x && x.empty && !L.findStock(all("stock"), x.n) && !all("shop").some(s => !s.done && L.fold(s.n) === L.fold(x.n))); if (!E0.length) return;
  form("Aufgebraucht", `<p class="mute">Soll das wieder auf die Einkaufsliste?</p>${E0.map((x, i) => `<label class="c"><input type="checkbox" name="e${i}" checked> ${esc(x.n)}</label>`).join("")}`, d => { addShop(E0.filter((_, i) => d["e" + i]).map(x => ({ n: x.n, q: null, u: "", d: x.snap.d || guess(x.n) }))); });
}

// ------------------------------------------------------------------ Übersicht
function vStock(v) {
  const S0 = all("stock").filter(s => s.q > 0), D = all("dish").filter(d => L.restOf(d) >= 1 && L.diff(d.d, today()) <= 14).sort((a, b) => a.d < b.d ? 1 : -1), t = today();
  const li = s => `<li data-find="${esc(L.fold(s.n))}"><button class="body" data-st="${esc(s.id)}">${esc(s.n)}<small class="${s.exp && s.exp <= L.addDays(t, 2) ? "late" : ""}">${s.exp ? (s.exp < t ? "Datum war " : "haltbar bis ") + esc(L.dm(s.exp)) : s.day ? "seit " + esc(L.dm(s.day)) : ""}</small></button><b class="amt">${esc(Q(s.q, s.u))}</b></li>`;
  const H = usedLog().slice(0, 12), m = t.slice(0, 7), lost = all("use").filter(u => LOST[u.kind] && u.d.slice(0, 7) === m), eur = lost.reduce((a, u) => a + (u.c || 0), 0);
  v.innerHTML = `<div class="row q4"><button class="btn main" id="bs">Bon scannen</button><button class="btn main" id="bq">Produkt scannen</button><button class="btn" id="ck">Gekocht</button><button class="btn" id="sa">Von Hand</button></div>
    ${D.length ? `<h2>Gekochtes</h2><ul class="list">${D.map(d => `<li><button class="body" data-di="${esc(d.id)}">${esc(d.t)}<small>${esc([rel(d.d), d.kcal != null ? "noch etwa " + kc(Math.round(d.kcal * L.restOf(d) / 100)) : ""].filter(Boolean).join(" · "))}</small></button><b class="amt">${nq(Math.round(L.restOf(d)))} %</b></li>`).join("")}</ul>` : ""}
    ${S0.length > 10 ? '<div class="add"><input type="text" id="sf" placeholder="Suchen" aria-label="Speisekammer durchsuchen" autocomplete="off"></div>' : ""}
    ${L.PLACES.map(p => { const g = S0.filter(s => (s.place || "Vorrat") === p).sort((a, b) => (a.exp || "9") < (b.exp || "9") ? -1 : (a.exp || "9") > (b.exp || "9") ? 1 : a.n.localeCompare(b.n, "de")); return g.length ? `<section class="plc"><h2>${p}</h2><ul class="list">${g.map(li).join("")}</ul></section>` : ""; }).join("") || '<p class="empty">Die Speisekammer ist leer. Fotografiere einen Kassenbon oder scanne die Barcodes von dem, was schon da ist.</p>'}
    ${lost.length ? `<p class="mute">Diesen Monat verloren gegangen: ${lost.length === 1 ? "eine Sache" : lost.length + " Sachen"}${eur ? ", etwa " + L.euro(eur) : ""}.</p>` : ""}
    ${H.length ? `<h2>Zuletzt verwendet</h2><ul class="list">${H.map(h => `<li><button class="body" data-hi="${esc(h.id)}">${esc(h.t)}<small>${esc(h.s)}</small></button></li>`).join("")}</ul>` : ""}`;
  $("bs").onclick = () => scanSheet(); $("bq").onclick = () => SCAN.open("stock"); $("ck").onclick = () => cookSheet(null); $("sa").onclick = () => stockSheet(null);
  const find = () => { const q = L.fold($("sf").value); v.querySelectorAll("[data-find]").forEach(x => x.classList.toggle("hidden", !!q && !x.dataset.find.includes(q))); v.querySelectorAll(".plc").forEach(s => s.classList.toggle("hidden", !s.querySelector("li:not(.hidden)"))); };
  if ($("sf")) { $("sf").value = V.find || ""; $("sf").oninput = () => { V.find = $("sf").value; find(); }; find(); }
  v.querySelectorAll("[data-st]").forEach(b => { b.onclick = () => useSheet(get(b.dataset.st)); }); bindDishes(v);
}
function usedLog() {
  return all("use").map(u => ({ id: u.id, d: u.d, at: u.at || 0, t: u.n, s: [rel(u.d), Q(u.q, u.u), LOST[u.kind] || (u.kind === "cook" ? "gekocht" : "gegessen" + ((u.who || []).length ? " von " + u.who.map(pname).filter(Boolean).join(", ") : ""))].join(" · ") }))
    .concat(all("dish").map(d => ({ id: d.id, d: d.d, at: d.at || 0, t: d.t, s: rel(d.d) + " · gekocht" }))).sort((a, b) => a.d === b.d ? b.at - a.at : a.d < b.d ? 1 : -1);
}
function bindDishes(v) {
  v.querySelectorAll("[data-di]").forEach(b => { b.onclick = () => dishSheet(get(b.dataset.di)); });
  v.querySelectorAll("[data-hi]").forEach(b => { b.onclick = () => { const x = get(b.dataset.hi); if (S.items[x.id].type === "dish") return dishSheet(x); undoSheet(x); }; });
}
function undoSheet(u) {
  sheet(`<h2>${esc(u.n)}</h2><p>${esc([rel(u.d), Q(u.q, u.u), LOST[u.kind] || (u.kind === "cook" ? "zum Kochen verwendet" : "gegessen")].join(", "))}${u.kcal != null ? ", etwa " + kc(u.kcal) : ""}</p><div class="row"><button class="btn" data-x>Schließen</button><button class="btn main" id="ub">Rückgängig machen</button></div>`, () => { $("ub").onclick = () => { closeSheet(); del(u.id); giveBack([u]); toast("Wieder in der Speisekammer"); }; });
}

// ------------------------------------------------------------------ Einzelner Vorrat
function stockSheet(s) {
  const x = s || { n: "", q: 1, u: "Stück", place: "Vorrat", k: null, g: null };
  form(s ? "Vorrat ändern" : "Neu in der Speisekammer", `<label class="f">Was<input type="text" name="n" required maxlength="80" value="${esc(x.n)}" autocomplete="off"></label><div class="two"><label class="f">Menge<input type="text" inputmode="decimal" name="q" required value="${nq(x.q)}"></label><label class="f">Einheit<select name="u">${unitOpts(x.u)}</select></label></div>
    <div class="two"><label class="f">Wo<select name="place">${opts(L.PLACES.map(p => [p, p]), x.place)}</select></label><label class="f">Haltbar bis<input type="date" name="exp" value="${esc(x.exp)}"></label></div>
    <div class="two"><label class="f">kcal je 100 g oder ml<input type="text" inputmode="decimal" name="k" value="${nq(x.k)}"></label><label class="f" id="gl">Gramm oder ml je Einheit<input type="text" inputmode="decimal" name="g" value="${nq(x.g)}"></label></div><p class="mute" id="kh">Die Kalorien sind Richtwerte. Genauer steht es auf der Packung.</p>`,
    d => { const q = L.num(d.q), k = d.k.trim() ? L.num(d.k) : null, g = d.g.trim() ? L.num(d.g) : null; if (q == null || q <= 0) { toast("Bitte eine Menge eintragen"); return false; } if (k != null && (k < 0 || k > 900)) { toast("Mehr als 900 kcal je 100 g gibt es nicht"); return false; }
      const it = L.stockItem({ n: d.n, q, u: d.u, g, k, place: d.place, exp: d.exp, d: x.d, c: x.c, day: x.day || today() }); put("stock", Object.assign({}, s, it), s ? s.id : uid()); }, s ? () => del(s.id) : null);
  const f = $("ff").elements, own = { place: !!s, k: s && s.k != null, g: s && s.g != null, u: !!s }; ["place", "k", "g", "u"].forEach(n => { f[n].addEventListener("input", () => { own[n] = true; }); });
  const w = () => $("gl").classList.toggle("hidden", L.isWeight(f.u.value)), fill = () => { const z = L.stockItem({ n: f.n.value, q: 1, u: own.u ? f.u.value : "" }); if (!L.food(f.n.value)) return; if (!own.u) f.u.value = z.u; if (!own.place) f.place.value = z.place; if (!own.k) f.k.value = nq(z.k); if (!own.g) f.g.value = nq(z.g); w(); };
  f.n.oninput = fill; f.u.onchange = () => { fill(); w(); }; w();
}
/** Etwas verbrauchen oder als verloren melden */
function useSheet(s) {
  sheet(`<h2>${esc(s.n)}</h2><p class="mute">Da sind ${esc(Q(s.q, s.u))}${L.kcalOf(s, s.q) != null ? ", zusammen etwa " + kc(L.kcalOf(s, s.q)) : ""}.</p><form id="uf"><label class="f">Was ist passiert?<select name="kind">${opts(KINDS, "eat")}</select></label>
    <label class="f"><span id="ul">Wie viel?</span><input type="text" inputmode="decimal" name="q" required autocomplete="off" value="${L.isWeight(s.u) ? "" : nq(Math.min(1, s.q))}"><small>in ${esc(s.u)}</small></label><div class="frac">${[["Alles", 1], ["½", 1 / 2], ["⅓", 1 / 3], ["¼", 1 / 4]].map(x => `<button type="button" class="btn small" data-fr="${x[1]}">${x[0]}</button>`).join("")}</div>
    <fieldset id="uw"><legend>Wer?</legend>${personOpts().map(p => `<label class="c"><input type="checkbox" name="w_${esc(p[0])}"${p[0] === S.me ? " checked" : ""}> ${esc(p[1])}</label>`).join("")}</fieldset><p id="uk" role="status"></p>
    <div class="row"><button type="button" class="btn" id="ue">Bearbeiten</button><button type="button" class="btn" data-x>Abbrechen</button><button class="btn main">Speichern</button></div></form>`, () => {
    const f = $("uf"), F = f.elements, who = d => persons().map(p => p.id).filter(i => d["w_" + i]);
    const up = () => { const d = fd(f), q = L.num(d.q), k = q ? L.kcalOf(s, Math.min(q, s.q)) : null, W = who(d); $("uw").classList.toggle("hidden", d.kind !== "eat"); $("ul").textContent = d.kind === "fix" ? "Wie viel ist wirklich da?" : "Wie viel?"; $("uk").textContent = d.kind === "eat" && k != null ? "Etwa " + kc(k) + (W.length > 1 ? ", für jede Person " + kc(Math.round(k / W.length)) : "") : d.kind === "eat" ? "Zu diesem Produkt fehlen die Kalorien. Trag sie unter „Bearbeiten“ nach." : ""; };
    f.oninput = up; up(); f.querySelectorAll("[data-fr]").forEach(b => { b.onclick = () => { F.q.value = nq(L.r2(s.q * +b.dataset.fr)); up(); }; }); $("ue").onclick = () => stockSheet(get(s.id));
    f.onsubmit = e => {
      e.preventDefault(); const d = fd(f), q = L.num(d.q); if (q == null || q < 0 || (!q && d.kind !== "fix")) return toast("Bitte eine Menge eintragen");
      const cur = get(s.id); if (!cur) { closeSheet(); return toast("Das wurde gerade auf einem anderen Handy aufgebraucht"); }
      if (d.kind === "fix") { closeSheet(); if (q) put("stock", Object.assign({}, cur, { q: L.r2(q) }), s.id); else del(s.id); return; }
      if (q > cur.q + 0.001) return toast("So viel ist nicht da. Es sind " + Q(cur.q, cur.u) + "."); const W = who(d); if (d.kind === "eat" && !W.length) return toast("Wer hat es gegessen?");
      closeSheet(); const x = takeStock(s.id, q); put("use", { d: today(), at: Date.now(), kind: d.kind, sid: x.sid, n: x.n, q: x.q, u: x.u, snap: x.snap, who: d.kind === "eat" ? W : [], kcal: L.kcalOf(cur, x.q), c: cur.c && cur.q ? Math.round(cur.c * x.q / cur.q) : null }, uid());
      if (cur.c && !x.empty) { const r = get(s.id); put("stock", Object.assign({}, r, { c: Math.round(cur.c * r.q / cur.q) }), s.id); }
      toast("Eingetragen"); offerShop([x]);
    };
  });
}

// ------------------------------------------------------------------ Kochen und Aufteilen
const shareRows = (P, by) => persons().map(p => `<div class="share"><label for="p_${esc(p.id)}">${bubble(p.id)} ${esc(p.name)}</label><input type="text" inputmode="text" id="p_${esc(p.id)}" name="p_${esc(p.id)}" autocomplete="off" placeholder="0 %" value="${P[p.id] ? nq(P[p.id]) + " %" : ""}"><span class="mute" data-k="${esc(p.id)}"></span></div>`).join("") + `<div class="frac"><button type="button" class="btn small" id="eq">Gleich aufteilen</button></div><p class="mute">Prozent oder Bruch, zum Beispiel 40 % oder 1/3.${by || ""}</p><p id="rs" role="status"></p>`;
/** Anteile lesen und Kalorien daneben zeigen; free = Prozent, die noch zu vergeben sind */
function bindShares(f, kcal, free) {
  const read = () => { const r = {}; let sum = 0, bad = false; persons().forEach(p => { const v = L.part(f.elements["p_" + p.id].value); if (v == null) bad = true; else if (v) { r[p.id] = v; sum += v; } }); return { r, sum, bad, over: sum > free + 0.1 }; };
  const up = () => { const x = read(), k = kcal(); persons().forEach(p => { f.querySelector(`[data-k="${CSS.escape(p.id)}"]`).textContent = x.r[p.id] && k != null ? kc(Math.round(k * x.r[p.id] / 100)) : ""; }); const left = Math.max(0, Math.round(free - x.sum)); $("rs").className = x.bad || x.over ? "late" : ""; $("rs").textContent = x.bad ? "Einen Anteil kann ich nicht lesen." : x.over ? "Zusammen ist das mehr, als da ist." : left ? "Übrig bleiben " + left + " %" + (k != null ? ", etwa " + kc(Math.round(k * left / 100)) : "") + "." : "Alles verteilt."; };
  $("eq").onclick = () => { const P = persons(), a = Math.floor(free / P.length * 10) / 10; P.forEach((p, i) => { f.elements["p_" + p.id].value = nq(L.r2(i ? a : free - a * (P.length - 1))) + " %"; }); up(); };
  f.addEventListener("input", up); up(); return { read, up };
}
function cookSheet(meal) {
  const mid = meal && meal.id; if (meal && meal.cook) meal = Object.assign({}, meal, { title: meal.rt || meal.title, kcal: meal.kp });
  const X = [], stock = () => all("stock").filter(s => s.q > 0), miss = [];
  if (meal) (meal.ing || []).forEach(z => { const s = L.findStock(stock().filter(s => !X.some(x => x.id === s.id)), z.n); if (s) { const n = L.needOf(s, z); X.push({ id: s.id, q: n || (L.isWeight(s.u) ? 0 : Math.min(1, s.q)), sure: n != null }); } else miss.push(z.n); });
  const por = meal && meal.kcal ? meal.kcal * (meal.por || persons().length) : null;
  sheet(`<h2>Gekocht</h2><form id="cf2"><label class="f">Was gab es?<input type="text" name="t" required maxlength="160" autocomplete="off" value="${esc(meal ? meal.title : "")}" placeholder="z. B. Gemüsepfanne"></label><label class="f">Wann<input type="date" name="d" required max="${today()}" value="${meal && meal.date < today() ? meal.date : today()}"></label>
    <h3>Aus der Speisekammer verwendet</h3><div id="ci"></div><label class="f"><span class="hidden">Zutat dazu</span><select id="ca"></select></label>${miss.length ? `<p class="mute">Nicht in der Speisekammer gefunden: ${esc(miss.join(", "))}.</p>` : ""}
    <label class="f">Kalorien vom ganzen Essen<input type="text" inputmode="numeric" name="kcal" autocomplete="off" value="${por || ""}"><small id="cn"></small></label>
    <h3>Wer hat wie viel gegessen?</h3>${shareRows({}, " Was übrig bleibt, steht weiter in der Speisekammer.")}
    <div class="row"><button type="button" class="btn" data-x>Abbrechen</button><button class="btn main">Speichern</button></div></form>`, () => {
    sheetGuard = true; const f = $("cf2"); let own = !!por; const kval = () => { const n = L.num(String(f.elements.kcal.value).replace(/\.(?=\d{3})/g, "")); return n != null && n >= 0 && n < 50000 ? Math.round(n) : null; };
    const sh = bindShares(f, kval, 100);
    const sum = () => { let k = 0; const un = []; X.forEach(x => { const s = get(x.id), c = s && L.kcalOf(s, x.q); if (c == null) un.push(s ? s.n : ""); else k += c; }); return { k, un }; };
    const total = () => { const r = sum(); if (!own) f.elements.kcal.value = X.length ? r.k : ""; $("cn").textContent = X.length ? "Aus den Zutaten etwa " + kc(r.k) + (r.un.length ? ", ohne " + r.un.filter(Boolean).join(", ") : "") + "." : "Ohne Zutaten kannst du die Kalorien selbst schätzen."; sh.up(); };
    const rows = () => {
      $("ci").innerHTML = X.map((x, i) => { const s = get(x.id); return s ? `<div class="ingr"><span>${esc(s.n)}<small>${esc("da: " + Q(s.q, s.u))}${x.sure === false ? ' · <b class="late">Menge prüfen</b>' : ""}</small></span><input type="text" inputmode="decimal" data-q="${i}" aria-label="Menge ${esc(s.n)}" value="${x.q ? nq(x.q) : ""}"><small>${esc(s.u)}</small><button type="button" class="xx" data-rm="${i}" aria-label="${esc(s.n)} entfernen">×</button></div>` : ""; }).join("") || '<p class="empty">Noch nichts ausgewählt.</p>';
      $("ca").innerHTML = opts([["", "Zutat dazu …"]].concat(stock().filter(s => !X.some(x => x.id === s.id)).sort((a, b) => a.n.localeCompare(b.n, "de")).map(s => [s.id, s.n + " (" + Q(s.q, s.u) + ")"])), "");
      f.querySelectorAll("[data-q]").forEach(q => { q.oninput = () => { X[q.dataset.q].q = L.num(q.value) || 0; X[q.dataset.q].sure = true; total(); }; }); f.querySelectorAll("[data-rm]").forEach(b => { b.onclick = () => { X.splice(+b.dataset.rm, 1); rows(); }; }); total();
    };
    $("ca").onchange = () => { const s = get($("ca").value); if (s) { X.push({ id: s.id, q: L.isWeight(s.u) ? 0 : Math.min(1, s.q) }); rows(); $("ci").lastElementChild.querySelector("input").focus(); } };
    f.elements.kcal.oninput = () => { own = !!f.elements.kcal.value.trim(); total(); }; rows();
    f.onsubmit = e => {
      e.preventDefault(); const d = fd(f), r = sh.read(); if (r.bad || r.over) return toast($("rs").textContent, 4000); if (d.kcal.trim() && kval() == null) return toast("Die Kalorien kann ich nicht lesen");
      for (const x of X) { const s = get(x.id); if (!s) return toast("Eine Zutat wurde gerade auf einem anderen Handy aufgebraucht", 4000); if (!x.q) return toast("Bei " + s.n + " fehlt die Menge"); if (x.q > s.q + 0.001) return toast("Von " + s.n + " sind nur " + Q(s.q, s.u) + " da", 4000); }
      closeSheet(); const used = X.map(x => takeStock(x.id, x.q)).filter(Boolean), parts = Object.keys(r.r).map(w => ({ w, p: r.r[w], d: d.d }));
      put("dish", { t: d.t.trim(), d: d.d, at: Date.now(), kcal: kval(), parts, bad: 0, used }, uid()); const m1 = mid && S.items[mid] && get(mid); if (m1) put("meal", Object.assign(m1, { ck: d.d })); toast("Eingetragen"); offerShop(used);
    };
  });
}
/** Gekochtes: Rest essen, wegwerfen, Anteile berichtigen */
function dishSheet(d) {
  const rest = L.restOf(d);
  sheet(`<h2>${esc(d.t)}</h2><p class="mute">${esc([L.wdm(d.d), d.kcal != null ? "zusammen etwa " + kc(d.kcal) : "ohne Kalorienangabe"].join(", "))}</p>
    ${(d.parts || []).length || d.bad ? `<ul class="list">${(d.parts || []).map((p, i) => `<li><span class="body">${esc(pname(p.w) || "?")}<small>${esc(rel(p.d))}, ${nq(p.p)} %${d.kcal != null ? ", etwa " + kc(Math.round(d.kcal * p.p / 100)) : ""}</small></span><button class="btn small" data-pr="${i}">Entfernen</button></li>`).join("")}${d.bad ? `<li><span class="body">Weggeworfen<small>${nq(d.bad)} %</small></span></li>` : ""}</ul>` : ""}
    ${rest >= 0.5 ? `<h3>Vom Rest gegessen (${nq(Math.round(rest))} % sind noch da)</h3><form id="df">${shareRows({}, " Gemeint ist der Anteil am ganzen Essen.")}<div class="row"><button type="button" class="btn" id="db">Rest wegwerfen</button><button class="btn main">Eintragen</button></div></form>` : ""}
    <div class="row"><button class="btn bad" id="dd">Löschen</button><button class="btn" id="dk">Kalorien ändern</button><button class="btn" data-x>Schließen</button></div>`, s => {
    const up = ch => { const c = get(d.id); if (!c) { closeSheet(); return null; } const n = Object.assign({}, c, ch(c)); put("dish", n, d.id); return get(d.id); };
    s.querySelectorAll("[data-pr]").forEach(b => { b.onclick = () => { const p0 = d.parts[+b.dataset.pr], n = up(c => { const i = c.parts.findIndex(p => p.w === p0.w && p.p === p0.p && p.d === p0.d); return { parts: c.parts.filter((_, j) => j !== i) }; }); if (n) dishSheet(n); }; });
    if ($("df")) { const f = $("df"), sh = bindShares(f, () => d.kcal, rest); f.onsubmit = e => { e.preventDefault(); const r = sh.read(); if (r.bad || r.over) return toast($("rs").textContent, 4000); if (!r.sum) return toast("Trag bei mindestens einer Person einen Anteil ein"); const c = get(d.id); if (c && r.sum > L.restOf(c) + 0.1) { toast("Inzwischen ist weniger übrig", 4000); return dishSheet(c); } up(x => ({ parts: (x.parts || []).concat(Object.keys(r.r).map(w => ({ w, p: r.r[w], d: today() }))) })); closeSheet(); toast("Eingetragen"); };
      $("db").onclick = () => { up(c => ({ bad: L.r2((c.bad || 0) + L.restOf(c)) })); closeSheet(); toast("Rest ausgetragen"); }; }
    $("dk").onclick = () => form(d.t, `<label class="f">Kalorien vom ganzen Essen<input type="number" name="k" min="0" max="50000" value="${d.kcal == null ? "" : d.kcal}"></label>`, x => { up(() => ({ kcal: x.k === "" ? null : Math.round(+x.k) })); });
    $("dd").onclick = () => sheet(`<h2>${esc(d.t)} löschen?</h2><p>Auch die Kalorien der Personen verschwinden dann.</p><div class="row">${(d.used || []).length ? '<button class="btn main" id="d1">Löschen, Zutaten zurück</button>' : ""}<button class="btn bad" id="d2">Nur löschen</button><button class="btn" data-x>Abbrechen</button></div>`, () => { if ($("d1")) $("d1").onclick = () => { closeSheet(); del(d.id); giveBack(d.used); }; $("d2").onclick = () => { closeSheet(); del(d.id); }; });
  });
}

// ------------------------------------------------------------------ Gegessen
function vEaten(v) {
  const t = today(), k = V.eat || t, C = context(), E1 = L.eaten(C, k), P = persons();
  v.innerHTML = `<div class="mnav"><button id="ep" aria-label="Vorheriger Tag">‹</button><button class="mid" id="et">${esc(k === t ? "Heute" : L.WDL[L.wday(k)] + ", " + L.dm(k))}</button><button id="en2" aria-label="Nächster Tag"${k >= t ? " disabled" : ""}>›</button></div>
    ${P.map(p => { const x = E1[p.id]; return `<section class="md"><h3><span>${bubble(p.id)} ${esc(p.name)}</span><span>${x ? "etwa " + kc(x.kcal) : ""}</span></h3>${x ? `<ul class="list">${x.list.map(y => `<li><button class="body" data-hi="${esc(y.id)}">${esc(y.t)}${y.p ? `<small>${nq(y.p)} % vom Essen</small>` : ""}</button><span class="amt">${y.kcal == null ? "ohne Angabe" : kc(y.kcal)}</span></li>`).join("")}</ul>` : '<p class="empty">Nichts eingetragen.</p>'}</section>`; }).join("")}
    <div class="row"><button class="btn main" id="ec">Gekocht</button><button class="btn" id="es">Aus der Speisekammer</button></div><p class="mute">Grobe Schätzung aus Richtwerten und euren Anteilen. Alle verbundenen Handys sehen sie, Claude nicht.</p>`;
  $("ep").onclick = () => { V.eat = L.addDays(k, -1); render(); }; $("en2").onclick = () => { V.eat = L.addDays(k, 1); render(); }; $("et").onclick = () => { V.eat = ""; render(); };
  $("ec").onclick = () => cookSheet(null); $("es").onclick = () => { V.food = "stock"; render(); }; bindDishes(v);
}

// ------------------------------------------------------------------ Kassenbon
const BON = `Lies diesen Kassenbon und antworte mit genau einem JSON-Block, damit ich ihn in unsere Familien-App einfügen kann. Schreib Abkürzungen aus, rechne Stückzahl mal Inhalt zusammen, und lass Pfand und Rabatte weg:
\`\`\`json
{"laden":"","datum":"JJJJ-MM-TT","summe":0.00,"produkte":[{"name":"","menge":0,"einheit":"g|ml|Stück|Packung","gramm_je_stueck":0,"kcal_pro_100g":0,"ort":"Kühlschrank|Gefrierfach|Vorrat","preis":0.00,"lebensmittel":true}]}
\`\`\``;
/** o: anderer Zweck als die Speisekammer, mit eigener Überschrift, Auswertung und Prüfliste */
function scanSheet(o) {
  o = Object.assign({ t: "Bon scannen", ask: BON, read: txt => { const r = L.parseReceipt(txt, all("alias")); if (!r.items.length) throw new Error("Auf dem Bild habe ich keine Produkte erkannt. Versuch es mit mehr Licht und ohne Knicke, oder nimm den Weg über Claude."); return r; }, answer: txt => L.parseBon(txt, all("alias")), show: bonSheet }, o);
  sheet(`<h2>${o.t}</h2>${o.info || ""}${canFilm() ? '<p>Beim Filmen liest die App mit und zeigt jeden Posten zum Bestätigen. Lange Bons gehst du Stück für Stück ab.</p><div class="row"><button type="button" class="btn main" id="s0">Bon filmen</button></div><p>Oder leg den Bon glatt auf eine dunkle Fläche und fotografiere ihn gerade von oben, einen langen Bon in mehreren Fotos.</p>' : "<p>Leg den Bon glatt auf eine dunkle Fläche und fotografiere ihn gerade von oben. Bei einem langen Bon mach mehrere Fotos und wähle sie zusammen aus.</p>"}<div class="row"><label class="btn${canFilm() ? "" : " main"}">Fotografieren<input type="file" id="s1" accept="image/*" capture="environment"></label><label class="btn">Foto auswählen<input type="file" id="s2" accept="image/*" multiple></label></div><div id="sp" role="status"></div>
    <p class="mute">Das Bild wird nur auf diesem Handy gelesen und nicht weitergegeben.</p><details><summary>Schwer lesbarer Bon?</summary><p>Claude erkennt auch zerknitterte Bons. Schick das Foto zusammen mit dem Auftrag an Claude.</p><div class="row"><button class="btn" id="bc">Auftrag kopieren</button><button class="btn" id="bo">Claude öffnen</button></div><label class="f">Antwort von Claude<textarea id="ba"></textarea></label><div class="row"><button class="btn" id="bi">Übernehmen</button></div></details><div class="row"><button class="btn" data-x>Schließen</button></div>`, () => {
    let run = 0; const go1 = async inp => {
      const F = [...inp.files]; if (!F.length) return; const me = ++run; $("s1").disabled = $("s2").disabled = true; $("sp").innerHTML = '<p>Der Bon wird gelesen …</p><progress id="pr" max="1" value="0"></progress>'; const live = () => me === run && $("sp");
      try { const txt = await OCR.read(F, p => { if ($("pr")) $("pr").value = p; }); if (!live()) return; o.show(Object.assign(o.read(txt), { pics: F, txt })); }
      catch (e) { if (live()) { $("sp").innerHTML = `<p class="late">${esc(e.message || "Das Lesen hat nicht geklappt.")}</p>`; $("s1").disabled = $("s2").disabled = false; inp.value = ""; if (o.hand) { $("sp").insertAdjacentHTML("beforeend", '<div class="row"><button type="button" class="btn small" id="sh">Von Hand eintragen</button></div>'); $("sh").onclick = () => o.hand(F); } } }
      finally { OCR.stop(); }
    };
    if ($("s0")) $("s0").onclick = () => filmSheet({ film: r => o.film ? o.film(r) : o.show(o.read(LIVE.text(r))), again: () => scanSheet(o) });
    $("s1").onchange = e => go1(e.target); $("s2").onchange = e => go1(e.target);
    $("bc").onclick = () => navigator.clipboard.writeText(o.ask).then(() => toast("Kopiert. Jetzt mit dem Foto bei Claude einfügen.", 4000), () => copy(o.ask)); $("bo").onclick = () => openUrl("https://claude.ai/new");
    $("bi").onclick = () => { try { const r = o.answer($("ba").value); if (r) o.show(r); } catch (e) { toast(e.message, 5000); } };
  });
}
/** Vorschläge prüfen und berichtigen; Korrekturen merkt sich die App für den nächsten Bon */
/** In die Speisekammer legen; Gleiches mit gleichem Haltbarkeitsdatum wird zusammengezählt. st: bisheriger Vorrat */
function addStock(z, st) {
  const o = st.find(s => (s.exp || "") === (z.exp || "") && L.fold(s.n) === L.fold(z.n) && L.norm(s.u) === L.norm(z.u) && s.place === z.place && (s.g || 0) === (z.g || 0));
  if (o) { o.q = L.r2(o.q + z.q); o.c = (o.c || 0) + (z.c || 0) || null; o.day = z.day; put("stock", o, o.id); } else { const id = uid(); put("stock", z, id); st.push(Object.assign({ id }, z)); }
}
/** to0: Ausgabe, zu der der Bon schon gehört; dann geht es nur noch um den Vorrat */
function bonSheet(r, to0) {
  const X = r.items, rab = r.txt && !to0 ? BELEG.parse(r.txt, today()).rab : 0, cat0 = BELEG.what(X, r.store, all("money")) || "Lebensmittel", day = r.date && r.date <= today() ? r.date : today(), label = "Einkauf" + (r.store ? " " + r.store : ""), sum = r.total || null, M = BELEG.match(all("money"), sum, day, r.store), dup = M[0] && M[0].sure;
  const row = (x, i) => `<div class="bon${x.take ? "" : " off"}" data-i="${i}"><input type="checkbox" data-f="take"${x.take ? " checked" : ""} aria-label="${esc(x.n || "Zeile")} übernehmen"><input type="text" data-f="n" value="${esc(x.n)}" maxlength="80" aria-label="Produkt" autocomplete="off"><div class="b2"><input type="text" inputmode="decimal" data-f="q" value="${nq(x.q)}" aria-label="Menge"><select data-f="u" aria-label="Einheit">${unitOpts(x.u)}</select><select data-f="place" aria-label="Ort">${opts(L.PLACES.map(p => [p, p]), x.place)}</select></div>${x.src ? `<small class="${x.chk ? "late" : "mute"}">${x.chk ? "Bitte prüfen. " : ""}Auf dem Bon: ${esc(x.src)}</small>` : ""}</div>`;
  sheet(`<h2>Stimmt das so?</h2><p class="mute">${esc([r.store, L.wdm(day), X.length + (X.length === 1 ? " Zeile" : " Zeilen")].filter(Boolean).join(" · "))}. Berichtige, was falsch ist, und entferne den Haken bei allem, was kein Essen ist.</p><form id="bf"><div id="bl">${X.map(row).join("")}</div><div class="row"><button type="button" class="btn" id="bn">Zeile dazu</button></div>
    ${to0 ? "" : `<h3>Ausgabe</h3><label class="c"><input type="checkbox" id="be"${sum && !dup ? " checked" : ""}> <span>Als neue Ausgabe eintragen</span></label>${M.length ? `<label class="f">Oder zu einer Ausgabe, die schon eingetragen ist<select id="bz">${twinOpts(M, dup ? M[0].m.id : "").replace("Neue Ausgabe eintragen", "Nein")}</select><small>Die Posten kommen dann zu diesem Eintrag, der Betrag zählt nicht doppelt.</small></label>` : ""}<label class="f">Summe in Euro<input type="text" inputmode="decimal" id="bt" value="${sum ? amount(sum) : ""}"></label><div class="f"><span>Wofür</span>${pick("cat", catList(cat0), cat0)}</div><label class="f">Für wen<select id="bw">${whoOpts(defWho())}</select></label>`}
    <div class="row"><button type="button" class="btn" data-x>Verwerfen</button><button class="btn main">Übernehmen</button></div></form>`, () => {
    sheetGuard = true; const orig = X.map(x => Object.assign({}, x));
    $("bl").oninput = e => { const b = e.target.closest("[data-i]"), x = b && X[b.dataset.i], k = e.target.dataset.f; if (!x) return; if (k === "take") { x.take = e.target.checked; b.classList.toggle("off", !x.take); } else x[k] = e.target.value;
      if (k === "n" && !x.placed) { const f = L.food(x.n); if (f) { x.place = f.place; b.querySelector("[data-f=place]").value = f.place; } } if (k === "place") x.placed = true; };
    $("bn").onclick = () => { X.push({ n: "", q: 1, u: "Stück", place: "Vorrat", take: true }); $("bl").insertAdjacentHTML("beforeend", row(X[X.length - 1], X.length - 1)); $("bl").lastElementChild.querySelector("[data-f=n]").focus(); };
    if ($("bz")) { $("bz").onchange = () => { if ($("bz").value) $("be").checked = false; }; $("be").onchange = () => { if ($("be").checked) $("bz").value = ""; }; }
    $("bf").onsubmit = e => {
      e.preventDefault(); const for1 = to0 ? null : $("bw").value || null, cat = to0 ? "" : $("bf").elements.cat.value || "Lebensmittel", T = X.filter(x => x.take && String(x.n).trim()); const bad = T.find(x => !(L.num(x.q) > 0)); if (bad) return toast("Bei " + bad.n + " fehlt die Menge", 4000);
      let c = null; if (!to0 && $("be").checked) { c = readAmount($("bt").value); if (c == null) return; }
      const to = $("bz") && $("bz").value ? get($("bz").value) : null; if (to) put("money", Object.assign(to, { rab: BELEG.moreRab(to, posList(X.filter(x => String(x.n).trim()).map(x => ({ n: String(x.n), c: x.c == null ? null : x.c }))), rab), pos: BELEG.join(to.pos, posList(X.filter(x => String(x.n).trim()).map(x => ({ n: String(x.n), c: x.c == null ? null : x.c })))) }, { bl: "ja", sp: SRC(r.way || "bon") }));
      closeSheet(); const st = all("stock"), al = all("alias");
      T.forEach(x => { const same = L.fold(x.n) === L.fold((orig[X.indexOf(x)] || {}).n), u0 = (orig[X.indexOf(x)] || {}).u === x.u, z = L.stockItem({ n: x.n, q: L.num(x.q), u: x.u, g: same && u0 ? x.g : null, k: same ? x.k : null, place: x.place, d: same ? x.d : null, c: x.c, day });
        addStock(z, st); });
      // aus Korrekturen lernen
      X.forEach((x, i) => { const o = orig[i]; if (!o || !x.raw || (x.n === o.n && x.place === o.place && x.take === o.take)) return; const a = al.find(y => y.raw === x.raw), f = L.stockItem({ n: x.n, q: 1, u: x.u }); put("alias", { raw: x.raw, n: String(x.n).trim() || o.n, place: x.place, d: f.d, k: x.n === o.n ? x.k : f.k, g: x.n === o.n ? x.g : f.g, u: L.isWeight(x.u) ? "" : x.u, skip: !x.take }, a ? a.id : uid()); });
      // Gekauftes auf der Einkaufsliste abhaken
      let n = 0; all("shop").filter(s => !s.done).forEach(s => { if (L.findStock(T.map(x => ({ n: x.n, q: 1 })), s.n)) { n++; put("shop", Object.assign(s, { done: true, doneAt: Date.now() })); } });
      if (c) put("money", { d: day, c, t: label, cat, cs: 1, bl: "ja", in: false, who: for1, src: SRC(r.way || "bon"), rab: rab || null, pos: posList(X.filter(x => String(x.n).trim()).map(x => ({ n: String(x.n), c: x.c == null ? null : x.c }))) }, uid());
      V.tab = "essen"; V.food = "stock"; render(); toast([T.length + " Sachen in der Speisekammer", n ? n + " auf der Einkaufsliste abgehakt" : "", c ? L.euro(c) + " als Ausgabe eingetragen" : to ? "Posten bei „" + (to.t || to.cat) + "“ ergänzt" : ""].filter(Boolean).join(", "), 5000);
    };
  });
}
