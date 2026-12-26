"use strict";
/* Erinnerungen: für Termine, für Auto-Fristen und frei, einmalig oder wiederkehrend.
   Zusätze zu einem Termin liegen als Eintrag „cfg“ mit ev:1 (k: Terminkennung, m: Minuten vorher, who: für wen), freie Erinnerungen als „cfg“ mit rm:1.
   Die Oberfläche rechnet alle Zeitpunkte aus. Melden kann sie das Handy auch bei geschlossener App, ein Browser nur, solange die App offen ist. */

// ---------------------------------------------------------------- Zusätze zu Terminen
const evKey = e => e.rec || e.id;
/** Kennung des Zusatzes; sehr lange Terminkennungen werden gekürzt */
const evItem = k => { if (/^[A-Za-z0-9_-]{1,62}$/.test(k)) return "ev" + k; let a = 5381, b = 52711; for (const c of k) { a = Math.imul(a, 33) ^ c.codePointAt(0); b = Math.imul(b, 31) + c.codePointAt(0) | 0; } return "evh" + (a >>> 0).toString(16) + (b >>> 0).toString(16) + k.length; };
const evMore = k => { const x = S.items[evItem(k)]; return x && x.data.ev ? x.data : null; };
const calWho = cal => ((cfg().cals || {})[cal] || {}).who || "";
/** Für wen ist der Termin? "" heißt gemeinsam. Ohne eigene Angabe zählt, wem der Kalender gehört. */
const evWho = e => { const x = evMore(evKey(e)), w = x && x.who != null ? x.who : calWho(e.cal); return w && person(w) ? w : ""; };
/** look: { tg, col } aus der Maske; ohne Angabe bleiben Tags und Farbe, wie sie sind */
function setEvMore(k, cal, m, who, look) {
  const id = evItem(k), old = evMore(k), x = { ev: 1, k, cal, m }; if (who != null && who !== calWho(cal)) x.who = who; const l = look || old || {}; if (l.tg) x.tg = l.tg; if (l.col != null) x.col = l.col;
  if (!m.length && x.who == null && !x.tg && x.col == null) { if (old) del(id); } else if (JSON.stringify(old) !== JSON.stringify(x)) put("cfg", x, id);
  if (m.length || old && old.m.length) toGoogle({ k, cal, m });
}
/** Google Kalender soll nicht noch einmal melden, oder auf Wunsch genauso erinnern. Das kann erst das neue Code.gs. */
function toGoogle(x) { if (S.srvRem && S.cals.some(c => c.id === x.cal && c.rw)) queue({ op: "evRem", id: x.k, cal: x.cal, m: !x.m.length ? null : cfg().gRem ? [...new Set(x.m.map(n => n < 0 ? 360 : Math.min(n, 40320)))] : [] }); }
const allToGoogle = () => all("cfg").filter(x => x.ev && x.m.length).forEach(toGoogle);

const BEFORE = [[0, "Zum Beginn"], [5, "5 Minuten vorher"], [10, "10 Minuten vorher"], [15, "15 Minuten vorher"], [30, "30 Minuten vorher"], [45, "45 Minuten vorher"], [60, "1 Stunde vorher"], [90, "1½ Stunden vorher"], [120, "2 Stunden vorher"], [180, "3 Stunden vorher"], [1440, "1 Tag vorher"], [2880, "2 Tage vorher"], [10080, "1 Woche vorher"]];
const BEFOREAD = [[-480, "Am selben Tag um 8 Uhr"], [360, "Am Vortag um 18 Uhr"], [2400, "2 Tage vorher um 8 Uhr"], [9600, "1 Woche vorher um 8 Uhr"], [19680, "2 Wochen vorher um 8 Uhr"], [39840, "4 Wochen vorher um 8 Uhr"]];
const remField = () => '<div id="rw"><label class="f">Erinnerung<select name="m1"></select></label><label class="f" id="rw2">Zweite Erinnerung<select name="m2"></select></label></div>';
/** m: gewählte Minuten, ad(): ganztägig? Beim Wechsel passen die Auswahlen zur Art des Termins. */
function bindRem(F, m, ad) {
  let was = null; const fill = () => {
    const a = ad(); if (a === was) return; const T = a ? BEFOREAD : BEFORE, v = was == null ? m : []; was = a;
    [F.m1, F.m2].forEach((s, i) => { const x = v[i], own = x != null && !T.some(t => t[0] === x) ? [[x, "Wie bisher"]] : []; s.innerHTML = opts([["", "Keine"]].concat(own, T), x); }); show();
  }, show = () => { $("rw2").classList.toggle("hidden", !F.m1.value); if (!F.m1.value) F.m2.value = ""; };
  F.m1.onchange = show; fill(); return fill;
}
const readRem = d => [...new Set([d.m1, d.m2].filter(x => x != null && x !== "").map(Number))];
const remDef = ad => { const x = (cfg().remDef || {})[ad ? "a" : "t"]; return x == null || x === "" ? [] : [+x]; };

// ---------------------------------------------------------------- Zeitpunkte
/** Tage einer freien Erinnerung in [from, to]. rep: { u: d|w|m|y, n: jede n-te, wd: [Wochentage ab Montag = 0] } */
function remDays(r, from, to) {
  const out = new Set(), end = r.till && r.till < to ? r.till : to, add = k => { if (k >= r.d && k >= from && k <= end) out.add(k); }, p = r.rep;
  if (!p) { if (r.d >= from && r.d <= to) out.add(r.d); }
  else if (p.u === "d") { let k = r.d; if (k < from) k = L.addDays(k, Math.ceil(L.diff(k, from) / p.n) * p.n); for (; k <= end; k = L.addDays(k, p.n)) add(k); }
  else if (p.u === "w") { const wd = p.wd && p.wd.length ? p.wd : [(L.wday(r.d) + 7) % 7]; let w = L.monday(r.d); const skip = Math.floor(L.diff(w, from) / 7 / p.n); if (skip > 0) w = L.addDays(w, skip * 7 * p.n); for (; w <= end; w = L.addDays(w, 7 * p.n)) wd.forEach(i => add(L.addDays(w, i))); }
  else { const n = p.n * (p.u === "y" ? 12 : 1); for (let i = 0, k = r.d; k <= end && i < 2000; i++, k = plusMon(r.d, i * n)) add(k); }
  (r.more || []).forEach(k => { if (k >= from && k <= to) out.add(k); });
  return [...out].sort();
}
const rems = () => all("cfg").filter(x => x.rm), forMe = w => !w || w === S.me || (person(w) || {}).kid || !person(w), at0 = (k, h) => new Date(k + "T" + (h || "00:00")).getTime();
const remNext = r => { const t = today(), now = Date.now(); return remDays(r, t, L.addDays(t, 800)).find(k => at0(k, r.h) > now) || ""; };
const SPAN = { d: ["Tag", "Tage"], w: ["Woche", "Wochen"], m: ["Monat", "Monate"], y: ["Jahr", "Jahre"] };
function remText(r) {
  const p = r.rep; if (!p) return (r.more || []).length ? "an " + (r.more.length + 1) + " Tagen" : ""; const wd = p.u === "w" && p.wd && p.wd.length ? p.wd : null;
  const a = wd && wd.length === 7 && p.n === 1 ? "täglich" : wd && p.n === 1 && wd.join() === "0,1,2,3,4" ? "montags bis freitags" : p.n === 1 ? { d: "täglich", w: "jede Woche", m: "jeden Monat", y: "jedes Jahr" }[p.u] : "alle " + p.n + " " + SPAN[p.u][1];
  return a + (wd && !/täglich|montags/.test(a) ? " am " + wd.map(i => L.WD[i]).join(", ") : "") + (r.till ? " bis " + L.dm(r.till) + r.till.slice(0, 4) : "");
}
/** Zeitpunkt eines Termins minus Minuten, bei ganztägigen in Ortszeit gerechnet (Zeitumstellung) */
const remAt = (e, m) => { if (!e.ad) return new Date(e.s).getTime() - m * 6e4; const p = e.s.split("-"); return new Date(+p[0], p[1] - 1, +p[2], 0, -m).getTime(); };
const relDay = (from, k) => { const n = L.diff(from, k); return n === 0 ? "heute" : n === 1 ? "morgen" : L.wdm(k); };

const REMIND = (() => {
  const set = () => Object.assign({ wk: true, wkAt: "16:00" }, S.rm), can = () => !!(NATIVE && NATIVE.remind), web = () => !NATIVE && "Notification" in window;
  const allowed = () => { if (can()) { try { return !!JSON.parse(NATIVE.setup()).notif; } catch (e) { return false; } } return web() && Notification.permission === "granted"; };
  /** Alles, was dieses Gerät in den nächsten Tagen melden soll: { id, at, to, t, x, go }; nach „to“ ist die Meldung nicht mehr nötig */
  function list(days) {
    if (!S.me) return []; const now = Date.now(), t = today(), end = now + days * 864e5, out = [], add = (id, at, to, tt, x, go) => { if (to > now && at < end) out.push({ id: id + "|" + at, at, to, t: tt, x, go }); };
    S.events.forEach(e => { const x = evMore(evKey(e)); if (!x || !x.m.length || !forMe(evWho(e))) return; x.m.forEach(m => { const at = remAt(e, m), k = L.evFrom(e); add(e.id, at, e.ad ? at0(L.addDays(L.evTo(e), 1)) : new Date(e.e).getTime(), e.t, [relDay(L.keyOf(new Date(at)), k) + (e.ad ? "" : ", " + time(e.s) + " Uhr"), e.loc].filter(Boolean).join(", "), "kal:" + k); }); });
    rems().filter(r => forMe(r.who)).forEach(r => remDays(r, L.addDays(t, -1), L.addDays(t, days)).forEach(k => { const at = at0(k, r.h); add(r.id, at, at + 432e5, r.t, r.note || "Erinnerung", "mehr:erinnern"); }));
    all("todo").filter(x => forMe(x.who)).forEach(x => todoAts(x).forEach(at => { const k = L.keyOf(new Date(at)); add(x.id, at, at + 216e5, x.title, x.due < k ? "To-do, seit gestern fällig" : "To-do, fällig " + relDay(k, x.due), "listen:todo"); if (out.length && out[out.length - 1].id === x.id + "|" + at) out[out.length - 1].c = 1; }));
    const w = set(); if (w.wk) for (let i = 0; i < 4; i++) { const sun = L.addDays(L.monday(t), 6 + 7 * i), at = at0(sun, w.wkAt), o = overview(L.addDays(sun, 1), 7); add("woche", at, at0(L.addDays(sun, 1)), "Eure nächste Woche", o.sec.map(s => s.n + ": " + s.count).join(", ") + ". Tippen zum Ansehen und Vorlesen.", "mehr:woche"); }
    if (w.pl !== false && window.PFLANZEN) PFLANZEN.rem(Math.min(days, 21)).forEach(p => { const at = at0(p.k, w.plAt || "10:00"); add("pflanzen", at, at + 432e5, p.t, p.x, "mehr:pflanzen"); });
    if (window.JUBEL) JUBEL.rem(Math.min(days, 60)).concat(FREI.rem(Math.min(days, 60))).forEach(p => add(p.id, p.at, p.at + 432e5, p.t, p.x, p.go));
    if (window.KEEP) KEEP.rem().forEach(p => { const at = at0(p.k, "10:00"); add("bon" + p.id, at, at + 432e5, p.t, p.x, "mehr:aufheben"); });
    return out.sort((a, b) => a.at - b.at);
  }
  // ---- Handy: Liste übergeben, sobald sich etwas geändert hat
  let timer = null, last = ""; const push = () => { clearTimeout(timer); if (DEMO || !can()) return; const j = JSON.stringify(list(60).slice(0, 300)); if (j !== last) { last = j; NATIVE.remind(j); } };
  const soon = () => { if (can() && !BG) { clearTimeout(timer); timer = setTimeout(push, 500); } };
  // ---- Browser: nur solange die App offen ist
  let seen = Date.now(); async function tick() {
    if (DEMO || NATIVE || !S.me) return; const a = seen, b = Date.now(); seen = b; const X = list(1).filter(x => x.at > a && x.at <= b && b - x.at < 36e5);
    for (const x of X) { if (allowed()) { const o = { body: x.x, tag: x.id, icon: "icon-192.png", lang: "de", data: { go: x.go } }; try { const r = await (navigator.serviceWorker && navigator.serviceWorker.getRegistration()); if (r) await r.showNotification(x.t, o); else new Notification(x.t, o); continue; } catch (e) { /* dann in der App zeigen */ } } toast(x.t + ", " + x.x, 15000); }
  }
  async function ask() { if (can()) return NATIVE.fix("notif"); if (web()) { try { await Notification.requestPermission(); } catch (e) { /* abgelehnt */ } render(); } }
  /** Beim ersten Einstellen gleich um die Erlaubnis bitten */
  const need = () => { if (!DEMO && (can() || web() && Notification.permission === "default") && !allowed()) ask(); };
  const open = s => { const [tab, sub] = String(s || "").split(":"); if (tab === "kal" && L.isDay(sub)) { V.day = sub; V.y = +sub.slice(0, 4); V.m = +sub.slice(5, 7) - 1; go("kal"); } else if (tab === "listen") { V.list = sub || "shop"; go("listen"); } else if (tab === "mehr" && PAGES[sub]) { if (sub === "woche") V.ow = null; go("mehr", sub); } };
  if (navigator.serviceWorker) navigator.serviceWorker.addEventListener("message", e => { if (e.data && e.data.go) open(e.data.go); });
  return { list, push, soon, tick, ask, need, open, allowed, can, web, set, save: x => { S.rm = Object.assign(set(), x); save(); render(); } };
})();
window.__go = s => REMIND.open(s);

// ---------------------------------------------------------------- To-dos: Frist mit einem Tipp, Erinnerung von selbst
/** k: Ende des Tages, m: Ende der Woche, l: Ende des Monats. Ist davon kaum noch etwas übrig, zählt der nächste Tag, die nächste Woche oder der nächste Monat. */
function termDay(k, now) {
  now = now || new Date(); const t = L.keyOf(now); if (k === "k") return now.getHours() >= 20 ? L.addDays(t, 1) : t;
  if (k === "m") return L.addDays(L.monday(t), L.wday(t) === 6 ? 13 : 6);
  const end = monEnd(t); return L.diff(t, end) < 7 ? monEnd(L.mAdd(t.slice(0, 7), 1) + "-01") : end;
}
const TERMS = [["k", "Kurzfristig"], ["m", "Mittelfristig"], ["l", "Langfristig"]];
const termBtns = (attr, on) => TERMS.map(x => `<button type="button" class="chip" data-${attr}="${x[0]}"${on ? ` aria-pressed="${on === termDay(x[0])}"` : ""}>${x[1]}<small>bis ${esc(rel(termDay(x[0])))}</small></button>`).join("");
/** Wann an ein To-do erinnert wird: am Vortag um 18 Uhr, am letzten Tag um 10 und 18 Uhr, bei langer Frist auch eine Woche vorher, danach einmal am nächsten Tag um 10 Uhr */
function todoAts(x) {
  if (x.done || !x.due || x.mute) return []; const from = x.at || 0, born = from ? L.keyOf(new Date(from)) : "", A = [[-1, "18:00"], [0, "10:00"], [0, "18:00"], [1, "10:00"]]; if (born && L.diff(born, x.due) >= 14) A.unshift([-7, "18:00"]);
  const out = A.map(a => at0(L.addDays(x.due, a[0]), a[1])).filter(at => at > from); if (born === x.due && from >= at0(x.due, "18:00") && from < at0(x.due, "20:00")) out.unshift(at0(x.due, "21:00")); return out;
}

// ---------------------------------------------------------------- Seite
/** pre: Vorgaben für eine neue Erinnerung */
function remSheet(r, pre) {
  const x = r || Object.assign({ rm: 1, t: "", d: today(), h: String(Math.min(23, new Date().getHours() + 1)).padStart(2, "0") + ":00", who: S.me }, pre), p = x.rep, mode = !p ? (x.more || []).length ? "list" : "" : p.u === "w" && p.n === 1 ? "w" : p.u !== "w" && p.n === 1 ? p.u : "n", wd = p && p.wd || [L.wday(x.d)]; let more = (x.more || []).slice();
  form(r ? "Erinnerung ändern" : "Neue Erinnerung", `<label class="f">Woran<input type="text" name="t" id="rt" required maxlength="200" autocomplete="off" value="${esc(x.t)}"></label>
    <div class="two"><label class="f">Tag<input type="date" name="d" required value="${esc(x.d)}"></label><label class="f">Uhrzeit<input type="time" name="h" required value="${esc(x.h)}"></label></div>
    <label class="f">Wiederholen<select name="mode">${opts([["", "Einmal"], ["d", "Täglich"], ["w", "Wöchentlich, an bestimmten Tagen"], ["m", "Jeden Monat"], ["y", "Jedes Jahr"], ["n", "In eigenem Abstand"], ["list", "An einzelnen Tagen"]], mode)}</select></label>
    <div class="chips wrap" id="r1" role="group" aria-label="Wochentage">${L.WD.map((n, i) => `<button type="button" class="chip" data-wd="${i}" aria-pressed="${wd.includes(i)}" aria-label="${L.WDL[i]}">${n}</button>`).join("")}</div>
    <div class="two" id="r2"><label class="f">Alle<input type="number" name="n" min="2" max="99" inputmode="numeric" value="${p && p.n > 1 ? p.n : 2}"></label><label class="f">Einheit<select name="u">${opts(Object.keys(SPAN).map(k => [k, SPAN[k][1]]), p ? p.u : "w")}</select></label></div>
    <div id="r3"><div class="chips wrap" id="r4"></div><label class="f">Weiterer Tag<input type="date" id="r5"></label></div>
    <label class="f" id="r6">Endet am<input type="date" name="till" value="${esc(x.till)}"><small>Leer lassen, wenn es weiterläuft.</small></label>
    <label class="f">Für wen<select name="who">${whoOpts(x.who)}</select></label><label class="f">Notiz<input type="text" name="note" maxlength="300" autocomplete="off" value="${esc(x.note)}"></label>`, d => {
      const M = d.mode, W = [...$("r1").querySelectorAll('[aria-pressed="true"]')].map(b => +b.dataset.wd), n = Math.max(1, Math.min(99, +d.n || 1)); if (M === "w" && !W.length) { toast("Wähle mindestens einen Wochentag"); return false; }
      const y = { rm: 1, t: d.t.trim(), d: d.d, h: d.h, who: d.who || null, note: d.note.trim(), rep: !M || M === "list" ? null : M === "w" ? { u: "w", n: 1, wd: W } : M === "n" ? { u: d.u, n } : { u: M, n: 1 }, till: M && M !== "list" ? d.till || null : null, more: M === "list" ? [...new Set(more)].filter(k => k !== d.d).sort() : null };
      if (!remNext(y)) { toast("Der Zeitpunkt ist schon vorbei"); return false; } put("cfg", y, r ? r.id : "rm" + uid()); REMIND.need(); toast("Erinnerung gespeichert");
    }, r ? () => del(r.id) : null);
  const F = $("ff").elements, days = () => { $("r4").innerHTML = more.sort().map(k => `<button type="button" class="chip" data-off="${k}" aria-label="${esc(L.wdm(k))} entfernen">${esc(L.wdm(k))} ×</button>`).join(""); $("r4").querySelectorAll("[data-off]").forEach(b => { b.onclick = () => { more = more.filter(k => k !== b.dataset.off); days(); }; }); };
  const up = () => { const m = F.mode.value; [["r1", m === "w"], ["r2", m === "n"], ["r3", m === "list"], ["r6", m && m !== "list"]].forEach(a => $(a[0]).classList.toggle("hidden", !a[1])); };
  let own = !!r || !!pre; $("r1").querySelectorAll("button").forEach(b => { b.onclick = () => { own = true; b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true"); }; });
  F.d.onchange = () => { if (!own && F.d.value) $("r1").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", +b.dataset.wd === L.wday(F.d.value))); };
  $("r5").onchange = () => { const k = $("r5").value; if (k && !more.includes(k)) more.push(k); $("r5").value = ""; days(); }; F.mode.onchange = up; up(); days(); if (!r) $("rt").focus();
}
const remRow = (r, k) => `<li><button class="body" data-rem="${esc(r.id)}">${esc(r.t)}<small>${esc([k ? rel(k) + ", " + r.h + " Uhr" : "vorbei", remText(r)].filter(Boolean).join(", "))}</small></button>${whoTag(r.who)}</li>`;
const bindRems = v => v.querySelectorAll("[data-rem]").forEach(b => { b.onclick = () => remSheet(get(b.dataset.rem)); });
/** Heute: was heute noch kommt oder schon dran war */
const remToday = () => { const t = today(), R = rems().filter(r => forMe(r.who) && remDays(r, t, t).length).sort((a, b) => a.h < b.h ? -1 : 1); return R.length ? `${sec("erinnern", "Erinnerungen")}<ul class="list">${R.map(r => remRow(r, t)).join("")}</ul>` : ""; };
PAGES.erinnern = { t: "Erinnerungen", s: () => { const n = rems().filter(r => remNext(r)).length; return n ? n === 1 ? "Eine eigene Erinnerung" : n + " eigene Erinnerungen" : "Einmalig, regelmäßig oder vor Terminen"; }, r: v => {
  const R = rems().map(r => ({ r, k: remNext(r) })), on = R.filter(x => x.k).sort((a, b) => a.k + a.r.h < b.k + b.r.h ? -1 : 1), off = R.filter(x => !x.k), w = REMIND.set(), D = cfg().remDef || {}, ok = REMIND.allowed(), E1 = REMIND.list(14).filter(x => /^kal:/.test(x.go) && x.at > Date.now());
  v.innerHTML = `${!ok && (REMIND.can() || REMIND.web()) && !DEMO ? `<section class="hint"><h3>Mitteilungen sind noch nicht erlaubt</h3><p>Ohne Erlaubnis kann ${NATIVE ? "das Handy" : "der Browser"} nicht erinnern.</p><div class="row"><button class="btn small main" id="ra">Erlauben</button></div></section>` : ""}
    <div class="row"><button class="btn main" id="rn">Neue Erinnerung</button></div>${on.length ? `<ul class="list">${on.map(x => remRow(x.r, x.k)).join("")}</ul>` : '<p class="empty">Hier stehen Erinnerungen, für die du keinen Termin brauchst, zum Beispiel „Filter reinigen“ alle drei Wochen. Fürs Gießen gibt es unter „Zimmerpflanzen“ eigene Vorschläge.</p>'}
    ${off.length ? `<h2>Vorbei</h2><ul class="list">${off.map(x => remRow(x.r, "")).join("")}</ul><div class="row"><button class="btn small" id="rc">Vergangene löschen</button></div>` : ""}
    <h2>To-dos</h2><p>An offene To-dos mit Frist erinnert die App von selbst: am Vortag um 18 Uhr, am letzten Tag um 10 und 18 Uhr und noch einmal am Tag danach. Bei Fristen ab zwei Wochen auch eine Woche vorher. Ohne Frist stehen sie nur im Wochenüberblick.</p>
    <h2>Vor Terminen</h2>${E1.length ? `<ul class="list">${E1.map(x => `<li><button class="body" data-open="${esc(x.go)}">${esc(x.t)}<small>Erinnerung ${esc(rel(L.keyOf(new Date(x.at))) + ", " + time(x.at))} Uhr</small></button></li>`).join("")}</ul>` : '<p class="empty">In den nächsten 14 Tagen keine. Du stellst sie direkt im Termin ein.</p>'}
    <div class="two"><label class="f">Vorgabe für neue Termine<select id="d1">${opts([["", "Keine"]].concat(BEFORE), D.t)}</select></label><label class="f">Vorgabe für ganztägige<select id="d2">${opts([["", "Keine"]].concat(BEFOREAD), D.a)}</select></label></div>
    <h2>Wochenüberblick</h2><label class="c"><input type="checkbox" id="w1"${w.wk ? " checked" : ""}> <span>Sonntags auf die nächste Woche hinweisen<small>Gilt für dieses Gerät.</small></span></label>${w.wk ? `<label class="f">Uhrzeit<input type="time" id="w2" value="${esc(w.wkAt)}"></label>` : ""}<div class="row"><button class="btn" id="w3">Überblick öffnen</button></div>
    <h2>So wirst du erinnert</h2><p>${REMIND.can() ? "Dieses Handy meldet sich auch bei geschlossener App. Was ihr auf anderen Geräten eintragt, holt es sich " + (NATIVE.os === "ios" ? "ab und zu im Hintergrund" : "etwa alle drei Stunden") + " und immer, wenn du die App öffnest." : NATIVE ? "Diese Fassung der App kann noch nicht selbst erinnern." : "Im Browser kommen Erinnerungen nur, solange die App offen ist. Von selbst melden kann sich die installierte App auf dem Handy."}</p>
    ${REMIND.can() || ok ? '<div class="row"><button class="btn" id="rp">Probe in 10 Sekunden</button></div>' : ""}
    ${S.conn ? `<label class="c"><input type="checkbox" id="g1"${cfg().gRem ? " checked" : ""}${S.srvRem ? "" : " disabled"}> <span>Google Kalender soll auch erinnern<small>${S.srvRem ? "Für Geräte ohne installierte Familien-App, zum Beispiel ein iPhone mit der App Google Kalender. Schalte auf Handys mit dieser App die Mitteilungen von Google Kalender aus, sonst kommt die Erinnerung doppelt." : "Dafür muss im Google-Teil das neue Code.gs stehen. Bis dahin meldet Google Kalender Termine nach seiner eigenen Voreinstellung. Schalte seine Mitteilungen auf diesem Handy aus, wenn es doppelt klingelt."}</small></span></label>` : ""}`;
  $("rn").onclick = () => remSheet(null); bindRems(v); if ($("ra")) $("ra").onclick = REMIND.ask; if ($("rc")) $("rc").onclick = () => { if (confirm("Vergangene Erinnerungen löschen?")) putMany(off.map(x => ({ id: x.r.id, del: true }))); };
  v.querySelectorAll("[data-open]").forEach(b => { b.onclick = () => REMIND.open(b.dataset.open); });
  $("d1").onchange = $("d2").onchange = () => { const c = cfg(); c.remDef = { t: $("d1").value, a: $("d2").value }; put("cfg", c, "cfg"); };
  $("w1").onchange = () => { REMIND.save({ wk: $("w1").checked }); if (REMIND.set().wk) REMIND.need(); }; if ($("w2")) $("w2").onchange = () => { if ($("w2").value) REMIND.save({ wkAt: $("w2").value }); }; $("w3").onclick = () => REMIND.open("mehr:woche");
  if ($("rp")) $("rp").onclick = () => { if (REMIND.can()) NATIVE.remindTest(); else setTimeout(() => { navigator.serviceWorker.getRegistration().then(r => r ? r.showNotification("Probe", { body: "So sieht eine Erinnerung aus." }) : new Notification("Probe")); }, 10000); toast("Gleich kommt eine Probe. Du kannst die App dafür " + (NATIVE ? "schließen." : "in den Hintergrund legen."), 5000); };
  if ($("g1")) $("g1").onchange = () => { const c = cfg(); c.gRem = $("g1").checked; put("cfg", c, "cfg"); allToGoogle(); toast("Gespeichert"); };
} };
