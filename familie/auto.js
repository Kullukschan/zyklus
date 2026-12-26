"use strict";
/* Auto: Fristen mit Restzeit, auf Wunsch auch im Google Kalender, dazu alle Kosten rund ums Auto. Ein Auto liegt als eigener Eintrag der Art „cfg“ in der gemeinsamen Tabelle, damit der Google-Teil nicht erneuert werden muss. */
const cars = () => all("cfg").filter(x => x.car).sort((a, b) => a.n.localeCompare(b.n, "de"));
/** Art, Wiederholung in Monaten, Tage, ab denen „Heute“ erinnert */
const DUE = [["Hauptuntersuchung", 24, 60], ["Inspektion", 12, 30], ["Winterreifen", 12, 14], ["Sommerreifen", 12, 14], ["Versicherung vergleichen", 12, 30], ["Verbandskasten erneuern", 60, 30], ["Garantie endet", 0, 60], ["Werkstatttermin", 0, 7], ["Anderes", 0, 14]];
const AGAIN = [[0, "nur einmal"], [3, "alle 3 Monate"], [6, "alle 6 Monate"], [12, "jedes Jahr"], [24, "alle 2 Jahre"], [36, "alle 3 Jahre"], [60, "alle 5 Jahre"]];
const COST = [["Tanken und Laden", /tank|aral|shell|esso|\bjet\b|total ?energies|ladesäule|laden strom|benzin|diesel|super e/i], ["Reifen", /reifen|räder|felgen/i], ["Versicherung", /versicherung|haftpflicht|kasko|schutzbrief|adac/i], ["Steuer", /steuer/i], ["HU und Gebühren", /\bt[üu]v|dekra|gtü|\bhu\b|hauptuntersuchung|zulassung|bußgeld|knöllchen/i], ["Werkstatt und Wartung", /werkstatt|inspektion|ölwechsel|reparatur|autohaus|bremse|batterie|\batu\b/i], ["Parken, Maut und Wäsche", /park|maut|vignette|wäsche|waschanlage/i], ["Kauf und Finanzierung", /leasing|kredit|\brate\b|autokauf/i], ["Sonstiges", null]];
const CARWORD = /\b(kfz|pkw|auto)\b|kfz-|autoversicherung|autohaus|werkstatt|tankstelle|tanken|\btank\b|aral|\bshell\b|esso|benzin|diesel|reifen|\btüv\b|hauptuntersuchung|dekra|ölwechsel|waschanlage|\batu\b/i;
const costKind = x => x.ck || (COST.find(k => k[1] && k[1].test(x.t || "")) || ["Sonstiges"])[0];
const monEnd = d => L.addDays(L.mAdd(d.slice(0, 7), 1) + "-01", -1), isHU = k => k === "Hauptuntersuchung", dueName = u => u.k === "Anderes" ? u.n : u.k;
/** Tag in n Monaten; aus dem 31. wird im kürzeren Monat der letzte Tag */
const plusMon = (d, n) => { const m = L.mAdd(d.slice(0, 7), n), e = monEnd(m + "-01"), x = m + d.slice(7); return x > e ? e : x; };
const dueText = u => isHU(u.k) ? "bis Ende " + mName(u.d) : L.wdm(u.d) + u.d.slice(0, 4) + (u.tm ? ", " + u.tm + " Uhr" : "");
/** Wie lange noch: Tage, Wochen oder ganze Monate */
function restTime(d, t) {
  const n = L.diff(t || today(), d); if (n < 0) return n === -1 ? "seit gestern überfällig" : n > -60 ? "seit " + -n + " Tagen überfällig" : "seit " + Math.floor(-n / 30.4) + " Monaten überfällig"; if (!n) return "heute"; if (n === 1) return "morgen"; if (n < 21) return "noch " + n + " Tage"; if (n < 62) return "noch " + Math.round(n / 7) + " Wochen";
  let m = 0; while (plusMon(t || today(), m + 1) <= d) m++; return "noch " + m + " Monate";
}
const carDues = () => cars().flatMap(c => (c.due || []).map(u => ({ c, u }))).sort((a, b) => a.u.d < b.u.d ? -1 : 1);
function carHints() {
  const t = today(), many = cars().length > 1; return carDues().map(({ c, u }) => ({ c, u, n: L.diff(t, u.d) })).filter(x => x.n <= (DUE.find(k => k[0] === x.u.k) || [0, 0, 14])[2]).map(x => ({ k: "car", pr: x.n <= 7 ? 8 : 5, title: dueName(x.u) + (many ? ", " + x.c.n : "") + ": " + restTime(x.u.d), text: x.n < 0 ? "Fällig war es " + (isHU(x.u.k) ? "Ende " + mName(x.u.d) : "am " + L.dm(x.u.d)) + " Trag unter „Auto“ ein, wenn es erledigt ist." : "Fällig " + dueText(x.u) + (isHU(x.u.k) ? ". Einen Termin in der Werkstatt gibt es oft erst nach ein paar Wochen." : ".") }));
}

// ------------------------------------------------------------------ Verbindung zum Kalender
const carCal = () => { const rw = S.cals.filter(c => c.rw), on = calIds(), C = cfg().cals || {}; return { rw, best: (rw.find(c => on.includes(c.id) && !C[c.id].who) || rw.find(c => on.includes(c.id) && C[c.id].who === S.me) || rw.find(c => on.includes(c.id)) || rw[0] || {}).id }; };
const dueEvent = (c, u) => { const d1 = isHU(u.k) ? u.d.slice(0, 8) + "01" : u.d, h = u.tm && +u.tm.slice(0, 2) + 1, ev = { t: dueName(u) + ": " + c.n + (isHU(u.k) ? " (bis Ende " + mName(u.d) + ")" : ""), d1, d2: d1, loc: "", desc: [c.plate, u.note].filter(Boolean).join("\n") }; if (u.tm) { ev.t1 = u.tm; ev.t2 = h > 23 ? "23:59" : String(h).padStart(2, "0") + u.tm.slice(2); } return ev; };
/** u.ev = { id, cal } gehört zum Termin im Kalender. cal: gewünschter Kalender oder "" für keinen */
function linkEvent(c, u, cal) {
  if (u.ev && u.ev.cal !== cal) { evOp({ op: "evDel", id: u.ev.id, cal: u.ev.cal }); u.ev = null; } if (!cal) return;
  const neu = !u.ev; if (neu) u.ev = { id: uid(), cal }; evOp({ op: "evPut", id: u.ev.id, cal, isNew: neu || undefined, ev: dueEvent(c, u) });
}
const saveDue = (c, u, off) => { const x = get(c.id); if (!x) return; x.due = (x.due || []).filter(y => y.id !== u.id).concat(off ? [] : [u]); put("cfg", x); };

// ------------------------------------------------------------------ Fenster
function carSheet(c) {
  const x = c || { car: 1, n: "", plate: "", due: [], log: [] };
  form(c ? "Auto ändern" : "Auto anlegen", `<label class="f">Name<input type="text" name="n" required maxlength="40" autocomplete="off" value="${esc(x.n)}" placeholder="z. B. Golf"></label><label class="f">Kennzeichen<input type="text" name="plate" maxlength="15" autocomplete="off" autocapitalize="characters" value="${esc(x.plate)}"></label><label class="f">Wem gehört es?<select name="who">${whoOpts(x.who)}</select></label><label class="f">Notiz<textarea name="note" maxlength="1000" rows="3" placeholder="z. B. Reifengröße, Ölsorte, Werkstatt">${esc(x.note)}</textarea></label>`,
    d => { V.car = put("cfg", Object.assign(x, { n: d.n.trim(), plate: d.plate.trim().toUpperCase(), who: d.who || null, note: d.note.trim() }), c ? c.id : "car" + uid()); }, c ? () => { if (!confirm("„" + c.n + "“ mit allen Fristen entfernen? Ausgaben und Termine im Kalender bleiben erhalten.")) return; V.car = ""; del(c.id); } : null);
}
function dueSheet(c, u0, kind) {
  const u = Object.assign({}, u0 || { id: uid().slice(0, 12), k: kind || "Hauptuntersuchung", d: "" }), K = carCal(), y0 = +today().slice(0, 4), Y = Math.min(y0 - 1, u.d ? +u.d.slice(0, 4) : y0);
  form(u0 ? "Frist ändern" : "Neue Frist", `<label class="f">Was<select name="k">${opts(DUE.map(k => [k[0], k[0]]), u.k)}</select></label><label class="f" id="a1">Bezeichnung<input type="text" name="n" maxlength="60" autocomplete="off" value="${esc(u.n)}"></label>
    <div id="a2"><div class="two"><label class="f">Monat<select name="m">${opts(MON.map((m, i) => [String(i + 1).padStart(2, "0"), m]), u.d ? u.d.slice(5, 7) : today().slice(5, 7))}</select></label><label class="f">Jahr<select name="y">${opts(Array.from({ length: 6 }, (_, i) => [Y + i, Y + i]), u.d ? u.d.slice(0, 4) : y0)}</select></label></div><p class="mute">Steht auf der Plakette hinten: Die Zahl in der Mitte ist das Jahr, oben zeigt sie den Monat. Auch im Fahrzeugschein steht der Termin.</p></div>
    <div class="two" id="a3"><label class="f">Datum<input type="date" name="d" value="${esc(u.d)}"></label><label class="f">Uhrzeit<input type="time" name="tm" value="${esc(u.tm)}"><small>nur bei festem Termin</small></label></div>
    <label class="f">Wiederholen<select name="every">${opts(AGAIN, u0 ? u.every || 0 : DUE.find(k => k[0] === u.k)[1])}</select></label><label class="f">Notiz<input type="text" name="note" maxlength="300" autocomplete="off" value="${esc(u.note)}"></label>
    ${K.rw.length ? `<label class="f">Google Kalender<select name="cal">${opts([["", "nicht eintragen"]].concat(K.rw.map(x => [x.id, x.name])), u0 ? u.ev && u.ev.cal || "" : K.best)}</select><small id="a4"></small></label><div id="a5">${remField()}<p class="mute">Erinnert wird über den Eintrag im Kalender, beide Personen.</p></div>` : `<p class="mute">${DEMO ? "Mit Google verbunden, kommt die Frist auch in den Kalender." : "Ist Google verbunden, kannst du die Frist hier auch in den Kalender eintragen."}</p>`}`,
    d => {
      const hu = isHU(d.k), day = hu ? monEnd(d.y + "-" + d.m + "-01") : d.d; if (!day) { toast("Wann ist es fällig?"); return false; } if (d.k === "Anderes" && !d.n.trim()) { toast("Wie heißt die Frist?"); return false; }
      Object.assign(u, { k: d.k, n: d.k === "Anderes" ? d.n.trim() : "", d: day, tm: hu ? "" : d.tm || "", every: +d.every || 0, note: d.note.trim() }); if (d.cal != null) { linkEvent(c, u, d.cal); if (u.ev) { const m = readRem(d); setEvMore(u.ev.id, u.ev.cal, m, ""); if (m.length) REMIND.need(); } } saveDue(c, u);
    }, u0 ? () => { if (u.ev) linkEvent(c, u, ""); saveDue(c, u, true); } : null);
  const F = $("ff").elements; let own = !!u0; F.every.onchange = () => { own = true; };
  const up = () => { const k = F.k.value, hu = isHU(k); $("a1").classList.toggle("hidden", k !== "Anderes"); $("a2").classList.toggle("hidden", !hu); $("a3").classList.toggle("hidden", hu); if ($("a4")) $("a4").textContent = hu ? "Der Eintrag steht am Ersten des Monats, damit Zeit für einen Termin bleibt." : ""; };
  if (F.cal) { const b = F.cal, m0 = u0 && u.ev ? (evMore(u.ev.id) || { m: [] }).m : u.tm ? [1440] : [9600], fill = bindRem(F, m0, () => isHU(F.k.value) || !F.tm.value), was = up; const sync1 = () => { const a = F.m1.options.length && F.m1.value; fill(); if (a && !F.m1.value) { F.m1.value = isHU(F.k.value) || !F.tm.value ? 9600 : 1440; F.m1.onchange(); } $("a5").classList.toggle("hidden", !b.value); }; b.onchange = sync1; F.tm.addEventListener("change", sync1); F.k.addEventListener("change", sync1); was(); sync1(); }
  F.k.onchange = () => { if (!own) F.every.value = DUE.find(k => k[0] === F.k.value)[1]; up(); }; up();
}
/** Erledigt: nächster Termin aus der Wiederholung, Kosten auf Wunsch gleich mit */
function doneSheet(c, u) {
  const nx = d => u.every ? isHU(u.k) ? monEnd(plusMon(d, u.every)) : plusMon(d, u.every) : "", t = today();
  form(dueName(u) + " erledigt", `<div class="two"><label class="f">Erledigt am<input type="date" name="d" required max="${t}" value="${t}"></label>${amountField("c", null, "Kosten in Euro", true)}</div><label class="f">Wer bezahlt?<select name="who">${whoOpts(defWho())}</select></label>${u.every ? '<p id="nx" role="status"></p>' : ""}`,
    d => {
      const cost = d.c.trim() ? readAmount(d.c, true) : 0; if (cost == null) return false; const x = get(c.id); if (!x) return; const next = nx(d.d), v = Object.assign({}, u, { d: next, tm: "" });
      // Der alte Termin bleibt als Verlauf im Kalender; liegt er noch in der Zukunft, rückt er weiter
      if (u.ev) { const cal = u.ev.cal, om = evMore(u.ev.id); if (dueEvent(c, u).d1 > t) evOp({ op: "evDel", id: u.ev.id, cal }); v.ev = null; if (next) { linkEvent(c, v, cal); if (om && om.m.length) setEvMore(v.ev.id, cal, u.tm ? [9600] : om.m, ""); } }
      x.log = (x.log || []).concat({ n: dueName(u), d: d.d, c: cost || null }).slice(-60); x.due = x.due.filter(y => y.id !== u.id).concat(next ? [v] : []); put("cfg", x);
      if (cost) put("money", { d: d.d, c: cost, t: dueName(u) + " " + c.n, cat: "Auto & Tanken", cs: 1, in: false, who: d.who || null, car: c.id, ck: isHU(u.k) ? "HU und Gebühren" : /reifen/i.test(u.k) ? "Reifen" : /versicherung/i.test(u.k) ? "Versicherung" : "Werkstatt und Wartung" }, uid());
      toast(next ? "Nächstes Mal: " + dueText(v) : "Erledigt", 4000);
    });
  const F = $("ff").elements, up = () => { if ($("nx") && F.d.value) $("nx").textContent = "Danach wieder fällig: " + dueText(Object.assign({}, u, { d: nx(F.d.value), tm: "" })); }; F.d.onchange = up; up();
}

// ------------------------------------------------------------------ Feld „Auto“ bei Ausgaben und festen Posten
const carField = x => cars().length ? `<div class="two" id="cw"><label class="f">Auto<select name="car">${opts([["", "gehört nicht dazu"]].concat(cars().map(c => [c.id, c.n])), x.car || "")}</select></label><label class="f" id="ckw">Kostenart<select name="ck">${opts([["", "automatisch"]].concat(COST.map(k => [k[0], k[0]])), x.ck || "")}</select></label></div>` : "";
/** Vorschlag nach dem Text, solange niemand selbst gewählt hat */
function bindCar(auto) { const F = $("ff").elements; if (!F.car) return; let own = !auto; const up = () => { $("ckw").classList.toggle("hidden", !F.car.value); $("cw").classList.toggle("hidden", !!(F.in && F.in.value === "1") || !F.car.value && F.cat && F.cat.value !== "Auto & Tanken" && !CARWORD.test(F.t.value)); }; F.car.onchange = () => { own = true; up(); }; F.t.addEventListener("input", () => { if (!own) F.car.value = CARWORD.test(F.t.value) && cars().length === 1 ? cars()[0].id : ""; up(); }); F.cat.addEventListener("change", up); if (F.in) F.in.addEventListener("change", up); up(); }
const carRead = d => d.car == null ? {} : d.in === "1" || !d.car ? { car: d.in === "1" ? null : "", ck: null } : { car: d.car, ck: d.ck || null };
/** Alle Kosten eines Jahres; feste Posten zählen, wenn sie fällig waren */
function carCosts(id, y) {
  const C = context(), X = [], soon = []; for (let i = 1; i <= 12; i++) L.money(C, y + "-" + String(i).padStart(2, "0")).list.forEach(x => { if (!x.in && x.car === id) (x.d <= C.today ? X : soon).push(x); });
  const by = {}, per = {}; X.forEach(x => { const k = costKind(x), w = person(x.who) ? x.who : ""; by[k] = (by[k] || 0) + x.c; per[w] = (per[w] || 0) + x.c; }); return { per: persons().map(p => p.id).concat("").filter(k => per[k]).map(k => [k, per[k]]), list: X.sort((a, b) => a.d < b.d ? 1 : -1), sum: X.reduce((a, x) => a + x.c, 0), soon: soon.sort((a, b) => a.d < b.d ? -1 : 1), by: Object.keys(by).map(k => [k, by[k]]).sort((a, b) => b[1] - a[1]) };
}

PAGES.auto = { t: "Auto", s: () => { const D = carDues()[0]; return D ? dueName(D.u) + ": " + restTime(D.u.d) : cars().length ? "Fristen und Kosten" : "Hauptuntersuchung, Werkstatt und Kosten"; }, r: v => {
  const A = cars(), c = A.find(x => x.id === V.car) || A[0];
  if (!c) { v.innerHTML = '<p>Hier siehst du, wann die nächste Hauptuntersuchung oder Inspektion fällig ist und was das Auto kostet.</p><div class="row"><button class="btn main" id="an">Auto anlegen</button></div>'; $("an").onclick = () => carSheet(); return; }
  const D = (c.due || []).slice().sort((a, b) => a.d < b.d ? -1 : 1), t = today(), y0 = +t.slice(0, 4), y = V.cy || y0, K = carCosts(c.id, String(y)), top = K.by.length ? K.by[0][1] : 1, mon = y < y0 ? 12 : +t.slice(5, 7);
  const linked = new Set(carDues().map(x => x.u.ev && x.u.ev.id).filter(Boolean)), w = [c.n, c.plate].map(L.fold).filter(x => x.length > 2), seen = {}, E1 = S.events.filter(e => L.evTo(e) >= t && !linked.has(e.id) && (CARWORD.test(e.t) || /\bhu\b|inspektion/i.test(e.t) || w.some(x => (" " + L.fold(e.t) + " ").includes(" " + x + " ")))).sort((a, b) => L.evFrom(a) < L.evFrom(b) ? -1 : 1).filter(e => !e.rec || !seen[e.rec] && (seen[e.rec] = 1)).slice(0, 6);
  // Im Kalender verschoben? Dann hier nachziehen
  const moved = u => { const e = u.ev && S.events.find(x => x.id === u.ev.id && x.cal === u.ev.cal); return e && L.evFrom(e) !== dueEvent(c, u).d1 ? L.evFrom(e) : ""; };
  const maybe = all("money").filter(x => !x.in && !x.goal && x.car == null && CARWORD.test(x.t || "")).concat(all("bill").filter(x => !x.in && x.car == null && CARWORD.test(x.t || ""))).slice(0, 8);
  v.innerHTML = `${A.length > 1 ? `<div class="chips">${A.map(x => `<button type="button" class="chip" data-car="${esc(x.id)}" aria-pressed="${x.id === c.id}">${esc(x.n)}</button>`).join("")}</div>` : ""}<h2>${esc(c.n)}${c.plate ? ` <small class="mute">${esc(c.plate)}</small>` : ""}</h2><p class="mute">Gehört ${person(c.who) ? esc(pname(c.who)) : "euch gemeinsam"}</p>${c.note ? `<p style="white-space:pre-line">${esc(c.note)}</p>` : ""}
    ${D.map(u => { const n = L.diff(t, u.d), m = moved(u); return `<div class="due"><button class="body" data-due="${esc(u.id)}"><span>${esc(dueName(u))}</span><b class="${n < 0 || n <= 30 && isHU(u.k) ? "late" : ""}">${esc(restTime(u.d))}</b><small>${esc(dueText(u))}${u.ev ? ", im Kalender" : ""}${u.note ? "<br>" + esc(u.note) : ""}</small></button><button class="btn small" data-ok="${esc(u.id)}">Erledigt</button>${m ? `<p class="late">Im Kalender steht der ${esc(L.dm(m))} <button class="btn small" data-mv="${esc(u.id)}|${m}">Übernehmen</button></p>` : ""}</div>`; }).join("") || '<p class="empty">Noch keine Frist eingetragen.</p>'}
    ${D.some(u => isHU(u.k)) ? "" : '<section class="hint"><h3>Wann ist die nächste Hauptuntersuchung?</h3><p>Monat und Jahr stehen auf der Plakette am hinteren Kennzeichen.</p><div class="row"><button class="btn small main" id="ah">Eintragen</button></div></section>'}
    <div class="row"><button class="btn main" id="ad1">Frist dazu</button><button class="btn" id="ac">Auto ändern</button><button class="btn" id="an">Weiteres Auto</button></div>
    ${E1.length ? `<h2>Aus eurem Kalender</h2>${E1.map(e => `<button class="fr" data-ae="${esc(e.id)}"><b>${esc(e.t)}</b><span class="mute">${esc(restTime(L.evFrom(e) < t ? t : L.evFrom(e)))}</span><small class="mute">${esc(L.wdm(L.evFrom(e)))}${e.ad ? "" : ", " + time(e.s) + " Uhr"}</small></button>`).join("")}` : ""}
    <h2>Kosten</h2><div class="mnav"><button id="ay" aria-label="Vorheriges Jahr">‹</button><button class="mid" id="az">${y}</button><button id="ax" aria-label="Nächstes Jahr"${y >= y0 ? " disabled" : ""}>›</button></div>
    ${K.sum ? `<div class="big">${E(K.sum, true)}<small> ${y < y0 ? "im Jahr" : "bisher"}</small></div><p>Das sind etwa ${E(Math.round(K.sum / mon))} im Monat.${K.soon.length ? ` In diesem Jahr kommen noch ${E(K.soon.reduce((a, x) => a + x.c, 0))} an festen Posten.` : ""}</p>${K.by.map(k => `<div class="fr"><b>${esc(k[0])}</b><span>${E(k[1])}</span><div class="bar"><i style="width:${Math.max(2, Math.round(k[1] / top * 100))}%"></i></div></div>`).join("")}${K.per.length > 1 ? `<h3>Nach Person</h3><ul class="list">${K.per.map(x => `<li>${whoTag(x[0])}<span class="body">${esc(wname(x[0]))}</span><b class="amt">${E(x[1])}</b></li>`).join("")}</ul>` : ""}` : `<p class="empty">In diesem Jahr ist noch nichts eingetragen.${K.soon.length ? " Es kommen noch " + E(K.soon.reduce((a, x) => a + x.c, 0)) + " an festen Posten." : ""}</p>`}
    <div class="row"><button class="btn main" id="ao">Ausgabe eintragen</button><button class="btn" id="ab">Fester Posten</button></div><p class="mute">Versicherung und Kfz-Steuer trägst du am besten als festen Posten ein, dann zählen sie von selbst mit.</p>
    ${K.list.length ? `<ul class="list">${K.list.slice(0, V.cAll ? 999 : 8).map(x => `<li><button class="body" data-x1="${esc(x.bill || x.id)}">${esc(x.t || x.cat)}<small>${esc([L.dm(x.d), costKind(x), wname(x.who)].filter(Boolean).join(" · "))}</small></button><b class="amt">${E(x.c)}</b></li>`).join("")}</ul>${K.list.length > 8 && !V.cAll ? `<div class="row"><button class="btn" id="al">Alle ${K.list.length} zeigen</button></div>` : ""}` : ""}
    ${maybe.length ? `<h2>Gehört das zum Auto?</h2><ul class="list">${maybe.map(x => `<li><span class="body">${esc(x.t)}<small>${esc([x.d ? L.dm(x.d) : "fester Posten", E(x.c)].join(" · "))}</small></span><button class="btn small" data-mno="${esc(x.id)}">Nein</button><button class="btn small main" data-mok="${esc(x.id)}">Ja</button></li>`).join("")}</ul>` : ""}
    ${(c.log || []).length ? `<details><summary>Schon erledigt</summary><ul class="list">${c.log.slice().sort((a, b) => a.d < b.d ? 1 : -1).map(x => `<li><span class="body">${esc(x.n)}<small>${esc(L.dm(x.d) + x.d.slice(0, 4))}</small></span>${x.c ? `<b class="amt">${E(x.c)}</b>` : ""}</li>`).join("")}</ul></details>` : ""}`;
  const each = (k, f) => v.querySelectorAll("[data-" + k + "]").forEach(b => { b.onclick = () => f(b.dataset[k]); }), due = id => c.due.find(u => u.id === id), type = id => S.items[id].type, yr = n => { V.cy = y + n; V.cAll = false; render(); };
  each("car", id => { V.car = id; render(); }); each("due", id => dueSheet(c, due(id))); each("ok", id => doneSheet(c, due(id))); each("ae", id => { const e = S.events.find(x => x.id === id); if (e) eventSheet(e); });
  each("mv", s => { const [id, d] = s.split("|"), u = Object.assign({}, due(id)); u.d = isHU(u.k) ? monEnd(d) : d; if (isHU(u.k)) linkEvent(c, u, u.ev.cal); saveDue(c, u); });
  each("x1", id => type(id) === "bill" ? billSheet(get(id)) : spendSheet(get(id))); each("mno", id => put(type(id), Object.assign(get(id), { car: "" }))); each("mok", id => put(type(id), Object.assign(get(id), { car: c.id })));
  $("ad1").onclick = () => dueSheet(c, null, D.some(u => isHU(u.k)) ? "Inspektion" : null); if ($("ah")) $("ah").onclick = () => dueSheet(c); $("ac").onclick = () => carSheet(c); $("an").onclick = () => carSheet();
  $("ay").onclick = () => yr(-1); $("ax").onclick = () => yr(1); $("az").onclick = () => { V.cy = 0; render(); }; if ($("al")) $("al").onclick = () => { V.cAll = true; render(); };
  $("ao").onclick = () => spendSheet(null, { cat: "Auto & Tanken", car: c.id }); $("ab").onclick = () => billSheet(null, { cat: "Auto & Tanken", every: 12, car: c.id });
} };
