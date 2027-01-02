"use strict";
/* Zwei Personen benutzen die App, egal auf wie vielen Geräten. Hier wird festgelegt, wer das ist, und doppelt Angelegtes zusammengeführt. Kinder haben kein eigenes Konto. */
const adults = () => persons().filter(p => !p.kid), users = () => (cfg().users || []).map(person).filter(p => p && !p.kid);
/** Festgelegt ist es, wenn niemand außer den höchstens zwei Bestätigten da ist */
const settled = () => { const U = cfg().users || []; return U.length > 0 && adults().length > 0 && adults().every(p => U.includes(p.id)); };
const MKEY = "familie-zusammengelegt";
const swapIds = (txt, map) => Object.keys(map).reduce((a, o) => a.split('"' + o + '"').join('"' + map[o] + '"'), txt);
/** Steht dieselbe Person nach dem Tausch zweimal in einer Liste, zählt sie einmal */
function onceEach(x, ids) { if (Array.isArray(x)) { const y = x.map(z => onceEach(z, ids)); return y.length && y.every(z => typeof z === "string" && ids.has(z)) ? [...new Set(y)] : y; } if (x && typeof x === "object") Object.keys(x).forEach(k => { x[k] = onceEach(x[k], ids); }); return x; }
/** Alle Einträge, in denen eine der alten Kennungen steht, auf die neue umschreiben */
function rewrite(map) {
  const ids = new Set(persons().map(p => p.id)), old = Object.keys(map), out = [];
  Object.keys(S.items).forEach(k => { const it = S.items[k]; if (it.type === "person") return; const a = JSON.stringify(it.data); if (!old.some(o => a.includes('"' + o + '"'))) return;
    // Freigaben für Zyklus, Schlaf und Schritte schreibt das jeweilige Handy unter der neuen Kennung neu
    if (it.type === "share") out.push({ id: k, del: true }); else out.push({ id: k, type: it.type, data: onceEach(JSON.parse(swapIds(a, map)), ids) }); });
  return out;
}
const entriesOf = id => Object.values(S.items).filter(i => i.type !== "person" && i.type !== "share" && i.data && !(i.type === "cfg" && !i.data.car && !i.data.ev && !i.data.rm && !i.data.pl && !i.data.jb && !i.data.pt) && JSON.stringify(i.data).includes('"' + id + '"')).length;

/** groups: [{ n: Name, ids: [Kennungen] }, …] höchstens zwei; kids: Kennungen von Kindern */
function setPeople(groups, kids) {
  const map = {}, list = [], U = [], undo = { at: Date.now(), old: {}, now: {}, me: S.me };
  groups.forEach((g, i) => {
    if (!g.ids.length) { if (!g.n) return; const id = uid(); U.push(id); list.push({ id, type: "person", data: { name: g.n, color: COLORS.find(c => !persons().some(p => p.color === c)) || COLORS[i], pos: i } }); return; }
    const by = g.ids.map(id => [id, entriesOf(id)]).sort((a, b) => b[1] - a[1]), main = by[0][0], rest = by.slice(1).map(x => x[0]), P = person(main), d = Object.assign({}, P, { name: g.n || P.name, pos: i, kid: false }); delete d.id;
    rest.forEach(id => { map[id] = main; const q = person(id); if (!d.mail && q.mail) { d.mail = q.mail; d.mailOn = q.mailOn; } d.was = [...new Set((d.was || []).concat(id, q.was || []))]; list.push({ id, del: true }); }); U.push(main); list.push({ id: main, type: "person", data: d });
  });
  kids.forEach((id, i) => { const d = Object.assign({}, person(id), { kid: true, pos: 2 + i }); delete d.id; list.push({ id, type: "person", data: d }); });
  const more = Object.keys(map).length ? rewrite(map) : [], C = (more.find(x => x.id === "cfg") || { data: Object.assign({}, cfg()) }).data; delete C.id; C.users = U;
  const all1 = list.concat(more.filter(x => x.id !== "cfg"), { id: "cfg", type: "cfg", data: C });
  if (Object.keys(map).length) { all1.forEach(o => { if (S.items[o.id] && S.items[o.id].type !== "share") { undo.old[o.id] = S.items[o.id]; undo.now[o.id] = o.del ? null : JSON.stringify(o.data); } }); try { if (!DEMO) localStorage.setItem(MKEY, JSON.stringify(undo)); } catch (e) { localStorage.removeItem(MKEY); } }
  const was = S.me; S.me = map[S.me] || S.me; putMany(all1); if (was !== S.me && window.HEALTH) HEALTH.moved(was);
  return more.filter(x => !x.del && x.id !== "cfg").length;
}
/** Nur zurückholen, was seitdem niemand geändert hat */
function undoPeople() {
  let u; try { u = JSON.parse(localStorage.getItem(MKEY)); } catch (e) { return; } if (!u) return; let n = 0; const L1 = [];
  Object.keys(u.old).forEach(k => { const c = S.items[k], same = u.now[k] == null ? !c : c && JSON.stringify(c.data) === u.now[k]; if (same) L1.push({ id: k, type: u.old[k].type, data: u.old[k].data }); else n++; });
  const was = S.me; S.me = u.old[u.me] || S.items[u.me] ? u.me : S.me; localStorage.removeItem(MKEY); putMany(L1); if (was !== S.me && window.HEALTH) HEALTH.moved(was); toast(n ? "Zurückgeholt. " + n + (n === 1 ? " Eintrag wurde" : " Einträge wurden") + " seitdem geändert und bleiben, wie sie sind." : "Alles ist wie vorher", 6000);
}
/** Nach dem Abgleich: Hat ein anderes Gerät Personen zusammengelegt, zieht dieses nach, auch mit Einträgen, die offline unter dem alten Namen entstanden */
function followPeople() {
  if (DEMO) return; const map = {}; persons().forEach(p => (p.was || []).forEach(o => { if (!S.items[o]) map[o] = p.id; }));
  if (Object.keys(map).length) { const m = map[S.me]; if (m) { const was = S.me; S.me = m; if (window.HEALTH) HEALTH.moved(was); } const X = rewrite(map); if (X.length) putMany(X); else if (m) save(); }
  if (S.conn && S.me && !person(S.me) && persons().length) { S.me = null; save(); }
}
/** Dieses Gerät gehört ab jetzt der anderen Person */
function useAs(id) { const was = S.me; if (id === was) return; if (window.OWN) OWN.quit(); S.me = id; save(); if (window.HEALTH) HEALTH.moved(was); render(); toast("Dieses Gerät benutzt jetzt " + pname(id)); }

function whoSheet() {
  const A = adults(), me = person(S.me), pre = s => L.fold(s).slice(0, 2); // gleicher Wortanfang ist nur ein Vorschlag, entschieden wird im Fenster
  const U = users(), one = U[0] || me || A[0], G = A.map(p => p.id === one.id || !U.some(u => u.id === p.id) && pre(p.name) === pre(one.name) ? "1" : "2"), cnt = A.map(p => entriesOf(p.id)), two = A.find((p, i) => G[i] === "2");
  sheet(`<h2>Wer benutzt die App?</h2><p>Zwei Personen, egal auf wie vielen Geräten. Was unter verschiedenen Namen eingetragen wurde, legst du hier zusammen.</p><form id="uf2"><div class="two"><label class="f">Erste Person<input type="text" id="u1" required maxlength="30" autocomplete="off" value="${esc(one.name)}"></label><label class="f">Zweite Person<input type="text" id="u2" maxlength="30" autocomplete="off" placeholder="Name" value="${esc(two ? two.name : "")}"></label></div>
    <h3>Wem gehören die Einträge?</h3>${A.map((p, i) => `<label class="f">${esc(p.name)}, ${cnt[i] === 1 ? "1 Eintrag" : cnt[i] + " Einträge"}${p.id === S.me ? " (dieses Gerät)" : ""}<select data-g="${i}"><option value="1"></option><option value="2"></option><option value="k">Kind, ohne eigenes Konto</option></select></label>`).join("")}<p id="ut" role="status"></p><div class="row"><button type="button" class="btn" data-x>Später</button><button class="btn main">So festlegen</button></div></form>`, s => {
    const sel = [...s.querySelectorAll("[data-g]")]; let own2 = false; sel.forEach((x, i) => { x.value = G[i]; });
    const up = () => {
      const n1 = $("u1").value.trim() || "Erste Person", n2 = $("u2").value.trim() || "Zweite Person"; sel.forEach(x => { x.options[0].text = "gehören zu " + n1; x.options[1].text = "gehören zu " + n2; });
      const t = [["1", n1], ["2", n2]].map(g => [A.filter((p, i) => sel[i].value === g[0]), g[1]]).filter(g => g[0].length > 1).map(g => g[0].map(p => "„" + p.name + "“").join(" und ") + " werden zu einer Person: " + g[1] + ".");
      $("ut").textContent = t.length ? t.join(" ") + " Alle Einträge bleiben erhalten. Auf diesem Gerät kannst du es wieder rückgängig machen." : "Es wird nichts zusammengelegt.";
    };
    sel.forEach(x => { x.onchange = () => { if (!own2) { const p = A.find((q, i) => sel[i].value === "2"); $("u2").value = p ? p.name : ""; } up(); }; }); $("u1").oninput = up; $("u2").oninput = () => { own2 = true; up(); }; up();
    $("uf2").onsubmit = e => {
      e.preventDefault(); const of = v => A.filter((p, i) => sel[i].value === v).map(p => p.id), n1 = $("u1").value.trim(), n2 = $("u2").value.trim(), g1 = of("1"), g2 = of("2"), k = of("k");
      if (!g1.length) return toast("Der ersten Person ist noch nichts zugeordnet", 4000); if (g2.length && !n2) return toast("Wie heißt die zweite Person?", 4000); if (n2 && L.norm(n1) === L.norm(n2)) return toast("Beide Namen sind gleich. Gehören die Einträge derselben Person, wähle sie unten aus.", 5000); if (k.includes(S.me)) return toast("Dieses Gerät braucht eine der beiden Personen", 4000);
      const merged = g1.length > 1 || g2.length > 1; closeSheet(); const n = setPeople([{ n: n1, ids: g1 }, { n: n2, ids: g2 }], k.concat(persons().filter(p => p.kid).map(p => p.id))); toast(merged ? "Zusammengelegt, " + (n === 1 ? "1 Eintrag" : n + " Einträge") + " zugeordnet" : "Gespeichert", 5000);
    };
  });
}
/** Karte auf „Heute“, bis die beiden Personen feststehen */
const whoCard = () => DEMO || !persons().length || settled() || V.whoOff ? "" : `<section class="hint top1"><h3>Wer benutzt die App?</h3><p>${adults().length > 1 ? "Eingetragen sind " + esc(adults().map(p => p.name).join(", ")) + ". Ist davon jemand dieselbe Person, kannst du die Einträge zusammenlegen." : "Leg einmal fest, wer ihr beide seid."}</p><div class="row"><button class="btn small" data-wx>Später</button><button class="btn small main" data-wu>Festlegen</button></div></section>`;
function bindWho(v) { v.querySelectorAll("[data-wu]").forEach(b => { b.onclick = whoSheet; }); v.querySelectorAll("[data-wx]").forEach(b => { b.onclick = () => { V.whoOff = true; render(); }; }); }
/** Block „Personen“ unter Familie und Kalender */
function peopleHtml() {
  const U = adults(), K = persons().filter(p => p.kid), li = p => `<li>${bubble(p.id)}<button class="body" data-per="${esc(p.id)}">${esc(p.name)}</button></li>`; let undo = false; try { undo = !DEMO && !!localStorage.getItem(MKEY); } catch (e) { /* kein Speicher */ }
  return `<h2>Personen</h2><ul class="list">${U.map(li).join("")}</ul><p id="mq1">Wer benutzt dieses Gerät?</p><div class="chips" id="mc">${U.map(p => `<button type="button" class="chip" data-use="${esc(p.id)}" aria-pressed="${p.id === S.me}">${esc(p.name)}</button>`).join("")}</div><p class="mute">Neue Arbeitszeiten, Ausgaben und Belege werden dieser Person zugeordnet.</p><div class="row"><button class="btn" id="mw">${U.length < 2 ? "Zweite Person festlegen" : "Einträge zusammenlegen"}</button>${undo ? '<button class="btn" id="mz">Zusammenlegen rückgängig</button>' : ""}</div>
    ${K.length ? `<h3>Kinder</h3><ul class="list">${K.map(li).join("")}</ul>` : ""}<div class="row"><button class="btn" id="np">Kind dazu</button></div>`;
}
function bindPeople(v) {
  $("mw").onclick = whoSheet; if ($("mz")) $("mz").onclick = () => { if (confirm("Die Personen wieder trennen? Seitdem geänderte Einträge bleiben, wie sie sind.")) undoPeople(); };
  v.querySelectorAll("[data-use]").forEach(b => { b.onclick = () => useAs(b.dataset.use); }); $("np").onclick = () => personSheet(null); v.querySelectorAll("[data-per]").forEach(b => { b.onclick = () => personSheet(get(b.dataset.per)); });
}

// ------------------------------------------------------------------ Anmelden auf einem neuen Gerät
/** Was hier schon eingetragen war, unter der gewählten Person zu den gemeinsamen Daten nehmen */
function adopt(me) {
  const p = S.pend; S.me = me; delete S.pend; if (!p) { save(); return; }
  const known = persons(), A = adults(), map = {}; if (p.me && p.me !== me) map[p.me] = me;
  // auch eine hier angelegte zweite Person gehört zu einer der beiden vorhandenen
  Object.keys(p.items).forEach(k => { const x = p.items[k]; if (k === p.me || x.type !== "person" || x.data.kid || S.items[k]) return; const q = A.find(y => L.norm(y.name) === L.norm(x.data.name)) || A.find(y => y.id !== me); if (q) map[k] = q.id; else put("person", x.data, k); });
  const M = JSON.parse(swapIds(JSON.stringify(p.items), map));
  Object.keys(M).forEach(k => { if (k === "cfg" || S.items[k] || M[k].type === "share") return; if (M[k].type === "person") { if (!M[k].data.kid || known.some(q => L.norm(q.name) === L.norm(M[k].data.name))) return; } put(M[k].type, M[k].data, k); }); save();
}
function askMe() {
  const P = adults(), own = S.pend && S.pend.items[S.pend.me], go1 = id => { adopt(id); go("heute"); sync(); };
  head("Wer bist du?"); $("view").innerHTML = `<p>Damit Arbeitszeiten, Ausgaben und Hinweise der richtigen Person zugeordnet werden. Wie das Gerät heißt, spielt keine Rolle.</p>${P.map(p => `<button class="btn wide" data-me="${esc(p.id)}">${esc(p.name)}</button>`).join("")}${P.length < 2 ? `<h2>${P.length ? "Oder die zweite Person" : "Dein Name"}</h2><form class="add" id="mf"><input type="text" id="mn" required maxlength="30" autocomplete="off" placeholder="Name" aria-label="Dein Name" value="${own && P.length === 0 ? esc(own.data.name) : ""}"><button class="btn main">Weiter</button></form>` : '<p class="mute">Steht dein Name nicht dabei, wähle, wer du bist. Umbenennen kannst du unter „Mehr“, „Familie und Kalender“.</p>'}`;
  $("view").querySelectorAll("[data-me]").forEach(b => { b.onclick = () => go1(b.dataset.me); });
  if ($("mf")) $("mf").onsubmit = e => { e.preventDefault(); const n = $("mn").value.trim(), same = P.find(p => L.norm(p.name) === L.norm(n)); if (same) return go1(same.id); const id = uid(); S.me = id; const U = cfg().users || []; put("person", { name: n, color: COLORS[persons().length % COLORS.length], pos: P.length }, id); if (U.length < 2 && (U.length || !P.length)) put("cfg", Object.assign(cfg(), { users: U.concat(id) }), "cfg"); go1(id); };
}
