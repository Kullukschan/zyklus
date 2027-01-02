"use strict";
/* Essensplan: Woche, Mahlzeiten, Einlesen einer Datei für alles, Einkaufen. Gerechnet wird in logic.js (planImport, need, changeMeals).
   Das Dateiformat steht in planGuide(); FORMAT-ESSENSPLAN.md ist derselbe Text, der Test vergleicht beide. */

// ------------------------------------------------------------------ Format für Claude
/** Kurze Beschreibung mit Beispiel. Geht in „Auftrag kopieren“ und lässt sich einzeln in andere Chats kopieren. */
const planGuide = () => `# Essensplan für die Familien-App (Format 2)

Gib den fertigen Plan als eine einzige JSON-Datei aus (Endung .json). Geht das nicht, als einen JSON-Block. Die App übernimmt alles genau so, wie es dasteht. Ändere am Inhalt nichts, kürze nichts und lass keine Mahlzeit weg.

\`\`\`json
{
  "format": "familie-essensplan",
  "version": 2,
  "id": "2027-KW02",
  "titel": "Woche vom 11. Januar",
  "personen": 2,
  "mahlzeiten": [
    { "datum": "2027-01-11", "mahlzeit": "Frühstück", "variante": "Porridge", "rezept": "Porridge", "portionen": 2,
      "alternativen": [ { "name": "Stullen", "titel": "Stullen mit Käse", "kcal": 480, "portionen": 2,
        "zutaten": [ { "name": "Brot", "menge": 4, "einheit": "Scheiben", "hinweis": "glutenfrei", "abteilung": "Backen" }, { "name": "Käse", "menge": 80, "einheit": "g", "abteilung": "Kühlregal" } ] } ] },
    { "datum": "2027-01-11", "mahlzeit": "Mittag", "rezept": "Linsensuppe", "portionen": 2 },
    { "datum": "2027-01-11", "mahlzeit": "Obst", "titel": "Orange", "kcal": 85, "portionen": 2, "zutaten": [ { "name": "Orangen", "menge": 2, "einheit": "Stück", "abteilung": "Obst & Gemüse" } ] },
    { "datum": "2027-01-11", "mahlzeit": "Süßes", "titel": "Ein Stück Schokolade", "kcal": 55 },
    { "datum": "2027-01-12", "mahlzeit": "Mittag", "rezept": "Linsensuppe", "portionen": 2 }
  ],
  "rezepte": [
    { "titel": "Porridge", "portionen": 2, "minuten": 10, "kcal": 450, "tags": ["Frühstück"],
      "zutaten": [ { "name": "Haferflocken", "menge": 100, "einheit": "g", "abteilung": "Trockenes & Konserven" }, { "name": "Milch", "menge": 400, "einheit": "ml", "abteilung": "Kühlregal" }, { "name": "Zimt", "menge": 1, "einheit": "TL", "abteilung": "Öl, Essig & Gewürze" } ],
      "schritte": [ { "abschnitt": "Kochen", "text": "Haferflocken mit Milch aufkochen und 4 Minuten quellen lassen." } ] },
    { "titel": "Linsensuppe", "portionen": 4, "minuten": 40, "kcal": 390, "tags": ["Suppe"],
      "zutaten": [ { "name": "Rote Linsen", "menge": 300, "einheit": "g", "abteilung": "Trockenes & Konserven" }, { "name": "Möhren", "menge": 3, "einheit": "Stück", "abteilung": "Obst & Gemüse" } ],
      "schritte": [ { "text": "Alles 25 Minuten kochen." } ] }
  ],
  "kochen": [ { "datum": "2027-01-10", "rezept": "Linsensuppe", "portionen": 4, "hinweis": "abends, reicht für Mo und Di" } ],
  "einkauf": [
    { "name": "Rote Linsen", "menge": 300, "einheit": "g", "abteilung": "Trockenes & Konserven" },
    { "name": "Möhren", "menge": 3, "einheit": "Stück", "abteilung": "Obst & Gemüse" },
    { "name": "Haferflocken", "menge": 1, "einheit": "Packung", "abteilung": "Trockenes & Konserven" },
    { "name": "Milch", "menge": 1, "einheit": "l", "abteilung": "Kühlregal" },
    { "name": "Orangen", "menge": 2, "einheit": "Stück", "abteilung": "Obst & Gemüse" }
  ],
  "vorrat": [ { "name": "Zimt" } ]
}
\`\`\`

Regeln:
- **Pflicht** sind nur "datum" (JJJJ-MM-TT), "mahlzeit" und "titel" oder "rezept". Was es nicht gibt, lässt du weg. Jeder Teil darf auch allein stehen, zum Beispiel nur "rezepte".
- **id:** eine feste Kennung für diesen Plan. Bei einer geänderten Fassung bleibt sie gleich, dann ersetzt die neue Fassung die alte. Ein neuer Plan bekommt eine neue.
- **mahlzeit:** üblich sind Frühstück, Mittag, Obst, Süßes, Snack und Abend. Jeder andere Name geht auch und bleibt unverändert. Mehrere Einträge im selben Feld sind erlaubt: Obst und Bananenbrot getrennt, jeweils mit eigenen kcal. Die Reihenfolge der Datei bleibt erhalten.
- **kcal** gilt pro Person. "portionen" bei einer Mahlzeit sind die Portionen, die dabei gegessen werden, zusammen für alle.
- **rezept** ist der genaue Titel aus "rezepte". Dann lässt du "zutaten" weg, die App rechnet sie aus den Portionen aus. "zutaten" neben "rezept" sind nur Zusätzliches, etwa Brot zur Suppe. Ohne Rezept stehen Zutaten (Mengen für alle zusammen) und "zubereitung" direkt bei der Mahlzeit.
- **kochen** nur, wenn einmal für mehrere Mahlzeiten gekocht oder gebacken wird: Tag, Rezept und Portionen im Topf. Die Zutaten zählen dann nur einmal. Die Mahlzeiten daraus nennen dasselbe "rezept".
- **alternativen:** andere Fassungen derselben Mahlzeit mit "name" und eigenen Angaben. Die Mahlzeit selbst ist die gewählte Fassung, "variante" ist ihr Name. Gleiche Varianten heißen an allen Tagen gleich.
- **einkauf** ist der gesamte Bedarf der gewählten Fassungen. Zieh nichts ab, was zu Hause ist, das rechnet die App mit der Speisekammer aus. Fehlt "einkauf", nimmt die App die Zutaten der Mahlzeiten.
- **vorrat:** was du als vorhanden annimmst, zum Beispiel Salz, Öl oder Zimt. Die App fragt danach. Es steht nicht zusätzlich in "einkauf".
- **name** ist nur die Ware. Worauf zu achten ist, kommt in "hinweis": "glutenfrei", "kein Roggen, kein Dinkel". "menge" ist eine Zahl, die Einheit steht in "einheit".
- **abteilung:** ${(typeof L === "undefined" ? require("./logic.js") : L).DEPTS.join(", ")}.
`;
const planAsk = () => "Halte dich am Ende an dieses Format, damit ich den Plan in unsere Familien-App einlesen kann:\n\n" + planGuide();
if (typeof module === "object" && module.exports) module.exports = { planGuide };

// ------------------------------------------------------------------ Speichern mit Rückgängig
const foodCtx = () => ({ today: today(), now: Date.now(), meals: all("meal"), recipes: all("recipe"), shop: all("shop"), stock: all("stock"), persons: persons().length || 2, dish: REZUI.dish });
/** Was eingelesen wurde, auf diesem Gerät: das Neueste zuerst, je [{ id, a: vorher, b: nachher }] */
const PLANLOG = { KEY: "familie-eingelesen", mem: null,
  get() { if (DEMO) return this.mem || []; try { const a = JSON.parse(localStorage.getItem(this.KEY)); return Array.isArray(a) ? a : []; } catch (e) { return []; } },
  set(a) { if (DEMO) { this.mem = a; return true; } for (let n = Math.min(a.length, 8); n >= 0; n--) try { localStorage.setItem(this.KEY, JSON.stringify(a.slice(0, n))); return n > 0 || !a.length; } catch (e) { /* voll: ältere weglassen */ } return false; } };
/** Mehrere Änderungen auf einmal speichern. title: dann lässt es sich als Ganzes zurücknehmen */
function saveOps(ops, title) {
  ops = [...new Map(ops.map(o => [o.id, o])).values()]; if (!ops.length) return true; let ok = true; const cp = x => x ? JSON.parse(JSON.stringify({ type: x.type, data: x.data })) : null;
  if (title) ok = PLANLOG.set([{ at: Date.now(), t: title, list: ops.map(o => ({ id: o.id, a: cp(S.items[o.id]), b: o.del ? null : cp(o) })) }].concat(PLANLOG.get()));
  putMany(ops); if (!ok) toast("Gespeichert. Für „Rückgängig“ war auf diesem Gerät kein Platz.", 5000); return ok;
}
function undoPlan() {
  const A = PLANLOG.get(), e = A[0]; if (!e) return; const J = x => x ? JSON.stringify([x.type, x.data]) : "", isShop = x => (x.b || x.a).type === "shop", later = e.list.filter(x => !isShop(x) && J(S.items[x.id]) !== J(x.b)).length;
  if (!confirm("„" + e.t + "“ vom " + L.dm(L.keyOf(new Date(e.at))) + " zurücknehmen? Mahlzeiten, Rezepte und Einkaufsliste sind dann wieder wie vorher." + (later ? " Auch spätere Änderungen an " + (later === 1 ? "einem dieser Einträge" : later + " dieser Einträge") + " gehen dabei verloren. Abgehaktes bleibt." : ""))) return;
  const mine = new Set(e.list.filter(x => !isShop(x)).map(x => x.id)), ops = e.list.filter(x => !isShop(x)).map(x => x.a ? { id: x.id, type: x.a.type, data: x.a.data } : { id: x.id, del: true });
  // Liste: Unverändertes wie vorher, Abgehaktes bleibt, sonst nur die Anteile aus dem Plan herausnehmen
  const own = id => mine.has(id) || /^p:/.test(id); e.list.filter(isShop).forEach(x => {
    const c = S.items[x.id]; if (J(c) === J(x.b)) return ops.push(x.a ? { id: x.id, type: "shop", data: x.a.data } : { id: x.id, del: true }); if (!c) { if (x.a && x.b) return; if (x.a) ops.push({ id: x.id, type: "shop", data: x.a.data }); return; } if (c.data.done) return;
    const r = L.release([Object.assign({ id: x.id }, c.data)], own).shop[0], add = x.a && x.a.data.fr ? x.a.data.fr.filter(f => own(f[0])) : []; if (r.zero && !add.length) return ops.push({ id: x.id, del: true }); const d = Object.assign({}, r); ["id", "chg", "zero"].forEach(k => delete d[k]); if (add.length) { d.q = d.q == null ? null : L.r2((r.zero ? 0 : d.q) + add.reduce((s, f) => s + (f[2] || 0), 0)); d.fr = (d.fr || []).concat(add); } ops.push({ id: x.id, type: "shop", data: d });
  });
  // Neuere offene Zeilen, die nach dem Einlesen für dieselben Mahlzeiten dazukamen
  const known = new Set(e.list.map(x => x.id)), fresh = e.list.filter(x => !isShop(x) && !x.a).map(x => x.id); L.release(all("shop").filter(x => !known.has(x.id)), id => fresh.includes(id)).shop.filter(x => x.chg).forEach(x => { const d = Object.assign({}, x); ["id", "chg", "zero"].forEach(k => delete d[k]); ops.push(x.zero ? { id: x.id, del: true } : { id: x.id, type: "shop", data: d }); });
  PLANLOG.set(A.slice(1)); closeSheet(); saveOps(ops); toast("Zurückgenommen");
}
/** Mahlzeiten ändern oder löschen; die offene Einkaufsliste passt sich an */
function setMeals(ch, msg) {
  const r = L.changeMeals(foodCtx(), ch, uid); saveOps(r.ops); const T = [msg || "Gespeichert"]; if (r.gone.length) T.push("„" + r.gone[0].title + "“ ist auch weg, daraus isst niemand mehr"); if (r.add || r.off) T.push("Einkaufsliste angepasst"); toast(T.join(". "), T.length > 1 ? 4500 : 2600);
}

// ------------------------------------------------------------------ Woche
/** Mahlzeiten mehrerer Tage in der Reihenfolge des Plans */
const mealDays = ms => [...new Set(ms.map(m => m.date))].sort().flatMap(d => L.orderDay(ms.filter(m => m.date === d)));
const kcalT = n => "ca. " + n.toLocaleString("de-DE") + " kcal";
const potMeals = c => mealDays(all("meal").filter(m => m.from === c.id));
function mealRow(m) {
  const rez = m.rid && S.items[m.rid] ? `<button class="btn small" data-rez="${esc(m.id)}" aria-label="Rezept ${esc(m.rt || m.title)} öffnen">Rezept</button>` : "";
  if (m.cook) { const F = potMeals(m), on = L.potUsed(m, all("meal")); return `<div class="mrow cook${on ? "" : " off"}"><button class="meal" data-meal="${esc(m.id)}"><span>Kochen</span><b>${esc(m.rt || m.title)}<small>${esc([on ? F.length ? "für " + [...new Set(F.map(x => L.WD[L.wday(x.date)] + " " + L.field(x)))].join(", ") : "" : "gerade nicht gebraucht", m.at, m.note].filter(Boolean).join(" · "))}</small></b></button>${rez}</div>`; }
  const n = (m.vars || []).length, next = n > 1 ? ((m.vi || 0) + 1) % n : 0;
  return `<div class="mrow"><button class="meal" data-meal="${esc(m.id)}"><span>${esc(L.field(m))}</span><b>${esc(m.title)}${m.kcal || m.note ? `<small>${esc([m.kcal ? m.kcal.toLocaleString("de-DE") + " kcal" : "", m.note].filter(Boolean).join(" · "))}</small>` : ""}</b></button>${n > 1 ? `<button class="btn small" data-var="${esc(m.id)}|${next}" aria-label="An diesem Tag umschalten auf ${esc(m.vars[next].n)}">⇄ ${esc(m.vars[next].n)}</button>` : ""}${rez}</div>`;
}
function bindMeals(v) {
  v.querySelectorAll("[data-meal]").forEach(b => { b.onclick = () => mealView(get(b.dataset.meal)); });
  v.querySelectorAll("[data-rez]").forEach(b => { b.onclick = () => REZUI.fromMeal(get(b.dataset.rez)); });
  v.querySelectorAll("[data-var]").forEach(b => { b.onclick = () => { const [id, i] = b.dataset.var.split("|"), m = get(id); if (m) setMeals({ [id]: bareMeal(L.pickVar(m, +i)) }, "Jetzt " + m.vars[+i].n); }; });
}
const bareMeal = m => { const o = Object.assign({}, m); delete o.id; return o; };
/** Gleich benannte Varianten eines Plans: [{ key, field, names, now, ms }] */
function varGroups(ms) {
  const G = {}; ms.filter(m => (m.vars || []).length > 1).forEach(m => { const names = m.vars.map(v => v.n), k = [m.pid || "", L.fold(L.field(m)), names.map(L.fold).sort().join("|")].join("#"); (G[k] = G[k] || { key: k, pid: m.pid, field: L.field(m), names, ms: [] }).ms.push(m); });
  return Object.values(G).map(g => { const C = new Set(g.ms.map(m => L.fold(m.vars[m.vi || 0].n))); g.now = C.size === 1 ? [...C][0] : ""; return g; });
}
/** Alle Tage des Plans auf eine Variante stellen, auch außerhalb der gezeigten Woche. Vergangene Tage bleiben, wie sie waren. */
function setVarAll(g, name) {
  const t = today(), A = varGroups(all("meal")).find(x => x.key === g.key), F = (A || g).ms, N = F.filter(m => m.date >= t), ch = {}; (N.length ? N : F).forEach(m => { const i = m.vars.findIndex(v => L.fold(v.n) === L.fold(name)); if (i >= 0 && i !== (m.vi || 0)) ch[m.id] = bareMeal(L.pickVar(m, i)); });
  const n = Object.keys(ch).length; if (n) setMeals(ch, g.field + ": " + name + " an " + (n === 1 ? "einem Tag" : n + " Tagen"));
}
function vMeals(v) {
  const t = today(); V.mon = V.mon || L.monday(t); const M = all("meal"); let h = "";
  head({ rez: "Rezepte", stock: "Speisekammer", kcal: "Gegessen" }[V.food] || "Essensplan", `<div class="seg">${[["", "Plan", "essen"], ["rez", "Rezepte", "rezepte"], ["stock", "Speisekammer", "vorrat"], ["kcal", "Gegessen", "gegessen"]].map(x => `<button data-food="${x[0]}" aria-pressed="${(V.food || "") === x[0]}">${mini(x[2])}${x[1]}</button>`).join("")}</div>`);
  if (V.food === "rez") return REZUI.view(v); if (V.food === "stock") return vStock(v); if (V.food === "kcal") return vEaten(v);
  for (let i = 0; i < 7; i++) {
    const k = L.addDays(V.mon, i), ms = L.orderDay(M.filter(m => m.date === k)), kc = ms.reduce((a, m) => a + (m.kcal || 0), 0), ev = L.dayEvents(S.events, k).filter(e => !e.ad && new Date(e.e).getHours() >= 17).length;
    h += `<section class="md${k === t ? " now" : ""}"><h3>${esc(L.WDL[L.wday(k)] + ", " + L.dm(k))}<small>${[ev ? (ev === 1 ? "ein Abendtermin" : ev + " Abendtermine") : "", kc ? kcalT(kc) : ""].filter(Boolean).join(" · ")}</small></h3>${ms.map(mealRow).join("")}<button class="addmeal" data-am="${k}">Mahlzeit eintragen</button></section>`;
  }
  const W = M.filter(m => m.date >= V.mon && m.date <= L.addDays(V.mon, 6)), wk = W.filter(m => (m.ing || []).length), G = varGroups(W), last = PLANLOG.get()[0], un = last && Date.now() - last.at < 7 * 864e5;
  v.innerHTML = `<div class="mnav"><button id="pw" aria-label="Vorherige Woche">‹</button><button class="mid" id="tw">${esc(L.dm(V.mon) + " bis " + L.dm(L.addDays(V.mon, 6)))}</button><button id="nw" aria-label="Nächste Woche">›</button></div>
    <div class="row" style="margin:4px 0 0"><button class="btn main" id="pe">Essensplan einlesen</button><button class="btn" id="cl">Mit Claude planen</button>${wk.length ? '<button class="btn" id="ws">Zutaten einkaufen</button>' : ""}</div>${un ? `<p class="mute undo">Eingelesen: ${esc(last.t)} <button class="btn small" id="pu">Rückgängig</button></p>` : ""}
    ${G.map((g, i) => `<div class="vgrp"><b>${esc(g.field)}, alle Tage des Plans</b><div class="chips wrap" role="group" aria-label="${esc(g.field)} an allen Tagen">${g.names.map((n, j) => `<button class="chip" data-va="${i}|${j}" aria-pressed="${g.now === L.fold(n)}">${esc(n)}</button>`).join("")}</div></div>`).join("")}${h}`;
  $("pw").onclick = () => { V.mon = L.addDays(V.mon, -7); render(); }; $("nw").onclick = () => { V.mon = L.addDays(V.mon, 7); render(); }; $("tw").onclick = () => { V.mon = ""; render(); };
  $("cl").onclick = () => claudeMeals(); $("pe").onclick = () => planPaste(); if ($("pu")) $("pu").onclick = undoPlan;
  v.querySelectorAll("[data-va]").forEach(b => { b.onclick = () => { const [i, j] = b.dataset.va.split("|"); setVarAll(G[i], G[i].names[j]); }; });
  if ($("ws")) $("ws").onclick = () => ingSheet(wk.filter(m => m.date >= t).length ? wk.filter(m => m.date >= t) : wk);
  v.querySelectorAll("[data-am]").forEach(b => { b.onclick = () => mealSheet(null, b.dataset.am); }); bindMeals(v);
}

// ------------------------------------------------------------------ Eine Mahlzeit
function mealView(m) {
  if (!m) return; const I = m.ing || [], pot = m.from && S.items[m.from] ? get(m.from) : null, F = m.cook ? potMeals(m) : [], rez = m.rid && S.items[m.rid], g = (m.vars || []).length > 1 ? varGroups(all("meal")).find(x => x.ms.some(o => o.id === m.id)) : null;
  sheet(`<h2>${esc(m.cook ? "Kochen: " + (m.rt || m.title) : m.title)}</h2><p class="mute">${esc([(m.cook ? "" : L.field(m) + " ") + "am " + L.wdm(m.date), m.kcal ? "ca. " + m.kcal + " kcal pro Person" : "", m.por ? "für " + REZ.nice(m.por) + (m.cook ? " Portionen" : "") : ""].filter(Boolean).join(" · "))}</p>${m.note ? `<p>${esc(m.note)}</p>` : ""}
    ${F.length ? `<p>Reicht für ${esc(F.map(x => L.wdm(x.date) + " " + L.field(x)).join(", "))}</p>` : ""}${pot ? `<p>Auf Vorrat gekocht am ${esc(L.wdm(pot.date))} <button class="btn small" id="mp">Kochtag ansehen</button></p>` : ""}
    ${g ? `<div class="chips wrap" role="group" aria-label="Variante an diesem Tag">${m.vars.map((x, i) => `<button class="chip" data-v1="${i}" aria-pressed="${i === (m.vi || 0)}">${esc(x.n)}</button>`).join("")}</div>${g.ms.length > 1 ? `<div class="row"><button class="btn small" id="mva">${esc(m.vars[m.vi || 0].n)} an allen Tagen des Plans</button></div>` : ""}` : ""}
    ${I.length ? `<h3>Zutaten</h3>${REZUI.ingHtml(I)}` : ""}${(m.steps || []).length ? `<h3>Zubereitung</h3>${REZUI.stepsHtml(m, 1)}` : ""}
    <div class="row q4"><button class="btn" id="me">Ändern</button>${pot ? "" : '<button class="btn" id="mk">Gekocht</button>'}${I.length ? '<button class="btn main" id="mi">Zutaten einkaufen</button>' : ""}${rez || I.length || (m.steps || []).length ? `<button class="btn" id="mr">${rez ? "Rezept öffnen" : "Zum Rezept"}</button>` : ""}<button class="btn" data-x>Schließen</button></div>`, s => {
    if ($("mr")) $("mr").onclick = () => REZUI.fromMeal(m); $("me").onclick = () => mealSheet(m); if ($("mk")) $("mk").onclick = () => cookSheet(m); if (I.length) $("mi").onclick = () => ingSheet([m]); if ($("mp")) $("mp").onclick = () => mealView(pot);
    s.querySelectorAll("[data-v1]").forEach(b => { b.onclick = () => { const i = +b.dataset.v1; if (i !== (m.vi || 0)) setMeals({ [m.id]: bareMeal(L.pickVar(m, i)) }, "Jetzt " + m.vars[i].n); mealView(get(m.id)); }; }); if ($("mva")) $("mva").onclick = () => { closeSheet(); setVarAll(g, m.vars[m.vi || 0].n); };
  });
}
const ingLine = z => [L.fmtQ(z.q, z.u), z.n + (z.note ? " (" + z.note + ")" : "")].filter(Boolean).join(" ");
function mealSheet(m, day, pre) {
  const x = m || Object.assign({ date: day, slot: "Abend", title: "", ing: [], steps: [] }, pre && pre.meal && { title: pre.meal.title, ing: pre.meal.ing || [], steps: pre.meal.steps || [], kcal: pre.meal.kcal, por: pre.meal.por || null }, pre && pre.meal && pre.meal.rid && { rid: pre.meal.rid }, pre && L.setField({}, pre.slot)), now = x.cook ? "" : L.field(x), old = {}; all("meal").filter(o => !o.cook).forEach(o => { if ((o.ing || []).length || o.kcal) old[o.title] = o; }); REZUI.asMeals().forEach(o => { old[o.title] = o; });
  const own = [...new Set(all("meal").filter(o => !o.cook).map(L.field))].filter(f => !L.FIELDS.some(y => L.fold(y) === L.fold(f))).sort(), FN = L.FIELDS.concat(own); if (now && !FN.includes(now)) FN.push(now);
  form(m ? x.cook ? "Kochtag ändern" : "Mahlzeit ändern" : "Mahlzeit eintragen", `${pre && pre.why ? `<p class="hint">${esc(pre.why)}</p>` : ""}${x.cook ? `<p><b>${esc(x.rt || x.title)}</b></p>` : `<label class="f">Gericht<input type="text" name="title" list="mt" required maxlength="160" value="${esc(x.title)}" autocomplete="off"><datalist id="mt">${Object.keys(old).map(o => `<option value="${esc(o)}">`).join("")}</datalist></label>`}
    <div class="two"><label class="f">Tag<input type="date" name="date" required value="${x.date}"></label>${x.cook ? "" : `<label class="f">Feld<select name="slot">${opts(FN.map(s => [s, s]).concat([["+", "Eigener Name …"]]), now)}</select></label>`}</div>${x.cook ? "" : '<label class="f hidden" id="own">Name des Feldes<input type="text" name="own" maxlength="40" placeholder="z. B. Spätstück"></label>'}
    <label class="f">Zutaten, eine pro Zeile<textarea name="ing" rows="6" placeholder="500 g Kartoffeln&#10;2 Zwiebeln">${esc((x.ing || []).map(ingLine).join("\n"))}</textarea></label><label class="f">Zubereitung<textarea name="steps">${esc((x.steps || []).join("\n"))}</textarea></label>${x.cook ? "" : `<label class="f">kcal pro Person<input type="number" name="kcal" min="0" value="${x.kcal || ""}"></label>`}<label class="f">Hinweis<input type="text" name="note" maxlength="600" value="${esc(x.note)}"></label>`,
    d => { const prev = {}; (x.ing || []).forEach(z => { prev[L.norm(ingLine(z))] = z; }); if (d.slot === "+" && !d.own.trim()) { toast("Wie soll das Feld heißen?"); return false; }
      let y = Object.assign({}, x, { date: d.date, ing: d.ing.split("\n").filter(s => s.trim()).map(s => prev[L.norm(s)] || L.ing(parseItem(s))).slice(0, 120), steps: d.steps.split("\n").map(s => s.trim()).filter(Boolean), note: d.note.trim() || undefined }); if (m) y.hm = 1;
      if (!x.cook) { const t = d.title.trim(); if (L.fold(t) !== L.fold(x.title)) { const r = all("recipe").find(r => L.fold(r.title) === L.fold(t)); delete y.from; if (r) y.rid = r.id; else delete y.rid; } y.title = t; y.kcal = L.num(d.kcal); y = L.setField(y, d.slot === "+" ? d.own.trim() : d.slot); }
      setTimeout(() => setMeals({ [m ? m.id : uid()]: bareMeal(y) }), 0); }, m ? () => setMeals({ [m.id]: null }, "Gelöscht") : null);
  if (x.cook) return; const f = $("ff"), E = f.elements; E.slot.onchange = () => { const on = E.slot.value === "+"; $("own").classList.toggle("hidden", !on); if (on) E.own.focus(); };
  // bekanntes Gericht: Zutaten übernehmen
  E.title.onchange = () => { const o = old[E.title.value]; if (o && !E.ing.value) { E.ing.value = (o.ing || []).map(ingLine).join("\n"); E.steps.value = (o.steps || []).join("\n"); E.kcal.value = o.kcal || ""; } };
}

// ------------------------------------------------------------------ Einkaufen
/** ms: Mahlzeiten oder ein Rezept ohne Tag ({ id: "r:…", ps: 1, ing }) */
function ingSheet(ms) {
  const mk = () => {
    const c = foodCtx(), P = ms.filter(m => m.ps).map(m => {
      const buy = {}, U = {}; L.addUp(m.ing).forEach(z => { U[z.k] = z.u; }); const add = (k, b) => { if (!(k in U)) return; buy[k] = b == null || buy[k] && buy[k][0] == null ? [null, U[k]] : [(buy[k] ? buy[k][0] : 0) + b, U[k]]; };
      const pl = c.meals.filter(o => o.rid && o.rid === m.rid && !o.ck && o.date >= c.today && (o.ing || []).length); c.shop.filter(x => !x.done || Date.now() - (x.doneAt || 0) < 3 * 864e5).forEach(x => (x.fr || []).forEach(f => { if (f[0] === m.id) add(f[1], f[3]); })); pl.forEach(o => Object.keys(o.buy || {}).forEach(k => { if (U[k] != null && L.norm(o.buy[k][1]) === L.norm(U[k])) add(k, o.buy[k][0]); }));
      return Object.assign({ date: c.today, slot: "Snack" }, m, { buy });
    }); c.meals = P.concat(c.meals); return c;
  };
  const ids = ms.map(m => m.id), rows = L.missing(mk(), ids), line = (z, i) => `<label class="c"><input type="checkbox" name="i${i}"${z.on ? " checked" : ""}> <span>${esc(z.n)}<small>${esc([(z.ca ? "ca. " : "") + L.fmtQ(z.q, z.u), z.note, z.why].filter(x => x && x.trim()).join(" · "))}</small></span></label>`, A = rows.map((z, i) => ({ z, i })), need = A.filter(x => !x.z.ok), done = A.filter(x => x.z.ok);
  form("Was fehlt zu Hause?", `<p class="mute">${need.length ? "Die Speisekammer und was schon für diese Mahlzeiten auf der Liste steht, ist abgezogen. Entferne den Haken bei allem, was ihr trotzdem habt." : "Es ist alles da oder steht schon auf der Liste."}</p>${need.map(x => line(x.z, x.i)).join("")}${done.length ? `<details${need.length ? "" : " open"}><summary>Nicht nötig<small>${done.length}</small></summary>${done.map(x => line(x.z, x.i)).join("")}</details>` : ""}`,
    d => { const a = rows.filter((_, i) => d["i" + i]); setTimeout(() => { saveOps(L.buyRows(mk(), a, ids, uid)); toast(a.length === 1 ? "Eine Sache steht auf der Einkaufsliste" : a.length + " Sachen stehen auf der Einkaufsliste"); }, 0); });
}

// ------------------------------------------------------------------ Mit Claude planen und einlesen
function mealPrompt(wish) {
  const mon = V.mon || L.monday(today()), from = mon < today() ? today() : mon, to = L.addDays(mon, 6), K = [], C = cfg(), M = all("meal").filter(m => !m.cook);
  for (let k = from; k <= to; k = L.addDays(k, 1)) { const e = L.dayEvents(S.events, k).filter(x => !x.ad && new Date(x.e).getHours() >= 16); K.push(`${L.WDL[L.wday(k)]} ${k}: ${e.length ? "abends belegt " + e.map(x => time(x.s) + "–" + time(x.e)).join(", ") : "abends frei"}`); }
  const have = mealDays(M.filter(m => m.date >= from && m.date <= to)).map(m => `${m.date} ${L.field(m)}: ${m.title}`), last = [...new Set(M.filter(m => m.date < from && m.date >= L.addDays(from, -21)).map(m => m.title))].slice(0, 30);
  return `Plane unser Essen von ${from} bis ${to} für ${persons().length || 2} Personen.\n${C.food ? "Das gilt bei uns immer: " + C.food + "\n" : ""}${wish ? "Wunsch für diese Woche: " + wish + "\n" : ""}\nSo sehen die Tage aus:\n${K.join("\n")}\n${have.length ? "\nSchon geplant, bitte so lassen und nicht noch einmal ausgeben:\n" + have.join("\n") + "\n" : ""}${all("stock").length ? "\nDas haben wir noch da, bitte möglichst aufbrauchen und zuerst, was bald abläuft. In \"einkauf\" trotzdem den ganzen Bedarf angeben, die App zieht den Vorrat selbst ab:\n" + L.stockLines(all("stock")).join("\n") + "\n" : ""}${last.length ? "\nIn den letzten Wochen gab es: " + last.join(", ") + "\n" : ""}\n${planAsk()}`;
}
/** Text, der nach einem fertigen Plan aussieht */
const planLike = t => /"(mahlzeiten|einkauf|kochen)"\s*:/.test(t);
/** Mehrere Dateien zu einem Text, den parsePlan zusammenführt */
const planJoin = T => T.length === 1 ? T[0] : T.map(t => /```/.test(t) ? t : "```json\n" + t.trim() + "\n```").join("\n");
function claudeMeals() {
  sheet(`<h2>Essen mit Claude planen</h2><div class="row"><button class="btn" id="ap">Fertigen Plan einlesen</button></div><label class="f">Wünsche für diese Woche<textarea id="wi" rows="2" placeholder="z. B. zweimal vegetarisch, Reste verwerten"></textarea></label><label class="f">Gilt bei euch immer<textarea id="fd" rows="2" placeholder="z. B. Ziel 1.700 kcal pro Tag, keine Pilze, Einkauf bei Lidl">${esc(cfg().food)}</textarea></label>
    <p>Die App kopiert daraus einen Auftrag. Füge ihn bei Claude ein und schick ihn ab. Das geht mit jedem eurer beiden Konten.</p>
    <p class="mute">Der Auftrag enthält eure Essenswünsche, die bisherigen Gerichte, was in der Speisekammer ist und wann ihr abends belegt seid. Titel von Terminen und Gesundheitsdaten sind nicht dabei.</p><div class="row stick"><button class="btn" data-x>Schließen</button><button class="btn main" id="cq">Auftrag kopieren</button></div>`, () => {
    $("ap").onclick = () => planPaste();
    // Landet die Antwort von Claude in einem dieser Felder, geht es gleich beim Einfügen weiter
    ["wi", "fd"].forEach(i => { $(i).addEventListener("input", e => { const t = e.target.value; if (planLike(t)) planPaste(t); }); });
    $("cq").onclick = async () => { const c = cfg(), f = $("fd").value.trim(), w = $("wi").value.trim(); if ((c.food || "") !== f) { c.food = f; put("cfg", c, "cfg"); } if (await copy(mealPrompt(w), "Kopiert. Jetzt bei Claude einfügen.")) { planPaste(); openUrl("https://claude.ai/new"); } };
  });
}
const nOf = (n, a, b) => n === 1 ? a : n + " " + b, planSum = p => [p.meals.length && nOf(p.meals.length, "eine Mahlzeit", "Mahlzeiten"), p.recipes.length && nOf(p.recipes.length, "ein Rezept", "Rezepte"), p.shop.length && nOf(p.shop.length, "ein Einkauf", "Einkäufe")].filter(Boolean).join(", ");
/** Datei wählen oder Text einfügen. Der Knopf bleibt unten immer sichtbar, darüber steht gleich, was erkannt wurde. */
function planPaste(txt) {
  const last = PLANLOG.get()[0];
  sheet(`<h2>Essensplan einlesen</h2><p>Wähle die Datei von Claude. Mahlzeiten, Rezepte und Einkauf dürfen zusammen darin stehen.</p><div class="row"><label class="btn main">Datei auswählen<input type="file" id="pf1" multiple></label></div><label class="f">Oder füge Claudes ganze Antwort ein<textarea id="an"></textarea></label>
    <details><summary>Format für andere Chats</summary><p>Kopiere die Beschreibung in einen Claude-Chat, in dem ein Plan entsteht oder schon steht. Claude gibt ihn dann so aus, dass die App ihn lesen kann.</p><div class="row"><button class="btn" id="ag">Formatbeschreibung kopieren</button><button class="btn" id="af">Auftrag für einen vorhandenen Plan kopieren</button></div></details>
    ${last ? `<details><summary>Zuletzt eingelesen</summary><p>${esc(last.t)}, ${esc(rel(L.keyOf(new Date(last.at))))} um ${esc(time(last.at))} Uhr</p><div class="row"><button class="btn" id="au">Rückgängig machen</button></div></details>` : ""}<div class="row stick"><p id="as" role="status" style="flex:1 0 100%;margin:0"></p><button class="btn" data-x>Schließen</button><button class="btn main" id="im">Weiter</button></div>`, () => {
    const say = (t, bad) => { $("as").textContent = t; $("as").className = bad ? "late" : ""; };
    const look = () => { if (!$("an").value.trim()) { say(""); return null; } try { const p = L.parsePlan($("an").value, REZUI.rez); say("Erkannt: " + planSum(p) + "."); return p; } catch (e) { say(e.message, true); return null; } };
    $("an").value = txt || ""; if (txt) { $("an").dataset.typed = 1; look(); } $("an").oninput = look; if ($("au")) $("au").onclick = undoPlan;
    $("pf1").onchange = e => { const F = [...e.target.files]; e.target.value = ""; if (F.length) planFiles(F); };
    $("im").onclick = () => { const t = $("an").value; if (!t.trim()) { say("Wähle eine Datei oder füge die Antwort von Claude ein.", true); return; } if (look()) planOpen(t); };
    $("ag").onclick = () => copy(planGuide(), "Formatbeschreibung kopiert");
    $("af").onclick = () => copy("Gib den Essensplan aus diesem Chat vollständig in der folgenden Form aus. Ändere nichts am Inhalt und ergänze zu jeder Mahlzeit das Datum. Hast du schon Rezepte oder eine Einkaufsliste dazu geschrieben, nimm sie mit auf.\n\n" + planGuide(), "Kopiert. Jetzt im Chat mit dem Plan einfügen.");
  });
}
/** Dateien aus der Auswahl oder über „Teilen“ */
async function planFiles(F) {
  const T = []; for (const f of F) { if (f.size > 2e7) return toast("Die Datei ist zu groß", 5000); try { T.push(await f.text()); } catch (e) { return toast("Die Datei „" + f.name + "“ ließ sich nicht lesen", 5000); } }
  const t = planJoin(T); if (V.tab !== "essen") { V.food = ""; go("essen"); } planOpen(t);
}
/** Text prüfen und die Vorschau zeigen. Nur Rezepte in einer anderen Form gehen an das Rezepte-Einlesen. */
function planOpen(txt, extra) {
  let p; try { p = L.parsePlan(txt, REZUI.rez); } catch (e) { if (REZ.read(txt).length) return REZUI.check([txt]); planPaste(txt.length < 2e5 ? txt : ""); toast(e.message, 5000); return; }
  if (!p.meals.length && !p.shop.length && !p.cooks.length && REZ.read(txt).length >= p.recipes.length) return REZUI.check([txt]); if (extra) p.recipes = p.recipes.concat(extra); importPlan(p, txt);
}
/** p: geprüfter Plan, txt: der eingefügte Text, damit „Zurück“ ihn nicht verliert */
function importPlan(p, txt) {
  const C = { rep: {}, rec: {}, home: {} }, calc = () => L.planImport(foodCtx(), p, C, uid), openD = new Set(), n = p.meals.length, qn = z => [(z.ca ? "ca. " : "") + L.fmtQ(z.q, z.u), z.n].filter(s => s.trim()).join(" ");
  const det = (id, t, k, html) => k ? `<details data-d="${id}"${openD.has(id) ? " open" : ""}><summary>${t}<small>${k}</small></summary>${html}</details>` : "", ST = { neu: "neu", gleich: "schon da", neuer: "wird erneuert" };
  const draw = top => {
    const r = calc(), days = [...new Set(r.meals.map(m => m.date))].sort(), mealN = r.meals.filter(m => !m.cook).length, other = r.recipes.filter(x => x.st === "anders"), by = L.DEPTS.map(d => [d, r.list.filter(z => z.d === d)]).filter(x => x[1].length), alt = r.skip.filter(x => x.why === "alt"), past = r.skip.filter(x => x.why === "past"), y = $("sheet").scrollTop;
    const html = `<h2>${n ? nOf(mealN, "Eine Mahlzeit", "Mahlzeiten") + " übernehmen?" : "Übernehmen?"}</h2><p>${esc([p.name, days.length ? L.span(r.from, r.to) : "", r.recipes.length ? nOf(r.recipes.length, "ein Rezept", "Rezepte") : "", r.list.length ? nOf(r.list.length, "eine Sache", "Sachen") + " für die Einkaufsliste" : ""].filter(Boolean).join(" · "))}</p>
      ${r.updated ? "<p>Die frühere Fassung dieses Plans wird ersetzt.</p>" : ""}${p.newer ? '<p class="late">Die Datei ist für eine neuere Version der App geschrieben. Vielleicht fehlt etwas.</p>' : ""}${p.bad.length ? `<p class="late">Nicht lesbar: ${esc(p.bad.join(", "))}</p>` : ""}${r.warn.map(w => `<p class="late">${esc(w)}</p>`).join("")}
      ${r.ask.length ? `<h3>Habt ihr das noch?</h3><p class="mute">Der Plan geht davon aus. Tippe an, was fehlt, dann kommt es auf die Liste.</p><div class="chips wrap" role="group" aria-label="Fehlt zu Hause">${r.ask.map((z, i) => `<button type="button" class="chip" data-h="${i}" aria-pressed="${!!z.on}">${esc(z.n)}${z.q != null || z.u ? `<small>${esc(L.fmtQ(z.q, z.u))}</small>` : ""}</button>`).join("")}</div>` : ""}
      ${r.clash.length ? `<h3>Zur selben Zeit steht schon etwas da</h3><p class="mute">Ohne Haken bleibt beides stehen.</p>${r.clash.map((c, i) => `<label class="c"><input type="checkbox" data-c="${i}"${c.on ? " checked" : ""}> <span>${esc(L.wdm(c.o.date) + ", " + L.field(c.o) + ": " + c.o.title)}<small>${c.plan ? "aus einem anderen Plan, ersetzen" : "von Hand eingetragen, ersetzen"}</small></span></label>`).join("")}` : ""}
      ${r.edited.length ? `<h3>Von euch geändert</h3><p class="mute">Ohne Haken bleibt eure Fassung.</p>${r.edited.map((c, i) => `<label class="c"><input type="checkbox" data-e="${i}"${c.on ? " checked" : ""}> <span>${esc(L.wdm(c.o.date) + ", " + (c.o.cook ? "Kochen: " + c.o.rt : L.field(c.o) + ": " + c.o.title))}<small>durch die neue Fassung ersetzen</small></span></label>`).join("")}` : ""}
      ${other.length ? `<h3>Rezepte, die es schon anders gibt</h3><p class="mute">Ohne Haken bleibt euer Rezept. Die Mahlzeiten rechnen mit den Mengen aus dem Plan.</p>${other.map((x, i) => `<label class="c"><input type="checkbox" data-r1="${i}"${x.take ? " checked" : ""}> <span>${esc(x.title)}<small>durch die Fassung aus dem Plan ersetzen</small></span></label>`).join("")}` : ""}
      ${det("m", "Mahlzeiten", mealN, days.map(d => `<p><b>${esc(L.wdm(d))}</b></p><ul>${L.orderDay(r.meals.filter(m => m.date === d)).map(m => `<li>${esc((m.cook ? "Kochen: " + m.rt : L.field(m) + ": " + m.title) + (m.kcal ? " (" + m.kcal + " kcal)" : "") + (m.vars ? ", oder " + m.vars.slice(1).map(v => v.n).join(", ") : ""))}</li>`).join("")}</ul>`).join(""))}
      ${det("r", "Rezepte", r.recipes.length, `<ul>${r.recipes.map(x => `<li>${esc(x.title)} <small class="mute">${ST[x.st] || (x.take ? "wird ersetzt" : "bleibt eures")}</small></li>`).join("")}</ul>`)}
      ${det("l", "Kommt auf die Einkaufsliste", r.list.length, by.map(g => `<p><b>${esc(g[0])}</b></p><ul>${g[1].map(z => `<li>${esc(qn(z))}${z.note ? `<small class="nt">${esc(z.note)}</small>` : ""}${z.unsure && z.unsure.length ? `<small class="nt">Da ist ${esc(z.unsure.slice(0, 2).map(s => L.fmtQ(s.q, s.u) + " " + s.n).join(", "))}. Ob das passt, ist unklar.</small>` : ""}</li>`).join("")}</ul>`).join(""))}
      ${det("h", "Ist schon da", r.home.length, `<p>${esc(r.home.join(", "))}</p>`)}${alt.length ? `<p class="mute">Nur für eine andere Variante, kommt erst beim Umschalten auf die Liste: ${esc(alt.map(x => x.n).join(", "))}</p>` : ""}${past.length ? `<p class="mute">Nur für vergangene Tage, kommt nicht auf die Liste: ${esc(past.map(x => x.n).join(", "))}</p>` : ""}
      <div class="row stick"><button class="btn" id="bk">Zurück</button><button class="btn main" id="ok">Übernehmen</button></div>`;
    if (top) sheet(html); else $("sheet").innerHTML = html; sheetGuard = true; const s = $("sheet"); if (!top) s.scrollTop = y; const on = (a, f) => s.querySelectorAll("[data-" + a + "]").forEach(b => { b[a === "h" ? "onclick" : "onchange"] = () => { f(+b.dataset[a], b); draw(); }; });
    on("h", i => { const k = r.ask[i].k; C.home[k] = !C.home[k]; }); on("c", (i, b) => { C.rep[r.clash[i].o.id] = b.checked; }); on("e", (i, b) => { C.rep[r.edited[i].o.id] = b.checked; }); on("r1", (i, b) => { C.rec[other[i].k] = b.checked; }); s.querySelectorAll("[data-d]").forEach(d => { d.ontoggle = () => { if (d.open) openD.add(d.dataset.d); else openD.delete(d.dataset.d); }; });
    $("bk").onclick = () => planPaste(txt);
    $("ok").onclick = () => {
      const x = calc(), long = x.ops.find(o => o.data && JSON.stringify(o.data).length > 44000); if (long) return toast("„" + (long.data.title || long.data.n) + "“ ist zu lang zum Speichern. Es wurde nichts übernommen.", 7000);
      const t = p.name || [p.meals.length && nOf(p.meals.length, "eine Mahlzeit", "Mahlzeiten"), x.recipes.length && nOf(x.recipes.length, "ein Rezept", "Rezepte"), x.list.length && nOf(x.list.length, "ein Einkauf", "Einkäufe")].filter(Boolean).join(", ") || "Essensplan"; closeSheet(); V.food = ""; if (x.meals.length) { const k = L.monday(x.from), m = x.meals.map(y => y.date).sort(); V.mon = m.some(d => d <= L.addDays(k, 6) && !(x.meals.every(y => y.date !== d || y.cook))) ? k : L.addDays(k, 7); } const ok = saveOps(x.ops, t); if (!p.meals.length && x.list.length) { V.list = "shop"; go("listen"); } else go("essen"); if (ok) toast("Übernommen");
    };
  };
  draw(true);
}
