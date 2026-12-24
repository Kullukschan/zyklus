/* node --test familie/test/  (Zeitzone fest, damit Sommerzeit mitgeprüft wird) */
"use strict";
process.env.TZ = "Europe/Berlin";
const test = require("node:test"), A = require("node:assert/strict");
const L = require("../logic.js"), M = require("../../model.js"), gas = require("./gas.js");
const ev = (d, a, b, t, x) => Object.assign({ id: "e" + Math.random(), cal: "c", t, ad: !a, s: a ? new Date(d + "T" + a).toISOString() : d, e: a ? new Date(d + "T" + b).toISOString() : L.addDays(d, 1) }, x);

test("Tage und Sommerzeit", () => {
  A.equal(L.addDays("2026-03-28", 2), "2026-03-30"); A.equal(L.diff("2026-10-24", "2026-10-26"), 2); A.equal(L.monday("2026-12-27"), "2026-12-21");
  A.equal(L.isDay("2026-02-30"), false); A.equal(L.isDay("2026-02-28"), true);
  A.equal(L.evTo(ev("2026-12-23", "20:00", "20:00", "x")), "2026-12-23");
  const n = { ad: false, s: new Date("2026-12-23T22:00").toISOString(), e: new Date("2026-12-24T00:00").toISOString() }; A.equal(L.evTo(n), "2026-12-23");
});
test("Freunde werden am ganzen Namen erkannt", () => {
  const H = [ev("2026-10-01", null, null, "Essen mit Sam"), ev("2026-12-01", null, null, "Samstag putzen"), ev("2026-08-20", null, null, "Kino Sam & Jo")];
  const s = L.seen({ name: "Sam", every: 30 }, H, "2026-12-23"); A.equal(s.last, "2026-10-01"); A.equal(s.avg, 42); A.equal(s.since, 83);
  A.equal(L.seen({ name: "Jörg" }, [ev("2026-12-01", null, null, "Bei Jörg")], "2026-12-23").last, "2026-12-01");
  A.equal(L.seen({ name: "Neu" }, H, "2026-12-23").since, null);
  const h = L.hints({ today: "2026-12-23", events: [], hist: H, friends: [{ id: "f", name: "Sam", every: 30 }] }); A.equal(h[0].k, "friend"); A.equal(h[0].slots.length, 3);
  const h2 = L.hints({ today: "2026-12-23", events: [ev("2027-01-05", "19:00", "21:00", "Sam kommt")], hist: H, friends: [{ id: "f", name: "Sam", every: 30 }] }); A.equal(h2.length, 0);
});
test("volle Woche, anstrengende Tage und freie Zeiten", () => {
  const E = ["2027-01-04", "2027-01-05", "2027-01-06"].map(d => ev(d, "14:00", "16:00", "Konferenz")), cfg = { loadLimit: 3 };
  const w = L.week(E, cfg, "2027-01-04"); A.equal(w.full, true); A.equal(w.hours, 6); A.equal(L.week(E, { loadLimit: 4 }, "2027-01-04").full, false);
  const H = L.hints({ today: "2027-01-01", events: E, cfg, persons: [{ id: "k", name: "Kim" }], hard: [{ pid: "k", from: "2027-01-04", to: "2027-01-08" }], me: "r" });
  A.ok(H.find(x => x.k === "work" && /Nächste Woche/.test(x.title))); const c = H.find(x => x.k === "cycle"); A.match(c.title, /Kim/); A.match(c.text, /3 Termine/); A.doesNotMatch(c.title + c.text, /Periode|Zyklus/);
  const busy = Array.from({ length: 40 }, (_, i) => ev(L.addDays("2027-01-01", i), "13:00", "23:00", "belegt")); A.equal(L.freeSlots({ today: "2027-01-01", events: busy, cfg }, 3).length, 0);
  const s = L.freeSlots({ today: "2027-01-01", events: [], cfg, hard: [{ from: "2027-01-02", to: "2027-01-04" }] }, 3); A.ok(s.every(x => x.day > "2027-01-04"));
});
test("anstrengende Zeiträume aus dem Zyklusmodell", () => {
  const t = M.fromISO("2026-12-10"), pd = [0, 1, 2, 3, 4].map(i => t + i), now = M.fromISO("2026-12-23");
  const r = M.compute({ setup: { periodLen: 5, cycleLen: 28, regularity: "regular", contra: "none", age: "20_35", special: {} }, pd, lh: [] }, now), h = L.hardRanges(r.map, now, { pms: true, per: true });
  A.deepEqual(h[0], { from: "2027-01-02", to: "2027-01-08" }); A.deepEqual(L.hardRanges(r.map, now, { per: true })[0], { from: "2027-01-07", to: "2027-01-08" }); A.deepEqual(L.hardRanges(r.map, now, {}), []);
});
test("Einkauf zusammenzählen und Plan lesen", () => {
  const r = L.mergeShop([{ id: "1", n: "Zwiebeln", q: 2, u: "Stück", d: "Obst & Gemüse" }, { id: "2", n: "Milch", q: 1, u: "l", done: true }], [{ n: "zwiebeln", q: 3, u: "stück" }, { n: "Milch", q: 1, u: "l" }, { n: "Milch", q: "0,5", u: "l" }, { n: "Salz" }]);
  A.equal(r.length, 3); A.equal(r[0].id, "1"); A.equal(r[0].data.q, 5); A.equal(r[1].id, null); A.equal(r[1].data.q, 1.5); A.equal(r[2].data.q, null);
  const p = L.parsePlan('Gern!\n```json\n{"mahlzeiten":[{"datum":"2026-12-24","mahlzeit":"Abendessen","titel":"Suppe","zutaten":[{"name":"Mehl","menge":"200 g"},"Salz"]},{"datum":"morgen","titel":"x"}]}\n```\nViel Spaß'); A.equal(p.meals[0].slot, "Abend"); A.deepEqual(p.meals[0].ing[0], { n: "Mehl", q: 200, u: "g", d: "Sonstiges" }); A.equal(p.bad.length, 1);
  A.throws(() => L.parsePlan("kein Plan"), /Essensplan/);
});
test("Schlaf: Einschlafen, Dauer, Unterbrechung", () => {
  const a = new Date("2026-12-22T23:00").getTime(), E = []; for (let i = 0; i < 960; i++) E.push([a + i * 3e4, i < 40 || i > 940 ? 10 : i > 500 && i < 510 ? 12 : i % 30 === 0 ? 1 : 0, 30, i > 200 && i < 260 ? 1 : 0]);
  const s = L.sleepStats(E); A.ok(Math.abs(s.latency - 20) <= 4, "Einschlafzeit " + s.latency); A.ok(s.asleep > 425 && s.asleep < 460, "Dauer " + s.asleep); A.ok(s.wakes >= 1, 'wach ' + s.wakes + ' ' + s.awake); A.equal(s.snore, 30); A.equal(s.gap, 0);
  const g = L.sleepStats(E.filter((_, i) => i < 400 || i > 520)); A.ok(Math.abs(g.gap - 60) <= 1); A.equal(L.sleepStats(E.slice(0, 5)), null);
});

test("Google-Teil: Einrichten, Zugriff, Abgleich", () => {
  const g = gas(); g.ctx.einrichten(); const t = g.props.token; g.ctx.einrichten(); A.equal(g.props.token, t); A.equal(g.triggers.length, 1); A.equal(t.length, 48);
  A.equal(g.call({ t: "falsch", a: "sync" }).code, "token"); A.equal(g.call({ a: "sync" }).code, "token"); A.equal(g.call({ jsonrpc: "2.0", id: 1, method: "ping" }, { claude: "x" }).error.code, -32001); A.equal(g.call("kaputt").code, "format");
  let r = g.call({ t, a: "sync", since: 0, ops: [{ op: "put", id: "a1", type: "shop", data: { n: "=1+1", q: 1 } }, { op: "put", id: "a2", type: "todo", data: { title: "x" } }, { op: "put", id: "schlecht!", type: "shop", data: {} }] });
  A.equal(r.items.length, 2); A.equal(r.errors.length, 1); const rev = r.rev;
  A.equal(g.call({ t, a: "sync", since: rev, ops: [] }).items.length, 0);
  r = g.call({ t, a: "sync", since: rev, ops: [{ op: "put", id: "a1", del: true }, { op: "put", id: "a3", type: "shop", data: { n: "a" } }, { op: "put", id: "a3", type: "shop", data: { n: "b" } }] }); A.deepEqual(r.items, [{ id: "a1", del: true }, { id: "a3", type: "shop", data: { n: "b" } }]);
  // alte Löschvermerke fallen weg, ältere Geräte bekommen dann alles neu
  const sh = Object.values(g.sheets)[0]; sh.d.find(x => x[0] === "a1")[3] = String(Date.now() - 70 * 864e5); g.ctx.aufraeumen_(); A.ok(!sh.d.find(x => x[0] === "a1"));
  r = g.call({ t, a: "sync", since: rev, ops: [] }); A.equal(r.full, true); A.equal(r.items.length, 2);
  A.equal(g.call({ t, a: "sync", since: r.rev, ops: [] }).full, false);
});
test("Google-Teil: Termine", () => {
  const g = gas(); g.ctx.einrichten(); const t = g.props.token, me = "ich@example.org", cal = { from: "2026-12-01", to: "2027-03-01", cals: [me] };
  const S = ops => g.call({ t, a: "sync", since: 1, tz: "Europe/Berlin", ops, cal });
  const put = (id, e, x) => Object.assign({ op: "evPut", id, cal: me, ev: e }, x);
  let r = S([put("abcdef12", { t: "Zahnarzt", d1: "2026-12-28", d2: "2026-12-28", t1: "10:00", t2: "11:00" }, { isNew: true }), put("abcdef34", { t: "Urlaub", d1: "2026-12-29", d2: "2026-12-30" }, { isNew: true })]);
  A.equal(r.events.length, 2); A.equal(r.events[0].s, "2026-12-28T09:00:00.000Z"); A.deepEqual([L.evFrom(r.events[1]), L.evTo(r.events[1])], ["2026-12-29", "2026-12-30"]);
  r = S([put("abcdef12", { t: "Zahnarzt", d1: "2026-12-28", d2: "2026-12-28", t1: "10:00", t2: "11:00" }, { isNew: true })]); A.equal(r.events.length, 2); A.equal(r.errors.length, 0); // Wiederholung legt nichts doppelt an
  r = S([put("abcdef12", { t: "Zahnarzt", d1: "2026-12-28", d2: "2026-12-28" }, { toCal: "arbeit@example.org" })]); A.equal(r.events.length, 1); A.ok(g.cal["arbeit@example.org"].abcdef12.start.date);
  r = S([put("abcdef56", { t: "x", d1: "2026-12-28", d2: "2026-12-27" }, { isNew: true }), Object.assign(put("abcdef78", { t: "x", d1: "2026-12-28", d2: "2026-12-28" }, { isNew: true }), { cal: "nur-lesen@example.org" })]); A.equal(r.errors.length, 2); A.match(r.errors[1].msg, /nichts ändern/);
  r = S([put("abc00000", { t: "Chor", d1: "2027-01-05", d2: "2027-01-05", t1: "19:00", t2: "21:00", rrule: "WEEKLY" }, { isNew: true })]); let c = r.events.filter(e => e.t === "Chor"); A.equal(c.length, 6);
  r = S([put(c[2].id, { t: "Chor neu", d1: "2027-01-19", d2: "2027-01-19", t1: "20:00", t2: "22:00" }, { all: true })]); c = r.events.filter(e => e.t === "Chor neu"); A.equal(c.length, 6); A.equal(c[0].s, "2027-01-05T19:00:00.000Z");
  r = S([{ op: "evDel", id: c[1].id, cal: me }]); A.equal(r.events.filter(e => e.t === "Chor neu").length, 5); r = S([{ op: "evDel", id: c[3].id, cal: me, all: true }, { op: "evDel", id: "weg00000", cal: me }]); A.equal(r.events.filter(e => e.t === "Chor neu").length, 0); A.equal(r.errors.length, 0);
  A.throws(() => gas({ noCalendar: true }).ctx.einrichten(), /Dienste/);
});
test("Morgenmail ohne Gesundheitsdaten", () => {
  const g = gas(); g.ctx.einrichten(); const t = g.props.token, d = L.keyOf(new Date());
  g.call({ t, a: "sync", since: 0, ops: [{ op: "put", id: "p1", type: "person", data: { name: "Robin", mail: "robin@example.org", mailOn: true } }, { op: "put", id: "p2", type: "person", data: { name: "Kim", mail: "kim@example.org" } }, { op: "put", id: "share-cyc-p2", type: "share", data: { who: "p2", kind: "cyc", enc: "GEHEIM" } }, { op: "put", id: "t1", type: "todo", data: { title: "Paket", due: d } }, { op: "evPut", id: "aaaaaaa1", cal: "ich@example.org", isNew: true, ev: { t: "Frühstück", d1: d, d2: d } }] });
  g.ctx.morgens(); A.equal(g.mails.length, 1); A.match(g.mails[0].body, /Frühstück/); A.match(g.mails[0].body, /Paket/); A.doesNotMatch(g.mails[0].body, /GEHEIM/);
});
test("Zugang für Claude", () => {
  const g = gas(); g.ctx.einrichten(); const q = { claude: g.props.claude }, tool = (name, a) => g.call({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name, arguments: a } }, q).result;
  A.equal(g.post({ jsonrpc: "2.0", method: "notifications/initialized" }, q), "");
  g.call({ t: g.props.token, a: "sync", since: 0, ops: [{ op: "put", id: "share-cyc-p2", type: "share", data: { who: "p2", kind: "cyc", enc: "GEHEIM" } }] });
  const M1 = { datum: "2026-12-28", mahlzeit: "Abend", titel: "Suppe", zutaten: [{ name: "Lauch", menge: 2, einheit: "Stange", abteilung: "Obst & Gemüse" }] };
  A.ok(!tool("essen_planen", { mahlzeiten: [M1], zutaten_auf_einkaufsliste: true }).isError); tool("essen_planen", { mahlzeiten: [Object.assign({}, M1, { titel: "Eintopf" })], zutaten_auf_einkaufsliste: true });
  tool("termin_anlegen", { titel: "Treffen", datum: L.addDays(L.keyOf(new Date()), 1), von: "23:30" }); A.ok(tool("termin_anlegen", { titel: "x", datum: "2026-12-28", kalender: "Feiertage" }).isError);
  const u = JSON.parse(tool("uebersicht", { tage: 60 }).content[0].text); A.equal(u.essen.length, 1); A.equal(u.essen[0].titel, "Eintopf"); A.equal(u.einkaufsliste[0].menge, "4 Stange"); A.equal(u.termine.length, 1); A.ok(!JSON.stringify(u).includes("GEHEIM"));
  tool("abhaken", { id: u.einkaufsliste[0].id }); A.equal(JSON.parse(tool("uebersicht", {}).content[0].text).einkaufsliste.length, 0);
});
test("Geld: Beträge, feste Posten, Budgets, Sparziele", () => {
  A.deepEqual(["1.234,56 €", "12,5", "12.50", "1.200", "0", "abc", "-5", "12,345"].map(L.cents), [123456, 1250, 1250, 120000, 0, null, null, null]);
  A.deepEqual([L.euro(123456), L.euro(-5), L.euro(0), L.euro(123456, true), L.euro(100000000)], ["1.234,56 €", "−0,05 €", "0,00 €", "1.235 €", "1.000.000,00 €"]);
  A.deepEqual(L.parseSpend("12,50 Rewe"), { c: 1250, t: "Rewe", cat: "Lebensmittel" }); A.deepEqual(L.parseSpend("Kino 9 €"), { c: 900, t: "Kino", cat: "Freizeit" }); A.equal(L.parseSpend("7,20").c, 720); A.equal(L.parseSpend("Rewe"), null); A.equal(L.parseSpend("0 Rewe"), null);
  A.equal(L.parseSpend("5 Rewe", [{ t: "rewe", d: "2026-01-01", cat: "Kinder" }]).cat, "Kinder"); // früher gewählte Kategorie gilt weiter
  const y = { id: "b", t: "Kfz", c: 40000, cat: "Versicherungen", every: 12, due: "2025-12-31" };
  A.equal(L.billDay(y, "2026-12"), "2026-12-31"); A.equal(L.billDay(y, "2026-11"), null); A.equal(L.billDay(y, "2024-12"), null);
  A.equal(L.billDay({ every: 1, due: "2026-01-31" }, "2026-02"), "2026-02-28"); A.equal(L.billDay({ every: 1, due: "2026-01-31", end: "2026-02-10" }, "2026-02"), null); A.equal(L.mAdd("2026-12", 1), "2027-01"); A.equal(L.mAdd("2026-01", -1), "2025-12");
  const ctx = { today: "2026-12-23", events: [], bills: [y, { id: "g", t: "Gehalt", c: 200000, in: true, cat: "Einnahme", every: 1, due: "2026-01-01" }], money: [{ id: "1", d: "2026-12-02", c: 47000, cat: "Lebensmittel" }, { id: "2", d: "2026-11-30", c: 999, cat: "Lebensmittel" }, { id: "3", d: "2026-12-05", c: 1000, cat: "Sparen", goal: "z" }], budgets: [{ cat: "Lebensmittel", c: 50000 }] };
  const m = L.money(ctx, "2026-12"); A.deepEqual([m.in, m.out, m.soon, m.left, m.days, m.budgets[0].used], [200000, 88000, 40000, 112000, 9, 47000]);
  const h = L.hints(ctx).filter(x => x.k === "money").map(x => x.title); A.deepEqual(h.sort(), ["Budget für Lebensmittel fast aufgebraucht", "Kfz wird bald fällig"]);
  A.deepEqual(L.goal({ id: "z", target: 10000, saved: 3000, by: "2027-03-01" }, ctx.money, "2026-12-23"), { saved: 4000, rest: 6000, per: 2000 });
});
test("Google-Teil: Geld wird abgeglichen, Claude sieht es nicht", () => {
  const g = gas(); g.ctx.einrichten(); const t = g.props.token;
  const r = g.call({ t, a: "sync", since: 0, ops: [["money", { d: "2026-12-23", c: 777, t: "Geheimladen", cat: "Sonstiges" }], ["bill", { t: "Miete", c: 1 }], ["budget", { cat: "Sonstiges", c: 1 }], ["goal", { t: "Rad", target: 1 }]].map((x, i) => ({ op: "put", id: "abcdefg" + i, type: x[0], data: x[1] })) });
  A.equal(r.errors.length, 0); A.equal(r.items.filter(i => ["money", "bill", "budget", "goal"].includes(i.type)).length, 4);
  A.doesNotMatch(JSON.stringify(g.ctx.mcpOne_({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "uebersicht", arguments: {} } })), /Geheimladen|Miete|Budget/);
});
test("Ziehen auf einen Tag: Vorschläge", () => {
  const H = (s, at, min, t, x) => Object.assign({ t, s, e: s, ad: true, at, min, cal: "k" }, x), now = new Date("2026-12-23T12:00");
  // Samstage: 5.12., 12.12., 19.12.; 2.1.2027 ist Samstag
  const hist = [H("2026-10-10", "09:30", 90, "Wocheneinkauf", { loc: "Markthalle" }), H("2026-10-17", "09:30", 90, "Wocheneinkauf", { loc: "Markthalle" }), H("2026-10-21", "18:00", 45, "Einkaufen"), H("2026-09-01", "15:00", 60, "Oma besuchen"), H("2026-09-20", "15:00", 60, "Oma besuchen"), H("2026-10-20", "15:00", 60, "oma besuchen"), H("2026-09-01", "15:00", 60, "Chor", { rec: 1 }), H("2026-09-08", "15:00", 60, "Chor", { rec: 1 }), H("2026-09-15", "15:00", 60, "Chor", { rec: 1 })];
  const ctx = { today: "2026-12-23", events: [], hist, cfg: {}, friends: [{ id: "a", name: "Sam", every: 30, last: "2026-10-01" }, { id: "b", name: "Jule", every: 300, last: "2026-10-01" }], shop: [{ n: "Milch" }], me: "p" };
  let s = L.suggest(ctx, L.chipOf("shop"), "2027-01-02", now); A.deepEqual([s.t, s.t1, s.t2, s.loc, s.cal], ["Wocheneinkauf", "09:30", "11:00", "Markthalle", "k"]); A.match(s.why, /samstags meist um 09:30/); A.match(s.why, /eine Sache/);
  ctx.events = [{ id: "1", cal: "k", t: "Frühstück", s: new Date("2027-01-02T09:00").toISOString(), e: new Date("2027-01-02T10:00").toISOString() }];
  s = L.suggest(ctx, L.chipOf("shop"), "2027-01-02", now); A.equal(s.t1, "10:00"); A.match(s.why, /„Frühstück“/);
  s = L.suggest(ctx, L.chipOf("doc"), "2026-12-23", now); A.equal(s.t1, "12:30"); // heute nicht in der Vergangenheit
  s = L.suggest(ctx, L.chipOf("friend"), "2027-01-02", now); A.equal(s.t, "Treffen mit Sam"); A.equal(s.t1, "15:00"); A.equal(s.names.length, 2);
  s = L.suggest(ctx, L.chipOf("bday"), "2027-01-02", now); A.deepEqual([s.t1, s.r], ["", "YEARLY"]);
  s = L.suggest({ today: "2026-12-23" }, L.chipOf("sport"), "2026-12-24", now); A.deepEqual([s.t, s.t1, s.why], ["Sport", "18:00", ""]);
  s = L.suggest({ today: "2026-12-23" }, L.chipOf("sport"), "2026-12-23", new Date("2026-12-23T23:50")); A.ok(s.t1 < s.t2);
  A.deepEqual(L.chips(ctx).filter(c => c.own).map(c => c.label).map(x => x.toLowerCase()), ["oma besuchen"]); // Serientermine wie Chor nicht
  A.deepEqual(L.chips({ cfg: { chipsOff: ["shop"], chipsOwn: ["Garten"] } }).map(c => c.label), ["Freunde", "Essen", "To-do", "Arzt", "Arbeit", "Sport", "Geburtstag", "Garten"]);
  const M = [["2026-11-01", "Suppe"], ["2026-11-20", "Suppe"], ["2026-12-20", "Pizza"], ["2026-10-01", "Pizza"], ["2026-10-08", "Pizza"]].map(x => ({ date: x[0], slot: "Abend", title: x[1] })); A.equal(L.suggestMeal({ meals: M }, "2026-12-24").meal.title, "Suppe"); A.equal(L.suggestMeal({ meals: M }, "2026-12-20").slot, "Mittag");
});
test("Google-Teil: frühere Termine mit Uhrzeit und Ort", () => {
  const g = gas(); g.ctx.einrichten(); const t = g.props.token, me = "ich@example.org", d = L.addDays(L.keyOf(new Date()), -60);
  g.call({ t, a: "sync", since: 1, tz: "Europe/Berlin", ops: [{ op: "evPut", id: "abcdef99", cal: me, isNew: true, ev: { t: "Yoga", d1: d, d2: d, t1: "19:00", t2: "20:30", loc: "Studio" } }] });
  const h = g.call({ t, a: "hist", cals: [me] }).hist; A.equal(h.length, 1); A.deepEqual([h[0].t, h[0].s, h[0].min, h[0].loc, h[0].cal], ["Yoga", d, 90, "Studio", me]); A.match(h[0].at, /^\d\d:\d\d$/);
});
test("Speisekammer: Bon zerlegen", () => {
  const T = `AL REWE\n& Musterstr. 12, 12345 Musterstadt\n  EUR\nBIO H-MILCH 1,5%    221,198\n2 Stk x    1,19\nJA! SPAGHETTI 5006           0,79 B\nRISPENTOMATEN     AL 85:B\n“9,618 kg x 2,99 EUR/kg\nEIER FREILAND 10ER      2,99 B\nMACKFLEISCH GEM. 500G     =; 5,498\nSPUELMITTEL ZITR,            0,95 A\nPFAND 0,25         ;         0,25 A*\nButter 250g   1,99Xx 2. 3,98 A\nMineralwasser 6x1,51    1,74 B\nPAYBACK RABATT      5 -0,50\nSUMME   ;           EUR    25,45\nGeg. Mastercard      EUR    25,45\n22.12.2026 17:43 Bon-Nr.:4711`;
  const r = L.parseReceipt(T), f = i => [i.n, i.q, i.u, i.place]; A.deepEqual([r.store, r.date, r.total], ["Rewe", "2026-12-22", 2545]);
  A.deepEqual(r.items.map(f), [["Bio H-Milch 1,5%", 2, "Packung", "Kühlschrank"], ["Spaghetti", 500, "g", "Vorrat"], ["Rispentomaten", 9618, "g", "Vorrat"], ["Eier Freiland", 10, "Stück", "Kühlschrank"], ["Hackfleisch", 500, "g", "Kühlschrank"], ["Spülmittel ZITR", 1, "Packung", "Vorrat"], ["Butter", 500, "g", "Kühlschrank"], ["Mineralwasser", 9, "l", "Vorrat"]].map((x, i) => i === 5 ? ["Spülmittel Zitr", 1, "Packung", "Vorrat"] : x));
  A.deepEqual(r.items.filter(i => !i.take).map(i => i.n), ["Spülmittel Zitr"]); A.ok(r.items[4].chk);
  A.equal(L.parseReceipt("Bananen   1,33 A\n9,956 kg x 1,39 EUR/kg").items[0].q, 957); // Gegenprobe mit dem Preis
  const al = L.parseReceipt("GEHEIMWARE XY   2,00", [{ raw: "geheimware xy", n: "Hafermilch", place: "Vorrat", k: 42, g: 1000, u: "" }]).items[0]; A.deepEqual([al.n, al.k, al.g, al.chk], ["Hafermilch", 42, 1000, false]);
  A.equal(L.parseReceipt("GEHEIMWARE XY   2,00", [{ raw: "geheimware xy", n: "x", skip: true }]).items[0].take, false); A.equal(L.parseReceipt("").items.length, 0);
  const b = L.parseBon('Gern: ```json\n{"laden":"Lidl","datum":"2026-12-23","summe":3.5,"produkte":[{"name":"Hafermilch","menge":2,"einheit":"Packung","gramm_je_stueck":1000,"kcal_pro_100g":45,"ort":"Vorrat","preis":3.5},{"name":"Seife","menge":1,"einheit":"Stück","lebensmittel":false}]}\n```'); A.deepEqual([b.total, b.items[0].k, b.items[0].g, b.items[1].take], [350, 45, 1000, false]); A.throws(() => L.parseBon("nix"));
});
test("Speisekammer: Mengen, Anteile, Kalorien", () => {
  A.deepEqual(["40", "40 %", "1/3", "½", "33,5%", "", "120", "abc", "1/0", "3/2"].map(L.part), [40, 40, 33.33, 50, 33.5, 0, null, null, null, null]);
  const egg = L.stockItem({ n: "Eier", q: 10 }); A.deepEqual([egg.u, egg.g, L.kcalOf(egg, 2)], ["Stück", 60, 168]); A.equal(L.kcalOf(L.stockItem({ n: "Nudeln", q: 0.5, u: "kg" }), 0.5), 1775); A.equal(L.kcalOf(L.stockItem({ n: "Dingsbums", q: 1 }), 1), null); A.equal(L.kcalOf(L.stockItem({ n: "Wasser", q: 1, u: "l" }), 1), 0);
  const S = [{ id: "a", n: "Rote Linsen", q: 500, u: "g" }, { id: "b", n: "Zwiebeln", q: 6, u: "Stück", g: 90 }, { id: "c", n: "Basmatireis", q: 1, u: "Packung", g: 1000 }, { id: "d", n: "H-Milch", q: 1, u: "Packung", g: 1000, exp: "2026-12-24" }];
  A.equal(L.findStock(S, "Zwiebel").id, "b"); A.equal(L.findStock(S, "Linsen").id, "a"); A.equal(L.findStock(S, "Mehl"), null); const G = [{ id: "g", n: "Gouda Jung", q: 1 }, { id: "w", n: "Frische Weidemilch", q: 1 }]; A.deepEqual([L.findStock(G, "Käse").id, L.findStock(G, "Milch").id, L.findStock(G, "Emmentaler"), L.findStock(G, "Kokosmilch")], ["g", "w", null, null]); A.equal(L.needOf(S[2], { q: 180, u: "g" }), 0.18); A.equal(L.needOf(S[1], { q: 2, u: "" }), 2); A.equal(L.needOf(S[0], { q: 900, u: "g" }), 500);
  const d = { id: "x", t: "Dal", d: "2026-12-21", kcal: 2000, parts: [{ w: "p", p: 40, d: "2026-12-21" }, { w: "q", p: 25, d: "2026-12-22" }], bad: 5 }; A.equal(L.restOf(d), 30);
  const ctx = { today: "2026-12-23", events: [], dishes: [d], stock: S, uses: [{ id: "u", kind: "eat", d: "2026-12-21", n: "Apfel", kcal: 86, who: ["p", "q"] }, { kind: "bad", d: "2026-12-21", n: "x", kcal: 99, who: [] }] };
  const e = L.eaten(ctx, "2026-12-21"); A.deepEqual([e.p.kcal, e.q.kcal], [843, 43]); A.equal(L.eaten(ctx, "2026-12-22").q.kcal, 500);
  A.deepEqual(L.hints(ctx).filter(h => h.k === "stock").map(h => h.title).sort(), ["Es ist noch etwas vom Kochen übrig", "H-Milch bald aufbrauchen"]);
});
test("Arbeitszeit: Ort, Dauer, Besuche", () => {
  const P = [{ id: "s", n: "Schule", lat: 51, lon: 7, r: 200 }, { id: "h", n: "Zuhause", lat: 51.01, lon: 7, r: 200 }];
  A.ok(Math.abs(L.dist(P[0], P[1]) - 1112) < 2); A.equal(L.placeAt(P, { lat: 51.001, lon: 7, acc: 20 }).place.id, "s"); A.equal(L.placeAt(P, { lat: 51.005, lon: 7, acc: 20 }).place, null); A.equal(L.placeAt(P, { lat: 51, lon: 7, acc: 1500 }).unsure, true); A.equal(L.placeAt([], { lat: 51, lon: 7, acc: 5 }).place, null); A.equal(L.placeAt([{ id: "x", n: "ohne" }], { lat: 0, lon: 0, acc: 5 }).place, null);
  A.deepEqual([["07:40", "13:10", 20], ["22:00", "01:30", 0], ["08:00", "08:10", 30], ["08:00", null, 0]].map(x => L.workMin({ a: x[0], b: x[1], pause: x[2] })), [310, 210, 0, 0]);
  const t = h => new Date("2026-12-21T" + h).getTime(), e = (p, i, h) => ({ p, in: i, at: t(h) });
  A.deepEqual(L.visits([e("s", true, "07:42"), e("s", false, "10:00"), e("s", true, "10:15"), e("s", false, "13:20"), e("s", true, "17:00"), e("s", false, "17:04"), e("x", false, "09:00")]).map(v => [v.p, v.from, v.to]), [["s", t("07:42"), t("13:20")]]);
  const o = L.visits([e("s", true, "07:42"), { p: "s", in: true, at: t("07:42") + 864e5 }]); A.deepEqual([o.length, o[0].lost, o[1].to], [2, true, null]);
});
test("Steuer: Pauschalen und markierte Ausgaben", () => {
  A.deepEqual([L.commute(25.9, 2025), L.commute(25.9, 2026)], [20 * 30 + 5 * 38, 25 * 38]);
  const w = (d, kind, a, b, x) => Object.assign({ d, kind, a, b, pause: 0 }, x);
  const r = L.workYear([w("2026-01-05", "erste", "08:00", "13:00", { km: 14 }), w("2026-01-05", "home", "15:00", "17:00", { nd: true }), w("2026-01-06", "erste", "08:00", "10:00", { km: 14, extra: true }), w("2026-01-06", "home", "11:00", "18:00"), w("2026-01-07", "home", "08:00", "12:00"), w("2026-01-08", "home", "08:00", "10:00"), w("2026-01-08", "aus", "11:00", "20:00", { km: 100, auto: true, h8: true }), w("2026-01-09", "erste", "08:00", "09:00"), w("2026-01-09", "erste", "10:00", null, { km: 14 }), w("2025-12-30", "home", "08:00", "12:00")], 2026);
  A.deepEqual([r.days, r.erste, r.ersteC, r.noKm, r.extra, r.homeAll, r.home, r.homeC, r.aus, r.kmC, r.mealC], [5, 3, 2 * 14 * 38, 1, 1, 4, 2, 1200, 1, 3000, 1400]);
  A.equal(L.workYear(Array.from({ length: 230 }, (_, i) => w(L.addDays("2026-01-01", i), "home", "08:00", "12:00")), 2026).homeC, 126000);
  A.deepEqual(["Toner für Drucker", "Rewe", "normaler Einkauf", "GEW Beitrag", "gewürze", "Kita Januar", "Kfz-Haftpflicht", "Sonnenbrille", "1&1 Internet"].map(L.taxOf), ["Arbeitsmittel", "", "", "Berufsverband", "", "Kinderbetreuung", "Versicherungen", "", "Telefon und Internet"]);
  const M = [{ id: "a", d: "2026-03-01", c: 10000, t: "Laptop", tx: "Arbeitsmittel", txp: 60, bl: "ja" }, { id: "b", d: "2026-03-02", c: 500, t: "Seminar" }, { id: "c", d: "2026-03-03", c: 999, t: "Claude", tx: "" }, { id: "d", d: "2025-03-03", c: 1, t: "Laptop", tx: "Arbeitsmittel" }];
  const y = L.taxYear({ today: "2026-04-10", money: M, bills: [{ id: "k", t: "Kita", c: 20000, every: 1, due: "2026-01-05", tx: "Kinderbetreuung" }, { id: "i", t: "Internet", c: 3000, every: 1, due: "2026-01-05" }] }, "2026");
  A.deepEqual([y.c, y.open, y.groups.map(g => [g.n, g.c]), y.maybe.map(x => x.t).sort()], [86000, 4, [["Arbeitsmittel", 6000], ["Kinderbetreuung", 80000]], ["Internet", "Seminar"]]);
  A.equal(L.taxGuess("claude", M), ""); A.equal(L.csv([["=1+1", 1.5, 'a;"b"', null]]), "\ufeff'=1+1;1,5;\"a;\"\"b\"\"\";\r\n");
});
test("Arbeitsorte: Koordinaten und Umzug", () => {
  A.deepEqual(L.coords("51.12345, 7.5432"), { lat: 51.12345, lon: 7.5432 }); A.deepEqual(L.coords("https://www.google.com/maps/@-33.8567,151.2152,17z"), { lat: -33.8567, lon: 151.2152 }); A.deepEqual(["Musterweg 5", "", "95.1234, 7.1234", "51,12345, 7,1"].map(L.coords), [null, null, null, null]);
  const w = (d, km) => ({ d, kind: "erste", a: "08:00", b: "13:00", pause: 0, km }); A.equal(L.workYear([w("2026-03-02", 14), w("2026-09-01", 30)], 2026).ersteC, 44 * 38);
});
const I = require("../import.js"), io = { who: "p1", places: [], defKind: "erste", defOrt: "Schule Nord", defKm: 12 };
test("Import: Tabelle mit Datum nur in der ersten Zeile und Fortsetzungszeilen", () => {
  const R = [["Datum", "Uhrzeit von", "Uhrzeit bis", "Dauer nach Abzug von Pausenzeiten", "Pause zwischendurch", "Ort", "Geräte", "Tätigkeit / Störung behoben", "Anmerkungen"],
    ["2026-10-05", "08:00", "10:00", "01:45", "00:15", "A101", null, "Beamer geprüft", null], [null, null, null, null, null, "A102", null, "Kabel getauscht", "Ersatz bestellt"], [null, "19:00", "20:00", "01:00", null, "Homeoffice", null, "Plan erstellt", null],
    ["6.10.", "07:30", "08:00", "00:30", null, null, null, "Drucker", null], ["2026-10-07", "09:00", "10:00", "01:00", null, "Gesamtes Haus", null, "WLAN", null], ["Summe", null, null, "04:15", null, null, null, null, null], ["2026-10-08", null, null, null, null, "Urlaub", null, null, null]];
  const g = I.guess(R); A.deepEqual(g.map, ["d", "a", "b", "h", "pause", "ort", "", "job", "note"]);
  const r = I.convert(R, Object.assign({}, io, g, { kinds: { [I.NOORT]: "home" } }));
  A.deepEqual(r.work.map(w => [w.d, w.a, w.b, w.pause, w.kind, w.ort, w.job, L.workMin(w)]), [["2026-10-05", "08:00", "10:00", 15, "erste", "A101, A102", "Beamer geprüft; Kabel getauscht", 105], ["2026-10-05", "19:00", "20:00", 0, "home", "Homeoffice", "Plan erstellt", 60], ["2026-10-06", "07:30", "08:00", 0, "home", "Zu Hause", "Drucker", 30], ["2026-10-07", "09:00", "10:00", 0, "aus", "Gesamtes Haus", "WLAN", 60]]);
  A.equal(r.unknown["Gesamtes Haus"].guess, ""); A.equal(r.work[0].note, "Ersatz bestellt"); A.equal(r.bad.length, 0); A.equal(r.empty, 2);
});
test("Import: Ausgaben, Minusbeträge und Zahlen aus Tabellen", () => {
  A.deepEqual([I.day("3.2.26"), I.day("31.2.2026"), I.day(46000), I.day("5. März 2026")], ["2026-02-03", null, "2025-12-09", "2026-03-05"]); A.deepEqual([I.minutes("7:30"), I.minutes("7,5"), I.minutes("45", true), I.nmb("1.234,50 €")], [450, 450, 45, 1234.5]);
  const R = I.parseCsv("Datum;Bezeichnung;Betrag;Kategorie;Beleg\n01.03.2026;Toner;-49,90;Arbeitsmittel;ja\n02.03.2026;\"Kurs; online\";-120;Fortbildung;offen\n03.03.2026;Rückgabe;20,00;;\n04.03.2026;Heft;abc;;"), r = I.convert(R, Object.assign({}, io, I.guess(R), { tag: true }));
  A.deepEqual(r.money.map(m => [m.c, m.t, m.tx, m.bl]), [[2000, "Rückgabe", "Sonstiges", null], [4990, "Toner", "Arbeitsmittel", "ja"], [12000, "Kurs; online", "Fortbildung", null]]); A.equal(r.bad[0].why, "Betrag nicht lesbar");
});
test("Import: Tagesprotokolle, Steuer-Markierungen und JSON", () => {
  const t = "IT-Einsätze am Mittwoch, 07.10.2026 – Kim Muster\n\n• 08:00–10:00 Uhr (1 Std. 30 Min., abzgl. 30 Min. Pause), Raum A101 (Labor): Mit Frau Beispiel: Beamer geprüft.\n• 11:00–12:00 Uhr (20 Min.), A102: Kabel.\n• 13:00–13:30 Uhr + 30 Min. (1 Std.), Schule: Rest.\n• 21:00–01:00 Uhr (4 Std.), Homeoffice: Plan.\n\nGesamtdauer: 6 Std. 50 Min.\n*\t08:00–10:00 Uhr\t*\t1 Std. 30 Min.\t*\tZiel: x\t*";
  const r = I.fromText(t, io); A.deepEqual(r.work.map(w => [w.a, w.pause, L.workMin(w), w.kind, w.ort]), [["08:00", 30, 90, "erste", "A101 (Labor)"], ["11:00", 40, 20, "erste", "A102"], ["13:00", 0, 30, "erste", "Schule"], ["", 0, 30, "erste", "Schule"], ["21:00", 0, 240, "home", "Homeoffice"]]); A.equal(r.work[0].note, "Mit Frau B.: Beamer geprüft."); A.equal(r.work[0].job, "IT-Betreuung");
  A.equal(I.join([r, I.fromText(t, io)]).work.length, 5);
  const e = I.fromText("IT-Einsätze am Montag, 12.10.2026\n\nEintrag 1\nUhrzeit: 04:10–05:55\nEinsatzort: Zu Hause\nAufgabe: Liste erstellt\n\nEintrag 2\nUhrzeit: 06:20 – offen\nEinsatzort: Zu Hause\nAufgabe: Mails", io); A.deepEqual([e.work.length, e.work[0].kind, e.bad.length], [1, "home", 1]);
  const j = I.fromText('{"datum":"2026-10-09","eintraege":[{"von":"08:00","bis":"09:00","pause_min":"15","ort":"Auf dem Weg zur Schule","kurz":"Mail"},{"dauer_min":"20","ort":"Schule","kurz":"Zwischendurch"}]}', io); A.deepEqual(j.work.map(w => [w.kind, L.workMin(w)]), [["aus", 45], ["erste", 20]]);
  const s = I.fromText("💶 [STEUER | 2026 | Werbungskosten Arbeitsmittel | 2026-10-05 | 22,65 € | Beleg: ja (Rechnung)]\n   Erde für das Schulbeet, privat bezahlt.\n- 💶 [STEUER | 2026 | Werbungskosten Homeoffice-Tagespauschale | 2026-10-06 | 6,00 € | Beleg: entfällt] Abends\n💶 [STEUER | 2026 | Einnahmen Nebentätigkeit | 2026-10-07 | 2.400,00 € | Beleg: ja] Rechnung\n💶 [STEUER | 2026 | Fahrtkosten | 2026-10-08 | offen | Beleg: offen] Bus", io);
  A.deepEqual(s.money.map(m => [m.c, m.tx, m.bl, m.t]), [[2265, "Arbeitsmittel", "ja", "Erde für das Schulbeet, privat bezahlt."]]); A.deepEqual(s.work.map(w => [w.d, w.kind, w.min]), [["2026-10-06", "home", 0]]); A.deepEqual(s.bad.map(b => b.why), ["Keine Ausgabe, bitte selbst prüfen", "Kein Betrag"]);
  const c = I.fromText('Hier:\n```json\n{"kein_eigener_arbeitsplatz":true,"arbeitszeiten":[{"datum":"2026-10-05","beginn":"08:00","ende":"12:00","art":"erste Tätigkeitsstätte","ort":"Gesamtes Haus"},{"datum":"2026-10-05","stunden":1.5,"art":"Homeoffice"}],"ausgaben":[],"offen":["Bus"]}\n```', io); A.deepEqual([c.work.length, c.work[0].km, c.nd, c.bad.length], [2, 12, true, 1]);
  A.equal(I.fromText("Hallo", io), null); const f = I.fresh(r.work, [r.work[0]], I.wKey); A.equal(f.length, 4);
  A.equal(L.workYear(c.work.map(w => Object.assign(w, { nd: w.kind === "home" })), 2026).home, 1);
});
test("Mehrere Tätigkeitsstätten: Zuordnung im Import und längster Weg", () => {
  const places = [{ id: "a", n: "Schule Nord", kind: "erste", km: 12, job: "Unterricht" }, { id: "b", n: "Verein", kind: "erste", km: 30 }, { id: "c", n: "Schule Süd", kind: "aus", km: 18, auto: true }], o = { who: "p1", places, defKind: "erste", head: 0, map: ["d", "a", "b", "ort"] };
  const R = [["Datum", "Beginn", "Ende", "Ort"], ["2026-10-05", "08:00", "10:00", "schule nord"], ["2026-10-05", "11:00", "12:00", "Raum 7"], ["2026-10-05", "14:00", "15:00", "Verein"], ["2026-10-06", "08:00", "10:00", "Schule Süd"], ["2026-10-07", "08:00", "10:00", "Aula"]];
  const r = I.convert(R, Object.assign({}, o, { kinds: { "Raum 7": "p:a", Aula: "p:c" } }));
  A.deepEqual(r.work.map(w => [w.kind, w.ort, w.km, w.auto, w.job, w.note]), [["erste", "schule nord", 12, false, "Unterricht", ""], ["erste", "Schule Nord", 12, false, "Unterricht", "Raum 7"], ["erste", "Verein", 30, false, "", ""], ["aus", "Schule Süd", 18, true, "", ""], ["aus", "Schule Süd", 18, true, "", "Aula"]]);
  const y = L.workYear(r.work, 2026); A.deepEqual([y.erste, y.ersteC, y.multi, y.aus, y.kmC], [1, 30 * 38, 1, 2, 1080]);
  const p = I.fromText("IT-Einsätze am Montag, 05.10.2026\n• 08:00–09:00 Uhr (1 Std.), Schule Süd: Test.", o); A.deepEqual([p.work[0].kind, p.work[0].km], ["aus", 18]);
});
const P = require("../produkt.js");
test("Barcodes: Prüfziffer, Buch, Ladennummer, UPC-E und Text", () => {
  const k = (a, b) => { const r = P.read(a, b); return [r.kind, r.code, !!r.bad]; };
  A.deepEqual(k("4006381333931", "EAN_13"), ["ware", "4006381333931", false]); A.deepEqual(k("4006381333932"), ["ware", "4006381333932", true]); A.deepEqual(k("96385074", "EAN-8"), ["ware", "96385074", false]);
  A.deepEqual(k("978-3-16-148410-0"), ["buch", "9783161484100", false]); A.deepEqual(k("3-16-148410-X"), ["buch", "9783161484100", false]); A.equal(k("9783161484101")[2], true);
  A.deepEqual(k("036000291452", "UPC_A"), ["ware", "0036000291452", false]); A.deepEqual(k("04252614", "UPC_E"), ["ware", "0042100005264", false]);
  A.equal(k("2012345678903", "EAN_13")[0], "laden"); A.equal(k("20", "")[0], "text"); A.equal(k("ABC-1234", "CODE_128")[0], "code"); A.deepEqual(P.read("Der  Titel", "TEXT"), { kind: "text", code: "", text: "Der Titel" }); A.equal(P.read(" "), null);
  A.deepEqual(P.urls(P.read("9783161484100")).map(x => x[0]), ["dnb", "ol"]); A.equal(P.urls(P.read("4006381333931"))[0][0], "off"); A.equal(P.urls(P.read("4006381333932")).length, 0); A.equal(P.urls(P.read("2012345678903", "EAN_13")).length, 0);
});
test("Antworten der Produktsuche lesen", () => {
  const o = P.parse("off", JSON.stringify({ status: 1, product: { product_name: "Chickpeas", product_name_de: "Kichererbsen", brands: "Musterland,Andere", quantity: "400 g", product_quantity: "400", nutriments: { "energy-kcal_100g": 119.6 }, packaging: "Dose", product_type: "food" } }));
  A.deepEqual([o.n, o.by, o.g, o.k, o.u, o.place], ["Kichererbsen", "Musterland", 400, 120, "Dose", "Vorrat"]); const s = P.stock(o); A.deepEqual([s.n, s.q, s.u, s.g, s.k, s.place], ["Kichererbsen", 1, "Dose", 400, 120, "Vorrat"]); A.equal(L.kcalOf(s, 1), 480);
  A.equal(P.parse("off", '{"status":0,"product":{}}'), null); A.equal(P.parse("off", "<html>"), null); A.equal(P.parse("off", JSON.stringify({ product: { product_name: "Seife", product_type: "beauty", nutriments: { "energy-kj_100g": 100 } } })).k, null);
  A.equal(P.size("4 x 125 g"), 500); A.equal(P.size("0,75 l"), 750); A.equal(P.size("6 Stück"), null);
  const d = P.parse("dnb", '<x><dc:title>Beispielbuch : ein &amp; Versuch ; / Erika Beispiel ; mit Bildern</dc:title><dc:creator>Beispiel, Erika [Verfasser]</dc:creator><dc:date>2019</dc:date></x>'); A.deepEqual([d.n, d.by, d.year], ["Beispielbuch: ein & Versuch", "Erika Beispiel", "2019"]);
  A.equal(P.parse("dnb", "<numberOfRecords>0</numberOfRecords>"), null); A.equal(P.parse("ol", "{}"), null); A.equal(P.parse("ol", '{"ISBN:1":{"title":"A","subtitle":"B","authors":[{"name":"C"}],"publish_date":"May 2001"}}').n, "A: B");
});
test("Freunde und Familie: Gespräche, eigene Kontakte und viel Arbeit", () => {
  const t = "2026-12-23", base = { today: t, events: [], hist: [{ t: "Besuch bei Tante Rosa", s: "2026-12-20", e: "2026-12-20", ad: true }], me: "p1", persons: [{ id: "p1", name: "Robin" }, { id: "p2", name: "Kim" }] }, h = (f, x) => L.hints(Object.assign({}, base, { friends: f }, x)).filter(y => y.k === "talk" || y.k === "friend");
  const f = { id: "a", name: "Oma", kind: "fam", talk: 3, tlast: "2026-12-19", every: 0 };
  let r = h([f]); A.equal(r.length, 1); A.equal(r[0].title, "Oma seit 4 Tagen nicht gesprochen"); A.match(r[0].text, /etwa alle 3 Tage/);
  A.equal(h([Object.assign({}, f, { tlast: "2026-12-21" })]).length, 0); A.equal(h([Object.assign({}, f, { who: "p2" })]).length, 0); A.match(h([Object.assign({}, f, { who: "p1" })])[0].text, /^Du wolltest dich/);
  A.equal(L.contact({ name: "Tante Rosa", talk: 5, tlast: "2026-12-01" }, base.hist, t).since, 3); // ein Treffen zählt als Kontakt
  const work = [0, 1, 2, 3, 4].map(i => ({ d: L.addDays(t, -i), a: "08:00", b: "17:00", who: "p1" })); r = h([f], { work }); A.match(r[0].text, /45 Arbeitsstunden/); A.ok(!/Arbeitsstunden/.test(h([f], { work, me: "p2" })[0].text));
  A.equal(h([{ id: "b", name: "Theo", every: 0, last: "2024-01-01" }]).length, 0); A.equal(h([{ id: "b", name: "Theo", last: "2026-06-01" }])[0].k, "friend");
  A.equal(h([Object.assign({}, f, { every: 7, last: "2026-10-01" })]).length, 1); // nicht zwei Karten zur selben Person
});
test("Bilderkennung: Begriffe und Zahlen passen zusammen", () => {
  const fs = require("fs"), path = require("path"), dir = path.join(__dirname, "../bild"), box = {}; new Function("self", fs.readFileSync(path.join(dir, "begriffe.js"), "utf8"))(box); const B = box.BEGRIFFE;
  A.equal(Buffer.from(B.vec, "base64").length, 512 * B.terms.reduce((a, t) => a + t[2], 0)); A.ok(B.terms.some(t => t[0] === "Klopapierrollen"));
  const txt = fs.readFileSync(path.join(dir, "begriffe.txt"), "utf8").split("\n").filter(l => l && !/^[#=]/.test(l)).map(l => l.split("|")[0]); A.deepEqual(B.terms.map(t => t[0]), txt, "begriffe.js ist älter als begriffe.txt");
  B.kinds.forEach(k => A.ok(["-", "Lebensmittel"].includes(k) || P.KINDS.includes(k), k));
});
test("Erweiterung für die Claude-App: baut, folgt der Umleitung und erklärt falsche Adressen", async () => {
  const cp = require("child_process"), fs = require("fs"), path = require("path"), out = fs.mkdtempSync(path.join(require("os").tmpdir(), "mcpb-")), dir = path.join(__dirname, "../claude");
  cp.execFileSync("bash", [path.join(dir, "build.sh")], { env: Object.assign({}, process.env, { OUT: out }) });
  const g = gas(); g.ctx.einrichten(); const s = await g.serve(0);
  const ask = (url, msgs) => new Promise((ok, no) => { const p = cp.spawn(process.execPath, [path.join(out, "b/server.js")], { env: { PATH: process.env.PATH, FAMILIE_TEST: "1", FAMILIE_ADRESSE: url } }); let t = ""; p.stdout.on("data", d => t += d); p.on("error", no); p.on("close", () => ok(t.trim().split("\n").map(l => JSON.parse(l)).sort((a, b) => a.id - b.id))); p.stdin.end(msgs.map(m => JSON.stringify(Object.assign({ jsonrpc: "2.0" }, m))).join("\n") + "\n"); });
  const M = [{ id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } }, { method: "notifications/initialized" }, { id: 2, method: "tools/list" }, { id: 3, method: "tools/call", params: { name: "todo_hinzufuegen", arguments: { titel: "Müll" } } }], url = `http://localhost:${s.port}/exec?claude=`;
  let r = await ask(url + g.props.claude, M); A.equal(r.length, 3); A.equal(r[0].result.serverInfo.name, "Familie"); A.equal(r[1].result.tools.length, 6); A.equal(r[2].result.content[0].text, "To-do angelegt: Müll");
  r = await ask(url + "falsch", M); A.ok(r[2].result.isError); A.match(r[2].result.content[0].text, /Schlüssel/); r = await ask("https://example.org/macros/s/x/exec?claude=1", M); A.match(r[2].result.content[0].text, /nicht die Adresse/); A.equal(r[1].result.tools.length, 6);
  s.close(); fs.rmSync(out, { recursive: true });
});
test("Kassenbon für die Steuer: Posten, Rabatt, Summe und Abwählen", () => {
  const B = require("../beleg.js"), now = "2026-12-24";
  const r = B.parse(["     STAPLES", "Musterstr. 12", "12345 Musterstadt", "Tel. 02301 123456", "HP 305 Toner schwarz   24,99 A", "Kopierpapier A4", "  3 x 4,99            14,97 A", "Ordner breit   2 x 2,49   4,98", "Schokoriegel           1,29 B", "Rabatt 10%            -2,00 A", "Zwischensumme         44,23", "SUMME       EUR       44,23", "Bar                   50,00", "MwSt 19% 6,85", "12.12.2026 14:33", "Umtausch bis 10.01.2027"].join("\n"), now);
  A.equal(r.store, "Staples"); A.equal(r.date, "2026-12-12"); A.equal(r.total, 4423); A.deepEqual(r.items.map(x => x.c), [2499, 1497, 498, 129, -200]); A.equal(r.items[1].n, "Kopierpapier A4");
  A.deepEqual(B.split(r.items, r.total), { tax: 4423, off: 0, gap: 0 }); r.items[3].take = false; A.deepEqual(B.split(r.items, r.total), { tax: 4294, off: 129, gap: 0 }); A.equal(B.category(r.items, r.store), "Arbeitsmittel"); A.match(B.label(r.items, r.store), /^Staples: HP 305 Toner schwarz/);
  const t = B.parse("Buchhandlung Sonnenschein\n9783161484100 Schulbuch Physik 8  32,50 €\nGesamtbetrag 32,50 €\nDatum: 3. Dezember 2026", now); A.equal(t.date, "2026-12-03"); A.equal(t.total, 3250); A.equal(t.items[0].n, "Schulbuch Physik 8"); A.equal(B.category(t.items, t.store), "Fachliteratur");
  A.equal(B.parse("Saturn\nNotebook X14 1.199,00\nTotal EUR 1.199,00", now).total, 119900);
  A.equal(B.split([{ c: 500, take: true }], 1200).gap, 700); A.equal(B.split([{ c: 500, take: true }], 1200).tax, 1200); // eine Zeile fehlt: die Summe zählt
  const k = B.parse("Kundenbeleg\nGesamt EUR 39,96\nGirocard 39,96\nOFFICE LADEN\nToner schwarz 24,99\nOrdner breit 14,97", now); A.equal(k.total, 3996); A.deepEqual(k.items.map(x => x.c), [2499, 1497]);
  const q = B.parse("Staples\nToner schwarz\nOrdner breit\nSumme 39,96", now); A.equal(q.items.length, 0); A.deepEqual(q.lines, ["Toner schwarz", "Ordner breit"]);
  // Artikelnummer und Name oben, Preis darunter; "(1)" ist der Steuersatz. Ein Preis ist verlesen, die Summe verrät es.
  const z = B.parse("MAC GEIZ\nHandelsgesellschaft mbH\n12345 Musterstadt\nDatum : 04.12.2026 09:14\n0040010200 Buntstifte 12er\n(1)      1,96\n0020013030 Klebestift\n(1)      0,89\n0020013030 Klebestitt\n(1)      0,82\nSunme      3,74 EUR\nBar   4,04 EUR\nRückgeld  -0,30 EUR\nAnzahl Teile: 3", now);
  A.equal(z.store, "Mäc Geiz"); A.equal(z.count, 3); A.deepEqual(z.items, [["Buntstifte 12er", 196], ["Klebestift", 89], ["Klebestitt", 89]].map(x => ({ n: x[0], c: x[1], take: true })));
  A.deepEqual(B.parse("Laden Eins\n12345 Musterstadt\n(1)   1,96\n(1)   0,89\nSumme 2,85", now).items.map(x => [x.n, x.c]), [["", 196], ["", 89]]);
  A.equal(B.split([{ n: "Toner", c: null, take: true }], 1200).gap, 0); A.equal(B.label([{ n: "Toner", c: null, take: true }], "Staples"), "Staples: Toner");
  const c = B.answer('```json\n{"laden":"Staples","datum":"2026-12-12","summe":26.28,"posten":[{"name":"Toner","preis":24.99},{"name":"Riegel","preis":1.29}]}\n```', now); A.equal(c.total, 2628); A.equal(c.items.length, 2); A.throws(() => B.answer("nichts", now));
});
test("Erinnerungen im Google Kalender: aus, eigene, Voreinstellung, gelöschter Termin", () => {
  const g = gas(); g.ctx.einrichten(); const id = "a".repeat(20), cal = "ich@example.org", sync = ops => g.call({ t: g.props.token, a: "sync", since: 0, ops }), ev = { t: "Zahnarzt", d1: "2026-12-28", d2: "2026-12-28", t1: "09:00", t2: "10:00" };
  let r = sync([{ op: "evPut", id, cal, isNew: true, ev }, { op: "evRem", id, cal, m: [] }]); A.equal(r.rem, 1); A.deepEqual(r.errors, []); const e = g.cal[cal][id]; A.equal(JSON.stringify(e.reminders), '{"useDefault":false,"overrides":[]}');
  sync([{ op: "evRem", id, cal, m: [60, 1440, -5, 99999] }]); A.equal(e.reminders.overrides.map(x => x.minutes).join(), "60,1440"); A.equal(e.summary, "Zahnarzt");
  sync([{ op: "evRem", id, cal, m: null }]); A.equal(e.reminders.useDefault, true); A.deepEqual(sync([{ op: "evRem", id: "b".repeat(20), cal, m: [] }]).errors, []);
});
