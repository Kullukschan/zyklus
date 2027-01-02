/* Familie – Oberfläche, Speicher und Abgleich mit dem Google-Teil. Gesundheitsthemen stehen in health.js. */
"use strict";
const L = window.FL, NATIVE = window.FamNative || null, STORE = "familie-v1";
/** Vom Handy im Hintergrund gestartet: nur abgleichen und Erinnerungen stellen, nichts anzeigen */
const BG = !!NATIVE && location.hash === "#bg";
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
const today = () => L.keyOf(new Date());
const time = d => new Date(d).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
const MON = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const COLORS = ["#0f766e", "#c2410c", "#6d4bb5", "#1d6fb8", "#a21d53", "#4d7c0f"];

// ------------------------------------------------------------------ Speicher
const EMPTY = { conn: null, me: null, rev: 0, items: {}, cals: [], events: [], win: null, arch: {}, archC: "", td: null, hist: [], histAt: "", out: [], synced: 0, err: "", claude: "", haus: null, tz: "", rm: null, srvRem: false };
let S = Object.assign({}, EMPTY), DEMO = false;
function load() { try { const x = JSON.parse(localStorage.getItem(STORE)); if (x) S = Object.assign({}, EMPTY, x); } catch (e) { /* beschädigt: leer beginnen */ } }
function save() { if (DEMO) return; REMIND.soon(); try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { toast("Der Speicher des Browsers ist voll"); } }
/** Kopie eines Eintrags; Ausgaben, feste Posten und Budgets tragen dabei immer den heutigen Namen ihres Bereichs */
const copyOf = (id, i) => { const o = Object.assign({ id }, i.data); if (o.cat && L.OLDCAT[o.cat]) o.cat = L.catNow(o); if (i.type === "bill") return L.billIn(o); return o.pos && i.type === "money" ? BELEG.old(o) : o; };
const all = type => Object.keys(S.items).filter(k => S.items[k].type === type).map(k => copyOf(k, S.items[k]));
const get = id => S.items[id] ? copyOf(id, S.items[id]) : null;
const cfg = () => get("cfg") || { cals: {} };
const persons = () => all("person").sort((a, b) => (a.pos || 0) - (b.pos || 0));
const person = id => id ? get(id) : null;
const pname = id => { const p = person(id); return p ? p.name : ""; };
const bubble = id => { const p = person(id); return p ? `<span class="who" style="--c:${esc(p.color)}" title="${esc(p.name)}">${esc(p.name.slice(0, 1).toUpperCase())}</span>` : ""; };

function put(type, data, id) {
  id = id || data.id || uid(); let d = Object.assign({}, data); delete d.id; if (type === "todo") d = TODOCAL.onPut(id, d); if (type === "bill") d = L.billOut(d);
  S.items[id] = { type, data: d }; queue({ op: "put", id, type, data: d }); return id;
}
/** viele Einträge auf einmal speichern oder löschen, mit nur einer Anzeige und einem Abgleich */
function putMany(list) { list = list.map(o => o.type === "bill" && !o.del ? Object.assign({}, o, { data: L.billOut(o.data) }) : o); list.forEach(o => { if (o.del) TODOCAL.onDel(o.id); if (o.del) delete S.items[o.id]; else S.items[o.id] = { type: o.type, data: o.data }; }); const ids = new Set(list.map(o => o.id)); S.out = S.out.filter(x => !(x.op === "put" && ids.has(x.id) && !x.sent)).concat(list.map(o => o.del ? { op: "put", id: o.id, del: true } : { op: "put", id: o.id, type: o.type, data: o.data })); save(); render(); syncSoon(); }
function del(id) { TODOCAL.onDel(id); delete S.items[id]; queue({ op: "put", id, del: true }); }
function queue(o) {
  // mehrere Änderungen am selben Eintrag zusammenfassen, außer sie sind schon unterwegs
  if (o.op === "put") S.out = S.out.filter(x => !(x.op === "put" && x.id === o.id && !x.sent));
  S.out.push(o); save(); render(); syncSoon();
}

// ------------------------------------------------------------------ Abgleich
let timer = null, busy = false, again = false, lastCal = 0;
function syncSoon(ms) { clearTimeout(timer); timer = setTimeout(() => sync(), ms == null ? 700 : ms); }
async function call(body) {
  const r = await fetch(S.conn.url, { method: "POST", body: JSON.stringify(Object.assign({ t: S.conn.token }, body)), redirect: "follow", credentials: "omit" });
  if (!r.ok) throw new Error("Google antwortet mit Fehler " + r.status);
  const t = await r.text(); let j;
  try { j = JSON.parse(t); } catch (e) { throw new Error("Unter der Adresse antwortet nicht der Google-Teil. Ist die Web-App für „Jeder“ freigegeben?"); }
  if (!j.ok) { const e = new Error(j.msg || "Unbekannter Fehler"); e.code = j.code; throw e; }
  return j;
}
/** Kennt der Google-Teil diese Art Eintrag schon? Neue Arten warten, bis das neue Code.gs eingefügt ist, statt verloren zu gehen. */
const OLDTYPES = ["person", "cfg", "shop", "todo", "chore", "meal", "recipe", "friend", "share", "money", "bill", "budget", "goal", "stock", "use", "dish", "alias", "work"];
const knows = t => (S.types || OLDTYPES).includes(t), ready = () => S.out.filter(o => o.op !== "put" || !o.type || knows(o.type));
const calIds = () => { const c = cfg().cals || {}; return Object.keys(c).filter(k => c[k].on); };
async function sync(manual) {
  if (DEMO || !S.conn) return;
  if (busy) { again = true; return; }
  busy = true; clearTimeout(timer); head(); let news = false; const err0 = S.err;
  const ops = []; let evs = 0; for (const o of ready()) { if (ops.length >= 200 || o.op !== "put" && ++evs > 40) break; ops.push(o); } // Kalenderänderungen dauern bei Google länger, deshalb höchstens 40 auf einmal
  ops.forEach(o => { o.sent = true; });
  const wantCal = manual || ops.some(o => o.op !== "put" || o.id === "cfg") || Date.now() - lastCal > 18e4;
  try {
    const ids = calIds(), body = { a: "sync", since: S.rev, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, ops: ops.map(o => { const x = Object.assign({}, o); delete x.sent; return x; }) };
    if (wantCal) body.cal = { from: L.addDays(today(), -45), to: L.addDays(today(), 200), cals: ids.length ? ids : null };
    const r = await call(body);
    const seen = stand(); AUTO = true; S.out = S.out.filter(o => ops.indexOf(o) < 0);
    const open = {}; S.out.forEach(o => { if (o.op === "put") open[o.id] = 1; });
    if (r.full) Object.keys(S.items).forEach(k => { if (!open[k]) delete S.items[k]; });
    r.items.forEach(i => { if (window.OWN) OWN.take(i); if (open[i.id]) return; if (i.del) delete S.items[i.id]; else S.items[i.id] = { type: i.type, data: i.data }; });
    S.rev = r.rev; S.tz = r.tz; S.types = r.types || null; const fresh = r.rem && !cfg().gv; S.srvRem = !!r.rem;
    if (ops.some(o => o.op !== "put")) Object.values(S.arch).forEach(x => { x.at = 0; });
    if (r.events) { S.win = { from: body.cal.from, to: body.cal.to }; S.events = TODOCAL.sift(r.events, S.win); S.cals = r.cals; lastCal = Date.now(); S.out.forEach(applyEv); Object.keys(archErr).forEach(k => { delete archErr[k]; }); firstCals(); }
    if (fresh && S.items.cfg) { const c = cfg(); c.gv = 1; put("cfg", c, "cfg"); allToGoogle(); }
    followPeople(); S.err = r.calError || ""; S.synced = Date.now(); movePlaces();
    const errs = TODOCAL.errors(r.errors); if (errs.length) toast("Nicht gespeichert: " + errs[0].msg, 6000); TODOCAL.step(); TAGS.seed(); AUTO = false; news = seen !== stand();
    if (wantCal && S.histAt !== today()) { const h = await call({ a: "hist", cals: calIds().length ? calIds() : null }); S.hist = TODOCAL.sift(h.hist); S.histAt = today(); news = true; }
    if (manual) toast("Alles auf dem neuesten Stand");
  } catch (e) {
    AUTO = false; ops.forEach(o => { delete o.sent; });
    S.err = navigator.onLine === false || e instanceof TypeError ? "Keine Verbindung. Änderungen werden später übertragen." : e.message;
    if (manual) toast(S.err, 5000);
  }
  if (window.OWN && Date.now() - S.synced < 3000) { save(); await OWN.run(); }
  busy = false; save(); if (manual || news || S.err !== err0 || Date.now() - DRAWN > 6e5) quiet(render); else head(); if (!BG) ALBUM.tick(); if (Date.now() - S.synced < 9000) BACKUP.tick();
  if (again || (ready().length && !S.err)) { again = false; syncSoon(200); } // große Importe gehen in mehreren Paketen
}
/** beim ersten Verbinden den Hauptkalender auswählen */
function firstCals() {
  if (calIds().length || !S.cals.length || !S.me) return;
  const m = S.cals.find(c => c.primary) || S.cals[0];
  const c = cfg(); c.cals = { [m.id]: { on: true, who: S.me } }; put("cfg", c, "cfg");
}
function applyEv(o) {
  if (TG.MARK.test(o.id)) return; // To-dos stehen in der App schon selbst
  if (o.op === "evDel") {
    const e = calEvents().find(x => x.id === o.id && x.cal === o.cal), rec = o.all && e && e.rec, left = a => a.filter(x => !(x.cal === o.cal && (x.id === o.id || (rec && x.rec === rec))));
    S.events = left(S.events); Object.values(S.arch).forEach(m => { m.ev = left(m.ev); });
  } else if (o.op === "evPut") {
    const v = o.ev, ev = { id: o.id, cal: o.toCal || o.cal, t: v.t || "(ohne Titel)", ad: !v.t1, loc: v.loc || undefined, desc: v.desc || undefined,
      s: v.t1 ? new Date(v.d1 + "T" + v.t1).toISOString() : v.d1, e: v.t1 ? new Date(v.d2 + "T" + v.t2).toISOString() : L.addDays(v.d2, 1) };
    const old = calEvents().find(x => x.id === o.id && x.cal === o.cal), same = x => x.id === o.id && x.cal === o.cal; if (old) ev.rec = old.rec;
    S.events = S.events.filter(x => !same(x)).concat(ev); Object.values(S.arch).forEach(m => { m.ev = m.ev.filter(x => !same(x)); if (L.evFrom(ev) <= m.to && L.evTo(ev) >= m.from) m.ev.push(ev); });
  }
}
/* Der Abgleich holt nur die Zeit rund um heute. Ältere und spätere Monate lädt der Kalender beim Blättern nach und merkt sich die zuletzt angesehenen in S.arch: { "2026-03": { at, from, to, ev } }. */
const evWin = () => S.win || { from: L.addDays(today(), -45), to: L.addDays(today(), 200) };
/** Alle bekannten Termine. Innerhalb des Abgleichs gilt nur dessen Stand, sonst der zuletzt geladene Monat. */
function calEvents() {
  const w = evWin(), K = Object.values(S.arch).sort((a, b) => b.at - a.at); if (!K.length) return S.events;
  const seen = new Set(S.events.map(e => e.cal + "|" + e.id)), out = S.events.slice();
  K.forEach(m => m.ev.forEach(e => { const k = e.cal + "|" + e.id; if (seen.has(k) || !(L.evTo(e) < w.from || L.evFrom(e) > w.to)) return; seen.add(k); out.push(e); })); return out;
}
const fetchEvents = async (from, to) => { const ids = calIds(), r = await call({ a: "sync", since: S.rev, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, ops: [], cal: { from, to, cals: ids.length ? ids : null } }); if (!r.events) throw new Error(r.calError || "Der Kalender antwortet nicht"); return TODOCAL.sift(r.events); };
let archT = null, archBusy = ""; const archErr = {};
/** Zeitraum, den das Monatsbild zeigt */
const monthSpan = () => { const f = V.y + "-" + String(V.m + 1).padStart(2, "0") + "-01", last = L.addDays(L.addDays(f, 31).slice(0, 8) + "01", -1); return { ym: f.slice(0, 7), from: L.monday(f), to: L.addDays(L.monday(last), 6) }; };
/** Zustand des gezeigten Monats: "" vollständig, "lädt", "fehlt" oder eine Fehlermeldung. Stößt das Nachladen an. */
function archState() {
  const m = monthSpan(), w = evWin(), c = JSON.stringify(calIds()); if (DEMO || !S.conn || m.from >= w.from && m.to <= w.to) return "";
  if (S.archC !== c) { S.arch = {}; S.archC = c; } const have = S.arch[m.ym]; if (have && Date.now() - have.at < 6e5) return "";
  if (archErr[m.ym]) return have ? "" : archErr[m.ym]; if (archBusy !== m.ym) { clearTimeout(archT); archT = setTimeout(() => archLoad(m, c), 300); } return have ? "" : "lädt";
}
async function archLoad(m, c) {
  if (archBusy) return; archBusy = m.ym; const conn = S.conn;
  try { const ev = await fetchEvents(m.from, m.to); if (S.conn === conn && c === JSON.stringify(calIds())) { S.arch[m.ym] = { at: Date.now(), from: m.from, to: m.to, ev }; S.out.forEach(applyEv); Object.keys(S.arch).sort((a, b) => S.arch[b].at - S.arch[a].at).slice(18).forEach(k => { delete S.arch[k]; }); save(); } }
  catch (e) { archErr[m.ym] = navigator.onLine === false || e instanceof TypeError ? "Keine Verbindung. Dieser Monat ist auf diesem Gerät noch nicht geladen." : e.message; }
  archBusy = ""; if (V.tab === "kal" && !DRAG) quiet(render);
}
function evOp(o) { if (o.op === "evDel") { const e = calEvents().find(x => x.id === o.id && x.cal === o.cal), k = o.all && e && e.rec || o.id; if (evMore(k)) del(evItem(k)); } applyEv(o); queue(o); }

// ------------------------------------------------------------------ kleine Helfer
let toastT;
function toast(m, ms) { const t = $("toast"); t.textContent = m; t.classList.remove("hidden"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add("hidden"), ms || 2600); }
let sheetFrom = null, sheetGuard = false;
/** Tippen daneben, Escape und Zurück: bei langen Eingaben erst nachfragen */
function leaveSheet() { if (sheetGuard && !confirm("Eingaben verwerfen?")) return; closeSheet(); }
/** Schließen ohne Knopf: Dann genügt schon eine einzige Eingabe für die Nachfrage */
function straySheet() { if (sheetAt.typed || dirty($("sheet"))) sheetGuard = true; leaveSheet(); }
const sheetAt = { t: 0, down: false, typed: false };
function sheet(html, mount) {
  sheetGuard = false;
  if ($("modal").classList.contains("hidden")) { sheetFrom = document.activeElement; sheetAt.t = Date.now(); } sheetAt.typed = false; sheetAt.down = false;
  $("sheet").innerHTML = html; $("modal").classList.remove("hidden"); $("sheet").scrollTop = 0;
  $("sheet").querySelectorAll("[data-x]").forEach(b => { b.onclick = leaveSheet; });
  if (mount) mount($("sheet"));
}
// Browser und iPhone legen die Tastatur über die Seite. Die Maske endet dann an der Tastatur, damit die Knöpfe unten sichtbar bleiben.
if (window.visualViewport) { const vv = window.visualViewport, fit = () => { const m = $("modal").style, on = vv.scale < 1.01 && innerHeight - vv.height > 80; m.top = on ? vv.offsetTop + "px" : ""; m.height = on ? vv.height + "px" : ""; m.bottom = on ? "auto" : ""; }; vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit); }
function closeSheet() { sheetGuard = false; if (window.VOICE) VOICE.stop(); $("modal").classList.add("hidden"); $("sheet").innerHTML = ""; if (sheetFrom && sheetFrom.isConnected) sheetFrom.focus({ preventScroll: true }); }
// Nur ein Tipp, der neben der Maske anfängt und endet, schließt sie. Sonst schlösse sie sich beim Markieren von Text, beim Doppeltipp auf den Knopf davor oder wenn die Tastatur sie verschiebt.
$("modal").addEventListener("pointerdown", e => { sheetAt.down = e.target === $("modal") && Date.now() - sheetAt.t > 600; });
$("modal").addEventListener("click", e => { const own = sheetAt.down; sheetAt.down = false; if (own && e.target === $("modal")) straySheet(); });
$("sheet").addEventListener("click", e => { if (e.target.closest("form [aria-pressed]")) sheetAt.typed = true; });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !e.isComposing && !$("modal").classList.contains("hidden")) straySheet(); });

// ------------------------------------------------------------------ Anzeige von allein erneuern, ohne beim Eintragen zu stören
/* Der Abgleich und das Handy melden Neues, während jemand etwas eintippt oder aufgeklappt hat. quiet(render) zeichnet dann erst neu, wenn nichts mehr offen ist. Was jemand selbst auslöst, zeichnet sofort. */
let AUTO = false, LATE = false, DRAWN = 0, lastTouch = 0, lateT = null; const PICK = /^(checkbox|radio|button|submit|range|color)$/;
function quiet(f) { const was = AUTO; AUTO = true; try { return f(); } finally { AUTO = was; } }
/** Was die Seite aus dem Abgleich zeigt. Bleibt es gleich, muss sie nicht neu gezeichnet werden. */
const stand = () => JSON.stringify([S.rev, S.events, S.cals, S.types, S.srvRem]);
/** Steht in root etwas, das jemand eingetippt oder umgestellt und noch nicht gespeichert hat? */
function dirty(root) { return [...root.querySelectorAll("input, textarea, select")].some(x => x.dataset.typed && (x.type === "file" ? !x.files.length : x.tagName === "SELECT" ? [...x.options].some(o => o.selected !== o.defaultSelected) && !(x.selectedIndex === 0 && ![...x.options].some(o => o.defaultSelected)) : x.type === "checkbox" || x.type === "radio" ? x.checked !== x.defaultChecked : x.value !== x.defaultValue)); }
function held() {
  const v = $("view"), a = document.activeElement, n = Date.now() - lastTouch; if (n < 700) return true;
  return dirty(v) || v.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && !PICK.test(a.type) && n < 6e4;
}
function whenFree() { clearTimeout(lateT); if (LATE) lateT = setTimeout(() => { if (LATE && held()) whenFree(); else if (LATE) quiet(render); }, 800); }
["input", "change"].forEach(n => document.addEventListener(n, e => { if (e.isTrusted && e.target.dataset) { e.target.dataset.typed = 1; lastTouch = Date.now(); } }, true));
["pointerdown", "keydown", "wheel", "touchmove"].forEach(n => document.addEventListener(n, () => { lastTouch = Date.now(); }, { capture: true, passive: true }));
document.addEventListener("click", e => { const t = e.target; if (t.type === "file") { t.dataset.typed = 1; setTimeout(() => { delete t.dataset.typed; }, 6e5); } }, true);
/** Aufgeklapptes bleibt beim Neuzeichnen derselben Seite aufgeklappt */
const DET = { page: "", M: new WeakMap() }, detKey = d => { const s = d.querySelector("summary"); return d.id || (s ? s.textContent.replace(/\d+/g, "#") : ""); };
const fd = f => Object.fromEntries(new FormData(f));
async function copy(t, msg) {
  try { await navigator.clipboard.writeText(t); toast(msg || "Kopiert"); return true; }
  catch (e) { sheet(`<h2>Bitte selbst kopieren</h2><textarea id="cp" readonly rows="10">${esc(t)}</textarea><div class="row"><button class="btn" data-x>Fertig</button></div>`, () => { $("cp").select(); }); return false; }
}
const opts = (a, v) => a.map(x => `<option value="${esc(x[0])}"${String(x[0]) === String(v == null ? "" : v) ? " selected" : ""}>${esc(x[1])}</option>`).join("");
/** Wem etwas gehört: eine Person oder „Gemeinsam“. Gemeinsam heißt im Speicher: keine Person. Es ist eine Zuordnung, kein Konto und kein Gerät. */
const wname = id => pname(id) || "Gemeinsam", whoOpts = v => opts(persons().map(p => [p.id, p.name]).concat([["", "Gemeinsam"]]), person(v) ? v : "");
/** Filter w: "" alles, "g" gemeinsam (keiner der beiden Personen zugeordnet), sonst eine Person */
const ofWho = (x, w) => !w || (w === "g" ? !adults().some(p => p.id === x.who) : x.who === w), whoKey = w => w === "g" || person(w) ? w : "";
const whoChips = (w, key, rest) => `<div class="chips wrap" role="group" aria-label="Für wen?">${(rest ? [["", rest]] : []).concat(adults().map(p => [p.id, p.name]), [["g", "Gemeinsam"]]).map(p => `<button type="button" class="chip" data-${key}="${esc(p[0])}" aria-pressed="${p[0] === w}">${esc(p[1])}</button>`).join("")}</div>`;
/** Zeichen am Zeilenende: die Person oder beide Farben für gemeinsam */
const whoTag = id => bubble(id) || (adults().length > 1 ? `<span class="duo" role="img" aria-label="Gemeinsam" title="Gemeinsam">${adults().slice(0, 2).map(p => `<i style="--c:${esc(p.color)}"></i>`).join("")}</span>` : "");
/** Vorgabe für neue Ausgaben, auf diesem Gerät gemerkt: Person oder null für gemeinsam */
const defWho = () => { let k = ""; try { k = localStorage.getItem("familie-wer") || ""; } catch (e) { /* kein Speicher */ } return k === "g" ? null : person(k) ? k : S.me; }, setDefWho = k => { try { localStorage.setItem("familie-wer", k); } catch (e) { /* gilt dann nur jetzt */ } };
const rel = k => { const d = L.diff(today(), k); return d === 0 ? "heute" : d === 1 ? "morgen" : d === -1 ? "gestern" : L.wdm(k); };
const calColor = e => { const p = person(evWho(e)); return p ? p.color : (S.cals.find(x => x.id === e.cal) || {}).color || "#5d6d6a"; };

// ------------------------------------------------------------------ Navigation
const TABS = [["heute", "Heute"], ["kal", "Kalender"], ["listen", "Listen"], ["essen", "Essen"], ["mehr", "Mehr"]];
const V = { tab: "heute", sub: "", list: "shop", y: 0, m: 0, day: "", mon: "" };
function go(tab, sub) { V.tab = tab; V.sub = sub || ""; render(); scrollTo(0, 0); }
window.__onBack = () => {
  if (WACH.stop()) return true;
  if (!$("modal").classList.contains("hidden")) { straySheet(); return true; }
  if (V.sub) { go(V.tab); return true; }
  if (V.tab !== "heute") { go("heute"); return true; }
  return false;
};
const PAGES = {}; // Unterseiten von „Mehr“; health.js ergänzt weitere

function head(title, extra) {
  if (BG) return;
  if (title) { head.t = title; head.x = extra || ""; head.k = V.tab === "mehr" && V.sub || ""; }
  const n = S.out.length, st = DEMO ? "Beispieldaten" : !S.conn ? "Nur auf diesem Gerät" : busy ? "Wird abgeglichen …" : S.err ? esc(S.err) : S.synced ? "Abgeglichen um " + time(S.synced) : "";
  $("top").innerHTML = `<div class="hd">${head.k ? badge(head.k) : ""}<h1>${esc(head.t || "Familie")}</h1>${DEMO || S.me ? `<button id="hs" aria-label="Scannen und fotografieren">${svg("scan")}<span>Scannen</span></button>` : ""}</div><div class="sub"><span>${st}${n && !busy && S.conn ? " · " + n + " offen" : ""}</span>${S.conn && !busy && !DEMO ? '<button id="now">Jetzt abgleichen</button>' : ""}<button id="vn" aria-label="Version ${VERSION.n}, mehr dazu">Version ${VERSION.n}</button></div>${UPD.band()}${head.x || ""}`; UPD.bind();
  if ($("now")) $("now").onclick = () => sync(true); if ($("hs")) $("hs").onclick = () => scanMenu();
  $("top").querySelectorAll("[data-food]").forEach(b => { b.onclick = () => { V.food = b.dataset.food; render(); scrollTo(0, 0); }; });
  $("top").querySelectorAll("[data-list]").forEach(b => { b.onclick = () => { V.list = b.dataset.list; render(); }; });
}
function render() {
  if (BG) return; TAGS.fresh();
  if (DRAG) { DRAG.late = true; return; } // während des Ziehens nichts umbauen
  if (AUTO && DRAWN && held()) { LATE = true; head(); return whenFree(); } LATE = false; clearTimeout(lateT); DRAWN = Date.now();
  const page = [V.tab, V.sub, V.list, V.food].join("|"), was = DET.page === page ? [...$("view").querySelectorAll("details")].filter(d => DET.M.has(d) && DET.M.get(d) !== d.open).map(d => [detKey(d), d.open]) : []; DET.page = page;
  const v = $("view"), a = document.activeElement, keep = a && a.id && v.contains(a) && /INPUT|TEXTAREA/.test(a.tagName) ? { id: a.id, val: a.value, s: a.selectionStart } : null;
  if (!DEMO && !S.me) { $("tabs").classList.add("hidden"); welcome(); return; }
  $("tabs").classList.remove("hidden"); if (window.VOICE) VOICE.show();
  $("tabs").innerHTML = TABS.map(t => `<button data-t="${t[0]}"${t[0] === V.tab ? ' aria-current="page"' : ""} class="a-${areaOf(t[0])}"><span class="ti">${svg(t[0])}</span>${t[1]}</button>`).join("");
  $("tabs").querySelectorAll("button").forEach(b => { b.onclick = () => go(b.dataset.t); });
  ({ heute: vToday, kal: vCal, listen: vLists, essen: vMeals, mehr: vMore })[V.tab](v);
  if (DEMO) { v.insertAdjacentHTML("afterbegin", '<div class="demo" style="margin:0 -16px">Das sind Beispieldaten. <button id="undemo">Eigene Daten verwenden</button></div>'); $("undemo").onclick = () => { DEMO = false; HEALTH.leaveDemo(); location.hash = ""; S = Object.assign({}, EMPTY); load(); V.tab = "heute"; V.sub = ""; render(); }; }
  const D1 = [...v.querySelectorAll("details")]; D1.forEach(d => { DET.M.set(d, d.open); }); was.forEach(([k, o]) => { const d = D1.find(x => detKey(x) === k); if (d) { D1.splice(D1.indexOf(d), 1); d.open = o; } });
  if (keep && $(keep.id)) { const e = $(keep.id); e.value = keep.val; e.focus({ preventScroll: true }); try { e.setSelectionRange(keep.s, keep.s); } catch (x) { /* Zahlenfelder */ } }
}

// ------------------------------------------------------------------ Hinweise
function context() {
  return { today: today(), work: all("work"), events: S.events, hist: S.hist, cfg: cfg(), persons: persons(), todos: all("todo"), chores: all("chore"), meals: all("meal"), friends: all("friend"), money: all("money"), bills: all("bill"), budgets: all("budget").filter(b => !person(b.who)), shop: all("shop"), stock: all("stock"), dishes: all("dish"), uses: all("use"),
    hard: window.HEALTH ? HEALTH.hard() : [], sleep: window.HEALTH ? TB.perDay(HEALTH.nights()) : [], me: S.me };
}
function hintCards(H) {
  return H.map((h, i) => `<section class="hint${i === 0 && h.pr >= 6 ? " top1" : ""}"><h3>${badge(HINTSYM[h.k] || "hinweis")}<span>${esc(h.title)}</span></h3><p>${esc(h.text)}</p>${h.friend ? `<div class="row">${h.slots.map((s, j) => `<button class="btn small" data-slot="${i}|${j}">${esc(L.wdm(s.day))} ${s.from}</button>`).join("")}<button class="btn small" data-seen="${esc(h.friend)}">Neulich gesehen</button></div>` : ""}${h.talk ? `<div class="row"><button class="btn small" data-talk="${esc(h.talk)}">Heute gesprochen</button><button class="btn small" data-tday="${esc(h.talk)}">An einem anderen Tag</button></div>` : ""}</section>`).join("");
}
function bindHints(root, H) {
  root.querySelectorAll("[data-slot]").forEach(b => { b.onclick = () => { const a = b.dataset.slot.split("|"), h = H[a[0]], s = h.slots[a[1]], f = get(h.friend); eventSheet(null, { t: "Treffen mit " + f.name, d1: s.day, d2: s.day, t1: s.from, t2: s.to }); }; });
  bindTalk(root); root.querySelectorAll("[data-seen]").forEach(b => { b.onclick = () => seenSheet(b.dataset.seen); });
}

// ------------------------------------------------------------------ Heute
function evRow(e, k) {
  const now = Date.now(), multi = L.evFrom(e) !== L.evTo(e);
  const t = e.ad ? "<time>ganz-<br>tägig</time>" : `<time>${L.evFrom(e) < k ? "…" : time(e.s)}<small>${L.evTo(e) > k ? "…" : time(e.e)}</small></time>`;
  const cal = (S.cals.find(x => x.id === e.cal) || {}).name, w = person(evWho(e)), bell = (evMore(evKey(e)) || { m: [] }).m.length;
  return `<button class="ev${!e.ad && new Date(e.e) < now ? " past" : ""}" data-ev="${esc(e.id)}" data-cal="${esc(e.cal)}">${t}${TAGS.swatch(e)}<span><b>${esc(e.t)}</b><small>${esc([w ? w.name : cal, ...TAGS.names(e), e.loc, multi ? "bis " + L.wdm(L.evTo(e)) : ""].filter(Boolean).join(" · "))}${bell ? `<span class="bell">${mini("erinnern")}<span class="vh">Mit Erinnerung</span></span>` : ""}</small></span></button>`;
}
function bindEv(v) { v.querySelectorAll("[data-ev]").forEach(b => { b.onclick = () => { const e = calEvents().find(x => x.id === b.dataset.ev && x.cal === b.dataset.cal); if (e) eventSheet(e); }; }); }
function vToday(v) {
  const t = today(), d = new Date(), H = L.hints(context()).concat(carHints(), budgetHints(), KEEP.hints()).sort((a, b) => b.pr - a.pr), ev = L.dayEvents(S.events, t), tm = L.dayEvents(S.events, L.addDays(t, 1));
  head(L.WDL[L.wday(t)] + ", " + d.getDate() + ". " + MON[d.getMonth()]);
  const meals = all("meal").filter(m => m.date === t).sort((a, b) => L.SLOTS.indexOf(a.slot) - L.SLOTS.indexOf(b.slot));
  const todo = all("todo").filter(x => !x.done && x.due && x.due <= t && (!x.who || x.who === S.me));
  const ch = all("chore").filter(c => { const k = L.choreDue(c), w = L.choreWho(c); return k && k <= t && (!w || w === S.me); });
  // Das Dringendste steht vor den Terminen, die übrigen Hinweise am Ende
  const n1 = H.length && H[0].pr >= 6 ? 1 : 0, quick = `<div class="quick" role="group" aria-label="Neu eintragen">${[["nev", "kal", "Termin"], ["ntd", "todo", "To-do"], ["nrm", "erinnern", "Erinnerung"], ["nsp", "ausgabe", "Ausgabe"]].map(x => `<button id="${x[0]}" aria-label="${x[2]} eintragen">${badge(x[1])}${x[2]}</button>`).join("")}</div>`;
  v.innerHTML = whoCard() + (window.OWN ? OWN.cardHtml() : "") + FREI.card() + WACH.card() + JUBEL.card() + BACKUP.card() + ALBUM.card() + weekCard() + quick + BANKUI.note() + SMART.card() + hintCards(H.slice(0, n1)) +
    `${sec("kal", "Termine")}${ev.map(e => evRow(e, t)).join("") || '<p class="empty">Heute steht nichts an.</p>'}` +
    (meals.length ? `${sec("essen", "Essen")}${meals.map(m => `<button class="meal" data-meal="${esc(m.id)}"><span>${esc(m.slot)}</span><b>${esc(m.title)}</b></button>`).join("")}` : "") +
    (todo.length || ch.length ? `${sec("todo", "Zu tun")}<ul class="list">${todo.map(todoRow).join("")}${ch.map(choreRow).join("")}</ul>` : "") +
    remToday() + PFLANZEN.card() + workCard() + (window.HEALTH ? HEALTH.todayCard() : "") +
    (tm.length ? `${sec("kal", "Morgen")}${tm.map(e => evRow(e, L.addDays(t, 1))).join("")}` : "") +
    `<div class="menu"><button data-open="mehr:woche">${badge("woche")}<span>Überblick und Vorlesen<small>Die nächsten Tage für jeden und gemeinsam</small></span></button></div>` +
    (H.length > n1 ? `${sec("hinweis", "Hinweise")}<div id="hrest">${hintCards(H.slice(n1, n1 + 3)).replaceAll(" top1", "")}</div>` : "") + (H.length > n1 + 3 ? `<button class="btn small" id="allh">Alle ${H.length} Hinweise</button>` : "");
  $("ntd").onclick = () => todoSheet({ title: "", who: null, due: termDay("m"), done: false });
  $("nsp").onclick = () => spendSheet(null); $("nrm").onclick = () => remSheet(null); bindRems(v); v.querySelectorAll("[data-open]").forEach(b => { b.onclick = () => REMIND.open(b.dataset.open); });
  bindWho(v); if (window.OWN) OWN.bindCard(v); v.querySelectorAll("[data-sb]").forEach(b => { b.onclick = () => BACKUP.run(true); }); ALBUM.bindCard(v); bindHints(v, H.slice(0, n1)); if ($("hrest")) bindHints($("hrest"), H.slice(n1)); bindEv(v); bindLists(v); bindMeals(v); bindWork(v); PFLANZEN.bind(v); SMART.bind(v); BANKUI.bind(v); FREI.bind(v); WACH.bind(v); if (window.HEALTH) HEALTH.bindToday(v);
  $("nev").onclick = () => eventSheet(null, { d1: t, d2: t });
  if ($("allh")) $("allh").onclick = () => { sheet(`<h2>Hinweise</h2>${hintCards(H)}<div class="row"><button class="btn" data-x>Fertig</button></div>`, s => bindHints(s, H)); };
}

// ------------------------------------------------------------------ Kalender
function monthHtml() {
  const t = today(), f = V.y + "-" + String(V.m + 1).padStart(2, "0") + "-01", a = L.monday(f), hard = window.HEALTH ? HEALTH.hard() : [], EV = calEvents().filter(TAGS.shown), TD = all("todo").filter(x => x.due && !x.done && TAGS.shown(x));
  let c = ""; const last = L.addDays(L.addDays(f, 31).slice(0, 8) + "01", -1), n = Math.ceil((L.diff(a, last) + 1) / 7) * 7;
  for (let i = 0; i < n; i++) {
    const k = L.addDays(a, i), td = TD.filter(x => x.due === k), ne = L.dayEvents(EV, k), ev = ne.concat(td), hs = hard.some(h => h.from <= k && h.to >= k), max = ev.length > 3 ? 2 : 3;
    c += `<button class="day${k.slice(0, 7) !== f.slice(0, 7) ? " out" : ""}${k === t ? " now" : ""}${k === V.day ? " sel" : ""}${hs ? " hard" : ""}" data-k="${k}" aria-label="${esc(L.wdm(k))}, ${ne.length === 1 ? "ein Termin" : ne.length + " Termine"}${td.length ? ", " + (td.length === 1 ? "ein To-do" : td.length + " To-dos") : ""}"><b>${+k.slice(8)}</b>${ev.slice(0, max).map(e => `<em ${TAGS.attr(e, e.title ? "td" : "")}>${TAGS.mark(e)}${esc(e.title || e.t)}</em>`).join("")}${ev.length > max ? `<em class="more">+${ev.length - max}</em>` : ""}</button>`;
  }
  return L.WD.map(x => `<span class="wd">${x}</span>`).join("") + c;
}
function moveMonth(d) { V.m += d; if (V.m < 0) { V.m = 11; V.y--; } if (V.m > 11) { V.m = 0; V.y++; } V.day = V.y + "-" + String(V.m + 1).padStart(2, "0") + "-01"; if (today().slice(0, 7) === V.day.slice(0, 7)) V.day = today(); }
function vCal(v) {
  const t = today(); if (!V.day) { V.day = t; const p = t.split("-"); V.y = +p[0]; V.m = +p[1] - 1; }
  const hard = window.HEALTH ? HEALTH.hard() : [], CH = L.chips(context()); if (V.chip && !CH.some(c => c.key === V.chip)) V.chip = "";
  head("Kalender");
  const EV = calEvents(), w = L.week(EV, cfg(), L.monday(V.day)), dA = L.dayEvents(EV, V.day), ds = dA.filter(TAGS.shown), tA = all("todo").filter(x => x.due === V.day), tds = tA.filter(TAGS.shown).sort((a, b) => !!a.done - !!b.done), free = all("todo").filter(x => !x.due && !x.done && TAGS.shown(x)), hidN = dA.length + tA.length - ds.length - tds.length, wait = archState(), arm = V.chip && L.chipOf(V.chip);
  v.innerHTML = `<div class="chips" id="chips">${CH.map(c => `<button class="chip" data-chip="${esc(c.key)}" aria-pressed="${c.key === V.chip}">${CHIPSYM[c.key] ? mini(CHIPSYM[c.key]) : ""}${esc(c.label)}</button>`).join("")}<button class="chip edit" id="ce">Anpassen</button></div>
    <p class="mute" id="chint" role="status">${arm ? `Tippe jetzt auf den Tag für „${esc(arm.label)}“.` : "Zieh ein Feld auf einen Tag, oder tippe erst das Feld und dann den Tag an."}</p>
    <div class="mnav"><button id="pm" aria-label="Vorheriger Monat">‹</button><button class="mid" id="tm">${MON[V.m]} ${V.y}</button><button id="nm" aria-label="Nächster Monat">›</button></div>
    ${wait ? `<p class="${wait === "lädt" ? "mute" : "late"}" role="status">${wait === "lädt" ? "Termine aus diesem Monat werden geladen …" : esc(wait) + ' <button class="btn small" id="ma">Noch einmal versuchen</button>'}</p>` : ""}${TAGS.bar()}<div class="month" id="mbox">${monthHtml()}</div>
    <div class="key">${TAGS.key()}${hard.length ? '<span><i style="background:var(--hard)"></i>anstrengendere Tage (geschätzt)</span>' : ""}</div>
    <h2>${esc(L.WDL[L.wday(V.day)] + ", " + L.dm(V.day))}</h2>${JUBEL.onDay(V.day) + ds.map(e => evRow(e, V.day)).join("") || (wait || tds.length || hidN ? "" : '<p class="empty">Keine Termine.</p>')}${tds.length ? `<ul class="list">${tds.map(todoRow).join("")}</ul>` : ""}${hidN ? `<p class="mute">${hidN === 1 ? "Ein Eintrag ist" : hidN + " Einträge sind"} ausgeblendet.</p>` : ""}
    ${w.count ? `<p class="mute">In dieser Woche ${w.count === 1 ? "ein beruflicher Termin" : w.count + " berufliche Termine"}${w.full ? ", das gilt als volle Woche" : ""}.</p>` : ""}
    <div class="row"><button class="btn main" id="nev">Neuer Termin</button><button class="btn" id="ntd">Neues To-do</button></div>${free.length ? `<details${V.free ? " open" : ""} id="fr0"><summary><span>To-dos ohne Frist<small>${free.length}</small></span></summary><ul class="list">${free.map(todoRow).join("")}</ul></details>` : ""}`;
  TAGS.bindBar(v); bindLists(v); $("ntd").onclick = () => todoSheet({ title: "", who: null, due: V.day, done: false }); if ($("fr0")) $("fr0").ontoggle = () => { V.free = $("fr0").open; };
  $("pm").onclick = () => { moveMonth(-1); render(); }; $("nm").onclick = () => { moveMonth(1); render(); }; $("tm").onclick = () => { V.day = ""; render(); };
  $("mbox").onclick = x => { const b = x.target.closest("[data-k]"); if (!b) return; if (V.chip) { const c = V.chip; V.chip = ""; dropChip(c, b.dataset.k); } else { V.day = b.dataset.k; render(); } };
  $("nev").onclick = () => eventSheet(null, { d1: V.day, d2: V.day }); bindEv(v); v.querySelectorAll("[data-open]").forEach(b => { b.onclick = () => REMIND.open(b.dataset.open); });
  if ($("ma")) $("ma").onclick = () => { delete archErr[monthSpan().ym]; render(); };
  $("ce").onclick = chipSheet;
  v.querySelectorAll("[data-chip]").forEach(b => { b.onpointerdown = x => dragStart(x, b); b.oncontextmenu = x => x.preventDefault(); b.onclick = () => { if (b.dragged) { b.dragged = false; return; } V.chip = V.chip === b.dataset.chip ? "" : b.dataset.chip; render(); }; });
}

// Ziehen mit Finger, Stift oder Maus. Eigene Lösung, weil das eingebaute Drag and Drop auf Handys nicht mit dem Finger geht.
let DRAG = null;
function dragStart(x, b) {
  if (DRAG || x.button) return;
  const D = { b, id: x.pointerId, x: x.clientX, y: x.clientY, ghost: null, day: null, hold: null, tick: 0 }; b.dragged = false;
  const over = () => {
    const el = document.elementFromPoint(D.x, D.y), d = el && el.closest("#mbox [data-k]"), nav = el && el.closest("#pm, #nm");
    if (d !== D.day) { if (D.day) D.day.classList.remove("drop"); D.day = d; if (d) d.classList.add("drop"); $("chint").textContent = d ? "Loslassen für " + L.wdm(d.dataset.k) : "Zieh das Feld auf einen Tag."; }
    if (nav !== D.nav) { clearInterval(D.hold); D.nav = nav; if (nav) D.hold = setInterval(() => { moveMonth(nav.id === "pm" ? -1 : 1); $("mbox").innerHTML = monthHtml(); $("tm").textContent = MON[V.m] + " " + V.y; }, 700); }
  };
  const move = e => {
    if (e.pointerId !== D.id) return; const dx = e.clientX - D.x, dy = e.clientY - D.y;
    if (!D.ghost) { if (Math.hypot(dx, dy) < 7) return; DRAG = D; b.dragged = true; V.chip = ""; b.classList.add("lift"); D.ghost = document.createElement("div"); D.ghost.className = "chip ghost"; D.ghost.textContent = b.textContent; document.body.append(D.ghost);
      D.tick = setInterval(() => { const h = innerHeight - $("tabs").offsetHeight, s = D.y > h - 40 ? 6 : D.y < 50 ? -6 : 0; if (s) { scrollBy(0, s); over(); } }, 16); }
    D.x = e.clientX; D.y = e.clientY; D.ghost.style.transform = `translate(${D.x}px, ${D.y}px) translate(-50%, -120%)`; over(); e.preventDefault();
  };
  const end = (e, ok) => {
    if (e.pointerId !== undefined && e.pointerId !== D.id) return;
    ["pointermove", "pointerup", "pointercancel"].forEach((n, i) => removeEventListener(n, [move, up, stop][i])); removeEventListener("keydown", esc2); clearInterval(D.hold); clearInterval(D.tick);
    if (!D.ghost) return;
    D.ghost.remove(); DRAG = null; const k = ok && D.day && D.day.dataset.k; setTimeout(() => { b.dragged = false; }, 60); render(); if (k) dropChip(b.dataset.chip, k);
  };
  const up = e => end(e, true), stop = e => end(e, false), esc2 = e => { if (e.key === "Escape") end({}, false); };
  if (b.hasPointerCapture && b.hasPointerCapture(x.pointerId)) b.releasePointerCapture(x.pointerId);
  addEventListener("pointermove", move, { passive: false }); addEventListener("pointerup", up); addEventListener("pointercancel", stop); addEventListener("keydown", esc2);
}
/** Feld auf einem Tag abgelegt: passende Maske öffnen, so weit wie möglich ausgefüllt */
function dropChip(key, day) {
  V.day = day; const c = L.chipOf(key), C = context(); render();
  if (key === "meal") return mealSheet(null, day, L.suggestMeal(C, day));
  if (key === "todo") return form("Neues To-do", `<label class="f">Was<input type="text" name="title" id="td1" required maxlength="200"></label><div class="two"><label class="f">Bis wann<input type="date" name="due" value="${day}"></label><label class="f">Wer<select name="who">${whoOpts(S.me)}</select></label></div>`,
    d => { put("todo", { title: d.title.trim(), due: d.due || null, who: d.who || null, done: false, at: Date.now() }); toast("To-do gespeichert"); if (d.due) REMIND.need(); }), $("td1").focus();
  const s = L.suggest(C, c, day), rw = S.cals.filter(x => x.rw), K = cfg().cals || {};
  if (!rw.some(x => x.id === s.cal && (K[x.id] || {}).on)) delete s.cal;
  if (key === "work" && !s.cal) { const w = rw.find(x => (K[x.id] || {}).on && K[x.id].work && (!K[x.id].who || K[x.id].who === S.me)); if (w) s.cal = w.id; }
  eventSheet(null, s);
}
function chipSheet() {
  const C = cfg(), off = C.chipsOff || [], seen = L.chips(Object.assign(context(), { cfg: Object.assign({}, C, { chipsOff: [] }) })).filter(c => !(C.chipsOwn || []).some(o => "t:" + o === c.key));
  form("Felder anpassen", `<p class="mute">Welche Felder sollen über dem Kalender stehen?</p>${seen.map((c, i) => `<label class="c"><input type="checkbox" name="c${i}"${off.includes(c.key) ? "" : " checked"}> <span>${esc(c.label)}${c.own ? "<small>steht oft in eurem Kalender</small>" : ""}</span></label>`).join("")}<label class="f">Eigene Felder, eins pro Zeile<textarea name="own" placeholder="Schwimmkurs&#10;Oma besuchen">${esc((C.chipsOwn || []).join("\n"))}</textarea></label>`,
    d => { const keep = off.filter(k => !seen.some(c => c.key === k)), c = cfg(); c.chipsOff = keep.concat(seen.filter((_, i) => !d["c" + i]).map(x => x.key)); c.chipsOwn = [...new Set(d.own.split("\n").map(x => x.trim().slice(0, 40)).filter(Boolean))].slice(0, 12); put("cfg", c, "cfg"); });
}
function eventSheet(e, pre) {
  const rw = S.cals.filter(c => c.rw), on = calIds(), mine = Object.keys(cfg().cals || {}).find(k => cfg().cals[k].on && cfg().cals[k].who === S.me && rw.some(c => c.id === k));
  const can = !e || rw.some(c => c.id === e.cal) && !e.bg, h = n => String(n).padStart(2, "0") + ":00", nh = Math.min(22, new Date().getHours() + 1);
  if (!rw.length && !DEMO && !e) { sheet(`<h2>Noch kein Kalender</h2><p>Termine werden im Google Kalender gespeichert. Verbinde die App dafür zuerst mit eurem Google-Konto.</p><div class="row"><button class="btn" data-x>Später</button><button class="btn main" id="cn">Verbinden</button></div>`, () => { $("cn").onclick = () => { closeSheet(); go("mehr", "google"); }; }); return; }
  const v = e ? { t: e.t, d1: L.evFrom(e), d2: L.evTo(e), t1: e.ad ? "" : time(e.s), t2: e.ad ? "" : (L.keyOf(new Date(e.e)) > L.evTo(e) ? "23:59" : time(e.e)), loc: e.loc, desc: e.desc, cal: e.cal } : Object.assign({ t: "", t1: h(nh), t2: h(nh + 1), cal: mine || (rw.find(c => on.includes(c.id)) || rw[0] || {}).id }, pre);
  const more = e && evMore(evKey(e)), who0 = e ? evWho(e) : v.who !== undefined ? v.who : calWho(v.cal), ad = !v.t1, dis = can ? "" : " disabled";
  sheet(`<h2>${e ? (can ? "Termin ändern" : "Termin") : "Neuer Termin"}</h2>${v.why ? `<p class="hint">${esc(v.why)}</p>` : ""}<form id="ef">
    <label class="f">Titel<input type="text" name="t" required maxlength="300" autocomplete="off" list="en" value="${esc(v.t)}"${dis}></label><datalist id="en">${(v.names || []).map(n => `<option value="${esc(n)}">`).join("")}</datalist>
    <label class="c"><input type="checkbox" name="ad" id="ad"${ad ? " checked" : ""}${dis}> Ganztägig</label>
    <div class="two"><label class="f">Von<input type="date" name="d1" required value="${v.d1}"${dis}></label><label class="f tm">Uhrzeit<input type="time" name="t1" value="${v.t1 || h(nh)}"${dis}></label>
    <label class="f">Bis<input type="date" name="d2" required value="${v.d2}"${dis}></label><label class="f tm">Uhrzeit<input type="time" name="t2" value="${v.t2 || h(nh + 1)}"${dis}></label></div>
    ${e ? "" : `<label class="f">Wiederholen<select name="r">${opts([["", "Nie"], ["DAILY", "Täglich"], ["WEEKLY", "Wöchentlich"], ["WEEKLY;INTERVAL=2", "Alle zwei Wochen"], ["MONTHLY", "Monatlich"], ["YEARLY", "Jährlich"]], v.r || "")}</select></label>`}
    <label class="f">Kalender<select name="cal"${dis}>${opts((can ? rw : S.cals.filter(c => c.id === v.cal)).map(c => [c.id, c.name]), v.cal)}</select></label>
    ${remField()}<label class="f">Für wen<select name="who">${whoOpts(who0)}</select>${e && e.rec ? "<small>Erinnerung, Person, Tags und Farbe gelten für die ganze Serie.</small>" : ""}</label>
    ${TAGS.field(more || {})}
    <label class="f">Ort<input type="text" name="loc" value="${esc(v.loc)}"${dis}></label><label class="f">Notiz<textarea name="desc"${dis}>${esc(v.desc)}</textarea></label>
    ${e && e.rec && can ? '<label class="c"><input type="checkbox" name="all"> <span>Für die ganze Serie<small>Titel, Ort, Notiz und Uhrzeit ändern sich überall, die Tage bleiben.</small></span></label>' : ""}
    ${can ? "" : '<p class="mute">Dieser Kalender ist für euch nur lesbar. Erinnerung, Person, Tags und Farbe kannst du trotzdem festlegen.</p>'}
    <div class="row">${e && can ? '<button type="button" class="btn bad" id="ed">Löschen</button>' : ""}<button type="button" class="btn" data-x>${can ? "Abbrechen" : "Schließen"}</button><button class="btn main">Speichern</button></div></form>`, s => {
    const f = $("ef"), tm = () => s.querySelectorAll(".tm").forEach(x => { x.style.visibility = f.ad.checked ? "hidden" : ""; }); tm(); const rf = bindRem(f, e ? more ? more.m : [] : v.m || remDef(ad), () => f.ad.checked); f.ad.onchange = () => { tm(); rf(); }; let wOwn = !!e || v.who !== undefined; f.who.onchange = () => { wOwn = true; }; const TB1 = TAGS.bind(f, more || {}, () => f.t.value, () => f.cal.value, () => f.loc.value); f.t.oninput = f.loc.oninput = TB1.again; f.cal.onchange = () => { if (!wOwn) f.who.value = calWho(f.cal.value); TB1.again(); };
    if (pre && pre.why != null && !/\S$/.test(v.t)) { f.t.focus(); f.t.setSelectionRange(v.t.length, v.t.length); }
    f.d1.onchange = () => { if (f.d2.value < f.d1.value) f.d2.value = f.d1.value; };
    f.t1.onchange = () => { if (f.d1.value === f.d2.value && f.t2.value <= f.t1.value) { const H = +f.t1.value.slice(0, 2) + 1; f.t2.value = H > 23 ? "23:59" : String(H).padStart(2, "0") + f.t1.value.slice(2); } };
    f.onsubmit = x => {
      x.preventDefault(); const d = fd(f), M = readRem(d), look = TB1.read(), done = (k, cal, st) => { setEvMore(k, cal, M, d.who, look); if (M.length) REMIND.need(); closeSheet(); toast(st && M.length && M.every(m => remAt(st, m) < Date.now()) && remAt(st, 0) > Date.now() ? "Gespeichert, aber der Zeitpunkt der Erinnerung ist schon vorbei" : "Termin gespeichert", 4000); TAGS.learn(k, d.t != null ? d.t.trim() : e.t, d.loc != null ? d.loc.trim() : e.loc, look.tg, cal); render(); }; if (!can) return done(evKey(e), e.cal);
      const ev = { t: d.t.trim(), d1: d.d1, d2: d.d2, loc: d.loc.trim(), desc: d.desc.trim() };
      if (!d.ad) { ev.t1 = d.t1; ev.t2 = d.t2; if (!ev.t1 || !ev.t2) return toast("Bitte eine Uhrzeit wählen"); }
      if (ev.d2 < ev.d1 || (ev.t1 && ev.d1 === ev.d2 && ev.t2 < ev.t1)) return toast("Das Ende liegt vor dem Anfang");
      const st = { ad: !ev.t1, s: ev.t1 ? ev.d1 + "T" + ev.t1 : ev.d1 }; if (!e) { if (d.r) ev.rrule = d.r; const id = uid(); evOp({ op: "evPut", id, cal: d.cal, isNew: true, ev }); done(id, d.cal, d.r ? null : st); }
      else {
        if (e.rec && d.cal !== e.cal) return toast("Termine einer Serie lassen sich nur in Google Kalender verschieben");
        evOp({ op: "evPut", id: e.id, cal: e.cal, toCal: d.cal !== e.cal ? d.cal : undefined, all: !!d.all, ev }); done(evKey(e), d.cal, e.rec ? null : st);
      }
    };
    if ($("ed")) $("ed").onclick = () => { const A = f.all && f.all.checked; if (!confirm(A ? "Die ganze Serie löschen?" : "Diesen Termin löschen?")) return; evOp({ op: "evDel", id: e.id, cal: e.cal, all: !!A }); closeSheet(); };
  });
}

// ------------------------------------------------------------------ Listen
function todoRow(x) { return `<li class="${x.done ? "done" : ""}"><button class="tick" data-tick="${esc(x.id)}" aria-label="${esc(x.title)} abhaken"><i></i></button><button class="body" data-todo="${esc(x.id)}">${esc(x.title)}${x.due ? `<small class="${!x.done && x.due < today() ? "late" : ""}">${esc(rel(x.due))}</small>` : ""}</button>${TAGS.any() || x.col != null ? TAGS.swatch(x) : whoTag(x.who)}</li>`; }
function choreRow(c) {
  const d = L.choreDue(c), n = d ? L.diff(today(), d) : null, w = L.choreWho(c);
  return `<li><button class="tick" data-chore="${esc(c.id)}" aria-label="${esc(c.title)} erledigt"><i></i></button><button class="body" data-chedit="${esc(c.id)}">${esc(c.title)}<small class="${n != null && n < 0 ? "late" : ""}">${n == null ? "noch nie erledigt" : n < 0 ? "seit " + L.ago(-n) + " fällig" : "fällig " + rel(d)}</small></button>${bubble(w)}</li>`;
}
function bindLists(v) {
  v.querySelectorAll("[data-tick]").forEach(b => { b.onclick = () => { const x = get(b.dataset.tick); x.done = !x.done; x.doneAt = x.done ? Date.now() : null; put(S.items[x.id].type, x); }; });
  v.querySelectorAll("[data-todo]").forEach(b => { b.onclick = () => todoSheet(get(b.dataset.todo)); });
  v.querySelectorAll("[data-chedit]").forEach(b => { b.onclick = () => choreSheet(get(b.dataset.chedit)); });
  v.querySelectorAll("[data-chore]").forEach(b => { b.onclick = () => { const c = get(b.dataset.chore), old = Object.assign({}, c); c.last = today(); c.lastBy = L.choreWho(old) || S.me; put("chore", c); const n = L.choreWho(c); toast("Erledigt" + (n && (c.who || []).length > 1 ? ". Nächstes Mal: " + pname(n) : "")); }; });
}
function vLists(v) {
  head("Listen", `<div class="seg">${[["shop", "Einkauf", "einkauf"], ["todo", "To-dos", "todo"], ["chore", "Haushalt", "haushalt"]].map(x => `<button data-list="${x[0]}" aria-pressed="${V.list === x[0]}">${mini(x[2])}${x[1]}</button>`).join("")}</div>`);
  if (V.list === "shop") {
    const X = all("shop"), open = X.filter(x => !x.done), done = X.filter(x => x.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0)).slice(0, 40);
    const li = x => `<li class="${x.done ? "done" : ""}"><button class="tick" data-tick="${esc(x.id)}" aria-label="${esc(x.n)} abhaken"><i></i></button><button class="body" data-shop="${esc(x.id)}">${esc(x.n)}${x.q != null || x.u ? `<small>${esc(L.fmtQ(x.q, x.u))}</small>` : ""}</button></li>`;
    v.innerHTML = `<form class="add" id="as"><input type="text" id="sn" placeholder="z. B. 2 l Milch, Brot" autocomplete="off" aria-label="Neuer Einkauf" enterkeyhint="done"><button class="btn main">Dazu</button></form>` +
      (L.DEPTS.map(d => { const g = open.filter(x => (x.d || "Sonstiges") === d).sort((a, b) => a.n.localeCompare(b.n, "de")); return g.length ? `<div class="dept">${esc(d)}</div><ul class="list">${g.map(li).join("")}</ul>` : ""; }).join("") || '<p class="empty">Die Einkaufsliste ist leer.</p>') +
      (done.length ? `<h2>Im Wagen</h2><ul class="list">${done.map(li).join("")}</ul><div class="row"><button class="btn" id="cd">Abgehaktes entfernen</button></div>` : "");
    $("as").onsubmit = e => { e.preventDefault(); const t = $("sn").value; $("sn").value = ""; addShop(t.split(/[,\n]/).map(parseItem).filter(Boolean)); $("sn").focus(); };
    v.querySelectorAll("[data-shop]").forEach(b => { b.onclick = () => shopSheet(get(b.dataset.shop)); });
    if ($("cd")) $("cd").onclick = () => all("shop").filter(x => x.done).forEach(x => del(x.id));
  } else if (V.list === "todo") {
    const X = all("todo"), open = X.filter(x => !x.done).sort((a, b) => (a.due || "9") < (b.due || "9") ? -1 : 1), done = X.filter(x => x.done).sort((a, b) => b.doneAt - a.doneAt).slice(0, 15);
    v.innerHTML = `<form class="add" id="at"><input type="text" id="tn" placeholder="Was ist zu tun?" autocomplete="off" aria-label="Neues To-do" enterkeyhint="done"><button class="btn main">Dazu</button></form><div class="chips wrap" id="tt" role="group" aria-label="Mit Frist dazu">${termBtns("tm")}<button type="button" class="chip" data-tm="own">Eigenes<small>Datum, Person</small></button></div><p class="mute">Schreib, was zu tun ist, und tippe auf eine Frist. An To-dos mit Frist erinnert die App von selbst.</p><ul class="list">${open.map(todoRow).join("")}</ul>${open.length ? "" : '<p class="empty">Alles erledigt.</p>'}${done.length ? `<h2>Erledigt</h2><ul class="list">${done.map(todoRow).join("")}</ul>` : ""}`;
    const addTd = due => { const t = $("tn").value.trim(); if (!t) { toast("Schreib zuerst, was zu tun ist"); $("tn").focus(); return; } $("tn").value = ""; put("todo", { title: t.slice(0, 200), who: null, due, done: false, at: Date.now() }); if (due) { toast("Fällig " + rel(due) + ", die App erinnert dich"); REMIND.need(); } $("tn").focus(); };
    $("at").onsubmit = e => { e.preventDefault(); if ($("tn").value.trim()) addTd(null); };
    $("tt").querySelectorAll("button").forEach(b => { b.onclick = () => { if (b.dataset.tm !== "own") return addTd(termDay(b.dataset.tm)); const t = $("tn").value.trim(); $("tn").value = ""; todoSheet({ title: t.slice(0, 200), who: null, due: termDay("m"), done: false }); }; });
  } else {
    const X = all("chore").sort((a, b) => (L.choreDue(a) || "0") < (L.choreDue(b) || "0") ? -1 : 1);
    v.innerHTML = `<p class="mute">Wiederkehrende Aufgaben. Nach dem Abhaken ist automatisch die nächste Person dran.</p><ul class="list">${X.map(choreRow).join("")}</ul>${X.length ? "" : '<p class="empty">Noch keine Aufgaben. Zum Beispiel: Bad putzen, alle 7 Tage, abwechselnd.</p>'}<div class="row"><button class="btn main" id="nc">Neue Aufgabe</button></div>`;
    $("nc").onclick = () => choreSheet(null);
  }
  bindLists(v);
}
const UNITS = "g|kg|ml|l|dl|cl|stück|stk|packung|pck|päckchen|dose|dosen|glas|gläser|bund|becher|flasche|flaschen|kiste|netz|tüte|tafel|el|tl";
function parseItem(s) {
  s = s.trim().replace(/\s+/g, " "); if (!s) return null;
  const m = s.match(new RegExp("^(\\d+(?:[.,]\\d+)?)\\s*(?:x\\s+)?(?:(" + UNITS + ")\\.?\\s+)?(.+)$", "i"));
  const n = m ? m[3] : s, old = all("shop").concat(all("meal").flatMap(x => x.ing || [])).find(x => L.norm(x.n) === L.norm(n) && x.d && x.d !== "Sonstiges");
  return { n, q: m ? m[1] : null, u: m && m[2] || "", d: old ? old.d : guess(n) };
}
const GUESS = [["Tiefkühl", "tk|tiefkühl|eis$|pizza"], ["Kräuter", "basilikum|petersilie|dill|minze|schnittlauch|koriander"], ["Obst & Gemüse", "apfel|äpfel|banane|birne|tomate|gurke|salat|kartoffel|zwiebel|möhre|karotte|paprika|zitrone|orange|beere|traube|brokkoli|zucchini|knoblauch|ingwer|avocado|pilz|obst|gemüse|kürbis|lauch|spinat"], ["Kühlregal", "milch|joghurt|käse|butter|quark|sahne|eier|feta|mozzarella|tofu|frischk"], ["Fleisch & Wurst", "wurst|würst|hack|hähn|huhn|schinken|salami|fleisch|speck|fisch|lachs"], ["Backen", "mehl|zucker|hefe|backpulver|brot|brötchen|toast|schoko|honig"], ["Öl, Essig & Gewürze", "öl|essig|salz|pfeffer|curry|zimt|gewürz|senf|ketchup"], ["Getränke", "wasser|saft|bier|wein|cola|limo|sprudel"], ["Drogerie & Haushalt", "papier|spül|wasch|seife|shampoo|zahn|windel|müll|putz|creme|taschent|schwamm|batterie"], ["Trockenes & Konserven", "nudel|spaghetti|penne|reis|linsen|bohnen|kichererbse|müsli|haferflocken|tee|kaffee|nüsse|dose|bulgur|couscous|pesto|chips|keks"]];
const guess = n => { const x = L.norm(n), g = GUESS.find(y => new RegExp(y[1]).test(x)); return g ? g[0] : "Sonstiges"; };
function addShop(ings) { L.mergeShop(all("shop"), ings).forEach(x => put("shop", x.data, x.id || undefined)); }
function form(title, html, submit, remove) {
  sheet(`<h2>${esc(title)}</h2><form id="ff">${html}<div class="row">${remove ? '<button type="button" class="btn bad" id="fd">Löschen</button>' : ""}<button type="button" class="btn" data-x>Abbrechen</button><button class="btn main">Speichern</button></div></form>`, () => {
    $("ff").onsubmit = e => { e.preventDefault(); if (submit(fd(e.target), e.target) !== false) closeSheet(); };
    if (remove) $("fd").onclick = () => { closeSheet(); remove(); };
  });
}
function shopSheet(x) {
  form("Einkauf ändern", `<label class="f">Was<input type="text" name="n" required value="${esc(x.n)}"></label><div class="two"><label class="f">Menge<input type="text" inputmode="decimal" name="q" value="${x.q == null ? "" : String(x.q).replace(".", ",")}"></label><label class="f">Einheit<input type="text" name="u" value="${esc(x.u)}"></label></div><label class="f">Abteilung<select name="d">${opts(L.DEPTS.map(d => [d, d]), x.d)}</select></label>`,
    d => { put("shop", Object.assign(x, { n: d.n.trim(), q: L.num(d.q), u: d.u.trim(), d: d.d })); }, () => del(x.id));
}
function todoSheet(x) {
  form(x.id ? "To-do ändern" : "Neues To-do", `<label class="f">Was<input type="text" name="title" required maxlength="200" value="${esc(x.title)}"></label><div class="chips wrap" id="tt2" role="group" aria-label="Frist">${termBtns("tm", x.due || "-")}</div><div class="two"><label class="f">Bis wann<input type="date" name="due" value="${esc(x.due)}"></label><label class="f">Wer<select name="who">${whoOpts(x.who)}</select></label></div>${TAGS.field(x)}<label class="c"><input type="checkbox" name="rm"${x.mute ? "" : " checked"}> <span>Automatisch erinnern<small>Nur mit Frist. Nach dem Abhaken kommt nichts mehr.</small></span></label>`,
    d => { const due = d.due || null; const look = TB1.read(), id = put("todo", Object.assign({}, x, look, { title: d.title.trim(), due, who: d.who || null, mute: d.rm ? undefined : 1, at: due !== x.due || !x.id ? Date.now() : x.at })); if (due && d.rm) REMIND.need(); TAGS.learn(x.id || id, d.title.trim(), "", look.tg, ""); }, x.id ? () => del(x.id) : null);
  const TB1 = TAGS.bind($("ff").elements, x, () => $("ff").elements.title.value, () => ""); $("ff").elements.title.oninput = TB1.again;
  const F = $("ff").elements, B = [...$("tt2").querySelectorAll("button")], up = () => B.forEach(b => b.setAttribute("aria-pressed", F.due.value === termDay(b.dataset.tm))); B.forEach(b => { b.onclick = () => { F.due.value = termDay(b.dataset.tm); up(); }; }); F.due.onchange = up;
}
function choreSheet(c, pre) {
  const x = c || Object.assign({ title: "", every: 7, who: persons().filter(p => !p.kid).map(p => p.id) }, pre);
  form(c ? "Aufgabe ändern" : "Neue Aufgabe", `<label class="f">Aufgabe<input type="text" name="title" required value="${esc(x.title)}" placeholder="z. B. Bad putzen"></label><div class="two"><label class="f">Alle … Tage<input type="number" name="every" min="1" max="365" required value="${x.every}"></label><label class="f">Zuletzt erledigt<input type="date" name="last" max="${today()}" value="${esc(x.last)}"></label></div>
    <p><b>Wer wechselt sich ab?</b></p>${persons().map(p => `<label class="c"><input type="checkbox" name="w_${esc(p.id)}"${(x.who || []).includes(p.id) ? " checked" : ""}> ${esc(p.name)}</label>`).join("")}`,
    d => { put("chore", Object.assign(x, { title: d.title.trim(), every: +d.every, last: d.last || null, start: x.start || today(), who: persons().map(p => p.id).filter(i => d["w_" + i]) }), c ? undefined : uid()); }, c ? () => del(c.id) : null);
}

// ------------------------------------------------------------------ Essen
function vMeals(v) {
  const t = today(); V.mon = V.mon || L.monday(t); const M = all("meal"); let h = "";
  head({ rez: "Rezepte", stock: "Speisekammer", kcal: "Gegessen" }[V.food] || "Essensplan", `<div class="seg">${[["", "Plan", "essen"], ["rez", "Rezepte", "rezepte"], ["stock", "Speisekammer", "vorrat"], ["kcal", "Gegessen", "gegessen"]].map(x => `<button data-food="${x[0]}" aria-pressed="${(V.food || "") === x[0]}">${mini(x[2])}${x[1]}</button>`).join("")}</div>`);
  if (V.food === "rez") return REZUI.view(v); if (V.food === "stock") return vStock(v); if (V.food === "kcal") return vEaten(v);
  for (let i = 0; i < 7; i++) {
    const k = L.addDays(V.mon, i), ms = M.filter(m => m.date === k).sort((a, b) => L.SLOTS.indexOf(a.slot) - L.SLOTS.indexOf(b.slot)), kc = ms.reduce((a, m) => a + (m.kcal || 0), 0), ev = L.dayEvents(S.events, k).filter(e => !e.ad && new Date(e.e).getHours() >= 17).length;
    h += `<section class="md${k === t ? " now" : ""}"><h3>${esc(L.WDL[L.wday(k)] + ", " + L.dm(k))}<small>${[ev ? (ev === 1 ? "ein Abendtermin" : ev + " Abendtermine") : "", kc ? "ca. " + kc.toLocaleString("de-DE") + " kcal" : ""].filter(Boolean).join(" · ")}</small></h3>${ms.map(m => `<button class="meal" data-meal="${esc(m.id)}"><span>${esc(m.slot)}</span><b>${esc(m.title)}</b></button>`).join("")}<button class="addmeal" data-am="${k}">Mahlzeit eintragen</button></section>`;
  }
  const wk = M.filter(m => m.date >= V.mon && m.date <= L.addDays(V.mon, 6) && (m.ing || []).length);
  v.innerHTML = `<div class="mnav"><button id="pw" aria-label="Vorherige Woche">‹</button><button class="mid" id="tw">${esc(L.dm(V.mon) + " bis " + L.dm(L.addDays(V.mon, 6)))}</button><button id="nw" aria-label="Nächste Woche">›</button></div>
    <div class="row" style="margin:4px 0 0"><button class="btn" id="cl">Mit Claude planen</button>${wk.length ? '<button class="btn main" id="ws">Zutaten einkaufen</button>' : ""}</div>${h}`;
  $("pw").onclick = () => { V.mon = L.addDays(V.mon, -7); render(); }; $("nw").onclick = () => { V.mon = L.addDays(V.mon, 7); render(); }; $("tw").onclick = () => { V.mon = ""; render(); };
  $("cl").onclick = () => claudeMeals();
  if ($("ws")) $("ws").onclick = () => ingSheet(wk.filter(m => m.date >= t).length ? wk.filter(m => m.date >= t) : wk);
  v.querySelectorAll("[data-am]").forEach(b => { b.onclick = () => mealSheet(null, b.dataset.am); }); bindMeals(v);
}
function bindMeals(v) { v.querySelectorAll("[data-meal]").forEach(b => { b.onclick = () => mealView(get(b.dataset.meal)); }); }
function mealView(m) {
  const I = m.ing || [];
  sheet(`<h2>${esc(m.title)}</h2><p class="mute">${esc([m.slot + " am " + L.wdm(m.date), m.kcal ? "ca. " + m.kcal + " kcal pro Person" : "", m.por ? "für " + m.por : ""].filter(Boolean).join(" · "))}</p>
    ${I.length ? `<h3>Zutaten</h3>${REZUI.ingHtml(I)}` : ""}${(m.steps || []).length ? `<h3>Zubereitung</h3>${REZUI.stepsHtml(m, 1)}` : ""}
    <div class="row q4"><button class="btn" id="me">Ändern</button><button class="btn" id="mk">Gekocht</button>${I.length ? '<button class="btn main" id="mi">Zutaten einkaufen</button>' : ""}${I.length || (m.steps || []).length ? '<button class="btn" id="mr">Zum Rezept</button>' : ""}<button class="btn" data-x>Schließen</button></div>`, () => { if ($("mr")) $("mr").onclick = () => REZUI.fromMeal(m); $("me").onclick = () => mealSheet(m); $("mk").onclick = () => cookSheet(m); if (I.length) $("mi").onclick = () => ingSheet([m]); });
}
const ingLine = z => [L.fmtQ(z.q, z.u), z.n].filter(Boolean).join(" ");
function mealSheet(m, day, pre) {
  const x = m || Object.assign({ date: day, slot: "Abend", title: "", ing: [], steps: [] }, pre && { slot: pre.slot }, pre && pre.meal && { title: pre.meal.title, ing: pre.meal.ing || [], steps: pre.meal.steps || [], kcal: pre.meal.kcal }), old = {}; all("meal").forEach(o => { if ((o.ing || []).length || o.kcal) old[o.title] = o; }); REZUI.asMeals().forEach(o => { old[o.title] = o; });
  form(m ? "Mahlzeit ändern" : "Mahlzeit eintragen", `${pre && pre.why ? `<p class="hint">${esc(pre.why)}</p>` : ""}<label class="f">Gericht<input type="text" name="title" list="mt" required value="${esc(x.title)}" autocomplete="off"><datalist id="mt">${Object.keys(old).map(o => `<option value="${esc(o)}">`).join("")}</datalist></label>
    <div class="two"><label class="f">Tag<input type="date" name="date" required value="${x.date}"></label><label class="f">Wann<select name="slot">${opts(L.SLOTS.map(s => [s, s]), x.slot)}</select></label></div>
    <label class="f">Zutaten, eine pro Zeile<textarea name="ing" rows="6" placeholder="500 g Kartoffeln&#10;2 Zwiebeln">${esc((x.ing || []).map(ingLine).join("\n"))}</textarea></label><label class="f">Zubereitung<textarea name="steps">${esc((x.steps || []).join("\n"))}</textarea></label><label class="f">kcal pro Person<input type="number" name="kcal" min="0" value="${x.kcal || ""}"></label>`,
    d => { const prev = {}; (x.ing || []).forEach(z => { prev[L.norm(ingLine(z))] = z; });
      put("meal", Object.assign(x, { title: d.title.trim(), date: d.date, slot: d.slot, kcal: L.num(d.kcal), ing: d.ing.split("\n").filter(s => s.trim()).map(s => prev[L.norm(s)] || L.ing(parseItem(s))).slice(0, 60), steps: d.steps.split("\n").map(s => s.trim()).filter(Boolean) }), m ? undefined : uid()); }, m ? () => del(m.id) : null);
  // bekanntes Gericht: Zutaten übernehmen
  $("ff").title.onchange = () => { const o = old[$("ff").title.value], f = $("ff"); if (o && !f.ing.value) { f.ing.value = (o.ing || []).map(ingLine).join("\n"); f.steps.value = (o.steps || []).join("\n"); f.kcal.value = o.kcal || ""; } };
}
function ingSheet(ms) {
  const sum = L.mergeShop([], ms.flatMap(m => m.ing)).map(x => x.data).sort((a, b) => L.DEPTS.indexOf(a.d) - L.DEPTS.indexOf(b.d));
  const have = sum.map(z => { const s = L.findStock(all("stock"), z.n); if (!s) return null; const n = L.needOf(s, z), a = L.grams(L.num(z.q), z.u, s.g), b = L.grams(s.q, s.u, s.g); return { s, enough: z.q == null || (a != null && b != null ? b >= a * 0.95 : n != null && L.norm(z.u) === L.norm(s.u) && s.q >= z.q) }; });
  form("Was fehlt zu Hause?", `<p class="mute">Entferne den Haken bei allem, was ihr schon habt.${have.some(Boolean) ? " Was laut Speisekammer reicht, ist schon abgewählt." : ""}</p>${sum.map((z, i) => `<label class="c"><input type="checkbox" name="i${i}"${have[i] && have[i].enough ? "" : " checked"}> <span>${esc(z.n)}<small>${esc([L.fmtQ(z.q, z.u), have[i] ? "da: " + L.fmtQ(have[i].s.q, have[i].s.u) : ""].filter(Boolean).join(" · "))}</small></span></label>`).join("")}`,
    d => { const a = sum.filter((_, i) => d["i" + i]); addShop(a); toast(a.length + " Sachen stehen auf der Einkaufsliste"); });
}

// ------------------------------------------------------------------ Mehr
/** Was ganz oben direkt erreichbar ist. Auf diesem Gerät gemerkt. */
const FAST = { KEY: "familie-direkt", STD: ["scan", "arbeit", "liste", "schlaf", "woche", "erinnern"], MAX: 6, EXTRA: { scan: () => scanMenu(), rezepte: () => { V.food = "rez"; go("essen"); } }, ok: k => !!FAST.EXTRA[k] || !!PAGES[k] && !(PAGES[k].off && PAGES[k].off()), get() { let a = null; try { a = JSON.parse(localStorage.getItem(this.KEY)); } catch (e) { /* gilt die Vorgabe */ } return (Array.isArray(a) ? a : this.STD).filter(k => this.ok(k)); }, set(a) { try { localStorage.setItem(this.KEY, JSON.stringify(a)); } catch (e) { /* kein Speicher */ } }, name: k => SHORT[k] || PAGES[k].t };
function vMore(v) {
  if (V.sub && PAGES[V.sub]) { const P = PAGES[V.sub]; head(P.t); v.innerHTML = '<button class="back" id="bk">‹ Zurück</button><div id="pg"></div>'; $("bk").onclick = () => go("mehr"); P.r($("pg")); return; }
  head("Mehr"); const known = GROUPS.flatMap(g => g.keys), G = GROUPS.map((g, i) => Object.assign({}, g, { keys: g.keys.concat(i === GROUPS.length - 1 ? Object.keys(PAGES).filter(k => !known.includes(k)) : []).filter(FAST.ok) })).filter(g => g.keys.length), F = FAST.get();
  const open = k => { if (FAST.EXTRA[k]) return FAST.EXTRA[k](); go("mehr", k); }, sub = k => `<button data-p="${k}"><span class="ti">${svg(k)}</span><b>${esc(PAGES[k].t)}</b><small>${esc(PAGES[k].s())}</small></button>`;
  v.innerHTML = `<div class="fast">${F.map(k => `<button data-p="${k}">${badge(k)}<span>${esc(FAST.name(k))}</span></button>`).join("")}</div><div class="tiles">${G.map(g => { const on = V.mo === g.id; return `<section class="tile a-${g.area}${on ? " on" : ""}"><button data-g="${g.id}" aria-expanded="${on}"><span class="ti">${svg(g.sym)}</span><b>${esc(g.t)}</b><small>${esc(on ? "Zuklappen" : g.keys.slice(0, 3).map(k => SHORT[k] || PAGES[k].t).join(", ") + (g.keys.length > 3 ? " …" : ""))}</small></button>${on ? `<div class="subs">${g.keys.map(sub).join("")}</div>` : ""}</section>`; }).join("")}</div><div class="row"><button class="btn small" id="fed">Direktwahl oben ändern</button></div>`;
  v.querySelectorAll("[data-p]").forEach(b => { b.onclick = () => open(b.dataset.p); }); $("fed").onclick = fastSheet;
  v.querySelectorAll("[data-g]").forEach(b => { b.onclick = () => { const k = b.dataset.g, y = scrollY; V.mo = V.mo === k ? "" : k; render(); scrollTo(0, y); const n = document.querySelector(`[data-g="${k}"]`); n.focus({ preventScroll: true }); if (V.mo) { const r = n.parentElement.getBoundingClientRect(), low = innerHeight - 90; if (r.top < 0 || r.bottom > low) scrollBy({ top: Math.min(r.top - 12, r.bottom - low), behavior: "smooth" }); } }; });
}
/** Direktwahl: bis zu sechs Punkte, in der Reihenfolge des Antippens */
function fastSheet() {
  let F = FAST.get(); const A = [["Häufig gebraucht", ["scan", "rezepte"]]].concat(GROUPS.map(g => [g.t, g.keys.filter(FAST.ok)]));
  sheet(`<h2>Direktwahl</h2><p>Diese Punkte stehen auf diesem Gerät ganz oben unter „Mehr“. Höchstens ${FAST.MAX}, in der Reihenfolge, in der du sie antippst.</p><form id="ffs">${A.map(a => `<h3>${esc(a[0])}</h3><div class="chips wrap">${a[1].map(k => `<button type="button" class="chip" data-f="${k}">${mini(k)}${esc(FAST.name(k))}</button>`).join("")}</div>`).join("")}<p class="mute" id="fn" role="status"></p><div class="row stick"><button type="button" class="btn" id="fz">Vorgabe</button><button class="btn main">Fertig</button></div></form>`, s => {
    const up = () => { s.querySelectorAll("[data-f]").forEach(b => b.setAttribute("aria-pressed", F.includes(b.dataset.f))); $("fn").textContent = F.length ? F.map(FAST.name).join(", ") : "Nichts gewählt"; }; up();
    s.querySelectorAll("[data-f]").forEach(b => { b.onclick = () => { const k = b.dataset.f; if (F.includes(k)) F = F.filter(x => x !== k); else if (F.length >= FAST.MAX) return toast("Mehr als " + FAST.MAX + " passen nicht. Nimm erst etwas heraus."); else F = F.concat(k); up(); }; });
    $("fz").onclick = () => { F = FAST.STD.filter(FAST.ok); up(); }; $("ffs").onsubmit = e => { e.preventDefault(); FAST.set(F); closeSheet(); render(); };
  });
}

PAGES.freunde = { t: "Freunde und Familie", s: () => { const n = all("friend").length; return n ? n + " eingetragen" : "Wen habt ihr lange nicht gesprochen oder gesehen?"; }, r: v => {
  const t = today(), hist = S.hist.concat(S.events), rate = x => Math.max(x.c.talk ? (x.c.since == null ? 0.9 : x.c.since / x.c.talk) : 0, +x.f.every && !x.s.next ? (x.s.since == null ? 0.9 : x.s.since / x.f.every) : 0);
  const F = all("friend").map(f => { const c = L.contact(f, hist, t); return { f, c, s: c.seen }; }).sort((a, b) => rate(b) - rate(a)), slots = L.freeSlots(context(), 3), when = (n, none) => n == null ? none : n === 0 ? "heute" : n === 1 ? "gestern" : "vor " + L.ago(n);
  const bar = (n, every) => `<div class="bar"><i class="${n != null && n >= every ? "over" : ""}" style="width:${n == null ? 0 : Math.min(100, Math.round(n / every * 100))}%"></i></div>`;
  const li = x => `<div class="fr"><button class="body" data-f="${esc(x.f.id)}"><b>${esc(x.f.name)}</b>${x.f.who ? `<span class="mute"> · für ${esc(pname(x.f.who))}</span>` : ""}</button><button class="btn small" data-talk="${esc(x.f.id)}" aria-label="Heute mit ${esc(x.f.name)} gesprochen">Gesprochen</button>
    ${x.c.talk ? `<small class="${x.c.due ? "late" : ""}">Kontakt ${esc(when(x.c.since, "noch nicht eingetragen"))}</small><small>${esc(L.rhythm(x.c.talk))}</small>${bar(x.c.since, x.c.talk)}` : x.c.since != null && x.c.last !== x.s.last ? `<small>Gesprochen ${esc(when(x.c.since))}</small><small></small>` : ""}
    ${+x.f.every !== 0 ? `<small>${x.s.next ? "Nächstes Treffen " + esc(rel(x.s.next)) : x.s.since == null ? "Noch kein Treffen" : "Gesehen " + esc(when(x.s.since))}</small><small>${esc(L.rhythm(+x.f.every || 42))}</small>${bar(x.s.next ? 0 : x.s.since, +x.f.every || 42)}` : ""}</div>`;
  const grp = (h, G) => G.length ? `<h2>${h}</h2>${G.map(li).join("")}` : "";
  v.innerHTML = `<p class="mute">Tippe auf „Gesprochen“, wenn ihr telefoniert, geschrieben oder euch gesehen habt. Treffen findet die App auch selbst, wenn der Name im Titel eines Kalendertermins steht.</p>${grp("Familie", F.filter(x => x.f.kind === "fam"))}${grp("Freunde", F.filter(x => x.f.kind !== "fam"))}
    <div class="row"><button class="btn main" id="nf">Person eintragen</button></div>${slots.length ? `<h2>Gute freie Zeiten</h2><p>${slots.map(s => esc(L.wdm(s.day) + " ab " + s.from)).join("<br>")}</p>` : ""}`;
  $("nf").onclick = () => friendSheet(null); bindTalk(v); v.querySelectorAll("[data-f]").forEach(b => { b.onclick = () => friendSheet(get(b.dataset.f)); });
} };
function bindTalk(root) {
  root.querySelectorAll("[data-talk]").forEach(b => { b.onclick = () => { const f = get(b.dataset.talk); if (!f) return; put("friend", Object.assign(f, { tlast: today() })); toast(f.name + ": Kontakt heute eingetragen"); }; });
  root.querySelectorAll("[data-tday]").forEach(b => { b.onclick = () => { const f = get(b.dataset.tday); if (f) form("Wann war der letzte Kontakt mit " + f.name + "?", `<label class="f">Datum<input type="date" name="d" required max="${today()}" value="${L.addDays(today(), -1)}"></label>`, d => { put("friend", Object.assign(f, { tlast: d.d })); }); }; });
}
function friendSheet(f) {
  const x = f || { name: "", every: 42, talk: 14, kind: "freund", who: "" }, days = (v, zero) => { const O = [[0, zero], [7, "jede Woche"], [14, "alle 2 Wochen"], [28, "alle 4 Wochen"], [42, "alle 6 Wochen"], [60, "alle 2 Monate"], [91, "alle 3 Monate"], [182, "alle 6 Monate"], [365, "einmal im Jahr"]]; return O.some(o => o[0] === +v) ? O : O.concat([[+v, L.rhythm(v)]]).sort((a, b) => a[0] - b[0]); };
  form(f ? f.name : "Neue Person", `<label class="f">Name<input type="text" name="name" required maxlength="60" value="${esc(x.name)}"><small>So, wie er in euren Terminen steht.</small></label><div class="two"><label class="f">Gehört zu<select name="kind">${opts([["freund", "Freunde"], ["fam", "Familie"]], x.kind)}</select></label><label class="f">Wer hält Kontakt?<select name="who">${whoOpts(x.who, "Wir alle")}</select></label></div>
    <div class="two"><label class="f">Kontakt alle … Tage<input type="number" inputmode="numeric" name="talk" min="1" max="365" value="${+x.talk || ""}" placeholder="egal"><small>Leer lassen für keine Erinnerung.</small></label><label class="f">Letzter Kontakt<input type="date" name="tlast" max="${today()}" value="${esc(x.tlast)}"></label></div>
    <div class="two"><label class="f">Treffen<select name="every">${opts(days(x.every == null ? 42 : x.every, "keine Erinnerung"), x.every == null ? 42 : +x.every)}</select></label><label class="f">Zuletzt gesehen<input type="date" name="last" max="${today()}" value="${esc(x.last)}"><small>Nur falls es nicht im Kalender steht.</small></label></div>
    <label class="f">Weitere Namen, mit Komma getrennt<input type="text" name="words" value="${esc(x.words)}" placeholder="z. B. Spitzname, Familie Muster"></label>`,
    d => { put("friend", Object.assign(x, { name: d.name.trim(), words: d.words.trim(), kind: d.kind, who: d.who || null, talk: +d.talk || 0, tlast: d.tlast || null, every: +d.every, last: d.last || null }), f ? undefined : uid()); }, f ? () => del(f.id) : null);
}
function seenSheet(id) { const f = get(id); form("Wann habt ihr " + f.name + " gesehen?", `<label class="f">Datum<input type="date" name="last" required max="${today()}" value="${today()}"></label>`, d => { put("friend", Object.assign(f, { last: d.last })); }); }

// ------------------------------------------------------------------ Claude
const PLAN_FORMAT = `Antworte am Ende mit genau einem JSON-Block in dieser Form, damit ich ihn in unsere Familien-App einfügen kann (Mengen für alle zusammen, Zahlen ohne Einheit im Feld "menge"):
\`\`\`json
{"mahlzeiten":[{"datum":"JJJJ-MM-TT","mahlzeit":"Frühstück|Mittag|Snack|Abend","titel":"","kcal":0,"portionen":2,"zutaten":[{"name":"","menge":0,"einheit":"g","abteilung":"${L.DEPTS.join("|")}"}],"zubereitung":[""]}],"einkauf":[{"name":"","menge":0,"einheit":"","abteilung":""}]}
\`\`\``;
function mealPrompt(wish) {
  const mon = V.mon || L.monday(today()), from = mon < today() ? today() : mon, to = L.addDays(mon, 6), K = [], C = cfg();
  for (let k = from; k <= to; k = L.addDays(k, 1)) { const e = L.dayEvents(S.events, k).filter(x => !x.ad && new Date(x.e).getHours() >= 16); K.push(`${L.WDL[L.wday(k)]} ${k}: ${e.length ? "abends belegt " + e.map(x => time(x.s) + "–" + time(x.e)).join(", ") : "abends frei"}`); }
  const have = all("meal").filter(m => m.date >= from && m.date <= to).map(m => `${m.date} ${m.slot}: ${m.title}`), last = [...new Set(all("meal").filter(m => m.date < from && m.date >= L.addDays(from, -21)).map(m => m.title))].slice(0, 30);
  return `Plane unser Essen von ${from} bis ${to} für ${persons().length || 2} Personen.\n${C.food ? "Das gilt bei uns immer: " + C.food + "\n" : ""}${wish ? "Wunsch für diese Woche: " + wish + "\n" : ""}\nSo sehen die Tage aus:\n${K.join("\n")}\n${have.length ? "\nSchon geplant, bitte so lassen:\n" + have.join("\n") + "\n" : ""}${all("stock").length ? "\nDas haben wir noch da, bitte möglichst aufbrauchen und zuerst, was bald abläuft:\n" + L.stockLines(all("stock")).join("\n") + "\n" : ""}${last.length ? "\nIn den letzten Wochen gab es: " + last.join(", ") + "\n" : ""}\n${PLAN_FORMAT}`;
}
/** Eingefügter Text, der nach einem fertigen Plan aussieht */
const planLike = t => /"(mahlzeiten|einkauf)"\s*:/.test(t);
function claudeMeals() {
  sheet(`<h2>Essen mit Claude planen</h2><div class="row"><button class="btn" id="ap">Fertigen Plan einfügen</button></div><label class="f">Wünsche für diese Woche<textarea id="wi" rows="2" placeholder="z. B. zweimal vegetarisch, Reste verwerten"></textarea></label><label class="f">Gilt bei euch immer<textarea id="fd" rows="2" placeholder="z. B. Ziel 1.700 kcal pro Tag, keine Pilze, Einkauf bei Lidl">${esc(cfg().food)}</textarea></label>
    <p>Die App kopiert daraus einen Auftrag. Füge ihn bei Claude ein und schick ihn ab. Das geht mit jedem eurer beiden Konten.</p>
    <p class="mute">Der Auftrag enthält eure Essenswünsche, die bisherigen Gerichte, was in der Speisekammer ist und wann ihr abends belegt seid. Titel von Terminen und Gesundheitsdaten sind nicht dabei.</p><div class="row stick"><button class="btn" data-x>Schließen</button><button class="btn main" id="cq">Auftrag kopieren</button></div>`, () => {
    $("ap").onclick = () => planPaste();
    // Landet die Antwort von Claude in einem dieser Felder, geht es gleich beim Einfügen weiter
    ["wi", "fd"].forEach(i => { $(i).addEventListener("input", e => { const t = e.target.value; if (planLike(t)) planPaste(t); }); });
    $("cq").onclick = async () => { const c = cfg(), f = $("fd").value.trim(), w = $("wi").value.trim(); if ((c.food || "") !== f) { c.food = f; put("cfg", c, "cfg"); } if (await copy(mealPrompt(w), "Kopiert. Jetzt bei Claude einfügen.")) { planPaste(); openUrl("https://claude.ai/new"); } };
  });
}
/** Antwort von Claude einfügen. Der Knopf bleibt unten immer sichtbar, darüber steht gleich, was erkannt wurde. */
function planPaste(txt) {
  sheet(`<h2>Plan von Claude einfügen</h2><label class="f">Kopiere Claudes ganze Antwort und füge sie hier ein<textarea id="an"></textarea></label><details><summary>Der Plan wird nicht erkannt?</summary><p>Die App liest nur Pläne in einer bestimmten Form. Kopiere diesen Auftrag, füge ihn in dem Claude-Chat ein, in dem dein Plan steht, und hol dir die neue Antwort.</p><button class="btn" id="af">Auftrag für einen vorhandenen Plan kopieren</button></details><div class="row stick"><p id="as" role="status" style="flex:1 0 100%;margin:0"></p><button class="btn" data-x>Schließen</button><button class="btn main" id="im">Weiter</button></div>`, () => {
    const say = (t, bad) => { $("as").textContent = t; $("as").className = bad ? "late" : ""; }, count = (n, a, b) => n === 1 ? a : n + " " + b;
    const look = () => { if (!$("an").value.trim()) { say(""); return null; } try { const p = L.parsePlan($("an").value); say("Erkannt: " + [p.meals.length && count(p.meals.length, "eine Mahlzeit", "Mahlzeiten"), p.shop.length && count(p.shop.length, "ein Einkauf", "Einkäufe")].filter(Boolean).join(" und ") + "."); return p; } catch (e) { say(e.message, true); return null; } };
    $("an").value = txt || ""; if (txt) { $("an").dataset.typed = 1; look(); } $("an").oninput = look;
    $("im").onclick = () => { if (!$("an").value.trim()) { say("Füge zuerst die Antwort von Claude ein.", true); $("an").focus(); return; } const p = look(); if (p) importPlan(p, $("an").value); };
    $("af").onclick = () => copy("Gib den Essensplan aus diesem Chat vollständig in der folgenden Form aus. Ändere nichts am Inhalt und ergänze zu jeder Mahlzeit das Datum.\n\n" + PLAN_FORMAT, "Kopiert. Jetzt im Chat mit dem Plan einfügen.");
  });
}
function openUrl(u) { if (NATIVE) NATIVE.open(u); else window.open(u, "_blank", "noopener"); }
/** p: geprüfter Plan, txt: der eingefügte Text, damit „Zurück“ ihn nicht verliert */
function importPlan(p, txt) {
  const M = all("meal"), rep = p.meals.filter(m => M.some(o => o.date === m.date && o.slot === m.slot)).length;
  sheet(`<h2>${p.meals.length ? (p.meals.length === 1 ? "Eine Mahlzeit" : p.meals.length + " Mahlzeiten") : "Einkäufe"} übernehmen?</h2><ul>${p.meals.map(m => `<li>${esc(L.wdm(m.date) + ", " + m.slot + ": " + m.title)}</li>`).join("")}</ul>${p.shop.length ? `<p>Dazu ${p.shop.length} Sachen für die Einkaufsliste.</p>` : ""}${rep ? `<p class="late">${rep === 1 ? "Eine Mahlzeit" : rep + " Mahlzeiten"} im Plan ${rep === 1 ? "wird" : "werden"} ersetzt.</p>` : ""}${p.bad.length ? `<p class="late">Nicht lesbar: ${esc(p.bad.join(", "))}</p>` : ""}<div class="row stick"><button class="btn" id="bk">Zurück</button><button class="btn main" id="ok">Übernehmen</button></div>`, () => {
    sheetGuard = true; $("bk").onclick = () => planPaste(txt);
    $("ok").onclick = () => {
      p.meals.forEach(m => { M.filter(o => o.date === m.date && o.slot === m.slot).forEach(o => del(o.id)); put("meal", m, uid()); }); if (p.shop.length) addShop(p.shop);
      closeSheet(); if (p.meals.length) V.mon = L.monday(p.meals.map(m => m.date).sort()[0]); go("essen"); toast("Übernommen");
    };
  });
}
PAGES.claude = { t: "Claude", s: () => "Essen planen, Einkäufe und Termine per Chat", r: v => {
  const link = S.claude && S.conn ? S.conn.url + "?claude=" + S.claude : "";
  v.innerHTML = `<h2>Essensplan übernehmen</h2><p>Lass Claude eine Woche planen und füge die Antwort hier ein.</p><div class="row"><button class="btn main" id="cm">Essen mit Claude planen</button><button class="btn" id="cn">Plan einfügen</button></div>
    <h2>Claude am Computer verbinden</h2><p>Mit der Erweiterung „Familie“ liest Claude im Chat eure Termine, den Essensplan und die Listen und ergänzt sie. Das geht nur in der Claude-App am Computer. Am Handy und im Browser lehnt Claude die Verbindung ab, weil Google Antworten über eine zweite Adresse umleitet. Zyklus-, Schlaf- und Schrittdaten, Geld und Arbeitszeiten sieht Claude nicht.</p>
    ${!S.conn ? '<p class="empty">Dafür muss die App erst mit Google verbunden sein.</p>' : link ? `<ol class="steps"><li>Am Computer die Datei <b>Familie.mcpb</b> doppelt anklicken und <b>Installieren</b> wählen. Öffnet sie sich nicht, geht es in der Claude-App unter <b>Einstellungen</b>, <b>Erweiterungen</b>, <b>Erweiterte Einstellungen</b>.</li><li>Diese Adresse in das Feld „Adresse für Claude“ einfügen und speichern:<textarea class="code" readonly id="cu">${esc(link)}</textarea><button class="btn small" id="cc">Adresse kopieren</button></li><li>Im Chat zum Beispiel schreiben: „Plan mit Familie unser Essen für nächste Woche und setz die Zutaten auf die Liste.“</li></ol><p class="mute">Die Adresse ist wie ein Schlüssel zu Kalender und Listen. Gib sie nur in eure eigene Claude-App ein.</p>` : '<div class="row"><button class="btn" id="cg">Adresse für Claude anzeigen</button></div>'}`;
  $("cm").onclick = claudeMeals; $("cn").onclick = () => planPaste(); if ($("cc")) $("cc").onclick = () => copy(link, "Adresse kopiert");
  if ($("cg")) $("cg").onclick = async () => { try { S.claude = (await call({ a: "claude" })).claude; save(); render(); } catch (e) { toast(e.message, 5000); } };
} };

// ------------------------------------------------------------------ Einstellungen
PAGES.familie = { t: "Familie und Kalender", s: () => persons().map(p => p.name).join(", "), r: v => {
  const C = cfg();
  v.innerHTML = `${peopleHtml()}
    <h2>Kalender</h2>${S.cals.length ? `<p class="mute">Welche Google Kalender sollen erscheinen, und wem gehören sie?</p>${S.cals.map(c => { const x = (C.cals || {})[c.id] || {}; return `<div style="border-bottom:1px solid var(--line);padding:6px 0"><label class="c"><input type="checkbox" data-con="${esc(c.id)}"${x.on ? " checked" : ""}> ${esc(c.name)}</label>${x.on ? `<div class="two" style="align-items:center"><select data-cwho="${esc(c.id)}" aria-label="Wem gehört ${esc(c.name)}?">${whoOpts(x.who, "Gemeinsam")}</select><label class="c"><input type="checkbox" data-cwork="${esc(c.id)}"${x.work ? " checked" : ""}> beruflich</label></div>` : ""}</div>`; }).join("")}` : '<p class="empty">Erscheinen hier, sobald die App mit Google verbunden ist.</p>'}
    ${S.cals.length ? '<div class="row"><button class="btn" id="kim">Termine aus einem anderen Kalender importieren</button></div>' : ""}
    <h2>Volle Wochen erkennen</h2><form id="wf"><label class="f">Eine Woche ist voll ab … beruflichen Terminen<input type="number" name="l" min="1" max="40" value="${C.loadLimit || 5}"></label><label class="f">Wörter, an denen berufliche Termine erkannt werden<textarea name="w">${esc(C.workWords != null ? C.workWords : L.WORK_WORDS)}</textarea></label><button class="btn main">Speichern</button></form>`;
  const setCal = (id, ch) => { const c = cfg(); c.cals = Object.assign({}, c.cals); c.cals[id] = Object.assign({}, c.cals[id], ch); S.histAt = ""; S.arch = {}; put("cfg", c, "cfg"); };
  v.querySelectorAll("[data-con]").forEach(x => { x.onchange = () => setCal(x.dataset.con, { on: x.checked }); }); v.querySelectorAll("[data-cwho]").forEach(x => { x.onchange = () => setCal(x.dataset.cwho, { who: x.value || null }); }); v.querySelectorAll("[data-cwork]").forEach(x => { x.onchange = () => setCal(x.dataset.cwork, { work: x.checked }); });
  $("wf").onsubmit = e => { e.preventDefault(); const d = fd(e.target), c = cfg(); c.loadLimit = +d.l; c.workWords = d.w.trim(); put("cfg", c, "cfg"); toast("Gespeichert"); };
  if ($("kim")) $("kim").onclick = importSheet; bindPeople(v);
} };
function personSheet(p) {
  const x = p || { name: "", kid: true, color: COLORS[persons().length % COLORS.length], pos: persons().length };
  form(p ? p.name : "Kind dazu", `<label class="f">Name<input type="text" name="name" required maxlength="30" value="${esc(x.name)}"></label><label class="f">Farbe<select name="color">${opts([["#0f766e", "Grün"], ["#c2410c", "Orange"], ["#6d4bb5", "Violett"], ["#1d6fb8", "Blau"], ["#a21d53", "Beere"], ["#4d7c0f", "Oliv"]], x.color)}</select></label>
    ${x.kid ? "" : `<label class="c"><input type="checkbox" name="mailOn"${x.mailOn ? " checked" : ""}> <span>Morgens eine Übersicht per E-Mail<small>Zwischen 6 und 7 Uhr, ohne Gesundheitsdaten.</small></span></label><label class="f">E-Mail-Adresse<input type="email" name="mail" value="${esc(x.mail)}"></label>`}`,
    d => { if (d.mailOn && !d.mail) { toast("Für die Übersicht fehlt die E-Mail-Adresse"); return false; } put("person", Object.assign(x, { name: d.name.trim(), color: d.color, kid: !!x.kid }, x.kid ? {} : { mailOn: !!d.mailOn, mail: d.mail.trim() }), p ? undefined : uid()); }, p && p.kid ? () => { if (confirm(p.name + " entfernen?")) del(p.id); } : null);
}
const APP_URL = "https://kullukschan.github.io/zyklus/familie/";
const pairCode = () => "FAMILIE1|" + S.conn.url.replace(/^https:\/\/script\.google\.com\/macros\/s\//, "").replace(/\/exec$/, "") + "|" + S.conn.token + "|" + S.conn.key;
function parsePair(t) {
  t = String(t || "").trim(); const h = t.indexOf("#p="); if (h >= 0) try { t = decodeURIComponent(t.slice(h + 3)); } catch (e) { return null; }
  const p = t.split("|"); if (p.length !== 4 || p[0] !== "FAMILIE1" || !/^[\w-]{20,200}$/.test(p[1]) || !/^\w{20,80}$/.test(p[2]) || !/^[\w-]{40,50}$/.test(p[3])) return null;
  return { url: "https://script.google.com/macros/s/" + p[1] + "/exec", token: p[2], key: p[3] };
}
PAGES.google = { t: "Google und zweites Handy", s: () => S.conn ? "Verbunden" : "Noch nicht verbunden", r: v => {
  if (!S.conn) { v.innerHTML = connectHtml(); bindConnect(); return; }
  const warn = S.tz && S.tz !== Intl.DateTimeFormat().resolvedOptions().timeZone;
  v.innerHTML = `${warn ? `<p class="late">Im Google-Teil ist die Zeitzone ${esc(S.tz)} eingestellt. Stell dort unter Projekteinstellungen deine Zeitzone ein, sonst stimmen die Uhrzeiten in der Morgenmail nicht.</p>` : ""}<h2>Zweites Handy verbinden</h2><p>Öffne dort die Familien-App, wähle „Mit der Familie verbinden“ und füge den Code ein. Mit einem iPhone kannst du auch das Bild scannen.</p><div class="qr">${qr(APP_URL + "#p=" + encodeURIComponent(pairCode()))}</div><div class="row"><button class="btn" id="pc">Code kopieren</button></div><p class="mute">Der Code öffnet euren Kalender und eure Listen. Zeig ihn nur deiner Familie.</p>
    <h2>Dieses Gerät</h2><div class="row"><button class="btn bad" id="dc">Verbindung hier entfernen</button></div>`;
  $("pc").onclick = () => copy(pairCode(), "Code kopiert");
  $("dc").onclick = () => { if (!confirm("Verbindung und gemeinsame Daten von diesem Gerät entfernen? In Google bleibt alles erhalten." + (S.out.length ? " " + S.out.length + " Änderungen sind noch nicht übertragen und gehen verloren." : ""))) return; S = JSON.parse(JSON.stringify(EMPTY)); save(); go("heute"); };
} };
function qr(t) { const q = qrcode(0, "L"); q.addData(t); q.make(); const n = q.getModuleCount(); let p = ""; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) p += "M" + (c + 3) + "," + (r + 3) + "h1v1h-1z"; return `<svg viewBox="0 0 ${n + 6} ${n + 6}" shape-rendering="crispEdges" role="img" aria-label="Code zum Verbinden"><rect width="100%" height="100%" fill="#fff"/><path d="${p}" fill="#000"/></svg>`; }
function connectHtml() {
  return `<h2>Mit Google verbinden</h2><p>Der Google-Teil wird einmal im eigenen Google-Konto eingerichtet, das dauert etwa zehn Minuten am Computer. Die Schritte stehen in der Anleitung. Danach trägst du hier zwei Angaben ein.</p><form id="cf"><label class="f">Adresse der Web-App<input type="url" name="url" required placeholder="https://script.google.com/macros/s/…/exec"></label><label class="f">Familiencode<input type="text" name="token" required autocomplete="off"></label><button class="btn main wide">Verbinden</button></form>
    <h2>Mit der Familie verbinden</h2><p>Ist schon ein Handy verbunden? Kopiere dort den Code unter „Mehr“, „Google und zweites Handy“.</p><form id="pf"><label class="f">Code<textarea name="p" required class="code"></textarea></label><button class="btn wide">Mit Code verbinden</button></form>`;
}
function bindConnect() {
  const go2 = async (c, btn) => {
    btn.disabled = true; const o = S.conn; S.conn = c;
    let r; try { r = await call({ a: "sync", since: 0, ops: [] }); } catch (e) { S.conn = o; btn.disabled = false; return toast(e instanceof TypeError ? "Keine Verbindung zu dieser Adresse. Prüfe Adresse und Freigabe „Jeder“." : e.message, 7000); }
    const mine = Object.assign({}, S.items), oldMe = S.me; S.items = {}; S.out = []; S.rev = 0; S.histAt = "";
    r.items.forEach(i => { if (!i.del) S.items[i.id] = { type: i.type, data: i.data }; }); S.rev = r.rev;
    // schon hier Eingetragenes mitnehmen. Passt der Name zu keiner Person, wird gefragt, statt eine dritte anzulegen
    const first = !persons().length, own = mine[oldMe] && mine[oldMe].data, same = own && adults().find(p => L.norm(p.name) === L.norm(own.name)); S.me = null;
    if (oldMe && own) { if (first) { S.me = oldMe; Object.keys(mine).forEach(k => put(mine[k].type, mine[k].data, k)); } else { S.pend = { items: mine, me: oldMe }; if (same) adopt(same.id); } }
    save(); closeSheet(); toast("Verbunden"); if (!S.me) return askMe(); go("heute"); sync();
  };
  $("cf").onsubmit = e => { e.preventDefault(); const d = fd(e.target), u = d.url.trim(); if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u)) return toast("Die Adresse muss mit https://script.google.com/macros/s/ beginnen und mit /exec enden.", 6000); go2({ url: u, token: d.token.trim(), key: b64e(crypto.getRandomValues(new Uint8Array(32))) }, e.target.querySelector(".btn")); };
  $("pf").onsubmit = e => { e.preventDefault(); const c = parsePair(fd(e.target).p); if (!c) return toast("Das ist kein vollständiger Familien-Code."); go2(c, e.target.querySelector(".btn")); };
}
const b64e = b => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64d = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));

// ------------------------------------------------------------------ Erster Start
function welcome() {
  if (S.conn) return askMe();
  const pair = parsePair(location.hash), ios = /iPhone|iPad/.test(navigator.userAgent) && !navigator.standalone;
  head.x = ""; $("top").innerHTML = "<h1>Willkommen in eurer Familien-App</h1><div class=\"sub\">Kalender, Einkauf, Essen, Haushalt und Freunde an einem Ort</div>";
  if (pair && ios) {
    $("view").innerHTML = `<h2>Auf dem iPhone einrichten</h2><ol class="steps"><li><button class="btn main" id="pc">Familien-Code kopieren</button></li><li>Unten in Safari auf <b>Teilen</b> und dann <b>Zum Home-Bildschirm</b> tippen.</li><li>Die neue App „Familie“ öffnen, „Mit der Familie verbinden“ wählen und den Code einfügen.</li></ol><p class="mute">Der Umweg ist nötig, weil das iPhone Daten aus Safari nicht an die App weitergibt.</p>`;
    $("pc").onclick = () => copy(location.hash.slice(3) && decodeURIComponent(location.hash.slice(3)), "Code kopiert"); return;
  }
  $("view").innerHTML = `${ios ? '<p class="hint">Tippe unten in Safari auf <b>Teilen</b> und dann <b>Zum Home-Bildschirm</b>. Richte die App erst danach ein.</p>' : ""}<h2>Neu anfangen</h2><form id="wf"><div class="two"><label class="f">Dein Name<input type="text" id="wn" required maxlength="30" autocomplete="off"></label><label class="f">Zweite Person<input type="text" id="wn2" maxlength="30" autocomplete="off" placeholder="auch später möglich"></label></div><button class="btn main wide">Los</button></form><p class="mute">Google verbindest du später unter „Mehr“.</p>
    <h2>Mit der Familie verbinden</h2><p>Wenn die App auf einem anderen Handy schon läuft, füge hier den Code von dort ein.</p><form id="pf"><textarea name="p" class="code" required aria-label="Familien-Code">${pair ? esc(decodeURIComponent(location.hash.slice(3))) : ""}</textarea><button class="btn wide">Verbinden</button></form><form id="cf" class="hidden"></form>
    <h2>Erst einmal ansehen</h2><button class="btn wide" id="dm">Mit Beispieldaten ausprobieren</button>`;
  bindConnect(); $("dm").onclick = () => { startDemo(); };
  $("wf").onsubmit = e => { e.preventDefault(); const id = uid(); S.me = id; const n = $("wn").value.trim(), n2 = $("wn2").value.trim(), two = n2 && L.norm(n) !== L.norm(n2) ? uid() : null; put("person", { name: n, color: COLORS[0], pos: 0 }, id); if (two) put("person", { name: n2, color: COLORS[1], pos: 1 }, two); put("cfg", Object.assign({ cals: {} }, cfg(), { users: [id].concat(two || []) }), "cfg"); V.tab = "heute"; render(); };
}
function startDemo() { DEMO = true; S = Object.assign({}, EMPTY, window.familieDemo(L, today())); V.tab = "heute"; V.sub = ""; V.day = ""; V.mon = ""; if (window.HEALTH) HEALTH.demo(); render(); scrollTo(0, 0); }
