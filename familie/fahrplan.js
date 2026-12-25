"use strict";
/* Tätigkeitsstätten je Person, Strecken dazwischen und der Fahrplan: wann jemand planmäßig wohin fährt.
   Je Person ein Eintrag „cfg“ mit wp:1 (who, orte: Tätigkeitsstätten und Zuhause, legs: einfache Strecken in km, rules: Regeln, free: eigene freie Zeiten, hol: Ferien, tags: Tags für Schultermine, skip: Abgelehntes).
   Genaue Standorte stehen nicht darin, sie bleiben auf dem Gerät. Ein geplanter Tag zählt erst, wenn ihn jemand bestätigt. */
const FP = (() => {
  const L = typeof FL !== "undefined" ? FL : require("./logic.js"), H = "h";
  /** Schulferien Nordrhein-Westfalen, erster und letzter Tag. Quelle: Ferienordnung NRW, verglichen am 25.12.2026 */
  const NW = [["2025-10-13", "2025-10-25", "Herbstferien"], ["2025-12-22", "2026-01-06", "Weihnachtsferien"], ["2026-03-30", "2026-04-11", "Osterferien"], ["2026-05-26", "2026-05-26", "Pfingstferien"], ["2026-07-20", "2026-09-01", "Sommerferien"], ["2026-10-17", "2026-10-31", "Herbstferien"], ["2026-12-23", "2027-01-06", "Weihnachtsferien"], ["2027-03-22", "2027-04-03", "Osterferien"], ["2027-05-18", "2027-05-18", "Pfingstferien"], ["2027-07-19", "2027-08-31", "Sommerferien"], ["2027-10-23", "2027-11-06", "Herbstferien"], ["2027-12-24", "2028-01-08", "Weihnachtsferien"], ["2028-04-10", "2028-04-22", "Osterferien"], ["2028-07-10", "2028-08-22", "Sommerferien"], ["2028-10-23", "2028-11-04", "Herbstferien"], ["2028-12-21", "2029-01-05", "Weihnachtsferien"], ["2029-03-26", "2029-04-07", "Osterferien"], ["2029-05-22", "2029-05-22", "Pfingstferien"], ["2029-07-02", "2029-08-14", "Sommerferien"], ["2029-10-15", "2029-10-27", "Herbstferien"], ["2029-12-20", "2030-01-04", "Weihnachtsferien"]];
  function easter(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114; return y + "-" + String(Math.floor(n / 31)).padStart(2, "0") + "-" + String(n % 31 + 1).padStart(2, "0"); }
  /** Feiertag als Name oder "". nw: auch Fronleichnam und Allerheiligen */
  function feast(d, nw) {
    const f = { "01-01": "Neujahr", "05-01": "Tag der Arbeit", "10-03": "Tag der Deutschen Einheit", "12-25": "1. Weihnachtstag", "12-26": "2. Weihnachtstag" }[d.slice(5)]; if (f) return f; if (nw && d.slice(5) === "11-01") return "Allerheiligen";
    return { "-2": "Karfreitag", 1: "Ostermontag", 39: "Christi Himmelfahrt", 50: "Pfingstmontag", 60: nw ? "Fronleichnam" : "" }[L.diff(easter(+d.slice(0, 4)), d)] || "";
  }
  /** Warum an diesem Tag nichts geplant ist, sonst "" */
  function off(wp, d) { const f = (wp.free || []).find(x => x[0] <= d && d <= x[1]); if (f) return f[2] || "frei"; const h = wp.hol == null ? "NW" : wp.hol; if (!h) return ""; const z = feast(d, h === "NW"); if (z || h !== "NW") return z; const s = NW.find(x => x[0] <= d && d <= x[1]); return s ? s[2] : ""; }
  /** Kalenderwoche nach ISO */
  const kw = d => { const t = L.addDays(L.monday(d), 3); return Math.floor(L.diff(t.slice(0, 4) + "-01-01", t) / 7) + 1; };
  const byId = (wp, id) => (wp.orte || []).find(p => p.id === id), legKey = (a, b) => a < b ? a + "|" + b : b + "|" + a, node = p => p.kind === "home" ? H : p.id;
  /** Einfache Strecke zwischen zwei Orten in km, null: fehlt */
  function leg(wp, a, b) { if (a === b) return 0; const k = (wp.legs || {})[legKey(a, b)]; if (k != null) return k; const o = a === H ? b : b === H ? a : "", p = o && byId(wp, o); return p && p.kind === "erste" && p.km ? p.km : null; }
  /** Die Wege eines Tages, von zu Hause und wieder zurück. S: Orte in ihrer Reihenfolge → je Halt { km, way, miss }.
      Zwischen Wohnung und erster Tätigkeitsstätte zählt die Entfernung (way: 2 hin und zurück, 1 nur ein Weg, 0 keiner). Alle anderen Wege zählen als gefahrene Kilometer beim auswärtigen Ort. */
  function tour(wp, S) {
    const R = S.map(p => ({ p, km: 0, way: 0, miss: false })), W = {}, N = [{ k: H }]; S.forEach((p, i) => N.push(p.kind === "home" ? { k: H } : { k: p.id, p, r: R[i] })); N.push({ k: H });
    let own = 0; for (let i = 1; i < N.length; i++) {
      const a = N[i - 1], b = N[i]; if (a.k === b.k) continue; const E = x => x.p && x.p.kind === "erste", aus = [b, a].find(x => x.p && x.p.kind !== "erste");
      if (!aus) { if (a.k === H || b.k === H) { const e = E(a) ? a : b; W[e.k] = Math.min(2, (W[e.k] || 0) + 1); } continue; }
      const k = leg(wp, a.k, b.k); if (k == null) { aus.r.miss = true; aus.r.lost = (aus.r.lost || 0) + 1; } else aus.r.km += k; if (a.k !== H && b.k !== H) own = 1;
    }
    R.forEach(r => { if (r.p.kind === "home") r.km = null; else if (r.p.kind === "erste") { r.way = W[r.p.id] || 0; r.km = leg(wp, H, r.p.id); r.miss = r.km == null && r.way > 0; } else { if (r.miss && r.lost === 2 && !own && r.p.km && !r.km) { r.km = r.p.km; r.miss = false; } r.km = r.miss ? null : L.r2(r.km); } }); return R;
  }
  /** Geplante Halte an einem Tag, nach Uhrzeit: [{ p, a, b }] */
  function plan(wp, d) {
    if (off(wp, d)) return []; const w = L.wday(d), g = kw(d) % 2, seen = {};
    return (wp.rules || []).filter(r => r.from <= d && (!r.to || d <= r.to) && r.wd.includes(w) && (!r.every || (r.every === 1) === (g === 0))).flatMap(r => r.st).map(s => ({ p: byId(wp, s.p), a: s.a, b: s.b })).filter(s => { const k = s.p && s.p.id + s.a; return s.p && !seen[k] && (seen[k] = 1); }).sort((x, y) => x.a < y.a ? -1 : 1);
  }
  const isAt = (w, p) => w.pl ? w.pl === p.id : p.kind === "home" ? w.kind === "home" : L.fold(w.ort) === L.fold(p.n);
  /** Geplante Tage ohne Eintrag. o: { today, now: "14:05", work: Einträge der Person, days: wie weit zurück } → [{ d, st: [{ p, a, b, km, way, miss, have }] }] */
  function pending(wp, o) {
    const out = [], skip = new Set(wp.skip || []), W = {}; o.work.forEach(w => { (W[w.d] = W[w.d] || []).push(w); });
    for (let i = o.days == null ? 60 : o.days; i >= 0; i--) {
      const d = L.addDays(o.today, -i); if (skip.has(d)) continue; const S = plan(wp, d); if (!S.length || d === o.today && S[S.length - 1].b > o.now) continue;
      const X = W[d] || [], have = S.map(s => X.some(w => isAt(w, s.p))); if (have.every(Boolean) || X.some(w => w.kind !== "home") && !have.some(Boolean)) continue; // anders eingetragen gilt als erledigt
      const T = tour(wp, S.map(s => s.p)); out.push({ d, st: S.map((s, j) => Object.assign({}, s, T[j], { have: have[j] })) });
    } return out;
  }
  /** Eintrag aus einem geplanten Halt */
  function entry(s, d, who, all1) {
    const p = s.p, w = { d, a: s.a, b: s.b, pause: 0, who, kind: p.kind, ort: p.n, pl: p.id, km: s.km || null, nd: p.kind === "home" && !!p.nd, auto: p.kind === "aus" && !!p.auto, job: p.job || "", plan: 1 };
    if (p.kind === "erste") w.way = s.way; if (p.kind === "aus") { const A = (all1 || [s]).filter(x => x.p.kind !== "home"); w.h8 = A.every(x => x.p.kind === "aus") && L.workMin({ a: A[0].a, b: A[A.length - 1].b }) > 480; } return w;
  }
  /** Eingetragene Tage, deren Wege nicht zur Reihenfolge passen: [{ d, set: [{ w, km, way }], names }]. tk am Eintrag: schon geprüft */
  function ways(wp, work, from) {
    const D = {}; work.forEach(w => { if (w.d >= from && (w.b || w.min != null)) (D[w.d] = D[w.d] || []).push(w); });
    return Object.keys(D).sort().map(d => {
      const X = D[d]; if (X.some(w => !w.a && w.kind !== "home" || w.tk && w.kind !== "home")) return null; const S = X.filter(w => w.a).sort((a, b) => a.a < b.a ? -1 : 1), P = S.map(w => (wp.orte || []).find(p => isAt(w, p) && p.kind === w.kind)); if (P.some(p => !p)) return null;
      const T = tour(wp, P), set = []; if (T.some(t => t.miss) || !P.some(p => p.kind === "aus")) return null; const done = {};
      S.forEach((w, i) => { const t = T[i]; if (w.kind === "home") return; if (w.kind === "erste") { if ((w.way == null ? 2 : w.way) !== t.way) set.push({ w, way: t.way, km: w.km || t.km }); } else if (Math.abs((+w.km || 0) - t.km) > .05) set.push({ w, km: t.km }); });
      return set.length ? { d, set, P } : null;
    }).filter(Boolean);
  }

  // ---- Standort: nur gute Messungen zählen, fehlende sagen nichts aus
  const at = (d, hm) => new Date(d + "T" + hm).getTime(), good = s => !s.x && !(s.acc > 400);
  /** War das Handy am geplanten Ort? true, false oder null (unbekannt). M: Messungen { at, p, acc, x }, V: erkannte Besuche { p, from, to } */
  function there(p, d, a, b, M, V) {
    if (p.kind === "home") return null; const t1 = at(d, a), t2 = at(d, b); if ((V || []).some(v => v.p === p.id && v.from < t2 && (v.to || v.from + 36e5) > t1)) return true;
    const G = (M || []).filter(s => good(s) && s.at >= t1 + 6e5 && s.at <= t2 - 3e5); if (G.some(s => s.p === p.id)) return true; return G.length > 1 ? false : null;
  }
  /** Längere Aufenthalte an unbekannten Orten: [{ from, to, lat, lon }], ab etwa 15 Minuten */
  function stays(M) {
    const O = []; let c = null; (M || []).filter(good).sort((x, y) => x.at - y.at).forEach(s => { if (s.p || s.lat == null) { c = null; return; } if (c && s.at - c.to < 50 * 6e4 && L.dist(c, s) < 300) { c.to = s.at; c.n++; } else O.push(c = { from: s.at, to: s.at, lat: s.lat, lon: s.lon, n: 1 }); });
    return O.filter(x => x.n > 1 && x.to - x.from >= 14 * 6e4);
  }
  // ---- Termine
  const TRIP = /ausflug|ausflüge|exkursion|wandertag|klassenfahrt|studienfahrt|kursfahrt|stufenfahrt|schulfahrt|abschlussfahrt|unterrichtsgang|fortbildung|tagung|dienstreise|hospitation|museum|theater|\bzoo\b|\boper\b|kino|besuch|besichtigung|wettkampf|turnier|sportfest|bundesjugendspiele|außerschulisch|dienstbesprechung/i;
  /** Findet der Termin wahrscheinlich nicht an einer eingetragenen Tätigkeitsstätte statt? */
  function trip(e, orte) { const loc = L.fold(e.loc || ""), N = (orte || []).filter(p => p.kind !== "home").map(p => L.fold(p.n)).filter(n => n.length > 2); if (loc && N.some(n => loc.includes(n) || n.includes(loc))) return false; return TRIP.test(e.t || "") || !!loc && !/^https?:/i.test(e.loc); }
  return { H, NW, easter, feast, off, kw, byId, legKey, node, leg, tour, plan, pending, entry, ways, there, stays, trip, isAt };
})();
if (typeof module === "object" && module.exports) module.exports = FP;

const PKEY = "familie-orte";
/** Genaue Standorte nur auf diesem Gerät und, verschlüsselt, auf den eigenen anderen („Meine Geräte“): { id: { lat, lon } } */
const GEO = (() => { let D = { s: { lat: 0, lon: 0 }, s2: { lat: 0, lon: 1 }, h: { lat: 1, lon: 1 } }; const K = PKEY + "-k"; return { all: () => { if (DEMO) return D; try { return JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { return {}; } }, /** own: kommt gerade von einem anderen eigenen Gerät */ set: (m, own) => { if (DEMO) { D = m; return; } const j = JSON.stringify(m); if (j === localStorage.getItem(K)) return; try { localStorage.setItem(K, j); if (!own && window.OWN) { OWN.touch(); OWN.soon(); } } catch (e) { toast("Der Speicher ist voll"); } } }; })();
const wpOf = who => all("cfg").find(x => x.wp && x.who === who) || null;
function wpPut(who, ch) { const o = wpOf(who), id = o ? o.id : "wp" + who, d = Object.assign({ wp: 1, who, orte: [], legs: {}, rules: [], free: [], skip: [] }, o, ch); d.skip = d.skip.slice(-300); put("cfg", d, id); if (window.FAHR) FAHR.push(); }
const oldPlaces = () => { if (DEMO || localStorage.getItem(PKEY + "-m")) return []; try { return JSON.parse(localStorage.getItem(PKEY)) || []; } catch (e) { return []; } };
/** Tätigkeitsstätten und Zuhause einer Person, mit den Standorten dieses Geräts */
function places(who) { who = who || S.me; const w = wpOf(who), G = GEO.all(), O = who === S.me ? oldPlaces() : []; return (w ? w.orte : []).map(p => Object.assign({}, p, G[p.id])).concat(O.filter(q => !w || !w.orte.some(p => p.id === q.id || L.fold(p.n) === L.fold(q.n)))); }
function setPlaces(P, who) {
  who = who || S.me; const G = Object.assign({}, GEO.all()), was = places(who); was.forEach(p => { delete G[p.id]; }); P.forEach(p => { if (p.lat != null) G[p.id] = { lat: p.lat, lon: p.lon }; }); GEO.set(G);
  if (who === S.me && !DEMO && localStorage.getItem(PKEY)) localStorage.setItem(PKEY + "-m", "1"); const w = wpOf(who) || {}, ids = new Set(P.map(p => p.id)), keep = k => k.split("|").every(i => i === FP.H || ids.has(i)), legs = {}; Object.keys(w.legs || {}).filter(keep).forEach(k => { legs[k] = w.legs[k]; });
  wpPut(who, { orte: P.map(p => { const q = Object.assign({}, p); delete q.lat; delete q.lon; return q; }), legs, rules: (w.rules || []).map(r => Object.assign({}, r, { st: r.st.filter(s => ids.has(s.p)) })).filter(r => r.st.length) }); if (who === S.me) { geoPush(); HEALTH.publishSave(); }
}
/** Übliche Kilometer für einen einzelnen Tag an diesem Ort */
const usualKm = (p, who) => { const k = p.kind === "aus" ? FP.leg(Object.assign({}, wpOf(who || S.me)), FP.H, p.id) : null; return p.kind === "home" ? null : k != null ? L.r2(2 * k) : p.km || null; };
/** Orte aus älteren Versionen lagen nur auf dem Gerät. Einmal der Person zuordnen, sobald der gemeinsame Stand da ist. */
function movePlaces() { if (DEMO || !S.me || S.conn && !(Date.now() - S.synced < 6e4)) return; // erst nach dem Abgleich, sonst überschriebe ein altes Gerät neuere Angaben
  const O = oldPlaces(); if (!O.length) return; const w = wpOf(S.me), G = Object.assign({}, GEO.all()); if (w) O.forEach(q => { const p = w.orte.find(x => x.id === q.id || L.fold(x.n) === L.fold(q.n)); if (p && q.lat != null && !G[p.id]) G[p.id] = { lat: q.lat, lon: q.lon }; }); GEO.set(G); setPlaces(places()); }

if (typeof PAGES !== "undefined") {
window.FAHR = (() => {
  const nk = k => String(L.r2(k)).replace(".", ","), WHO = () => V.wp && adults().some(p => p.id === V.wp) ? V.wp : S.me, mine = who => all("work").filter(w => w.who === who), Q = p => p.kind === "home" ? "Zuhause" : p.n;
  const json = (f, no) => { try { return JSON.parse(NATIVE[f]()); } catch (e) { return no; } }, can = () => !!NATIVE && !!NATIVE.watchSet && !DEMO, state = () => can() ? json("watchState", {}) : null, data = () => can() ? json("watchData", []) : [], visits = () => NATIVE && NATIVE.geoEvents && !DEMO ? L.visits(json("geoEvents", [])) : [];
  const chain = P => ["Zuhause"].concat(P.map(Q), "Zuhause").filter((x, i, a) => x !== a[i - 1]).join(" → ");
  const word = r => r.p.kind === "home" ? "" : r.p.kind === "erste" ? r.miss ? "Entfernung fehlt" : r.way === 2 ? nk(r.km) + " km einfach" : r.way === 1 ? nk(r.km) + " km einfach, nur ein Weg" : "kein Weg von zu Hause" : r.miss ? "Strecke fehlt" : nk(r.km) + " km gefahren";
  const jobTags = w => w && w.tags ? w.tags : TAGS.list().filter(t => /schul|arbeit|beruf|dienst/i.test(t.n)).map(t => t.id);
  /** Termine mit Schul- oder Arbeits-Tag, die auswärts stattfinden könnten und noch nicht eingetragen sind */
  function trips(who) {
    const w = wpOf(who) || {}, T = new Set(jobTags(w)), P = places(who), W = mine(who), t = today(), no = new Set(w.skip || []), out = []; if (!T.size || !P.length && who !== S.me) return out;
    calEvents().forEach(e => { if (TG.own(e) || L.evFrom(e) > t || L.evTo(e) < L.addDays(t, -21)) return; const o = evWho(e); if (o && o !== who || !TAGS.of(e).some(x => T.has(x.id)) || !FP.trip(e, P)) return;
      for (let d = L.evFrom(e), n = 0; d <= L.evTo(e) && d <= t && n < 14; d = L.addDays(d, 1), n++) { const k = "e" + e.id + "|" + d; if (d < L.addDays(t, -21) || no.has(k) || W.some(x => x.d === d && x.kind === "aus" && !x.pl) || !e.ad && new Date(e.s) > Date.now()) continue; out.push({ k, d, e }); } });
    return out.sort((a, b) => a.d < b.d ? -1 : 1).slice(-3);
  }
  const noStay = () => { try { return JSON.parse(localStorage.getItem(PKEY + "-nein")) || []; } catch (e) { return []; } };
  const stays = () => { const W = mine(S.me), no = noStay(), sk = (wpOf(S.me) || {}).skip || [], A = sets().flatMap(M => FP.stays(M)).sort((x, y) => x.from - y.from).filter((x, i, X) => !X.slice(0, i).some(y => y.to >= x.from && L.dist(x, y) < 500)); return A.filter(x => !no.includes(x.from) && !sk.includes("s" + x.from) && !W.some(w => w.d === L.keyOf(new Date(x.from)) && w.a && w.b && w.kind === "aus" && new Date(w.d + "T" + w.a) < x.to && new Date(w.d + "T" + w.b) > x.from)).slice(-2); };
  const open = who => { const w = wpOf(who); return w && (w.rules || []).length ? FP.pending(Object.assign({}, w, { orte: places(who) }), { today: today(), now: nowHM(), work: mine(who) }) : []; };
  const odd = who => { const w = wpOf(who); return w ? FP.ways(w, mine(who), L.addDays(today(), -30)).slice(-2) : []; };
  /** Messungen aller eigenen Geräte. Liegt das Handy zu Hause und das Tablet war dabei, zählt das Tablet. */
  const others = () => { const g = HEALTH.data(); return DEMO ? [] : Object.keys(g.wa || {}).filter(k => k !== g.dev).map(k => Object.values(g.wa[k]).flat()); };
  const sets = () => ((state() || {}).on ? [data()] : []).concat(others());
  const seen = (p, d, a, b, who) => { if (who !== S.me) return null; const X = sets().map((M, i) => FP.there(p, d, a, b, M, i ? [] : visits())); return X.includes(true) ? true : X.includes(false) ? false : null; };
  /** Eigene Messungen für die anderen Geräte bereitlegen, je Tag, höchstens 14 Tage */
  function share() { const g = HEALTH.data(); if (DEMO || !S.me || !OWN.on()) return; const lim = L.addDays(today(), -14), M = (state() || {}).on ? data() : [], o = {}; M.forEach(s => { const d = L.keyOf(new Date(s.at)); if (d > lim) (o[d] = o[d] || []).push(s); }); if (!g.dev) g.dev = uid().slice(0, 10); const was = JSON.stringify(g.wa || {}); g.wa = g.wa || {}; if (Object.keys(o).length) g.wa[g.dev] = o; else delete g.wa[g.dev]; Object.keys(g.wa).forEach(k => { Object.keys(g.wa[k]).forEach(d => { if (d <= lim) delete g.wa[k][d]; }); if (!Object.keys(g.wa[k]).length) delete g.wa[k]; }); if (JSON.stringify(g.wa) !== was) { HEALTH.keep(); OWN.soon(); } }
  /** Hinweise über der Arbeitszeit, auf „Heute“ und auf der eigenen Seite */
  function cards(who) {
    const w = wpOf(who), me = who === S.me; if (!w && !me) return ""; const T = w ? FP.plan(w, today()) : [], O = open(who), why = w && (w.rules || []).length ? FP.off(w, today()) : ""; let h = "";
    if (T.length) h += `<p>Heute laut Fahrplan: ${T.map(s => esc(Q(s.p)) + " " + s.a + " bis " + s.b).join(", dann ")}.</p>`; else if (why && V.tab === "mehr") h += `<p class="mute">Heute ist nichts geplant: ${esc(why)}.</p>`;
    if (me) { const now = nowHM(), s = T.find(x => x.a < now && now < x.b && seen(x.p, today(), x.a, x.b, who) === false && !mine(who).some(x1 => x1.d === today() && (isOpen(x1) || x1.kind === "aus" && !x1.pl))); if (s) h += `<section class="hint"><h3>Nicht bei ${esc(s.p.n)}?</h3><p class="late">Laut Fahrplan wärst du seit ${s.a} dort, dein Handy ist aber woanders.</p><div class="row"><button class="btn small" data-fweg="${today()}">Heute nicht</button><button class="btn small main" data-fwo>Anderen Ort eintragen</button></div></section>`; }
    if (O.length) { const bad = O.filter(x => x.st.some(s => !s.have && seen(s.p, x.d, s.a, s.b, who) === false)).length; h += `<section class="hint"><h3>${O.length === 1 ? "Ein geplanter Tag ist offen" : O.length + " geplante Tage sind offen"}</h3><p>${bad ? `<b class="late">${bad === 1 ? "An einem Tag war" : "An " + bad + " Tagen war"} dein Handy laut Standort nicht dort.</b> ` : ""}Sie zählen erst, wenn du sie bestätigst.</p><div class="row"><button class="btn small main" data-foff>Durchgehen</button></div></section>`; }
    if (me) stays().forEach(x => { const d = L.keyOf(new Date(x.from)); h += `<section class="hint"><h3>Warst du woanders arbeiten?</h3><p>${d === today() ? "Heute" : L.wdm(d)} von etwa ${time(x.from)} bis ${time(x.to)} war dein Handy an einem Ort, den die App nicht kennt.</p><div class="row"><button class="btn small" data-fsn="${x.from}">Nein</button><button class="btn small main" data-fsj="${x.from}">Eintragen</button></div></section>`; });
    trips(who).forEach(x => { h += `<section class="hint"><h3>${esc(x.e.t)}</h3><p>${x.d === today() ? "Heute" : L.wdm(x.d)}${x.e.ad ? "" : ", " + time(x.e.s) + " bis " + time(x.e.e)}${x.e.loc ? ", " + esc(x.e.loc) : ""}. Soll das als Arbeit außerhalb zählen?</p><div class="row"><button class="btn small" data-ftn="${esc(x.k)}">Nein</button><button class="btn small main" data-ftj="${esc(x.k)}">Eintragen</button></div></section>`; });
    odd(who).forEach(x => { h += `<section class="hint"><h3>Wege am ${esc(L.wdm(x.d))}</h3><p>${esc(chain(x.P))}. ${x.set.map(s => esc(s.w.ort) + ": " + (s.way != null ? s.way === 2 ? "Hin- und Rückweg" : s.way === 1 ? "nur ein Weg von zu Hause" : "kein Weg von zu Hause" : nk(s.km) + " km statt " + nk(+s.w.km || 0) + " km")).join(", ")}.</p><div class="row"><button class="btn small" data-fwn="${x.d}">So lassen</button><button class="btn small main" data-fwj="${x.d}">Übernehmen</button></div></section>`; });
    return h;
  }
  const skip = (who, k) => wpPut(who, { skip: ((wpOf(who) || {}).skip || []).concat(k) });
  function bind(v, who) {
    const on = (a, f) => v.querySelectorAll("[data-" + a + "]").forEach(b => { b.onclick = () => f(b.getAttribute("data-" + a)); });
    on("foff", () => check(who)); on("fweg", d => skip(who, d)); on("fwo", () => workSheet({ d: today(), a: nowHM(), b: "", pause: 0, who, kind: "aus", ort: "" }, { neu: true, t: "Wo arbeitest du heute?", msg: "Lass das Ende leer, wenn du noch dort bist." }));
    on("fsn", f => skip(who, "s" + f)); on("fsj", f => { const x = stays().find(z => z.from === +f); if (x) workSheet({ d: L.keyOf(new Date(x.from)), a: time(x.from), b: time(x.to), pause: 0, who, kind: "aus", ort: "" }, { neu: true, t: "Wo hast du gearbeitet?", msg: "Die Zeiten sind geschätzt. Bitte prüf sie.", pos: { lat: x.lat, lon: x.lon } }); });
    on("ftn", k => skip(who, k)); on("ftj", k => { const x = trips(who).find(z => z.k === k); if (!x) return; const one = !x.e.ad && L.evFrom(x.e) === L.evTo(x.e), a = one ? time(x.e.s) : "", b = one ? time(x.e.e) : ""; workSheet({ d: x.d, a, b, pause: 0, who, kind: "aus", ort: x.e.loc || "", zweck: x.e.t, h8: !!a && L.workMin({ a, b }) > 480 }, { neu: true, t: "Arbeit außerhalb eintragen", msg: "Aus dem Kalender. Ergänze Ort und Kilometer." }); });
    const ow = (d, f) => { const x = odd(who).find(z => z.d === d); if (!x) return; const M = {}; x.set.forEach(s => { M[s.w.id] = s; }); putMany(mine(who).filter(w => w.d === d && w.kind !== "home").map(w => { const s = M[w.id], n = Object.assign({}, w, { tk: 1 }, f && s ? s.way != null ? { way: s.way, km: s.km } : { km: s.km } : {}); delete n.id; return { id: w.id, type: "work", data: n }; })); };
    on("fwn", d => ow(d, false)); on("fwj", d => ow(d, true));
  }
  /** Geplante Tage durchgehen */
  function check(who) {
    const O = open(who).slice(-40); if (!O.length) return; const X = O.map(x => { const N = x.st.filter(s => !s.have), no = N.filter(s => seen(s.p, x.d, s.a, s.b, who) === false); return { x, N, no, v: no.length ? "" : "ja" }; });
    const ev = d => calEvents().filter(e => L.evFrom(e) <= d && L.evTo(e) >= d && TAGS.of(e).some(t => jobTags(wpOf(who)).includes(t.id)) && FP.trip(e, places(who)) && [who, ""].includes(evWho(e))); X.forEach(z => { z.ev = ev(z.x.d)[0]; if (z.ev) z.v = ""; });
    sheet(`<h2>War es so?</h2><p class="mute">Was du nicht bestätigst, zählt nicht. Uhrzeiten und Kilometer lassen sich danach an jedem Eintrag ändern.</p><form id="fcf">${X.map((z, i) => `<section class="md"><h3>${esc(L.wdm(z.x.d))}</h3><ul class="list">${z.N.map(s => `<li><span class="body">${esc(Q(s.p))}<small>${s.a} bis ${s.b}${word(s) ? ` · ${s.miss ? `<b class="late">${word(s)}</b>` : word(s)}` : ""}</small></span></li>`).join("")}</ul>${z.no.length ? `<p class="late">Laut Standort war dein Handy nicht bei ${esc(z.no.map(s => s.p.n).join(" und "))}.</p>` : ""}${z.ev ? `<p class="late">Im Kalender steht „${esc(z.ev.t)}“.</p>` : ""}<label class="f"><span class="vh">Was gilt am ${esc(L.wdm(z.x.d))}?</span><select data-i="${i}">${opts([["ja", "Ja, so eintragen"], ["nein", "Nein, an diesem Tag nicht"], ["", "Später entscheiden"]], z.v)}</select></label></section>`).join("")}<div class="row stick"><button type="button" class="btn" data-x>Abbrechen</button><button class="btn main">Übernehmen</button></div></form>`, s => {
      $("fcf").onsubmit = e => { e.preventDefault(); const no = [], put1 = []; s.querySelectorAll("[data-i]").forEach(b => { const z = X[+b.dataset.i]; if (b.value === "nein") no.push(z.x.d); if (b.value === "ja") z.N.forEach(q => { const w = FP.entry(q, z.x.d, who, z.x.st); if (z.no.includes(q)) w.nl = 1; put1.push({ id: uid(), type: "work", data: w }); }); }); closeSheet(); if (put1.length) putMany(put1); if (no.length) skip(who, no); render(); toast(put1.length ? put1.length === 1 ? "Eine Arbeitszeit eingetragen" : put1.length + " Arbeitszeiten eingetragen" : no.length ? "Gemerkt" : "Nichts geändert"); };
    });
  }

  // ---- Regeln
  const days = r => { const w = r.wd.slice().sort(); return (w.length > 2 && w[w.length - 1] - w[0] === w.length - 1 ? L.WD[w[0]] + " bis " + L.WD[w[w.length - 1]] : w.map(i => L.WD[i]).join(", ")) + (r.every ? r.every === 1 ? ", gerade Wochen" : ", ungerade Wochen" : ""); };
  function ruleSheet(who, r0) {
    const P = places(who), first = P.find(p => p.kind === "erste") || P[0], r = r0 || { id: uid().slice(0, 10), wd: [], every: 0, from: today(), to: "", st: [{ p: first.id, a: "08:00", b: "13:00" }] }, X = r.st.map(s => Object.assign({}, s)), w = Object.assign({}, wpOf(who), { orte: P });
    sheet(`<h2>${r0 ? "Regel ändern" : "Neue Regel"}</h2><form id="frf"><fieldset class="f"><legend>An welchen Tagen?</legend><div class="chips wrap">${L.WD.map((d, i) => `<button type="button" class="chip" data-wd="${i}" aria-pressed="${r.wd.includes(i)}">${d}</button>`).join("")}</div></fieldset><label class="f">Wie oft?<select name="every">${opts([[0, "Jede Woche"], [1, "Nur gerade Kalenderwochen"], [2, "Nur ungerade Kalenderwochen"]], r.every || 0)}</select></label><h3>Wohin, der Reihe nach?</h3><div id="frs"></div><div class="row"><button type="button" class="btn small" id="fra">Weiterer Ort</button></div><p id="frw" role="status"></p><div class="two"><label class="f">Gilt ab<input type="date" name="from" required value="${esc(r.from)}"></label><label class="f">Gilt bis<input type="date" name="to" value="${esc(r.to)}"><small>Leer heißt: bis auf Weiteres.</small></label></div><div class="row">${r0 ? '<button type="button" class="btn bad" id="frd">Löschen</button>' : ""}<button type="button" class="btn" data-x>Abbrechen</button><button class="btn main">Speichern</button></div></form>`, s => {
      const wd = new Set(r.wd); s.querySelectorAll("[data-wd]").forEach(b => { b.onclick = () => { const i = +b.dataset.wd; if (wd.has(i)) wd.delete(i); else wd.add(i); b.setAttribute("aria-pressed", wd.has(i)); }; });
      const sum = () => { const T = FP.tour(w, X.map(x => P.find(p => p.id === x.p))), m = T.some(t => t.miss); $("frw").innerHTML = `${esc(chain(T.map(t => t.p)))}<br><small class="${m ? "late" : "mute"}">${T.filter(t => t.p.kind !== "home").map(t => esc(t.p.n) + ": " + word(t)).join(", ")}${m ? ". Trag sie bei der Tätigkeitsstätte ein." : ""}</small>`; };
      const draw = () => { $("frs").innerHTML = X.map((x, i) => `<section class="md"><label class="f">${i + 1}. Ort<select data-i="${i}" data-f="p">${opts(P.map(p => [p.id, Q(p) + (p.kind === "home" ? " (Homeoffice)" : "")]), x.p)}</select></label><div class="two"><label class="f">Von<input type="time" required data-i="${i}" data-f="a" value="${esc(x.a)}"></label><label class="f">Bis<input type="time" required data-i="${i}" data-f="b" value="${esc(x.b)}"></label></div>${X.length > 1 ? `<div class="row"><button type="button" class="btn small" data-w="${i}">Entfernen</button></div>` : ""}</section>`).join(""); $("frs").querySelectorAll("[data-f]").forEach(e => { e.onchange = () => { X[+e.dataset.i][e.dataset.f] = e.value; sum(); }; }); $("frs").querySelectorAll("[data-w]").forEach(b => { b.onclick = () => { X.splice(+b.dataset.w, 1); draw(); }; }); $("fra").classList.toggle("hidden", X.length > 5); sum(); };
      draw(); $("fra").onclick = () => { const l = X[X.length - 1], n = P.find(p => p.id !== l.p && p.kind !== "home") || P[0]; X.push({ p: n.id, a: l.b, b: "" }); draw(); };
      if (r0) $("frd").onclick = () => { closeSheet(); wpPut(who, { rules: w.rules.filter(z => z.id !== r.id) }); };
      $("frf").onsubmit = e => { e.preventDefault(); const F = $("frf").elements; if (!wd.size) return toast("Wähle mindestens einen Wochentag"); if (X.some(x => x.b <= x.a) || X.some((x, i) => i && x.a < X[i - 1].b)) return toast("Die Uhrzeiten passen nicht zur Reihenfolge", 4000); if (F.to.value && F.to.value < F.from.value) return toast("Das Ende liegt vor dem Anfang"); const n = { id: r.id, wd: [...wd].sort(), every: +F.every.value, from: F.from.value, to: F.to.value, st: X }; closeSheet(); V.fo = true; wpPut(who, { rules: ((wpOf(who) || {}).rules || []).filter(z => z.id !== r.id).concat(n) }); };
    });
  }
  function freeSheet(who) { form("Freie Zeit", `<label class="f">Grund<input type="text" name="n" maxlength="40" value="Urlaub" list="ffl"></label><datalist id="ffl"><option value="Urlaub"><option value="Krank"><option value="Elternzeit"></datalist><div class="two"><label class="f">Von<input type="date" name="a" required value="${today()}"></label><label class="f">Bis<input type="date" name="b" required value="${today()}"></label></div><p class="mute">In dieser Zeit fragt die App nicht nach geplanten Tagen.</p>`, d => { if (d.b < d.a) { toast("Das Ende liegt vor dem Anfang"); return false; } V.fo = true; wpPut(who, { free: ((wpOf(who) || {}).free || []).concat([[d.a, d.b, d.n.trim()]]).sort((x, y) => x[0] < y[0] ? 1 : -1).slice(0, 60) }); }); }
  /** Abschnitt auf der Seite „Arbeitszeit“ */
  function part(who) {
    const w = wpOf(who) || {}, P = places(who), R = w.rules || [], st = who === S.me ? state() : null, T = TAGS.list(), J = jobTags(w);
    return `<details id="fpd"${V.fo ? " open" : ""}><summary>Fahrplan (${R.length === 1 ? "eine Regel" : R.length + " Regeln"})</summary>${R.length ? `<ul class="list">${R.map(r => `<li><button class="body" data-fr="${esc(r.id)}">${esc(days(r))}<small>${r.st.map(s => esc(Q(P.find(p => p.id === s.p) || { n: "?" })) + " " + s.a + " bis " + s.b).join(", dann ")}${r.to ? ", bis " + L.dm(r.to) + r.to.slice(0, 4) : ""}${r.from > today() ? ", ab " + L.dm(r.from) + r.from.slice(0, 4) : ""}</small></button></li>`).join("")}</ul>` : `<p class="empty">Leg fest, an welchen Tagen ${who === S.me ? "du" : esc(pname(who))} planmäßig wohin fährt${who === S.me ? "st" : ""}. Die App schlägt die Tage dann zum Bestätigen vor.</p>`}<div class="row"><button class="btn" id="fpn"${P.length ? "" : " disabled"}>Regel hinzufügen</button><button class="btn" id="fpf">Freie Zeit eintragen</button></div>${P.length ? "" : '<p class="mute">Trag zuerst eine Tätigkeitsstätte ein.</p>'}
      ${(w.free || []).length ? `<ul class="list">${w.free.slice(0, 6).map((f, i) => `<li><span class="body">${esc(f[2] || "Frei")}<small>${L.span(f[0], f[1])}</small></span><button class="btn small" data-fx="${i}">Entfernen</button></li>`).join("")}</ul>` : ""}<label class="f">Nichts geplant an<select id="fph">${opts([["NW", "Feiertagen und Schulferien (Nordrhein-Westfalen)"], ["F", "bundesweiten Feiertagen"], ["", "keinem dieser Tage"]], w.hol == null ? "NW" : w.hol)}</select></label>
      ${T.length ? `<fieldset class="f"><legend>Bei Terminen mit diesen Tags nachfragen</legend><div class="chips wrap">${T.map(t => `<button type="button" class="chip" data-ft="${esc(t.id)}" aria-pressed="${J.includes(t.id)}">${esc(t.n)}</button>`).join("")}</div><small>Zum Beispiel bei einem Ausflug oder wenn ein anderer Ort dabeisteht.</small></fieldset>` : ""}
      ${st ? `<h3>Mit dem Standort vergleichen</h3><p>${st.on ? "Eingeschaltet. Zu geplanten Zeiten prüft das Handy etwa alle 20 Minuten, ob du dort bist, und fragt nach, wenn nicht oder wenn du länger an einem unbekannten Ort bist." : "Das Handy kann zu geplanten Zeiten nachsehen, ob du wirklich dort bist, und sonst nachfragen. Dafür braucht die App den Standort „Immer zulassen“."} Die Standorte bleiben auf deinen eigenen Geräten und werden nach 14 Tagen gelöscht. Fehlt der Standort, gilt das nicht als „nicht dort“.</p>${st.on && P.some(p => p.kind !== "home" && p.lat == null) ? `<p class="late">Bei ${esc(P.filter(p => p.kind !== "home" && p.lat == null).map(p => p.n).join(", "))} fehlt auf diesem Handy noch der Standort.</p>` : ""}<div class="row"><button class="btn" id="fpw">${st.on ? "Ausschalten" : "Einschalten"}</button></div>` : who === S.me && !NATIVE ? '<p class="mute">Ob du wirklich dort warst, kann nur die App auf dem Android-Handy prüfen.</p>' : ""}</details>`;
  }
  function bindPart(v, who) {
    $("fpd").ontoggle = () => { V.fo = $("fpd").open; }; $("fpn").onclick = () => ruleSheet(who); $("fpf").onclick = () => freeSheet(who); $("fph").onchange = e => wpPut(who, { hol: e.target.value });
    v.querySelectorAll("[data-fr]").forEach(b => { b.onclick = () => ruleSheet(who, wpOf(who).rules.find(r => r.id === b.dataset.fr)); }); v.querySelectorAll("[data-fx]").forEach(b => { b.onclick = () => wpPut(who, { free: wpOf(who).free.filter((_, i) => i !== +b.dataset.fx) }); });
    v.querySelectorAll("[data-ft]").forEach(b => { b.onclick = () => { const J = jobTags(wpOf(who)), k = b.dataset.ft; wpPut(who, { tags: J.includes(k) ? J.filter(x => x !== k) : J.concat(k) }); }; }); if ($("fpw")) $("fpw").onclick = () => { if (state().on) { NATIVE.watchOff(); render(); } else { push(); NATIVE.watchRequest(); } };
  }
  /** Dem Handy die geplanten Zeiten der nächsten Tage geben. Tage mit passendem Termin gelten ganz, damit es auch dort nachfragt. */
  function push() {
    if (!can() || !S.me) return; share(); const w = wpOf(S.me), P = places(), G = P.filter(p => p.lat != null), st = [], win = [];
    if (w && (w.rules || []).length) for (let i = 0; i < 12; i++) { const d = L.addDays(today(), i), T = FP.plan(w, d); if (!T.length || (w.skip || []).includes(d)) continue; const ms = h => new Date(d + "T" + h).getTime(); win.push([ms(T[0].a) - 36e5, ms(T[T.length - 1].b) + 36e5]); T.forEach(s => { if (s.p.kind !== "home" && G.some(p => p.id === s.p.id)) st.push({ k: d + s.a, p: s.p.id, n: s.p.n, a: ms(s.a), b: ms(s.b) }); }); }
    NATIVE.watchSet(JSON.stringify({ pl: G.map(p => ({ id: p.id, lat: p.lat, lon: p.lon, r: p.r || 200 })), st, win }));
  }
  return { share, cards, bind, part, bindPart, push, who: WHO, nk, seen, chain };
})();
}
