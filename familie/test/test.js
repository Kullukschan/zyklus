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
  const u = JSON.parse(tool("uebersicht", { tage: 60 }).content[0].text); A.equal(u.essen.length, 1); A.equal(u.essen[0].titel, "Eintopf"); A.equal(u.einkaufsliste[0].menge, "2 Stange"); A.equal(u.termine.length, 1); A.ok(!JSON.stringify(u).includes("GEHEIM"));
  tool("abhaken", { id: u.einkaufsliste[0].id }); A.equal(JSON.parse(tool("uebersicht", {}).content[0].text).einkaufsliste.length, 0);
});
test("Geld: Beträge, feste Posten, Budgets, Sparziele", () => {
  A.deepEqual(["1.234,56 €", "12,5", "12.50", "1.200", "0", "abc", "-5", "12,345"].map(L.cents), [123456, 1250, 1250, 120000, 0, null, null, null]);
  A.deepEqual([L.euro(123456), L.euro(-5), L.euro(0), L.euro(123456, true), L.euro(100000000)], ["1.234,56 €", "−0,05 €", "0,00 €", "1.235 €", "1.000.000,00 €"]);
  A.deepEqual(L.parseSpend("12,50 Rewe"), { c: 1250, t: "Rewe", cat: "Lebensmittel" }); A.deepEqual(L.parseSpend("Kino 9 €"), { c: 900, t: "Kino", cat: "Unternehmungen" }); A.equal(L.parseSpend("7,20").c, 720); A.equal(L.parseSpend("Rewe"), null); A.equal(L.parseSpend("0 Rewe"), null);
  A.equal(L.parseSpend("5 Rewe", [{ t: "rewe", d: "2026-01-01", cat: "Kinder" }]).cat, "Kinder"); // früher gewählte Kategorie gilt weiter
  const y = { id: "b", t: "Kfz", c: 40000, cat: "Versicherungen", every: 12, due: "2025-12-31" };
  A.equal(L.billDay(y, "2026-12"), "2026-12-31"); A.equal(L.billDay(y, "2026-11"), null); A.equal(L.billDay(y, "2024-12"), null);
  A.equal(L.billDay({ every: 1, due: "2026-01-31" }, "2026-02"), "2026-02-28"); A.equal(L.billDay({ every: 1, due: "2026-01-31", end: "2026-02-10" }, "2026-02"), null); A.equal(L.mAdd("2026-12", 1), "2027-01"); A.equal(L.mAdd("2026-01", -1), "2025-12");
  const ctx = { today: "2026-12-23", events: [], bills: [y, { id: "g", t: "Gehalt", c: 200000, in: true, cat: "Einnahme", every: 1, due: "2026-01-01" }], money: [{ id: "1", d: "2026-12-02", c: 47000, cat: "Lebensmittel" }, { id: "g1", d: "2026-12-01", c: 200000, in: true, bi: "g", bd: "2026-12-01" }, { id: "f", d: "2026-12-30", c: 7777, cat: "Lebensmittel" }, { id: "p", d: "2026-12-03", c: 7777, cat: "Lebensmittel", pl: 1 }, { id: "2", d: "2026-11-30", c: 999, cat: "Lebensmittel" }, { id: "3", d: "2026-12-05", c: 1000, cat: "Sparen", goal: "z" }], budgets: [{ cat: "Lebensmittel", c: 50000 }] };
  const m = L.money(ctx, "2026-12"); A.deepEqual([m.in, m.out, m.left, m.days, m.budgets[0].used], [200000, 48000, 152000, 9, 47000]); // feste Posten, Zukünftiges und Unbestätigtes zählen nicht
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
  A.deepEqual([y.c, y.open, y.groups.map(g => [g.n, g.c]), y.maybe.map(x => x.t).sort()], [6000, 0, [["Arbeitsmittel", 6000]], ["Seminar"]]);
  A.equal(L.taxGuess("claude", M), ""); A.equal(L.csv([["=1+1", 1.5, 'a;"b"', null]]), "\ufeff'=1+1;1,5;\"a;\"\"b\"\"\";\r\n");
});
test("Steuer: Tage ohne Entfernung sind dieselben, die als fehlend gezählt werden", () => {
  const w = (id, d, ort, km, x) => Object.assign({ id, d, kind: "erste", a: "", b: null, min: 0, km, ort }, x), X = [w("a", "2026-03-02", "Raum 1", null), w("b", "2026-03-02", "Raum 2", null), w("c", "2026-03-03", "Raum 1", null), w("d", "2026-03-03", "Schule", 12), w("e", "2026-03-04", "Schule", null, { way: 0 }), w("f", "2025-03-04", "Schule", null), w("g", "2026-03-05", "Zu Hause", null, { kind: "home" }), w("h", "2026-03-06", "Schule", null, { min: null, a: "08:00" }), w("i", "2026-03-09", "Schule", 0)];
  const M = L.kmMissing(X, 2026); A.deepEqual(M.map(x => x.id), ["a", "b", "i"]); A.equal(new Set(M.map(x => x.d)).size, L.workYear(X, 2026).noKm);
  const Y = X.map(x => M.includes(x) ? Object.assign({}, x, { km: 14 }) : x), r = L.workYear(Y, 2026); A.equal(r.noKm, 0); A.equal(r.ersteC, 2 * 14 * 38 + 12 * 38); A.equal(L.kmMissing(Y, 2026).length, 0);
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
test("Import: Familien-Datei mit mehreren Personen, Erstattung und festen Posten", () => {
  const o = Object.assign({}, io, { whoOf: n => ({ robin: "p1", kim: "p2" })[n.toLowerCase()] }), J = {
    familie_import: 2, kein_eigener_arbeitsplatz: true, offen: ["Beleg suchen"],
    arbeitstage: [{ person: "Robin", datum: "2026-03-02", beginn: "08:00", ende: "12:00", art: "erste Tätigkeitsstätte" }, { person: "Kim", datum: "2026-03-02", art: "erste Tätigkeitsstätte", ort: "Praxis" }, { person: "gemeinsam", datum: "2026-03-03", art: "Homeoffice" }],
    buchungen: [{ person: "Robin", datum: "2026-03-04", betrag: 20.5, art: "ausgabe", text: "Hefte", bereich: "Bildung", steuer: "Arbeitsmittel", anteil_prozent: 50, beleg: "ja" }, { person: "Kim", datum: "2026-03-05", betrag: 5, art: "erstattung", text: "Rückgabe", steuer: "" }, { person: "gemeinsam", datum: "2026-03-06", betrag: 9, art: "ausgabe", text: "Brot", steuer: null }, { person: "Alex", datum: "2026-03-07", betrag: 100, art: "einnahme", text: "Honorar" }, { person: "Kim", datum: "", betrag: 1, text: "x" }],
    feste_posten: [{ person: "gemeinsam", text: "Strom", betrag: 80, alle_monate: 1, faellig_ab: "2026-01-15", endet_am: "2026-06-30" }, { person: "Kim", text: "Verein", betrag: 30, alle_monate: 5, faellig_ab: "2026-01-01" }] };
  const r = I.fromText(JSON.stringify(J), o); A.deepEqual(r.work.map(w => [w.who, w.km]), [["p1", 12], ["p2", null]]); A.deepEqual(r.names, ["Alex"]);
  A.deepEqual(r.money.map(m => [m.who, m.c, !!m.in, m.tx, m.txp]), [["p1", 2050, false, "Arbeitsmittel", 50], ["p2", -500, false, "", null], [null, 900, false, undefined, undefined], ["?Alex", 10000, true, undefined, undefined]]);
  A.deepEqual(r.bills.map(b => [b.t, b.c, b.every, b.due, b.end, b.who]), [["Strom", 8000, 1, "2026-01-15", "2026-06-30", null]]); A.equal(r.bad.length, 4);
  A.equal(I.fresh(r.money, r.money, I.mKey).length, 0); A.equal(I.fresh(r.bills, r.bills, I.bKey).length, 0);
  const m = L.money({ today: "2026-03-31", money: r.money, bills: r.bills }, "2026-03"); A.deepEqual([m.in, m.out], [10000, 2050 - 500 + 900]);
  A.throws(() => I.fromText('{"familie_import":3}', o), /neuer als die App/);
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
  A.equal(r.store, "Staples"); A.equal(r.date, "2026-12-12"); A.equal(r.total, 4423); A.deepEqual(r.items.map(x => x.c), [2499, 1497, 498, 129]); A.equal(r.rab, 200); A.equal(r.items[1].n, "Kopierpapier A4");
  A.deepEqual(B.split(r.items, r.total, r.rab), { tax: 4423, off: 0, rab: 200, rabOff: 0, gap: 0 }); r.items[3].take = false; { const q = B.split(r.items, r.total, r.rab); A.equal(q.gap, 0); A.equal(q.rab, 194); A.equal(q.rabOff, 6); A.equal(q.tax, 4300); A.equal(q.tax + q.off, 4423); } A.equal(B.category(r.items, r.store), "Arbeitsmittel"); A.match(B.label(r.items, r.store), /^Staples: HP 305 Toner schwarz/);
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

const TB = require("../nacht.js"), PF = require("../pflanzen.js"), ET = require("../etikett.js");
test("Rückblick: Zeiträume", () => {
  const p = (k, o, t) => { const x = TB.period(k, o, t || "2026-12-25"); return [x.from, x.to, x.label]; };
  A.deepEqual(p("w", 0), ["2026-12-21", "2026-12-27", "Woche 52"]); A.deepEqual(p("w", 1), ["2026-12-28", "2027-01-03", "Woche 53"]); A.deepEqual(p("w", 2), ["2027-01-04", "2027-01-10", "Woche 1"]);
  A.deepEqual(p("m", -12), ["2025-12-01", "2025-12-31", "Dezember 2025"]); A.deepEqual(p("m", 2), ["2027-02-01", "2027-02-28", "Februar 2027"]); A.deepEqual(p("q", -4), ["2025-10-01", "2025-12-31", "4. Quartal 2025"]); A.deepEqual(p("h", -1), ["2026-01-01", "2026-06-30", "1. Halbjahr 2026"]); A.deepEqual(p("y", -1), ["2025-01-01", "2025-12-31", "2025"]);
  for (const k of ["w", "m", "q", "h", "y"]) for (let o = -9; o < 3; o++) { const a = TB.period(k, o, "2026-12-25"), T = TB.parts(k, a); A.equal(L.addDays(a.to, 1), TB.period(k, o + 1, "2026-12-25").from); A.equal(T[0].from, a.from); A.equal(T[T.length - 1].to, a.to); T.forEach((x, i) => i && A.equal(x.from, L.addDays(T[i - 1].to, 1))); }
});
test("Rückblick: Durchschnitte über Mitternacht, abgebrochene Messung, Angaben zum Abend davor", () => {
  const N = (day, on, off, asleep, x) => Object.assign({ day, on: new Date(on).getTime(), off: new Date(off).getTime(), asleep, q: 80, snore: 0, cats: [] }, x);
  const D = { nights: [N("2026-12-22", "2026-12-21T23:30", "2026-12-22T06:30", 400, { cats: ["schnarch"] }), N("2026-12-23", "2026-12-23T00:30", "2026-12-23T07:30", 420), N("2026-12-23", "2026-12-23T08:00", "2026-12-23T08:30", 25)], steps: { "2026-12-22": 4000, "2026-12-23": 8000, "2026-12-25": 100 }, days: { "2026-12-22": { f: { alk: 1, sport: 0 } }, "2026-12-23": { f: { alk: 0 } } } };
  const s = TB.sum(D, "2026-12-21", "2026-12-27", "2026-12-25"); A.deepEqual([s.n, s.asleep, s.bed, s.up, s.steps], [2, 422.5, 0, 450, 6000]); A.deepEqual(s.f.alk, { yes: 1, no: 1 }); A.deepEqual(s.cats, { schnarch: 1 });
  A.equal(TB.eve(D.nights[0]), "2026-12-21"); A.equal(TB.eve(D.nights[1]), "2026-12-22"); A.equal(TB.sum(D, "2026-01-01", "2026-01-31").asleep, null);
  const M = { nights: [], steps: {}, days: {} }; for (let i = 1; i <= 12; i++) { const d = L.addDays("2026-11-01", i), e = L.addDays(d, -1); M.nights.push(N(d, e + "T23:00", d + "T07:00", i % 2 ? 360 : 420)); M.days[e] = { f: { alk: i % 2 } }; } const l = TB.link(M, ["alk", "sport"], "2026-01-01"); A.equal(l.length, 1); A.deepEqual([l[0].yes, l[0].no, l[0].ny], [360, 420, 6]);
});
test("Fragen aus dem Kalender", () => {
  const g = (t, f) => TB.guess([{ t }], f || []).map(x => x.k).join(); A.equal(g("Fußball Training"), "sport"); A.equal(g("Weihnachtsfeier Kollegium"), "sozial,alk"); A.equal(g("Kino mit Sam", ["Sam"]), "sozial"); A.equal(g("Samstag putzen", ["Sam"]), ""); A.equal(g("Elternsprechtag"), ""); A.equal(g("Feiertag"), ""); A.equal(g("Stammtisch abgesagt"), ""); A.equal(g("Barbara anrufen"), ""); A.equal(g("Gymnasium Konferenz"), ""); A.equal(g("Zahnarzt"), "");
});
test("Tonausschnitt lesen: 16 Bit und µ-law", () => {
  const mk = (fmt, body) => { const b = Buffer.alloc((fmt === 7 ? 58 : 44) + body.length), x = fmt === 7 ? 18 : 16; b.write("RIFF", 0); b.write("WAVEfmt ", 8); b.writeUInt32LE(x, 16); b.writeUInt16LE(fmt, 20); let o = 20 + x; if (fmt === 7) { b.write("fact", o); b.writeUInt32LE(4, o + 4); o += 12; } b.write("data", o); b.writeUInt32LE(body.length, o + 4); body.copy(b, o + 8); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
  const p = Buffer.alloc(4); p.writeInt16LE(16384, 0); p.writeInt16LE(-16384, 2); A.deepEqual([...TB.wav(mk(1, p))], [.5, -.5]); const u = TB.wav(mk(7, Buffer.from([0xff, 0x7f, 0x80, 0x00]))); A.ok(u[0] === 0 && Math.abs(u[1]) === 0 && u[2] > .97 && u[3] < -.97); A.equal(TB.wav(new ArrayBuffer(10)), null);
});
test("Pflanzen: Art, Jahreszeit und Heizungsluft", () => {
  A.equal(PF.findSp("Efeutute Küche").k, "efeutute"); A.equal(PF.findSp("Efeu").k, "efeu"); A.equal(PF.findSp("Unsere Monstera").k, "monstera"); A.equal(PF.findSp("Monstera deliciosa").k, "monstera"); A.equal(PF.findSp("Schwertfarn").k, "farn"); A.equal(PF.findSp("Tisch"), null); A.equal(PF.findSp("Chinesischer Geldbaum").k, "pilea");
  PF.SP.forEach(s => { A.ok(s.need >= 0 && s.need < 4 && "hmd".includes(s.li) && "gu?".includes(s.tox) && s.text, s.k); A.equal(PF.findSp(s.lat.split(", ")[0]).k.length > 0, true); });
  const d = (x, t, h) => PF.plan(Object.assign({ sp: "monstera", w: [{ d: t, s: "" }] }, x), t, h).days; const so = d({}, "2026-07-01"), wi = d({}, "2027-01-10"), hz = d({ heat: true }, "2027-01-10"); A.ok(wi > so && hz < wi && hz <= so, [so, wi, hz].join()); A.ok(d({}, "2027-01-10", { v: 25, d: "2027-01-05" }) < wi); A.equal(d({}, "2027-01-10", { v: 25, d: "2026-10-01" }), wi); A.ok(d({ sp: "kaktus" }, "2027-01-10") > 2 * wi);
});
test("Pflanzen: lernt aus dem Gießen", () => {
  const go = (step, s, n) => { let p = { sp: "monstera", w: [] }, t = "2026-11-10"; for (let i = 0; i < n; i++) { p = PF.log(p, t, s); t = L.addDays(t, step); } return PF.plan(p, p.w[p.w.length - 1].d).days; };
  A.ok(Math.abs(go(4, "o", 8) - 4) <= 1, "4: " + go(4, "o", 8)); A.ok(Math.abs(go(14, "o", 8) - 14) <= 2, "14: " + go(14, "o", 8)); A.ok(go(7, "t", 6) < 7); A.ok(go(7, "f", 6) > 7);
  let p = PF.log({ sp: "monstera", w: [] }, "2026-12-01", ""); A.equal(PF.plan({ w: [] }, "2026-12-25").next, null); const n = PF.plan(p, "2026-12-10").next; p = PF.log(p, "2026-12-10", "x"); const m = PF.plan(p, "2026-12-10"); A.ok(m.next > "2026-12-10" && m.next <= "2026-12-14"); A.equal(m.last, "2026-12-01"); A.ok(n <= m.next);
  p = PF.log(p, "2026-12-10", "o"); A.equal(p.w.length, 2); A.equal(p.w[1].s, "o"); for (let i = 0; i < 100; i++) p = PF.log(p, L.addDays("2027-01-01", i), "o"); A.equal(p.w.length, 60);
  A.match(PF.advice({ pot: { hole: "nein", fill: "erde" } }, "2026-12-25")[0], /kein Loch/); A.equal(PF.advice({}, "2026-12-25").length, 0);
});
test("Antwort von Pl@ntNet lesen", () => {
  const R = PF.readNet(JSON.stringify({ results: [{ score: .83, species: { scientificNameWithoutAuthor: "Monstera deliciosa", commonNames: ["Fensterblatt"] }, images: [{ author: "A", license: "cc-by-sa", url: { s: "https://bs.plantnet.org/image/s/1" } }, { url: { s: "https://boese.example/x" } }] }, { score: .1, species: { scientificNameWithoutAuthor: "Rara avis" } }, { species: {} }] }));
  A.equal(R.length, 2); A.deepEqual([R[0].n, R[0].sp, R[0].img.length], ["Fensterblatt", "monstera", 1]); A.deepEqual([R[1].n, R[1].sp], ["Rara avis", ""]); A.deepEqual(PF.readNet("{}"), []);
});
test("Etiketten: Kennung, Code und Seite", () => {
  const s = new Set(); for (let i = 0; i < 3000; i++) { const t = ET.tag("pl" + (i * 7919).toString(16).padStart(32, "0")); A.equal(ET.read(t), t); s.add(t); } A.equal(s.size, 3000); A.equal(ET.read(" fam-222222 "), "FAM-222222"); A.equal(ET.read("4001234567890"), ""); A.equal(ET.read("FAM-22222O"), ""); A.equal(ET.cells("FAM-222222").n, 21);
  ET.FORM.forEach(f => { A.ok(f.nx * f.w + (f.nx - 1) * f.gx <= 210.01 && f.ny * f.h <= 297, f.k); const l = ET.layout({ n: "Monstera im Wohnzimmer am großen Fenster", sub: ["Monstera deliciosa", "Wohnzimmer"], tag: "FAM-222222" }, f.w, f.h, (t, z) => t.length * z * .19); A.ok(l.q[2] / 21 >= .39, f.k + " " + l.q[2] / 21); l.T.forEach(t => A.ok(t.y <= f.h - .3 && t.y > 1, f.k + " " + t.y)); });
  const p = ET.pdf(Array.from({ length: 70 }, () => ({ n: "Käthchen (rot)", tag: "FAM-222222" })), ET.FORM[2], { start: 5 }, (t, z) => t.length * z * .19); A.match(p, /\/Count 2 /); A.ok(p.includes("K\xe4thchen") && p.includes("\\(rot\\)")); A.ok(![...p].some(c => c.charCodeAt(0) > 255)); const x = +p.match(/startxref\n(\d+)/)[1]; A.equal(p.slice(x, x + 4), "xref");
});

const JB = require("../frei.js"), RT = require("../wach.js");
test("Mehrere Schlafabschnitte an einem Tag", () => {
  const T = x => new Date(x).getTime(), N = (on, off, x) => { const a = T(on), b = T(off); return Object.assign({ day: TB.dayOf(a, b), on: a, off: b, asleep: (b - a) / 6e4 }, x); };
  const D = [N("2026-12-20T23:00", "2026-12-21T02:00"), N("2026-12-21T04:00", "2026-12-21T07:00", { q: 60 }), N("2026-12-21T14:00", "2026-12-21T14:45"), N("2026-12-21T21:00", "2026-12-21T23:30")]; A.deepEqual(D.map(n => n.day), ["2026-12-21", "2026-12-21", "2026-12-21", "2026-12-22"]);
  const p = TB.perDay(D); A.equal(p.length, 2); A.equal(p[0].asleep, 405); A.equal(p[0].parts.length, 3); A.equal(p[0].on, T("2026-12-20T23:00")); A.equal(p[0].off, T("2026-12-21T07:00"));
  const r = TB.times(D, "2026-12-22", 3); A.deepEqual(r.map(x => x.day), ["2026-12-20", "2026-12-21", "2026-12-22"]); A.equal(r[1].bars.length, 3); A.ok(Math.abs(r[1].bars[0].x - 5 / 24) < 1e-9 && Math.abs(r[1].bars[0].w - 3 / 24) < 1e-9);
  const c = TB.times([N("2026-12-21T17:00", "2026-12-21T19:00")], "2026-12-22", 2); A.deepEqual(c.map(x => x.bars.length), [1, 1]); A.ok(Math.abs(c[0].bars[0].x + c[0].bars[0].w - 1) < 1e-9 && c[1].bars[0].x === 0);
});
test("Eine Messung mit langer Wachzeit: Abschnitte und Phasen", () => {
  const st = "w".repeat(20) + "l".repeat(40) + "d".repeat(100) + "w".repeat(6) + "l".repeat(54) + "w".repeat(80) + "l".repeat(30) + "d".repeat(60) + "l".repeat(40) + "w".repeat(10), n = { from: 0, to: st.length * 3e4, on: 6e5, off: (st.length - 10) * 3e4, asleep: 1, st }, s = TB.segs(n);
  A.deepEqual(s.map(x => [x.on / 6e4, x.off / 6e4, x.asleep]), [[10, 110, 97], [150, 215, 65]]); A.deepEqual(TB.phases(n, 0), { fall: 10, light: 20, deep: 50, awake: 0, rise: 30, first: 20 }); A.deepEqual(TB.phases(n, 1), { fall: 40, light: 15, deep: 30, awake: 0, rise: 25, first: 15 });
  const a = TB.phases(n); A.equal(a.fall + a.light + a.deep + a.awake + a.rise, st.length / 2); A.equal(TB.phases({ on: 1, off: 2, asleep: 1 }), null); A.equal(TB.segs({ on: 1, off: 2, asleep: 1 }).length, 1);
});
test("Jubiläen und Rauchfrei", () => {
  A.equal(JB.mon("2024-02-29", 12), "2025-02-28"); A.equal(JB.span("2023-10-20", "2026-12-25"), "3 Jahre, 2 Monate und 5 Tage"); A.equal(JB.span("2026-12-24", "2026-12-25"), "1 Tag"); A.equal(JB.span("2026-12-25", "2026-12-25"), "heute");
  A.deepEqual(JB.marks("2026-12-20", "2026-12-25", "2027-04-01"), [{ k: "2026-12-27", t: "1 Woche" }, { k: "2027-01-20", t: "1 Monat" }, { k: "2027-03-20", t: "3 Monate" }, { k: "2027-03-30", t: "100 Tage" }]); A.equal(JB.next("2000-01-10", "2026-12-25").t, "27 Jahre"); A.equal(JB.marks("2020-01-01", "2022-09-27", "2022-09-27")[0].t, "1.000 Tage");
  const a = new Date("2026-12-20T23:00").getTime(), at = x => new Date(x).getTime(); A.deepEqual(JB.run(a, at("2026-12-25T22:59")), { d: 4, h: 23 }); A.deepEqual(JB.run(a, at("2026-12-25T23:00")), { d: 5, h: 0 }); A.equal(JB.saved(a, at("2026-12-25T23:00"), 700), 3500); A.deepEqual(JB.run(at("2026-03-28T23:00"), at("2026-03-29T23:00")), { d: 1, h: 0 }); JB.BODY.reduce((x, b) => { A.ok(b.h > x); return b.h; }, 0);
});
test("Rauchfrei: Unterbrechungen nachtragen, ändern, löschen", () => {
  const T = x => new Date(x).getTime(), f = { since: T("2026-03-01T08:00"), cost: 800, n: 20, won: 1, runs: [], slips: [] }, now = T("2026-03-11T08:00"); A.deepEqual(JB.pauses(f), { start: f.since, B: [] }); A.deepEqual([JB.sums(f, now).not, JB.sums(f, now).saved, JB.sums(f, now).days], [200, 8000, 10]);
  const g = JB.withPauses(f, f.since, [{ a: T("2026-03-10T21:00"), b: T("2026-03-10T21:00"), n: 2 }]), z = JB.sums(g, now); A.equal(g.since, T("2026-03-10T21:00")); A.equal(g.won, 1); A.deepEqual([z.not, z.saved, z.days, z.best, z.smoked], [198, 7920, 9, 9, 2]); A.deepEqual(JB.run(g.since, now), { d: 0, h: 11 });
  const h = JB.withPauses(g, f.since, JB.pauses(g).B.concat({ a: T("2026-03-05T18:00"), b: T("2026-03-06T18:00") })); A.equal(h.since, g.since); A.equal(h.runs.length, 2); A.equal(JB.sums(h, now).smoked, 22); A.deepEqual(JB.pauses(h).B.map(b => b.n), [undefined, 2]); // früher eingetragene Pause ändert den laufenden Zähler nicht
  A.deepEqual(JB.withPauses(h, f.since, []), Object.assign({}, f)); // alles gelöscht: wie vorher
  A.equal(JB.pauses(JB.withPauses(f, f.since, [{ a: T("2026-03-05T10:00"), b: T("2026-03-06T10:00") }].concat({ a: T("2026-03-06T09:00"), b: T("2026-03-07T10:00") }))).B.length, 1);
  // Ausrutscher aus älteren Versionen zählen jetzt mit; dicht aufeinander folgende sind einer, der Eintrag eines Neustarts zählt nicht doppelt
  const o = JB.pauses(Object.assign({}, f, { slips: [T("2026-03-10T20:20"), T("2026-03-10T20:00")] })); A.deepEqual(o.B, [{ a: T("2026-03-10T20:00"), b: T("2026-03-10T20:20") }]);
  const r = JB.pauses({ since: T("2026-03-04T08:00"), runs: [{ a: f.since, b: T("2026-03-04T08:00") }], slips: [T("2026-03-04T08:00")], cost: 1 }); A.equal(r.B.length, 1); A.equal(r.start, f.since);
});
test("Reaktionstest: Ablauf und Wertung", () => {
  for (let i = 0; i < 300; i++) { const g = RT.ALL[i % 6], P = RT.plan(g); A.equal(P.length, 10); A.equal(P.filter(r => r.ok < 0).length, 2); A.ok(P[0].ok >= 0); P.forEach((r, j) => { A.ok(r.p.length >= 3 && r.p.length <= 5); A.equal(new Set(r.p).size, r.p.length); A.ok(r.p.some(x => x !== g && x.split("-")[0] === g.split("-")[0])); if (r.ok >= 0) A.equal(r.p[r.ok], g); else { A.ok(!r.p.includes(g)); A.ok(P[j - 1].ok >= 0); } }); }
  // Handy, Tablet und Querformat: nichts überlappt, alles bleibt im Bild und gut antippbar
  for (const [w, h] of [[336, 560], [369, 700], [760, 980], [1200, 680], [620, 270]]) for (let i = 0; i < 300; i++) { const n = 3 + i % 3, P = RT.place(n, w, h); A.equal(P.length, n); P.forEach((a, j) => { A.ok(a.s >= 72 && a.x >= 0 && a.y >= 0 && a.x + a.s <= w && a.y + a.s <= h, w + "x" + h + " " + a.s); P.forEach((b, k) => A.ok(j === k || a.x + a.s + 14 <= b.x || b.x + b.s + 14 <= a.x || a.y + a.s + 14 <= b.y || b.y + b.s + 14 <= a.y)); A.equal(RT.hit(P, a.x + a.s / 2, a.y + a.s / 2), j); A.equal(RT.hit(P, a.x - 5, a.y + 9), a.x >= 5 ? j : RT.hit(P, a.x - 5, a.y + 9)); }); }
  A.equal(RT.place(5, 200, 150).length, 5); A.equal(RT.nameOf("astro-blau", true), "den blauen Astronauten"); A.equal(RT.nameOf("rakete-gelb"), "die gelbe Rakete");
  const R = Array.from({ length: 6 }, (_, i) => ({ ok: "z", tap: "z", ms: 400 + i * 10 })).concat({ ok: "z", tap: "x", ms: 300 }, { ok: "z", tap: "", ms: 0 }, { ok: "", tap: "", ms: 0 }, { ok: "", tap: "x", ms: 350 }); A.deepEqual(RT.score(R), { ms: 425, fast: 400, hit: 6, wrong: 1, miss: 1, fa: 1, right: 7 }); A.equal(RT.score([{ ok: "z", tap: "", ms: 0 }]).ms, null);
});

// ---------------------------------------------------------------- Importe aus Kalender und Sleep Cycle (erfundene Daten)
const KI = require("../kalimp.js"), SI = require("../schlafimp.js"), ko = { tz: "Europe/Berlin", today: "2026-06-15", file: "x" }, buf = s => new TextEncoder().encode(s).buffer;
const cal = (b, pr) => KI.read(buf(["BEGIN:VCALENDAR", "PRODID:" + (pr || "-//Cozi Group Inc//Cozi Calendar//EN"), "X-WR-CALNAME:Test"].concat(b, "END:VCALENDAR").join("\r\n")), ko), vev = (...l) => ["BEGIN:VEVENT"].concat(l, "END:VEVENT"), kurz = e => [e.d1, e.t1, e.d2, e.t2, e.t, e.names.join("+"), e.rule || ""].join("|");
test("Kalenderimport: Zeiten, Personen, ganztägig, Zeitzonen", () => {
  const r = cal([].concat(vev("SUMMARY:Kim/Robin: Zahnarzt\\, Kontrolle: oben", "DTSTART;TZID=Europe/Berlin:20260601T180000", "DTEND;TZID=Europe/Berlin:20260601T190000", "LOCATION:Beispielweg 1\\n12345 Mus", " terstadt"), vev("SUMMARY:All: Urlaub", "DTSTART:20260701", "DTEND:20260704"), vev("SUMMARY:Kim: Ohne Ende", "DTSTART:20260605T100000"), vev("SUMMARY:Kim: Flug", "DTSTART:20260605T223000Z", "DURATION:PT2H"), vev("SUMMARY:Kim: Ruf", "DTSTART;TZID=America/New_York:20260605T090000", "DTEND;TZID=America/New_York:20260605T100000", "BEGIN:VALARM", "DESCRIPTION:Alarm", "END:VALARM"), vev("SUMMARY:Zyklus: X", "DTSTART:20260610"), vev("SUMMARY:kaputt")));
  A.deepEqual(r.ev.map(kurz), ["2026-06-01|18:00|2026-06-01|19:00|Zahnarzt, Kontrolle: oben|Kim+Robin|", "2026-07-01||2026-07-03||Urlaub|All|", "2026-06-05|10:00|2026-06-05|11:00|Ohne Ende|Kim|", "2026-06-06|00:30|2026-06-06|02:30|Flug|Kim|", "2026-06-05|15:00|2026-06-05|16:00|Ruf|Kim|", "2026-06-10||2026-06-10||X|Zyklus|"]);
  A.equal(r.ev[0].loc, "Beispielweg 1, 12345 Musterstadt"); A.equal(r.ev[4].desc, ""); A.equal(r.bad.length, 1); A.deepEqual(r.ev.map(KI.health), [false, false, false, false, false, true]);
  A.equal(cal(vev("SUMMARY:Kim: Zahnarzt", "DTSTART:20260610"), "-//Google Inc//").ev[0].t, "Kim: Zahnarzt");
});
test("Kalenderimport: Serien", () => {
  const S1 = (...l) => cal(vev("SUMMARY:All: S", "DTSTART;TZID=Europe/Berlin:20260601T180000", "DTEND;TZID=Europe/Berlin:20260601T190000", ...l)).ev, d = a => a.map(e => e.d1 + (e.rule ? " " + e.rule : ""));
  A.deepEqual(d(S1("RRULE:FREQ=WEEKLY;UNTIL=20260622T160000Z;BYDAY=MO", "EXDATE;TZID=Europe/Berlin:20260608T180000")), ["2026-06-01", "2026-06-15", "2026-06-22"]);
  A.deepEqual(d(S1("RRULE:FREQ=WEEKLY;BYDAY=MO", "EXDATE;TZID=Europe/Berlin:20260608T180000")), ["2026-06-01", "2026-06-15 WEEKLY"]);
  A.deepEqual(d(S1("RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH")), ["2026-06-01 WEEKLY;INTERVAL=2", "2026-06-04 WEEKLY;INTERVAL=2"]);
  A.deepEqual(d(S1("RRULE:FREQ=MONTHLY;BYMONTHDAY=1")), ["2026-06-01 MONTHLY"]); A.deepEqual(d(S1("RRULE:FREQ=DAILY;COUNT=3")), ["2026-06-01", "2026-06-02", "2026-06-03"]);
  A.deepEqual(d(S1("RRULE:FREQ=MONTHLY;BYDAY=1MO;COUNT=3")), ["2026-06-01", "2026-07-06", "2026-08-03"]); A.deepEqual(d(S1("RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=2")), ["2026-06-26", "2026-07-31"]);
  const w = S1("RRULE:FREQ=WEEKLY;BYDAY=SU"); A.deepEqual(d(w), ["2026-06-01 WEEKLY"]); A.match(w[0].hint, /Sonntag.*Montag/); A.equal(S1("RRULE:FREQ=MONTHLY;BYDAY=1MO").length, 13); A.match(S1("RRULE:FREQ=SECONDLY")[0].hint, /nur der erste/);
  const m = cal([].concat(vev("UID:u1", "SUMMARY:All: S", "DTSTART:20260601", "RRULE:FREQ=DAILY;COUNT=3"), vev("UID:u1", "RECURRENCE-ID:20260602", "SUMMARY:All: verschoben", "DTSTART:20260609"))).ev; A.deepEqual(d(m), ["2026-06-01", "2026-06-03", "2026-06-09"]);
});
const mail = (date, wd, lines, html) => buf(["Subject: Your agenda for " + wd, "Date: " + date, 'Content-Type: multipart/alternative; boundary="b1"', "", "--b1", 'Content-Type: text/plain; charset="utf-8"', "Content-Transfer-Encoding: quoted-printable", "", lines.join("\n\n-----------------------------------\n").replace(/[=–ß]/g, c => ({ "=": "=3D", "–": "=E2=80=93", "ß": "=C3=9F" })[c]), "", "--b1", 'Content-Type: text/html; charset="utf-8"', "", html || "", "--b1--", ""].join("\r\n"));
test("Kalenderimport: Tagesmail von Cozi und Verbinden", () => {
  const foot = "\n\nYour family's daily agenda was sent from your Cozi calendar at 5:00 am.", h = ["Kim", "Robin Klein"].map(n => `<span class="subtext appointment_attendee" >${n}</span>`).join("");
  const a = KI.read(mail("Fri, 12 Jun 2026 03:08:28 +0000", "Friday", ["All Day : FRIST: NOTEN\n  Kim ", "– 4:00 pm : Messe\n  Halle 3\n  Kim Robin Klein ", "8:00 am – 8:45 am : (1) Kurs\n  Robin Klein ", "12:15 pm – 1:00 pm : Essen\n  Gasthaus Zur Probe\nMusterstraße 5, 12345 Musterstadt\n  Kim ", foot], h), ko);
  A.deepEqual(a.ev.map(e => kurz(e) + (e.open || "")), ["2026-06-12||2026-06-12||FRIST: NOTEN|Kim|", "2026-06-12|16:00|2026-06-12|16:00|Messe|Kim+Robin Klein|a", "2026-06-12|08:00|2026-06-12|08:45|(1) Kurs|Robin Klein|", "2026-06-12|12:15|2026-06-12|13:00|Essen|Kim|"]); A.equal(a.ev[3].loc, "Gasthaus Zur Probe, Musterstraße 5, 12345 Musterstadt");
  const b = KI.read(mail("Thu, 11 Jun 2026 03:08:28 +0000", "Thursday", ["9:00 am – : Messe\n  Halle 3\n  Kim ", foot]), ko), j = KI.join([a, b, a]); A.equal(j.ev.length, 4); A.equal(kurz(j.ev[0]), "2026-06-11|09:00|2026-06-12|16:00|Messe|Kim|"); A.ok(!j.ev.some(e => e.open));
  const c = cal(vev("SUMMARY:Kim: Messe", "DTSTART;TZID=Europe/Berlin:20260610T080000", "DTEND;TZID=Europe/Berlin:20260612T160000")); A.equal(KI.join([a, c]).ev.filter(e => e.t === "Messe").length, 1);
  A.throws(() => KI.read(buf("nur Text"), ko), /keine Termine/);
});
test("Sleep Cycle: neue und alte Fassung, Überschneidungen", () => {
  const neu = SI.read("Start;End;Sleep Quality;Regularity;Awake (seconds);Dream (seconds);Light (seconds);Deep (seconds);Mood;Heart rate (bpm);Steps;Alarm mode;Movements per hour;Time in bed (seconds);Time asleep (seconds);Time before sleep (seconds);Snore time (seconds);Notes\n2025-02-05 23:00:00;2025-02-06 06:30:00;78%;50%;1800.0;3600.0;14400.0;7200.0;;58;4321;Normal;31.4;27000.0;25200.0;600.0;540.0;Worked out:Drank coffee\n2025-02-06 23:00:00;;1%;;;;;;;;;;;;;;;\n");
  A.equal(neu.nights.length, 1); A.equal(neu.bad.length, 1); const n = neu.nights[0]; A.deepEqual([n.asleep, n.q, n.light, n.deep, n.dream, n.awake, n.latency, n.snore, n.steps, n.est, n.f, n.note], [420, 78, 240, 120, 60, 30, 10, 9, 4321, false, ["sport"], "Worked out, Drank coffee. Puls 58"]); A.equal(n.on - n.from, 6e5);
  const e = SI.entry(n); A.match(e.id, /^\d{16}$/); A.equal(e.s.day, "2025-02-06"); A.equal(e.s.src, "sc");
  const alt = SI.read("Start;End;Sleep quality;Time in bed;Wake up;Sleep Notes;Heart rate;Activity (steps)\n2016-04-03 23:30:00;2016-04-04 07:00:00;85%;7:30;:);;0;0\n"); A.deepEqual([alt.nights[0].asleep, alt.nights[0].est, alt.nights[0].note, alt.nights[0].steps], [450, true, "", null]);
  const h26 = SI.read("\ufeffWent to bed;Woke up;Sleep Quality;Time in bed (seconds);Time asleep (seconds);Asleep after (seconds);Regularity;Did snore;Snore time (seconds);Not my snoring (seconds);Coughing (per hour);Steps;City;Breathing disruptions (per hour);Ambient noise (dB);Ambient light (lux);Movements per hour;Wake up window start;Wake up window stop;Notes\r\n2026-03-01 22:00:00;2026-03-02 06:00:00;80%;28800;25200;600;—;true;1200;0;1.26;5000;Musterstadt;0.5;3.8146973E-6;0.0;39.2;26-03-02 05:34:42;26-03-02 06:00:00;Alkohol:Spät gegessen\r\n2026-03-02 06:10:00;2026-03-02 06:40:00;7%;1800;0;1800;—;false;0;0;0.0;5000;;;;;1.0;;;\r\n");
  A.equal(h26.nights.length, 1); A.match(h26.bad[0].why, /Kein Schlaf/); const m = h26.nights[0]; A.deepEqual([m.asleep, m.q, m.latency, m.awake, m.snore, m.cough, m.breath, m.steps, m.est, m.note, m.f], [420, 80, 10, 50, 20, 1.3, .5, 5000, false, "Alkohol, Spät gegessen", ["alk", "spaet"]]);
  A.equal(SI.read("Datum;Betrag\n1;2"), null); const f = SI.fresh(neu.nights.concat(neu.nights, alt.nights), [{ on: alt.nights[0].on, off: alt.nights[0].on + 1 }]); A.equal(f.take.length, 1); A.equal(f.dup, 2);
});

// ---------------------------------------------------------------- Sport und Google Fit (erfundene Daten)
const SPT = require("../sport.js"), FI = require("../fitimp.js");
/** Tour mit Rauschen: secs Sekunden mit v m/s nach Norden, Höhe aus h(s). Der Zufall ist fest, damit der Test immer gleich ausfällt. */
function tour(k, secs, v, h, o) {
  o = o || {}; let seed = 7; const rnd = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; }, g = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.283 * rnd()), E = SPT.engine(k), t0 = 1.78e12; let la = 50, nx = 0, ny = 0, nz = 0;
  for (let s = 0; s < secs; s++) { const sp = typeof v === "function" ? v(s) : v; la += sp / 111195; nx = nx * .97 + g() * .5; ny = ny * .97 + g() * .5; nz = nz * .98 + g() * .8; E.add(SPT.parse([t0 + s * 1e3, (la + ny / 111195).toFixed(6), (10 + nx / 71476).toFixed(6), 5, (300 + h(s) + nz).toFixed(1), o.noSpd ? "" : Math.max(0, sp + g() * .15).toFixed(2), o.baro ? (300 + h(s) + g() * .3).toFixed(2) : "", 4].join(","))); if (o.each) o.each(s, E, t0 + s * 1e3); } return E;
}
const near = (x, y, p, t) => A.ok(Math.abs(x - y) <= y * p, (t || "") + " " + x + " statt " + y);
test("Sport: Strecke, Tempo und Höhenmeter trotz Rauschen", () => {
  const hill = s => 60 * (1 - Math.cos(s / 3600 * 2 * Math.PI * 3)) / 2, a = tour("rad", 3600, 6, hill, { baro: true }); near(a.dist, 21600, .02, "Strecke"); near(a.move, 3600, .01, "Zeit"); near(a.max, 6.2, .06, "Höchstwert"); near(a.up, 180, .1, "bergauf"); near(a.dn, 180, .1, "bergab"); A.ok(a.baro);
  const b = tour("rad", 3600, 6, hill); near(b.up, 180, .3, "GPS bergauf"); const flat = tour("rad", 3600, 6, () => 0); A.ok(flat.up < 40, "eben " + flat.up); A.ok(tour("rad", 3600, 6, () => 0, { baro: true }).up < 4);
  const w = tour("geh", 1800, 1.3, () => 0); near(w.dist, 2340, .06, "Gehen"); near(tour("lauf", 1200, 3, () => 0, { noSpd: true }).dist, 3600, .06, "ohne Tempoangabe"); const still = tour("geh", 1800, 0, () => 0); A.ok(still.dist < 60, "Stehen " + still.dist); A.ok(still.move < 60);
  const st = tour("rad", 1200, s => s % 300 < 60 ? 0 : 5, () => 0); near(st.move, 960, .04, "Ampeln"); near(st.dist, 4800, .03);
});
test("Sport: Ausreißer, Lücken, Pause", () => {
  const j = SPT.engine("rad"), P = (s, m, acc) => j.add({ t: 1.78e12 + s * 1e3, lat: 50 + m / 111195, lon: 10, acc: acc || 5, spd: 5 }); for (let s = 0; s < 100; s++) P(s, s === 50 ? 5000 : s * 5, s > 70 && s < 75 ? 80 : 5); near(j.dist, 495, .02); A.ok(j.max < 5.5); P(160, 800); near(j.dist, 800, .02, "Tunnel"); near(j.move, 160, .04);
  const e = SPT.engine("rad"), Q = (s, m) => e.add({ t: 1.78e12 + s * 1e3, lat: 50 + m / 111195, lon: 10, acc: 5, spd: 5 }); for (let s = 0; s <= 60; s++) Q(s, s * 5); e.add(SPT.parse("P," + (1.78e12 + 61e3))); A.equal(e.paused, true); Q(100, 3000); e.add(SPT.parse("R," + (1.78e12 + 361e3))); for (let s = 362; s <= 422; s++) Q(s, 5000 + s * 5); near(e.dist, 600, .02); A.equal(e.pause, 300); near(e.move, 120, .03);
  const tr = tour("rad", 900, 6, s => s / 20, { baro: true }).tr, u = SPT.unpack(SPT.pack(tr, 100)); A.equal(u.length, 100); near(u[99].d, 5400, .03); near(u[99].h, 45, .06); A.ok(Math.abs(u[99].lat - tr[tr.length - 1][1]) < 1e-5); A.ok(JSON.stringify(SPT.pack(tr)).length < 6000);
});
test("Sport: Kalorien und Gewicht", () => {
  A.equal(SPT.met("rad", 5), 3.5); A.equal(SPT.met("rad", 20.8), 8); A.equal(SPT.met("rad", 50), 16.8); A.ok(SPT.met("lauf", 10.3) > 9.3 && SPT.met("lauf", 10.3) < 10.5); A.equal(SPT.met("schwimm", 0), 6);
  A.equal(SPT.kcal({ k: "schwimm", mv: 3600 }, {}, 70, 2026), 420); A.equal(SPT.kcal({ k: "schwimm", mv: 3600 }, {}, null, 2026), null); near(SPT.kcal({ k: "rad", mv: 3600, km: 20800 }, {}, 80, 2026), 640, .01); near(SPT.kcal({ k: "rad", mv: 3600, km: 20800, up: 200 }, {}, 80, 2026), 790, .01); A.ok(SPT.kcal({ k: "rad", mv: 3600, km: 20800 }, { h: 180, y: 1981, s: "m" }, 80, 2026) < 640);
  A.equal(SPT.weightAt({ "2026-01-01": 80, "2026-03-01": 78 }, "2026-02-01"), 80); A.equal(SPT.weightAt({ "2026-01-01": 80 }, "2025-02-01"), 80); A.equal(SPT.weightAt({}, "2025-02-01"), null);
  const X = (a, b, o) => Object.assign({ a: a * 6e4, b: b * 6e4, k: "rad" }, o), f = SPT.fresh([X(0, 60), X(2, 58, { km: 9 }), X(100, 130), X(200, 210)], [X(105, 128)]); A.equal(f.dup, 2); A.deepEqual(f.take.map(x => x.a / 6e4), [2, 200]);
});
test("Google Fit: Tagesübersicht, Sitzungen, TCX und Rohdaten", () => {
  const en = FI.daily("Date,Move Minutes count,Calories (kcal),Distance (m),Heart Points,Average weight (kg),Max weight (kg),Step count\n2025-03-01,55,2100.5,4200.1,20,71.25,72,6123\n2025-03-02,,1700.2,,,,,\n", "Daily activity metrics.csv"); A.deepEqual(en, { days: { "2025-03-01": { st: 6123, kg: 71.3 }, "2025-03-02": {} }, quarter: false });
  A.equal(FI.daily("Datum;Schrittzahl;Durchschnittsgewicht (kg)\n01.03.2025;6123;71,2\n", "x.csv").days["2025-03-01"].kg, 71.2); A.equal(FI.daily("Start time,End time,Step count\n00:00:00.000+01:00,00:15:00.000+01:00,10\n00:15:00.000+01:00,00:30:00.000+01:00,5\n", "2025-03-04.csv").days["2025-03-04"].st, 15); A.equal(FI.daily("Datum;Betrag\n1;2", "x.csv"), null);
  const S1 = o => JSON.stringify(Object.assign({ fitnessActivity: "biking", startTime: "2025-03-01T10:00:00Z", endTime: "2025-03-01T11:00:00Z", duration: "3300s", aggregate: [{ metricName: "com.google.calories.expended", floatValue: 512.4 }, { metricName: "com.google.distance.delta", floatValue: 15012.7 }] }, o));
  A.deepEqual(FI.session(S1()), [{ a: Date.parse("2025-03-01T10:00:00Z"), b: Date.parse("2025-03-01T11:00:00Z"), k: "rad", km: 15013, kc: 512, mv: 3300 }]); A.deepEqual(FI.session(S1({ fitnessActivity: "sleep" })), [{ skip: "sleep" }]); A.deepEqual(FI.session("{kaputt"), []);
  A.deepEqual(["running.treadmill", "walking.fitness", "hiking", "swimming.pool", "strength_training", "in_vehicle", "biking.stationary", "yoga", "football.soccer", "stair_climbing", "rock_climbing", "Biking", "etwas"].map(FI.kindOf), ["lauf", "geh", "wander", "schwimm", "kraft", null, "heimrad", "yoga", "ball", "sonst", "kletter", "rad", "sonst"]);
  const pt = (s, h) => `<Trackpoint><Time>${new Date(Date.parse("2025-03-01T10:00:00Z") + s * 1e3).toISOString()}</Time><Position><LatitudeDegrees>50</LatitudeDegrees></Position><AltitudeMeters>${h}</AltitudeMeters><DistanceMeters>${s * 4}</DistanceMeters></Trackpoint>`, x = FI.tcx(`<?xml version="1.0"?><TrainingCenterDatabase><Activities><Activity Sport="Biking"><Id>2025-03-01T10:00:00.000Z</Id><Lap StartTime="2025-03-01T10:00:00.000Z"><TotalTimeSeconds>3600.0</TotalTimeSeconds><DistanceMeters>14400.0</DistanceMeters><Calories>500</Calories><Track>${Array.from({ length: 121 }, (_, i) => pt(i * 30, i <= 60 ? i : 120 - i)).join("")}</Track></Lap></Activity></Activities></TrainingCenterDatabase>`);
  A.equal(x.length, 1); A.deepEqual([x[0].k, x[0].km, x[0].kc, x[0].mv], ["rad", 14400, 500, 3600]); near(x[0].up, 60, .15); near(x[0].dn, 60, .15);
  const P1 = v => JSON.stringify({ "Data Source": "x", "Data Points": [{ dataTypeName: "y", startTimeNanos: 1740823200000000000, endTimeNanos: 1740823200000000000, fitValue: [{ value: { fpVal: v } }] }] }), C = FI.collect(); C.add("c", "Daily activity metrics.csv", "Date,Average weight (kg),Step count\n2025-03-01,70,6123\n2025-03-02,,4000"); C.add("s", "a.json", S1()); C.add("s", "b.json", S1({ fitnessActivity: "sleep" })); C.add("s", "c.json", S1({ fitnessActivity: "walking", startTime: "2025-03-01T12:00:00Z", endTime: "2025-03-01T12:07:00Z", duration: "420s" })); C.add("t", "a.tcx", `<Activity Sport="Biking"><Id>2025-03-01T10:01:00Z</Id><Lap><TotalTimeSeconds>3000</TotalTimeSeconds><DistanceMeters>1</DistanceMeters></Lap></Activity>`); C.add("p", "derived_com.google.weight.json", P1(71.04)); C.add("p", "derived_com.google.height.json", P1(1.75));
  const r = C.done(); A.deepEqual([r.st, r.w, r.h, r.s.length, r.short, r.skip.sleep], [{ "2025-03-01": 6123, "2025-03-02": 4000 }, { "2025-03-01": 71 }, 175, 1, 1, 1]); A.equal(r.s[0].km, 15013);
  A.deepEqual(["Takeout/Fit/All Data/raw_com.google.step.json", "Takeout/Google Fit/Alle Daten/derived_com.google.weight_x.json", "Takeout/Fit/Alle Sitzungen/2025_WALKING.json", "Takeout/Fit/Daily activity metrics/2025-03-01.csv", "Takeout/Fit/x.csv", "Takeout/archive_browser.html", "a.TCX"].map(FI.want), ["", "p", "s", "q", "c", "", "t"]);
});
test("Google Fit: eine Datei mit vielen Abschnitten ist eine Aktivität", () => {
  const seg = (sp, a, sec, m) => `<Activity Sport="${sp}"><Id>${a}</Id><Lap StartTime="${a}"><Track></Track><DistanceMeters>${m}</DistanceMeters><TotalTimeSeconds>${sec}</TotalTimeSeconds><Calories>10</Calories></Lap></Activity>`, X = seg("Walking", "2025-03-01T09:50:00.000Z", 700, 50) + seg("Biking", "2025-03-01T10:02:00.000Z", 1200, 6000) + seg("Biking", "2025-03-01T10:24:00.000Z", 300, 1000), n = "Takeout/Fit/Activities/2025-03-01T11_00_00.500+01_00_PT30M2.5S_Biking.tcx", a = Date.parse("2025-03-01T10:00:00.500Z");
  A.deepEqual(FI.ride(X, n), [{ a, b: a + 1802500, k: "rad", km: 7050, kc: 30, mv: 1803 }]); A.equal(FI.ride(X, "tour.tcx").length, 3); A.equal(FI.ride(X, n.replace("Biking", "Radfahren"))[0].k, "rad"); A.deepEqual(FI.ride("", n.replace("PT30M2.5S", "PT1H")), [{ a, b: a + 36e5, k: "rad" }]); A.deepEqual(FI.ride(X, n.replace("Biking", "Sleeping")), []);
  const C = FI.collect(); C.add("t", n, X); C.add("s", "a.json", JSON.stringify({ fitnessActivity: "biking", startTime: "2025-03-01T10:00:00.500Z", endTime: "2025-03-01T10:30:03Z", duration: "1800s", aggregate: [] })); const r = C.done(); A.equal(r.s.length, 1); A.equal(r.s[0].km, 7050);
  let z = 5; const rnd = m => (z = z * 16807 % 2147483647) % m, mk = c => Array.from({ length: c }, () => { const s = rnd(9000) * 6e4; return { a: s, b: s + (5 + rnd(90)) * 6e4, k: "rad", km: rnd(9999) }; }), N = mk(150), O = mk(40), f = FI.fresh(N, O), g = SPT.fresh(N, O), sort = q => q.take.map(x => x.a + "/" + x.b + "/" + x.km).sort(); A.deepEqual(sort(f), sort(g)); A.equal(f.dup, g.dup);
});
const TGT = require("../tags.js");
const OW = require("../geraete.js");
test("Meine Geräte: Angaben zerlegen und wieder zusammensetzen", () => {
  const D1 = Date.parse("2026-05-04T08:00:00Z"), G = { steps: { "2026-05-04": 5000 }, days: { "2026-05-04": { f: { alk: 1 } } }, sp: { a: { a: D1, b: D1 + 36e5, k: "rad", tr: [1, 2] } }, stats: { n1: { n: 3, s: { on: D1, off: D1 + 3e7, asleep: 400 } }, leer: { n: 1, s: null } }, nt: { n1: { note: "x" } }, body: { h: 180, w: { "2026-05-04": 80 } }, rt: [{ at: 5, ms: 1 }], jub: [{ id: "j", t: "x" }], sf: { since: 1 }, cyc: { pd: [1] }, fimp: [{ b: "1", ids: ["a"], st: {}, w: [] }] };
  const alle = OW.PARTS.map(p => p[0]), B = OW.flat(G, alle), N = { steps: {}, stats: {} }; const X1 = Object.assign({}, ...Object.values(B)); Object.keys(X1).sort((a, c) => a.startsWith("tr/") - c.startsWith("tr/")).forEach(k => OW.put(N, k, X1[k])); A.deepEqual(OW.flat(N, alle), B); A.ok(B["schlaf-2026q2"]["st/n1"] && !JSON.stringify(B).includes("leer"));
  const std = alle.filter(p => !OW.OFF.includes(p) && p !== "wege"); A.ok(!JSON.stringify(OW.flat(G, std)).match(/tr\/|cyc/)); OW.put(G, "sp/a", JSON.stringify({ a: D1, b: D1 + 36e5, k: "lauf" })); A.deepEqual(G.sp.a.tr, [1, 2]); // Strecke bleibt, wenn sie nicht abgeglichen wird
  OW.put(G, "st/n1", null, true); A.deepEqual(G.stats.n1, { n: 3, s: null }); OW.put(G, "s/2026-05-04", null); A.deepEqual(G.steps, {});
});
test("Meine Geräte: Reihenfolge ist egal, Gelöschtes bleibt gelöscht", () => {
  let z = 11; const rnd = m => (z = z * 16807 % 2147483647) % m, dev = [{}, {}, {}].map(() => ({ G: { steps: {}, stats: {}, days: {} }, e: {} })), mrg = (a, b) => { const o = Object.assign({}, a); Object.keys(b).forEach(k => { o[k] = OW.join(k, o[k], b[k]); }); return o; };
  let t = 100; for (let r = 0; r < 300; r++) { const d = dev[rnd(3)], k = "2026-01-0" + (1 + rnd(5)); if (rnd(4) === 0) delete d.G.steps[k]; else d.G.steps[k] = rnd(999); OW.note(d.e, OW.flat(d.G, ["tage"])["tage-2026q1"] || {}, t += rnd(2), false, true); if (rnd(3) === 0) { const o = dev[rnd(3)]; d.e = mrg(d.e, o.e); Object.keys(d.e).forEach(x => OW.put(d.G, x, d.e[x][1])); } }
  const x = mrg(mrg(dev[0].e, dev[1].e), dev[2].e), y = mrg(dev[2].e, mrg(dev[1].e, dev[0].e)); A.equal(OW.canon(x), OW.canon(y)); A.deepEqual(OW.parse(OW.canon(x)), Object.fromEntries(Object.keys(x).sort().map(k => [k, x[k]])));
  A.equal(OW.tie("s/x", "5", "10"), "10"); A.equal(OW.tie("s/x", "10", "5"), "10"); A.deepEqual(JSON.parse(OW.tie("dy/x", '{"f":{"a":1}}', '{"f":{"b":0}}')), { f: { a: 1, b: 0 } });
  const e = { "s/1": [5, "1"], "s/2": [5, "2"] }; OW.note(e, { "s/1": "9" }, 50, false, false); A.deepEqual(e, { "s/1": [5, "1"], "s/2": [5, "2"] }); // passt der gemerkte Stand nicht zum Gerät, geht nichts verloren
  A.ok(OW.note(e, { "s/1": "9" }, 50, false, true)); A.deepEqual(e, { "s/1": [50, "9"], "s/2": [50, null] });
});
test("Meine Geräte: Doppeltes entfällt, eigene Aufzeichnungen bleiben", () => {
  const H = 36e5, G = { sp: { f1: { a: 0, b: H, src: "fit" }, r1: { a: 60e3, b: H }, h1: { a: 5 * H, b: 6 * H, src: "hc" }, f2: { a: 5 * H, b: 6 * H, src: "fit" }, f3: { a: 9 * H, b: 10 * H, src: "fit" }, m1: { a: 9 * H, b: 10 * H }, m2: { a: 9 * H, b: 10 * H } }, stats: { n: { n: 5, s: { on: 0, off: 8 * H } }, sc: { n: 0, s: { on: 0, off: 7 * H, src: "sc" } } }, nt: { sc: { note: "a" } }, fimp: [{ b: "2", ids: ["y", "x"], st: { "2026-01-01": [null, 5] }, w: [] }, { b: "1", ids: ["x", "y"], st: { "2026-01-01": [3, 5] }, w: [] }] };
  A.equal(OW.tidy(G, SPT.same), true); A.deepEqual(Object.keys(G.sp).sort(), ["h1", "m1", "m2", "r1"]); A.deepEqual(Object.keys(G.stats), ["n"]); A.deepEqual(G.fimp.map(x => x.b), ["1"]); A.equal(OW.tidy(G, SPT.same), false);
  A.equal(OW.whole([{ i: 0, n: 2, h: "a" }, { i: 1, n: 2, h: "b" }]), null); A.equal(OW.whole([{ i: 1, n: 2, h: "a" }, { i: 0, n: 2, h: "a" }, { i: 2, n: 3, h: "alt" }]).L.length, 2);
});
test("Tags: Stichwörter lernen", () => {
  const T = [{ id: "s", w: "zeugnis" }, { id: "f", w: "" }, { id: "k", w: "", t: ["Chorprobe Alt", "Chorprobe Sopran"] }], X = (t, g, o) => ({ t, g, o }), go = (E, tags) => TGT.learn(E, tags || T, ["Robin Muster"]);
  A.deepEqual(TGT.words("Elternabend 5b: AG mit Robin, am"), ["elternabend", "ag", "robin"]); A.equal(TGT.place("Turnhalle Nord, Weg 1"), "@turnhalle nord"); A.equal(TGT.place("https://zoom.example/j/1"), "");
  const one = go([X("Elternabend mit Robin am Montag", ["s"])]); A.deepEqual(one.s, { on: [], sug: ["elternabend"] }); // ein Beispiel: nur Vorschlag, keine Namen und Allerweltswörter
  const two = [X("Elternabend Klasse 5b", ["s"]), X("Elternabend Klasse 6a", ["s"])]; A.deepEqual(go(two).s.on, ["elternabend"]); A.ok(TGT.seen(go(two).s.on, "Elternabende im März")); A.ok(!TGT.seen(go(two).s.on, "Abend mit Eltern"));
  A.deepEqual(go(two.concat(X("Elternabend Verein", []))).s.on.includes("elternabend"), false); A.ok(go(two.concat(X("Elternabend Verein", []))).s.sug.includes("elternabend")); // eine Korrektur stuft zurück
  A.ok(!go(two.concat(X("Elternabend A", ["f"]), X("Elternabend B", ["f"]))).s.sug.includes("elternabend")); A.deepEqual(go(two, [{ id: "s", w: "", x: ["elternabend"] }]).s.on, ["klasse"]);
  A.deepEqual(go(two, [{ id: "s", w: "eltern" }]).s, { on: [], sug: [] }); A.deepEqual(go([]).k.on, ["chorprobe"]); A.deepEqual(go([X("Weg", ["geloescht"])]).s, { on: [], sug: [] });
  const o = go([X("Training", ["f"], "Turnhalle, Weg 1"), X("Spiel", ["f"], "Turnhalle")]).f.on; A.deepEqual(o, ["@turnhalle"]); A.ok(TGT.seen(o, "Fest", "turnhalle, Weg 1") && !TGT.seen(o, "Turnhalle", "")); A.ok(!TGT.seen(["ag"], "Agentur"));
  A.deepEqual(TGT.merge([{ ex: [{ k: "1", g: ["s"], at: 1 }] }, { ex: [{ k: "1", g: null, at: 2 }] }]), { 1: { k: "1", g: null, at: 2 } });
  const big = Array.from({ length: 800 }, (_, i) => X("Wort" + String.fromCharCode(97 + i % 26, 97 + (i / 26 | 0) % 26) + " Treffen Beispiel" + String.fromCharCode(97 + i % 7), [T[i % 3].id])), t0 = Date.now(); go(big); A.ok(Date.now() - t0 < 1500);
});
test("Tags: Farbtöne sind lesbar und je Person klar verschieden", () => {
  for (const h of [...Array(36)].map((_, i) => i * 10).concat(-1)) {
    const d = TGT.tone(h, "d"), l = TGT.tone(h, "l"), g = TGT.tone(h, "g"), k = TGT.tone(h, "k");
    [[d.k, d.c], [l.k, l.c], [g.k, g.c], [g.k, g.c2], [k.k, k.c]].forEach((x, i) => A.ok(TGT.contrast(...x) >= 4.5, h + " " + i + " " + TGT.contrast(...x)));
    A.ok(TGT.contrast(d.c, l.c) > 5, "hell und dunkel " + h); A.ok(TGT.contrast(d.c, g.c) > 2.2 && TGT.contrast(l.c, g.c) > 1.7, "Mitte " + h); A.ok(TGT.contrast(l.r, "#ffffff") > 2.5 && TGT.contrast(d.r, "#0c1615") > 3, "Rand " + h);
  }
});
test("Tags: Zuordnung nach Wort, Titel und Kalender", () => {
  const r = TGT.rule({ w: "Konferenz, arzt", t: ["Zahnarzt  Mika"], c: ["k1"] }), h = (t, c) => TGT.hits(r, t, c);
  A.deepEqual([h("Gesamtkonferenz"), h("Konferenz 8a"), h("Arzttermin"), h("Zahnarzt"), h("zahnarzt mika"), h("Kino", "k1"), h("Kino", "k2")], [false, true, true, false, true, true, false]);
  A.equal(TGT.hits(TGT.rule({ w: "", t: [], c: [] }), "x", "y"), false); A.equal(TGT.hits(TGT.rule({ w: "c++ (kurs" }), "C++ (Kurs)"), true);
  A.deepEqual(TGT.groups([{ t: "Yoga", d: "2026-01-01" }, { t: "yoga ", d: "2026-02-01" }, { t: "Kino", d: "2026-03-01" }]).map(g => [g.k, g.n, g.last]), [["yoga", 2, "2026-02-01"], ["kino", 1, "2026-03-01"]]);
});
test("To-dos in Google Kalender: anlegen, ändern, abhaken, löschen, ohne Doppelte", () => {
  const G = gas(); G.ctx.einrichten && 0; const P = "ich@example.org", W = "arbeit@example.org"; G.call; G.props.token = "t"; const td = { id: "0123456789abcdef0123456789abcdef", title: "Paket", due: "2027-01-10", who: null, done: false };
  const run = (cal, gone) => { const r = TGT.mirror(td, cal, "", true, gone); if (!r) return 0; td.gc = r.gc; r.ops.forEach(o => G.ctx[{ evPut: "evPut_", evRem: "evRem_", evDel: "evDel_" }[o.op]](JSON.parse(JSON.stringify(o)))); return r.ops.length; }, L1 = c => Object.values(G.cal[c]).filter(e => /^famtd/.test(e.id)).map(e => [e.summary, e.start.date, e.end.date]);
  A.equal(run(P), 2); A.deepEqual(L1(P), [["☐ Paket", "2027-01-10", "2027-01-11"]]); const e = Object.values(G.cal[P]).find(x => /^famtd/.test(x.id)); A.equal(e.transparency, "transparent"); A.equal(JSON.stringify(e.reminders), '{"useDefault":false,"overrides":[]}');
  A.equal(run(P), 0); td.due = "2027-01-12"; run(P); td.done = true; run(P); A.deepEqual(L1(P), [["✓ Paket", "2027-01-12", "2027-01-13"]]); td.done = false; run(W); A.deepEqual([L1(P).length, L1(W)], [0, [["☐ Paket", "2027-01-12", "2027-01-13"]]]);
  const old = TGT.gid(td.id, td.gc.n); td.due = null; run(W); A.equal(L1(W).length, 0); td.due = "2027-02-01"; run(W); A.equal(L1(W).length, 1); A.notEqual(TGT.gid(td.id, td.gc.n), old); // Google nimmt gelöschte Kennungen nicht wieder an
  A.equal(TGT.mirror({ id: "a1", title: "x", due: "2027-01-01", done: true }, P, "", true), null); A.match(TGT.gid("Zufall_ä-1", 3), /^famtd3v[a-v0-9]{8,64}$/);
  A.ok(TGT.own({ id: "famtd0v123", t: "x" })); A.ok(TGT.own({ t: "☐ Paket" })); A.ok(!TGT.own({ id: "abc", t: "☐ Paket" }));
});

const SPR = require("../sprache.js");
test("Sprachknopf: Zahlwörter und Uhrzeiten", () => {
  A.deepEqual(["dreißig", "einundzwanzig", "dreihundertfünfundzwanzig", "tausendzweihundert", "zwei", "Schule", "Hund", "Wunder"].map(SPR.word), [30, 21, 325, 1200, 2, null, null, null]);
  const o = { today: "2026-12-25" }, t = s => { const w = SPR.when(s, o); return [w.d || "", w.t1 || "", w.t2 || "", w.rest]; };
  A.deepEqual(t("Arzt am Dienstag um halb vier"), ["2026-12-29", "15:30", "", "Arzt"]); A.deepEqual(t("Elternabend am dritten Februar von 19 bis 21 Uhr"), ["2027-02-03", "19:00", "21:00", "Elternabend"]); A.deepEqual(t("Kurs am ersten März 8.30 Uhr"), ["2027-03-01", "08:30", "", "Kurs"]);
  A.deepEqual(t("Bus viertel vor acht morgen früh"), ["2026-12-26", "07:45", "", "Bus"]); A.deepEqual(t("Chor morgen Abend um acht"), ["2026-12-26", "20:00", "", "Chor"]); A.deepEqual(t("Flug 31.12. 6:15 Uhr"), ["2026-12-31", "06:15", "", "Flug"]); A.deepEqual(t("Drei Fragezeichen Kino in zwei Wochen"), ["2027-01-08", "", "", "Drei Fragezeichen Kino"]);
  A.equal(SPR.when("x 31.2.", o).bad, true); A.equal(SPR.when("Montag", { today: "2026-12-25", past: true }).d, "2026-12-21"); A.equal(SPR.when("Freitag", { today: "2026-12-25", past: true }).d, "2026-12-25");
});
test("Sprachknopf: vom Satz zum Entwurf", () => {
  const o = { today: "2026-12-25", now: "10:00", me: "p1", persons: [{ id: "p1", name: "Robin" }, { id: "p2", name: "Aylin", also: ["Eileen"] }], money: [{ t: "Tusche", tx: "Sonstiges", cat: "Freizeit", d: "2026-01-01", c: 1 }], plants: [{ id: "m", n: "Monstera" }], places: [{ id: "s", n: "Schule Nord", kind: "erste" }] }, r = (s, a) => SPR.read(s, Object.assign({ area: a }, o));
  A.deepEqual(r("Steuer"), { k: "steuer", text: "", empty: true });
  for (const s of ["Steuer Ausgabe Aylin 30€ Schule Zeichenmaterial", "Steuer, Ausgabe Ailin dreißig Euro Schule Zeichenmaterial.", "Steuer Ausgabe Eileen 30 Euro Schule Zeichenmaterial"]) { const x = r(s); A.deepEqual([x.k, x.who, x.c, x.t, x.tx, x.d, x.in, x.warn.length], ["steuer", "p2", 3000, "Schule Zeichenmaterial", "Arbeitsmittel", "2026-12-25", false, 1]); }
  A.deepEqual((x => [x.k, x.who, x.c])(r("Ausgabe Aylin 30 Euro Papier", "steuer")), ["steuer", "p2", 3000]); A.deepEqual((x => [x.tx, x.cat, x.warn.length])(r("Steuer Tusche 5 Euro")), ["Sonstiges", "Freizeit", 0]); A.equal(r("Steuer gemeinsam Handwerker 80 Euro").who, null); A.equal(r("Steuer Papier 80 Euro").who, undefined);
  A.deepEqual((x => [x.c, x.d, x.txp, x.bl, x.tx])(r("Steuer Fortbildung 120 Euro 50 vorgestern 50 Prozent mit Beleg")), [12050, "2026-12-23", 50, "ja", "Fortbildung"]); A.match(r("Steuer Papier").warn[0], /Betrag/); A.equal(r("Einnahme 1.200 € Gehalt").in, true); A.equal(r("Rewe 45,30 €").k, "ausgabe");
  A.deepEqual((x => [x.k, x.who, x.t])(r("Termin Aylin Friseur morgen 15 Uhr 30")), ["termin", "p2", "Friseur"]); A.equal(r("Termin Geburtstag von Aylin am 3. Januar").t, "Geburtstag von Aylin"); A.equal(r("Todo Steuer machen").t, "Steuer machen"); A.deepEqual((x => [x.t, x.rep.wd[0], x.t1])(r("Erinnere mich an Müll jeden Montag um 19 Uhr")), ["Müll", 0, "19:00"]);
  A.deepEqual(r("Einkauf zwei Liter Milch Brot und eine Packung Butter").items, ["2 l Milch", "Brot", "1 Packung Butter"]); A.deepEqual(r("rote Linsen auf die Einkaufsliste").items, ["rote Linsen"]); A.deepEqual((x => [x.place.id, x.t1, x.t2, x.t])(r("Arbeitszeit heute von 8 bis 4 Schule Nord Korrekturen")), ["s", "08:00", "16:00", "Korrekturen"]);
  A.deepEqual(r("die Monstera gegossen").ids, ["m"]); A.equal(r("Schönes Wetter").k, ""); A.equal(SPR.near("robin", "aylin"), false);
});

const BONT = require("../bons.js"), BEL = require("../beleg.js");
test("Digitale Bons: Bildschirmfotos zusammensetzen und trennen", () => {
  const W = ["Milch", "Butter", "Gouda", "Tomaten", "Haferflocken", "Joghurt", "Spaghetti", "Zwiebeln", "Vollkornbrot", "Schokolade", "Kaffee", "Paprika"], it = W.map((n, i) => `${n} 1,${10 + i} A`), sum = W.reduce((a, _, i) => a + 110 + i, 0), eu = (sum / 100).toFixed(2).replace(".", ",");
  const top = ["18:42 87%", "Kassenbon", "LIDL", "Musterstrasse 12", "12345 Musterstadt", "EUR"], end = [`zu zahlen ${eu}`, `Karte ${eu}`, "MWST% MWST + Netto = Brutto", "1234 567890/12 03.12.26 18:42"], bar = ["18:42 87%", "Kassenbon"];
  const a = top.concat(it.slice(0, 7), ["Start Angebote Coupons"]).join("\n"), b = bar.concat(it.slice(4).map(l => l.replace("Joghurt", "Joghurf")), end).join("\n"), other = top.concat(it.slice(0, 2), ["zu zahlen 2,21", "1234 567890/13 05.12.26 09:10"]).join("\n");
  const G = BONT.group([a, b, other, top.concat(it.slice(0, 3), ["zu zahlen 3,33", "06.12.26"]).join("\n")], "2026-12-25"); A.deepEqual(G.map(g => g.length), [2, 1, 1]);
  A.deepEqual(BONT.group(["LIDL\nMilch 1,10 A\nBrot 2,00 A\nzu zahlen 3,10\n03.12.26 18:42", "-  {\n1 Brot   2,00 A\nzu zahlen 3,10\n03.12.26 18:42"], "2026-12-25").map(g => g.length), [2]); // das Ende noch einmal fotografiert
  const r = BEL.parse(BONT.whole(G[0]), "2026-12-25"); A.deepEqual([r.store, r.date, r.total, r.items.length, r.items.reduce((x, y) => x + y.c, 0)], ["Lidl", "2026-12-03", sum, 12, sum]);
  A.deepEqual(BONT.group([top.concat(it.slice(0, 5)).join("\n"), it.slice(5).concat(end).join("\n")], "2026-12-25").map(g => g.length), [2]); // ohne Überlappung
});
test("Digitale Bons: vorhandenen Ausgaben zuordnen, nichts doppelt", () => {
  const m = [{ id: "a", d: "2026-12-03", c: 500, t: "Lidl" }, { id: "b", d: "2026-12-03", c: 900, t: "Lidl", pos: [{ n: "Käse", c: 900 }] }], r = (c, n) => ({ store: "Lidl", date: "2026-12-03", total: c, items: [{ n, c }] });
  const X = BONT.assign([r(500, "Brot"), r(500, "Brot"), r(900, "Käse"), r(123, "Milch")], m); A.deepEqual(X.map(x => [x.id, x.full]), [["a", false], ["", false], ["b", true], ["", false]]);
  A.equal(BEL.join([{ n: "Käse", c: 900 }], [{ n: "Käse", c: 900 }, { n: "Brot", c: 200 }]).length, 2);
  A.equal(BONT.plain("<style>x</style><table><tr><td>Milch</td><td>1,19&nbsp;&euro;</td></tr></table>").trim(), "Milch  1,19 €"); A.equal(BONT.lines([{ s: "1,19", x: 200, y: 50, w: 20 }, { s: "Milch", x: 10, y: 51, w: 30 }, { s: "LIDL", x: 90, y: 80, w: 30 }]), "LIDL\nMilch   1,19");
});

test("Version: überall dieselbe Nummer, Vergleich und Erkennen", () => {
  const { VERSION, VER } = require("../version.js"), fs = require("fs"), f = p => fs.readFileSync(require("path").join(__dirname, "..", p), "utf8");
  A.ok(f("sw.js").includes(`"familie-${VERSION.n}"`), "sw.js"); A.ok(f("android/src/de/didi/familie/Scans.java").includes("FamilienApp/" + VERSION.n + " "), "Scans.java"); A.deepEqual(VER.parse(f("version.js")), VERSION);
  A.deepEqual([["1.10", "1.9"], ["1.27", "1.27"], ["1.27", "1.28"], ["2.0", "1.99"], ["1.27.1", "1.27"]].map(x => VER.newer(...x)), [true, false, false, true, true]); A.equal(VER.parse("<html>"), null);
  const own = [...f("index.html").matchAll(/src="([^"]+\.js)\?v=([\d.]+)"/g)].map(m => { A.equal(m[2], VERSION.n); return m[1]; }); A.ok(own.length > 30); A.ok(f("index.html").includes(`style.css?v=${VERSION.n}"`)); own.forEach(x => { A.ok(f("sw.js").includes(`"${x}"`), "sw.js: " + x); if (!x.startsWith("../")) A.ok(f("android/build.sh").includes(x), "build.sh: " + x); });
});

const FPL = require("../fahrplan.js");
test("Fahrplan: Feiertage, Ferien und Regeln", () => {
  A.deepEqual([2024, 2026, 2027, 2038].map(FPL.easter), ["2024-03-31", "2026-04-05", "2027-03-28", "2038-04-25"]); A.deepEqual(["2027-05-27", "2027-05-06", "2027-05-17", "2027-03-26", "2027-11-01", "2027-06-01"].map(d => FPL.feast(d, true)), ["Fronleichnam", "Christi Himmelfahrt", "Pfingstmontag", "Karfreitag", "Allerheiligen", ""]); A.equal(FPL.feast("2027-05-27"), "");
  A.deepEqual(["2026-12-31", "2027-01-03", "2027-01-04", "2024-12-30", "2020-12-31"].map(FPL.kw), [53, 53, 1, 1, 53]);
  const wp = { orte: [{ id: "a", n: "Schule Nord", kind: "erste", km: 14 }, { id: "b", n: "Schule Süd", kind: "aus", auto: true }], legs: { "a|b": 6, "b|h": 11 }, rules: [{ id: "r", wd: [0, 2], from: "2027-01-01", to: "2027-06-30", st: [{ p: "a", a: "08:00", b: "11:00" }, { p: "b", a: "12:00", b: "15:00" }] }, { id: "q", wd: [4], every: 1, from: "2027-01-01", st: [{ p: "b", a: "08:00", b: "10:00" }] }], free: [["2027-01-18", "2027-01-20", "Krank"]], skip: ["2027-01-25"] };
  const n = d => FPL.plan(wp, d).map(s => s.p.id).join(""); A.deepEqual(["2027-01-06", "2027-01-11", "2027-01-12", "2027-01-18", "2027-03-29", "2027-07-05", "2027-01-15", "2027-01-22"].map(n), ["", "ab", "", "", "", "", "b", ""]); A.equal(FPL.off(wp, "2027-01-18"), "Krank"); A.equal(FPL.plan(Object.assign({}, wp, { hol: "" }), "2027-01-06").length, 2); A.equal(FPL.off(Object.assign({}, wp, { hol: "F" }), "2027-01-05"), "");
  const o = { today: "2027-01-27", now: "14:00", work: [{ d: "2027-01-11", kind: "erste", ort: "schule nord" }, { d: "2027-01-13", kind: "aus", ort: "Museum" }, { d: "2027-01-15", kind: "home", ort: "Zu Hause" }] };
  A.deepEqual(FPL.pending(wp, o).map(x => [x.d, x.st.map(s => s.have)]), [["2027-01-11", [true, false]], ["2027-01-15", [false]]]); A.equal(FPL.pending(wp, Object.assign({}, o, { now: "15:01" })).pop().d, "2027-01-27");
});
test("Fahrplan: Wege nach Reihenfolge und halbe Entfernungspauschale", () => {
  const a = { id: "a", n: "Nord", kind: "erste", km: 14 }, b = { id: "b", n: "Süd", kind: "aus", auto: true }, c = { id: "c", n: "West", kind: "aus", km: 30 }, h = { id: "z", n: "Zu Hause", kind: "home" }, wp = { orte: [a, b, c, h], legs: { "a|b": 6, "b|h": 11 } }, t = (...S) => FPL.tour(wp, S).map(r => [r.km, r.way, r.miss]);
  A.deepEqual(t(a, b), [[14, 1, false], [17, 0, false]]); A.deepEqual(t(b, a), [[17, 0, false], [14, 1, false]]); A.deepEqual(t(a, b, a), [[14, 2, false], [12, 0, false], [14, 2, false]]); A.deepEqual(t(b, a, b), [[17, 0, false], [14, 0, false], [17, 0, false]]); A.deepEqual(t(b), [[22, 0, false]]); A.deepEqual(t(a, h, b), [[14, 2, false], [null, 0, false], [22, 0, false]]);
  A.deepEqual(t(c), [[30, 0, false]]); A.deepEqual(t(a, c).map(x => x[2]), [false, true]);
  const S = FPL.tour(wp, [a, b]).map((r, i) => Object.assign({ a: ["08:00", "12:00"][i], b: ["11:00", "17:00"][i] }, r)), W = S.map(s => FPL.entry(s, "2027-01-11", "p", S)); A.deepEqual(W.map(w => [w.kind, w.km, w.way, w.auto, w.h8]), [["erste", 14, 1, false, undefined], ["aus", 17, undefined, true, false]]);
  const y = L.workYear(W, 2027); A.deepEqual([y.ersteC, y.kmC, y.one, y.noKm], [266, 510, 1, 0]); A.equal(FPL.entry(Object.assign({ a: "08:00", b: "17:00" }, FPL.tour(wp, [b])[0]), "2027-01-11", "p").h8, true);
  A.equal(L.workYear([{ d: "2027-01-11", kind: "erste", ort: "X", a: "08:00", b: "09:00", km: 10, way: 0 }], 2027).ersteC, 0); A.equal(L.workYear([{ d: "2027-01-11", kind: "erste", ort: "X", a: "08:00", b: "09:00", km: 10, way: 1 }, { d: "2027-01-11", kind: "erste", ort: "Y", a: "10:00", b: "11:00", km: 20, way: 1 }], 2027).ersteC, 570);
  const m = [{ id: 1, d: "2027-01-11", kind: "erste", ort: "Nord", a: "08:00", b: "11:00", km: 14 }, { id: 2, d: "2027-01-11", kind: "aus", ort: "Süd", a: "12:00", b: "15:00", km: 22 }]; A.deepEqual(FPL.ways(wp, m, "2027-01-01")[0].set.map(s => [s.w.id, s.way, s.km]), [[1, 1, 14], [2, undefined, 17]]); A.equal(FPL.ways(wp, m.map(w => Object.assign({ tk: 1 }, w)), "2027-01-01").length, 0);
});
test("Fahrplan: Standort und Ausflüge", () => {
  const p = { id: "a", kind: "erste" }, at = h => new Date("2027-01-11T" + h).getTime(), M = (...x) => x.map(z => Object.assign({ at: at(z[0]), acc: 20 }, z[1])), th = (m, v) => FPL.there(p, "2027-01-11", "08:00", "11:00", m, v);
  A.equal(th([]), null); A.equal(th(M(["08:20", { x: 1 }], ["08:40", { x: 1 }])), null); A.equal(th(M(["08:20", { lat: 1, lon: 1 }])), null); A.equal(th(M(["08:20", { lat: 1, lon: 1 }], ["08:40", { p: "b" }])), false); A.equal(th(M(["08:20", { lat: 1, lon: 1 }], ["08:40", { lat: 1, lon: 1 }], ["09:00", { p: "a" }])), true); A.equal(th(M(["08:20", { p: "b" }], ["08:40", { p: "b" }]), [{ p: "a", from: at("09:00"), to: at("10:00") }]), true); A.equal(th(M(["08:20", { acc: 900, lat: 1, lon: 1 }], ["08:40", { acc: 900, lat: 1, lon: 1 }])), null);
  A.equal(FPL.stays(M(["08:20", { lat: 51, lon: 7 }], ["08:40", { lat: 51.0005, lon: 7 }], ["09:00", { lat: 51.0004, lon: 7 }], ["09:20", { p: "a" }], ["09:40", { lat: 51.2, lon: 7 }])).length, 1); A.equal(FPL.stays(M(["08:20", { lat: 51, lon: 7 }], ["08:40", { lat: 51.1, lon: 7 }])).length, 0);
  const O = [{ n: "Schule Nord", kind: "erste" }]; A.deepEqual([{ t: "Ausflug Klasse 6" }, { t: "Konferenz" }, { t: "Konferenz", loc: "Rathaus" }, { t: "Wandertag", loc: "Schule Nord, Weg 1" }, { t: "Elternabend", loc: "https://x.example" }, { t: "Museumsbesuch" }].map(e => FPL.trip(e, O)), [true, false, true, false, false, true]);
});

test("Meine Geräte: Schritte ergänzen sich, gleichzeitige zählen einmal", () => {
  const T = [[480, 495, 1200], [495, 510, 900]], H = [[840, 855, 1500], [855, 870, 1000]];
  A.equal(OW.walk([]), 0); A.equal(OW.walk([T]), 2100); A.equal(OW.walk([T, H]), 4600); A.equal(OW.walk([T, T.map(x => x.slice())]), 2100); A.equal(OW.walk([T, T, T]), 2100);
  A.equal(OW.walk([T, [[480, 495, 1150], [495, 510, 930]]]), 2130); A.equal(OW.walk([T, H.concat(T)]), 4600); A.equal(OW.walk([H.concat(T), T]), 4600);
  // direkt nacheinander gewechselt
  A.equal(OW.walk([[[480, 495, 1000]], [[495, 510, 1000]]]), 2000);
  // dieselben Schritte, aber zu anderen Zeiten abgelesen
  A.ok(OW.walk([[[480, 500, 2000]], [[485, 505, 2000]]]) <= 2500);
  // nur Tageszahl bekannt, zum Beispiel vom iPhone: es zählt die höhere
  A.equal(OW.walk([[[0, 1440, 5000]], T]), 5000); A.equal(OW.walk([T, H, [[0, 1440, 5000]]]), 5000);
  const G = { dev: "a", steps: { "2026-12-24": 9000 }, sd: { b: { "2026-12-25": { n: "Tablet", s: T }, "2026-12-24": { n: "Tablet", s: T }, "2026-10-01": { n: "Tablet", s: T } } } };
  OW.count(G, { days: { "2026-12-25": 2500, "2026-12-24": 100, "2026-09-01": 50 }, seg: { "2026-12-25": H } }, "Handy", "2026-12-25", 900);
  A.deepEqual(G.steps, { "2026-12-24": 9000, "2026-12-25": 4600, "2026-09-01": 50 }); A.equal(G.sd.b["2026-10-01"], undefined); A.equal(OW.steps(G), false);
  OW.count(G, { days: { "2026-12-25": 1000 } }, "Handy", "2026-12-25", 900); A.equal(G.steps["2026-12-25"], 4600); A.equal(G.sd.a["2026-12-25"].s.length, 2);
});
test("Meine Geräte: Abschnitte und Orte wandern in eigenen Bereichen", () => {
  A.deepEqual(OW.full(["schlaf", "tage"]), ["schlaf", "tage", "gang"]); A.deepEqual(OW.full(["schlaf", "gang"]), ["schlaf"]);
  const G = { sd: { a: { "2026-12-25": { n: "Handy", s: [[1, 2, 3]] } } }, geo: { x1: { lat: 1, lon: 2 } }, wa: { a: { "2026-12-25": [{ at: 1, p: "x1" }] } } };
  A.deepEqual(OW.flat(G, ["tage"]), {}); const F = OW.flat(G, ["gang", "orte"]); A.deepEqual(Object.keys(F).sort(), ["gang-2026q4", "orte-x"]);
  const N = {}; Object.values(F).forEach(o => Object.keys(o).forEach(k => OW.put(N, k, o[k]))); A.deepEqual(N, G);
  Object.values(F).forEach(o => Object.keys(o).forEach(k => OW.put(N, k, null))); A.deepEqual(N, { sd: {}, geo: {}, wa: {} });
});
test("Kategorien: alte Namen, Vorschläge und Wocheneinkauf im Budget", () => {
  A.equal(L.catNow({ cat: "Freizeit", t: "Kino" }), "Unternehmungen"); A.ok(L.CATS.includes(L.catNow({ cat: "Freizeit", t: "irgendwas" }))); L.CATS.forEach(c => A.equal(L.catNow({ cat: c, t: "x" }), c));
  A.equal(L.catHit("dm Drogerie"), "Drogerie & Kosmetik"); A.equal(L.catHit("Qwertz"), ""); A.equal(L.catHit("Qwertz Mitte", [{ t: "Qwertz Mitte", d: "2026-01-01", cat: "Geschenke", cs: 1 }]), "Geschenke");
  A.deepEqual(L.budCats({ cat: "Lebensmittel" }, [{ cat: "Lebensmittel" }]).sort(), ["Lebensmittel", "Wocheneinkauf"]); A.deepEqual(L.budCats({ cat: "Lebensmittel" }, [{ cat: "Lebensmittel", c: 1 }, { cat: "Wocheneinkauf", c: 1 }]), ["Lebensmittel"]);
});
test("Rabatte: gesammelt je Bon, Posten behalten ihren Preis", () => {
  const B = require("../beleg.js"), r = B.parse("LIDL\nVollmilch 1,19 A\nLidl Plus Rabatt -0,20\nWaschmittel 5,95 B\nLidl Plus Rabatt -0,68\nzu zahlen 6,26\n12.12.2026", "2026-12-24");
  A.equal(r.store, "Lidl"); A.equal(r.total, 626); A.equal(r.rab, 88); A.deepEqual(r.items.map(x => x.c), [119, 595]);
  const o = B.old({ c: 626, pos: [{ n: "Milch", c: 119 }, { n: "Waschmittel", c: 595 }, { n: "Lidl Plus Rabatt", c: -88 }] }); A.equal(o.rab, 88); A.equal(o.pos.length, 2);
});
test("Bon filmen: Abschnitte wachsen zusammen, Lesefehler fallen heraus", () => {
  const V = require("../kassen.js"), I = l => ({ items: l.map(x => ({ n: x[0], c: x[1] })) }), st = V.start();
  V.feed(st, Object.assign(I([["Milch", 119], ["Brot", 249], ["Käse", 299]]), { store: "Lidl", date: "2026-12-12" })); V.feed(st, I([["Milch", 119], ["Brot", 249], ["Käse", 299]])); V.feed(st, I([["Brot", 249], ["Kase", 299], ["Eier", 329], ["Milch", 119]])); V.feed(st, Object.assign(I([["Eier", 329], ["Milch", 119], ["Lidl Plus Rabatt", -68]]), { total: 1047 }));
  A.deepEqual(V.live(st).map(x => x.c), [119, 249, 299, 329, 119, -68]); A.equal(V.sum(st), V.total(st)); const r = V.result(st); A.equal(r.rab, 68); A.equal(r.items.length, 5); A.equal(r.store, "Lidl"); A.equal(r.total, 1047);
});
test("Ausgaben: Summen je Kategorie und Person, Zeiträume, Sortiergruppen", () => {
  const T = require("../ausgaben.js"), m = (id, d, t, c, cat, o) => Object.assign({ id, d, t, c, cat }, o), money = [m("a", "2026-12-01", "Lidl", 2000, "Wocheneinkauf", { who: "1", rab: 100 }), m("b", "2026-12-05", "Lidl", 1000, "Lebensmittel", {}), m("c", "2026-12-06", "Zoo", 3000, "Unternehmungen", { who: "2" }), m("d", "2026-11-06", "Zoo", 500, "Unternehmungen", {}), m("e", "2026-12-07", "Gehalt", 9999, "Einnahme", { in: true })], ctx = { money, bills: [{ id: "f", t: "Miete", c: 50000, cat: "Wohnen", every: 1, due: "2026-01-02" }], today: "2026-12-26" };
  const all = T.sums(T.list(ctx, ["2026-12"], true), x => x.who || ""), few = T.sums(T.list(ctx, ["2026-12"], false), x => x.who || ""); A.equal(all.out, 6000); A.equal(few.out, 6000); A.equal(few.rab, 100); A.deepEqual(few.cat.map(c => c.k), ["Unternehmungen", "Wocheneinkauf", "Lebensmittel"]); A.deepEqual(few.who, { 1: 2000, "": 1000, 2: 3000 }); A.equal(few.shop.find(s => s.n === "Lidl").z, 2);
  A.equal(few.cat.reduce((n, c) => n + c.c, 0), few.out);
  A.equal(T.months("j", "2026-12", "2026-05").length, 5); A.equal(T.months("z", "2026-12", "2026-12")[0], "2026-01"); A.deepEqual(T.before("m", ["2026-01"]), ["2025-12"]); A.deepEqual(T.before("j", ["2026-01"]), ["2025-01"]);
  const G = T.groups([m("a", "2026-12-01", "Qwertz", 500, "Lebensmittel", { pos: [{ n: "Zahnpasta", c: 200 }, { n: "Shampoo", c: 300 }] }), m("b", "2026-12-02", "Qwertz", 700, "Lebensmittel", {}), m("c", "2026-12-02", "Zoo", 700, "Unternehmungen", { cs: 1 })]); A.equal(G.length, 1); A.equal(G[0].X.length, 2); A.equal(G[0].cat, "Drogerie & Kosmetik");
  A.deepEqual(T.odd([{ id: "1", n: "Zahnpasta", q: 1 }, { id: "2", n: "Milch", q: 1 }, { id: "3", n: "Zahnpasta", q: 1, fo: 1 }]).map(y => [y.s.id, y.sure]), [["1", true]]);
});
test("Kassenbons verschiedener Händler: Aufbau, Minuszeilen, Summe als Prüfung", () => {
  const B = require("../beleg.js"), now = "2026-12-26", P = t => B.parse(t.join("\n"), now), c = r => r.items.map(x => x.c), n = r => r.items.map(x => x.n);
  let r = P(["WOOLWORTH", "Artikel   2000013700551", "Schnapsglas", "2,000 x   2,000    4,00 1", "Artikel   3086121601613", "Kugelschreiber    1,50 %", "Summe    5,50", "Euro EUR   10,00", "Rückgeld Euro   4,50"]); A.deepEqual(c(r), [400, 150]); A.deepEqual(n(r), ["Schnapsglas", "Kugelschreiber"]); A.equal(r.total, 550);
  r = P(["WOOLWORTH", "Artikel 2000013716118   5,00 1", "Kerzen", "Summe   5,00"]); A.deepEqual(r.items.map(x => [x.n, x.c]), [["Kerzen", 500]]);
  r = P(["HORNBACH Baumarkt AG", "ART/EAN 4000150830805", "6 Stück x 2,29", "BLUMENKASTEN L.80CM   13,74 1", "ART/EAN 4000150840804", "6 Stück x   3,29   19,74 1", "UNTERSETZER L.80", "|   33,48", "SUMME [12]   EUR", "Betrag EUR 33,48", "15.12.2026 14:19"]); A.deepEqual(c(r), [1374, 1974]); A.equal(r.items[1].n, "Untersetzer L.80"); A.equal(r.total, 3348);
  r = P(["H&M", "Other Sales   19%", "1314516   L   Schwarz   8,99", "Urspr. Preis   69,99", "Rabatt   -61,00", "Total   8,99 €", "Rabatt Gesamt:   61,00", "Datum: 21.12.2026"]); A.equal(r.store, "H&M"); A.deepEqual(c(r), [6999]); A.equal(r.rab, 6100); A.equal(r.total, 899);
  r = P(["dm-drogerie markt", "17.12.2026 13:16 1234/1", "2x 1,25 Prof. Bio Düngestäb.   2,50 1", "3130566 2", "Zahnbürste hart   0,75 1", "SUMME EUR   3,25", "BAR EUR   -15,00", "Rückgeld EUR   11,75"]); A.deepEqual(c(r), [250, 75]); A.equal(r.rab, 0); A.equal(r.store, "dm");
  r = P(["LIDL", "Gurken   0,69 x 2   1,36", "Tomaten   0,99 x 32,97 A", "Preisvorteil   0,20", "Feldsalat   1,494", "Zu zahlen   5,64", "Karte   5,64", "24.12.26 11:59"]); A.deepEqual(c(r), [138, 297, 149]); A.equal(r.rab, 20); A.equal(r.date, "2026-12-24");
  r = P(["REWE Markt GmbH", "JA! WASSER MED   0,45 A", "3 Stkx 0,15", "PFAND 0,25 EURO   0,75 A *", "3 Stk x 0,25", "KEFIR MILD   ,", "SUMME EUR   1,99", "Geg. Mastercard EUR   1,99"]); A.deepEqual(c(r), [45, 75, 79]); A.ok(r.items[2].chk); // Preis unlesbar, die Summe ergänzt ihn
  r = P(["Mein Drogeriemarkt", "4305615567129 MÜLLBTL. 25L   €0,65 A", "5000112552232 COLA   €1,39 A", "Summe   282,04", "Total   €2,04", "20.12.26, 15:28 / 2442", "14.12. - 27.12.2026 10% auf alles"]); A.equal(r.store, "Rossmann"); A.equal(r.total, 204); A.equal(r.date, "2026-12-20");
  r = P(["ESSO Station", "2.12.2026   13:05", "000013 Super E10   19,19 EUR A", "Zp 02 10,00 l   1,919 EUR/l", "Gesantbetrag 19,19", "Datum:   22.12.2026", "13:04 Uhr"]); A.deepEqual(c(r), [1919]); A.equal(r.date, "2026-12-22"); A.equal(r.total, 1919);
  r = P(["Zwischenrechnung", "Tisch 6", "Plov   12,50", "2 x 7,00", "Getränk   14,00", "Total   26,50"]); A.deepEqual(c(r), [1250, 1400]); A.equal(B.what(r.items, r.store, [], r.cat), "Imbiss & Restaurant");
  const cut = B.raw("LIDL\nMilch   1,19 A\nBrot     ,\nZu zahlen   9,00", now, true); A.deepEqual(cut.items.map(x => x.c), [119]); // Abschnitt aus der Kamera: nichts dazuerfinden
});
test("Antwort von Claude mit mehreren Bons", () => {
  const B = require("../beleg.js"), o = (l, s) => JSON.stringify({ laden: l, datum: "2026-12-12", summe: s, posten: [{ name: "Ding {rot}", preis: s }] }), k = s => "```json\n" + s + "\n```", now = "2026-12-26", S = t => B.answers(t, now).map(r => r.store + r.total);
  A.deepEqual(S("## 1\n" + k(o("Rewe", 5)) + "\nText\n" + k(o("dm", 7.5))), ["Rewe500", "dm750"]); A.deepEqual(S(o("Rewe", 5) + "\n\n" + o("dm", 7.5)), ["Rewe500", "dm750"]); A.deepEqual(S("[" + o("Rewe", 5) + "," + o("dm", 7.5) + "]"), ["Rewe500", "dm750"]); A.throws(() => B.answers("nichts", now));
});
test("Gesamtliste: Tags, Steuer unabhängig von der Kategorie, Herkunft, Suche", () => {
  const T = require("../liste.js"), x = { id: "a", d: "2026-05-02", t: "Laden Eins", c: 1250, cat: "Kleidung", tags: ["Balkon"], pos: [{ n: "Handschuhe", c: 1250 }] };
  const s = T.toggle(x, "Steuer", null, []); A.ok(s.tx); A.equal(s.txp, 100); A.equal(s.cat, "Kleidung"); A.deepEqual(L.tagsOf(s).slice().sort(), ["Balkon", "Kleidung", "Steuer"]); const n = T.toggle(s, "Steuer", null, []); A.equal(n.tx, ""); A.equal(x.tx, undefined);
  A.deepEqual(T.toggle(x, "Garten", true, []).tags, ["Balkon", "Garten"]); A.deepEqual(T.toggle(x, "Balkon", null, []).tags, []); A.deepEqual(T.toggle(x, "Balkon", true, []).tags, ["Balkon"]); A.equal(T.toggle(x, "Kleidung", false, []).cat, "Kleidung"); const m = T.main(x, "Balkon"); A.deepEqual([m.cat, m.cs, m.tags], ["Balkon", 1, []]);
  const O = y => T.origin(y); A.equal(O({ src: { k: "import", n: "Liste.xlsx, Zeile 3", at: "2026-06-01" } }).t, "Import: Liste.xlsx, Zeile 3, am 01.06.2026"); A.equal(O({ src: { k: "film", at: "2026-06-01" } }).g, "bon"); A.equal(O({ imp: "1" }).g, "import"); A.equal(O({}).g, "alt"); A.match(O({}).t, /nicht vermerkt/); A.match(O({ src: { k: "hand" }, sp: { k: "foto", at: "2026-06-02" } }).more, /fotografiert am 02\.06\.2026/);
  const M = [s, x, { id: "b", d: "2026-06-02", t: "Laden Zwei", c: 999, cat: "Lebensmittel" }, { id: "c", d: "2026-06-03", t: "Lohn", c: 5, in: true }].map((y, i) => Object.assign({}, y, { id: "abcd"[i] })), F = o => T.find(M, o).map(y => y.id).join("");
  A.equal(F({}), "cba"); A.equal(F({ tag: "Steuer" }), "a"); A.equal(F({ tag: "-" }), "cb"); A.equal(F({ tag: "Balkon" }), "ba"); A.equal(F({ tag: "+" }), "d"); A.equal(F({ q: "handsch eins" }), "ba"); A.equal(F({ q: "9,99" }), "c"); A.equal(F({ per: "2026-06" }), "c"); A.equal(F({ g: "import" }), "");
});
test("Feste Posten: zählen erst nach Bestätigung, auch neben Geräten mit älterer Version", () => {
  const T = require("../liste.js"), b = { id: "miete", t: "Miete Wohnung", c: 50000, cat: "Wohnen", every: 1, due: "2026-08-31", end: "2026-11-30", who: null }, today = "2026-12-26", ctx = { today, bills: [b], money: [], events: [] };
  A.deepEqual(L.dues(ctx).map(x => x.d), ["2026-08-31", "2026-09-30", "2026-10-31", "2026-11-30"]); A.equal(L.money(ctx, "2026-09").out, 0);
  const p = T.pay(b, "2026-09-30", "2026-10-01", 51000, { k: "fest" }); A.equal(p.id, "fpmiete-2026-09"); A.match(p.id, /^[A-Za-z0-9_-]{1,64}$/); const c2 = Object.assign({}, ctx, { money: [Object.assign({ id: p.id }, p.data)], bills: [Object.assign({}, b, { no: ["2026-08"] })] });
  A.deepEqual(L.dues(c2).map(x => x.d), ["2026-10-31", "2026-11-30"]); A.equal(L.money(c2, "2026-10").out, 51000);
  A.equal(L.dues(Object.assign({}, ctx, { money: [{ id: "m", d: "2026-09-02", t: "Miete", c: 49000, cat: "Wohnen" }] })).filter(x => x.hit).length, 1); // vorhandene Buchung wird vorgeschlagen, nicht verdoppelt
  const o = L.billOut(b); A.deepEqual(["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"].map(m => L.billDay(o, m)), [null, null, null, null, null]); A.deepEqual(L.billIn(o), b); A.deepEqual(L.billOut(o), o); const f = Object.assign({}, b); delete f.end; A.equal(L.billIn(L.billOut(f)).end, null);
});
test("Import: Herkunft je Eintrag und Datei, die nur die Herkunft nachträgt", () => {
  const I = require("../import.js"), o = { places: [], acts: [], now: "2026-12-26", whoOf: () => "p1" }, J = { familie_import: 2, nur_herkunft: true, buchungen: [1, 2, 3].map(n => ({ person: "Robin", datum: "2026-03-04", betrag: n < 3 ? 5 : 7, art: "ausgabe", text: "Hefte", quelle: "Liste, Zeile " + n })), feste_posten: [{ person: "Robin", text: "Strom", betrag: 80, alle_monate: 1, faellig_ab: "2026-01-15", quelle: "Liste 2, Zeile 1" }] };
  const r = I.fromText(JSON.stringify(J), o); A.equal(r.nur, true); A.deepEqual(r.names, []); A.deepEqual(r.money.map(x => x.q), ["Liste, Zeile 1", "Liste, Zeile 2", "Liste, Zeile 3"]); A.equal(r.bills[0].q, "Liste 2, Zeile 1"); A.equal(I.fromText(JSON.stringify(Object.assign({}, J, { nur_herkunft: false })), o).nur, false);
  const old = r.money.slice(0, 2).map((x, i) => { const y = Object.assign({}, x, { id: "e" + i }); delete y.q; return y; }); A.deepEqual(I.origins(r.money, old, I.mKey), [{ id: "e0", q: "Liste, Zeile 1" }, { id: "e1", q: "Liste, Zeile 2" }]);
  old[0].src = { k: "import", n: "schon da" }; A.deepEqual(I.origins(r.money, old, I.mKey).map(x => x.id), ["e1"]);
});
test("Tuya: Zugangsdaten bleiben im Google-Teil, geschaltet werden nur Lampen und Steckdosen", () => {
  const g = gas(), T = g.tuya, D = (id, name, category, status, online) => ({ id, name, category, online: online !== false, local_key: "GEHEIM-" + id, ip: "203.0.113.7", lat: "51.1", lon: "7.1", status }), on = (code, value) => ({ code, value }); g.props.token = "t"; T.id = "zugang"; T.secret = "geheimnis";
  const list = () => g.call({ t: "t", a: "tuya", f: "list" }), sw = (id, c, v) => g.call({ t: "t", a: "tuya", f: "put", id, c, v });
  A.equal(g.call({ t: "x", a: "tuya", f: "list" }).code, "token"); A.deepEqual(list(), { ok: true, set: false, dev: [], other: 0 }); A.equal(sw("dose000001", "switch_1", true).ok, false); A.equal(T.calls.length, 0);
  Object.assign(g.props, { TUYA_ID: " zugang ", TUYA_SECRET: "geheimnis" });
  T.list = [D("dose000001", "Fernseher", "cz", [on("switch_1", false), on("child_lock", false), on("countdown_1", 0)]), D("lampe00001", "Stehlampe", "dj", [on("switch_led", true), on("bright_value_v2", 500)]), D("leiste0001", "Leiste", "pc", [on("switch_1", true), on("switch_2", false), on("switch_usb1", false)]), D("lampe00002", "Aus der Dose", "dj", [on("switch_led", false)], false), D("schloss001", "Haustür", "ms", [on("switch_1", false)]), D("tor0000001", "Garage", "ckmkzq", [on("switch_1", false)]), D("kamera0001", "Kamera", "sp", [on("switch", true)])];
  const r = list(); A.deepEqual(r.dev.map(d => [d.n, d.k, d.on, d.sw.map(s => s.c + "=" + s.v).join()]), [["Aus der Dose", "lampe", false, "switch_led=false"], ["Fernseher", "dose", true, "switch_1=false"], ["Leiste", "dose", true, "switch_1=true,switch_2=false,switch_usb1=false"], ["Stehlampe", "lampe", true, "switch_led=true"]]); A.equal(r.other, 3);
  A.doesNotMatch(JSON.stringify(r), /GEHEIM|geheimnis|zugang|marke|203\.0|51\.1/); A.ok(T.calls.every(c => c.includes("https://openapi.tuyaeu.com/")));
  let n = T.calls.length; A.deepEqual(sw("dose000001", "switch_1", true), { ok: true }); A.equal(T.list[0].status[0].value, true); A.equal(T.calls.length, n + 1); // Marke und Geräteliste gemerkt: ein Aufruf je Schalten
  n = T.calls.length; [["schloss001", "switch_1"], ["tor0000001", "switch_1"], ["dose000001", "child_lock"], ["constructor", "length"], ["fremd00001", "switch_1"]].forEach(x => A.equal(sw(x[0], x[1], true).code, "tuya")); [["dose000001", "switch_1", "true"], ["../x", "switch_1", true]].forEach(x => A.equal(sw(...x).code, "format")); A.ok(T.calls.slice(n).every(c => c.startsWith("get "))); A.equal(T.list[4].status[0].value, false);
  A.match(sw("lampe00002", "switch_led", true).msg, /nicht erreichbar/); T.tok = "andere"; A.equal(sw("dose000001", "switch_1", false).ok, true); // abgelaufene Marke wird erneuert
  T.list = Array.from({ length: 120 }, (_, i) => D("viele" + String(i).padStart(5, "0"), "L" + i, "dj", [on("switch_led", false)])); A.equal(list().dev.length, 120);
  T.fail = { success: false, code: 28841002, msg: "No permissions. Your subscription to cloud development plan has expired." }; A.match(list().msg, /abgelaufen/); T.fail = { success: false, code: 28841004, msg: "No permissions. Your quota of Trial Edition is used up." }; A.match(list().msg, /Kontingent/); T.fail = null;
  T.down = true; A.match(list().msg, /nicht erreichbar/); T.down = false; g.props.TUYA_SECRET = "falsch"; g.cache = 0; g.ctx.tuyaPruefen(); A.match(g.log.slice(-1)[0], /Zugangsdaten/); g.props.TUYA_SECRET = "geheimnis"; g.ctx.tuyaPruefen(); A.match(g.log.slice(-1)[0], /verbunden/); g.props.TUYA_REGION = "mars"; A.match(list().msg, /TUYA_REGION/);
  A.doesNotMatch(JSON.stringify(g.call({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { claude: g.props.claude = "c" })), /tuya|steckdose/i);
});
test("Schaltzentrale: Schalter in der App", () => {
  const M = require("../smart.js"), dev = [{ i: "a1", n: "Leiste", r: "", l: false, e: true, k: [{ d: 1, a: "schalter", v: true }, { d: 7, a: "schalter", n: "USB 1", v: false }] }, { i: "b2", n: "Lampe", r: "Flur", l: true, e: false, k: [{ d: 20, a: "schalter", v: false }, { d: 22, a: "helligkeit", v: 40 }] }, { i: "c3", n: "Nur Regler", r: "", l: true, e: true, k: [{ d: 22, a: "helligkeit", v: 40 }] }];
  const own = { [M.key("a1", 1)]: { n: "Fernseher", h: true } }, R = M.rows(dev, own); A.deepEqual(R.map(r => [r.n, r.v, r.on, r.h, r.kind, r.reg.length]), [["Fernseher", true, true, true, "dose", 0], ["Lampe", false, false, false, "lampe", 1], ["Leiste, USB 1", false, true, false, "dose", 0]]); A.equal(R[0].n0, "Leiste, Schalter 1");
  A.match(M.key("0123456789abcdef", 20), /^[A-Za-z0-9_-]{1,64}$/); A.equal(M.set(dev, "b2", 20, true), true); A.equal(dev[1].k[0].v, true); A.equal(M.set(dev, "b2", 99, true), false); A.equal(M.set(dev, "weg", 1, true), false); A.deepEqual(M.rows(null, null), []);
  A.deepEqual(M.rooms(R).map(g => [g.raum, g.rows.map(r => r.n)]), [["Flur", ["Lampe"]], ["", ["Fernseher", "Leiste, USB 1"]]]);
});
test("Schaltzentrale: Farben", () => {
  const M = require("../smart.js"), dev = [{ i: "a", n: "Lampe", r: "", l: true, e: true, k: [{ d: 20, a: "schalter", v: false }], c: { h: 0, s: 100, m: false } }, { i: "b", n: "Dose", r: "", l: false, e: true, k: [{ d: 1, a: "schalter", v: false }, { d: 2, a: "schalter", v: false }] }];
  A.deepEqual(M.rows(dev, {}).map(r => !!r.c), [false, false, true]); A.equal(M.tint(dev, "a", 235, 100), true); A.deepEqual([dev[0].c, dev[0].k[0].v], [{ h: 235, s: 100, m: true }, true]);
  A.deepEqual(M.FARBEN.filter(x => M.sel(dev[0].c, x[1])).map(x => x[0]), ["Blau"]); M.tint(dev, "a", null); A.deepEqual(M.FARBEN.filter(x => M.sel(dev[0].c, x[1])).map(x => x[0]), ["Weiß"]); A.equal(dev[0].c.h, 235);
  A.equal(M.tint(dev, "b", 0, 100), false); A.equal(M.tint(null, "a", 0, 100), false);
});
test("Schaltzentrale: Timer, Uhrzeiten und Zufallsmodus", () => {
  const M = require("../smart.js"), now = 1e12, dev = [{ i: "a", n: "Lampe", r: "Flur", l: true, e: true, k: [{ d: 20, a: "schalter", v: true }], t: { um: now + 31.2 * 6e4, an: false } }, { i: "b", n: "Leiste", r: "", l: false, e: true, k: [{ d: 1, a: "schalter", n: "Dose 1", v: false }, { d: 2, a: "schalter", n: "Dose 2", v: false }] }], R = M.rows(dev, {});
  A.deepEqual(R.map(r => r.z), ["a", "b#1", "b#2"]); A.equal(M.rest(R[0].t, now), "in 32 Min. aus"); A.equal(M.rest({ um: now + 90 * 6e4, an: true }, now), "in 1 Std. 30 Min. an"); A.equal(M.rest({ um: now - 5, an: false }, now), "in 1 Min. aus");
  A.deepEqual([["a"], ["b"], ["b#2", "a"], ["weg"]].map(g => M.names(R, g)), ["Lampe", "Leiste, Dose 1, Leiste, Dose 2", "Lampe, Leiste, Dose 2", "Kein Gerät mehr vorhanden"]);
  A.deepEqual([0, 127, 31, 96, 5, 64].map(M.tage), ["einmal", "täglich", "Montag bis Freitag", "am Wochenende", "Mo, Mi", "So"]); A.deepEqual([M.uhr(365), M.hm(365), M.min("06:05"), M.min("23:59"), M.min("")], ["6:05", "06:05", 365, 1439, null]); A.deepEqual([45, 60, 90].map(M.dur), ["45 Min.", "1 Std.", "1 Std. 30 Min."]);
});
test("Schaltzentrale: Code und Päckchen", async () => {
  // Der ganze Weg bis zur Lampe wird in schaltzentrale/test/test_fern.py geprüft
  const F = require("../fern.js"), c = "ABCDEFGHJKLMNPQRSTUV"; A.equal(F.code("SCHALTZENTRALE1|" + c), c); A.equal(F.code(" abcd efgh-jklm npqr stuv "), c); ["", null, "4001234567890", c + "A", c.replace("A", "0"), "FAMILIE1|" + c].forEach(t => A.equal(F.code(t), null));
  const k = await F.keys(new Uint8Array(32)), k2 = await F.keys(new Uint8Array(32).fill(1)), p = await F.seal(k, { b: "stand" }); A.match(k.hin, /^sz[0-9a-f]{40}$/); A.notEqual(k.hin, k.her); A.deepEqual(await F.unseal(k, p, "hin"), { b: "stand" }); A.notEqual(p, await F.seal(k, { b: "stand" }));
  await A.rejects(F.unseal(k, p, "her")); await A.rejects(F.unseal(k2, p, "hin")); A.match(require("node:fs").readFileSync(__dirname + "/../index.html", "utf8"), /connect-src [^;]*https:\/\/ntfy\.sh /);
});
test("ING-Meldungen: Betrag, Richtung, Händler und Tag aus unterschiedlichem Wortlaut", () => {
  const B = require("../bank.js"), at = new Date("2026-12-28T17:42").getTime(), R = x => { const r = B.read({ x, at }); return r && [r.c, r.in, r.t, r.d.slice(5)]; };
  // Der echte Wortlaut ist nicht dokumentiert, alle Sätze hier sind erfunden
  [["Kartenzahlung\n12,50 € bei REWE Markt GmbH", 1250, false, "REWE Markt GmbH"], ["Neuer Umsatz\n-1.234,56 EUR Stadtwerke Musterstadt. [Kontostand]", 123456, false, "Stadtwerke Musterstadt"], ["Kartenzahlung\nDu hast mit deiner VISA Card [Nummer] 9,99 € bei Spotify AB bezahlt.", 999, false, "Spotify AB"],
    ["Geldeingang\nDu hast 20 € von Kim Muster erhalten.", 2000, true, "Kim Muster"], ["Girokonto\n+2.680,00 € Gehalt Schule", 268000, true, "Gehalt Schule"], ["Lastschrift: 80,00 EUR an Stadtwerke wurde abgebucht", 8000, false, "Stadtwerke"], ["dm-drogerie markt\n23,45 €", 2345, false, "dm-drogerie markt"],
    ["ING\nEs wurden 45,00 € von deinem Girokonto abgebucht: Tankstelle Nord", 4500, false, "Tankstelle Nord"], ["Umsatz\nBäckerei Müller 3,20", 320, false, "Bäckerei Müller"], ["Card payment\n€12.34 bei Amazon.de", 1234, false, "Amazon.de"], ["Kartenzahlung\n30,00 USD (27,80 €) bei Shop Inc.", 2780, false, "Shop Inc"]].forEach(x => A.deepEqual(R(x[0]), [x[1], x[2], x[3], "12-28"], x[0]));
  A.deepEqual(R("Zahlung\n14,99 € bei IKEA am 27.12.2026 um 14:30 Uhr"), [1499, false, "IKEA", "12-27"]); A.equal(R("Umsatz\n5,00 € bei Kiosk am 03.01.")[3], "12-28"); // Tag in der Zukunft zählt nicht
  A.equal(B.read({ x: "Gutschrift\nErstattung 8,00 € von Schuhhaus", at }).back, true); A.equal(B.read({ x: "Gutschrift\nErstattung 8,00 € von Schuhhaus", at }).in, false);
  [["Zwei Umsätze\n5,00 € Kiosk und 7,00 € Bäcker"], ["Neuer Umsatz\nMelde dich an"], [""]].forEach(x => A.equal(R(x[0]), null)); A.equal(R("Neuer Umsatz\n5,00 €")[2], "");
});
test("ING-Meldungen: schon eingetragene Zahlungen und feste Posten werden erkannt", () => {
  const B = require("../bank.js"), r = { c: 8745, in: false, back: false, t: "REWE Markt GmbH", d: "2026-12-28" }, m = (d, t, c, o) => Object.assign({ id: d + t, d, t, c }, o);
  A.equal(B.hit([m("2026-12-27", "Bäcker", 8745), m("2026-12-26", "Wocheneinkauf Rewe", 8745)], r).t, "Wocheneinkauf Rewe"); A.equal(B.hit([m("2026-12-27", "Bäcker", 8745)], r).t, "Bäcker");
  [m("2026-12-10", "Rewe", 8745), m("2026-12-28", "Rewe", 8744), m("2026-12-28", "Rewe", 8745, { in: true }), m("2026-12-28", "Rewe", 8745, { goal: "g" })].forEach(x => A.equal(B.hit([x], r), null)); A.equal(B.hit([m("2026-12-20", "Schuhhaus", -800)], { c: 800, in: false, back: true, t: "Schuhhaus", d: "2026-12-28" }).c, -800);
  const D = [{ b: { t: "Miete", c: 90000 }, d: "2026-12-01" }, { b: { t: "Strom Stadtwerke", c: 8000 }, d: "2026-12-27" }]; A.equal(B.due(D, { c: 8150, in: false, t: "Stadtwerke Musterstadt", d: "2026-12-28" }).b.t, "Strom Stadtwerke"); A.equal(B.due(D, { c: 90000, in: false, t: "Wohnbau", d: "2026-12-28" }), null); A.equal(B.due(D, r), null);
});
// ------------------------------------------------------------------ Google-Zeitachse
const ZA = require("../zeitachse.js"), zv = (a, b, p, o) => ({ startTime: a, endTime: b, visit: Object.assign({ hierarchyLevel: 0, probability: .9, topCandidate: { placeId: p, semanticType: "UNKNOWN", placeLocation: { latLng: "51.1234567°, 7.2000000°" } } }, o) });
const zfile = segs => JSON.stringify({ semanticSegments: segs, rawSignals: [{ position: { LatLng: "51.1°, 7.2°" } }, { wifiScan: { devicesRecords: [{ mac: 1 }] } }], userLocationProfile: { frequentPlaces: [{ placeId: "x" }] } }, null, 2);
test("Zeitachse: Export von Android, iPhone und Takeout", () => {
  const r = ZA.read(zfile([zv("2026-12-28T08:00:00.000+01:00", "2026-12-28T12:00:00.000+01:00", "A"), zv("2026-12-28T09:00:00.000+01:00", "2026-12-28T10:00:00.000+01:00", "B", { hierarchyLevel: 1 }),
    { startTime: "2026-12-28T12:00:00.000+01:00", endTime: "2026-12-28T12:20:00.000+01:00", activity: { start: { latLng: "51.1°, 7.2°" }, end: { latLng: "51.2°, 7.3°" }, distanceMeters: 8123.4, topCandidate: { type: "IN_PASSENGER_VEHICLE", probability: .8 } } }, { startTime: "2026-12-28T12:00:00.000+01:00", endTime: "2026-12-28T14:00:00.000+01:00", timelinePath: [{ point: "51.1°, 7.2°", time: "2026-12-28T12:01:00.000+01:00" }] }]));
  A.deepEqual([r.seen, r.whole, r.bad, r.items.length], [true, true, 0, 2]); A.deepEqual(r.items[0], { a: Date.parse("2026-12-28T07:00:00Z"), b: Date.parse("2026-12-28T11:00:00Z"), y: 51.12346, x: 7.2, p: "A" }); A.equal(r.items[1].m, "auto"); A.equal(r.items[1].km, 8123);
  const i = ZA.read(JSON.stringify([{ startTime: "2026-12-28T08:00:00.000+01:00", endTime: "2026-12-28T12:00:00.000+01:00", visit: { hierarchyLevel: "0", topCandidate: { placeID: "C", semanticType: "Home", placeLocation: "geo:51.5,-7.25" } } }, { startTime: "2026-12-28T12:00:00.000+01:00", endTime: "2026-12-28T12:30:00.000+01:00", activity: { start: "geo:51.5,7", distanceMeters: "900.5", topCandidate: { type: "walking" } } }])).items;
  A.deepEqual([i[0].p, i[0].t, i[0].x, i[1].m, i[1].km], ["C", "h", -7.25, "fuss", 901]);
  const t = ZA.read(JSON.stringify({ timelineObjects: [{ placeVisit: { location: { latitudeE7: 511000000, longitudeE7: 72000000, placeId: "D", name: "Café \"Eck\" {1}" }, duration: { startTimestamp: "2019-05-01T10:00:00Z", endTimestamp: "2019-05-01T11:00:00Z" } } }, { activitySegment: { duration: { startTimestampMs: "1556708400000", endTimestampMs: "1556710000000" }, distance: 500, activityType: "CYCLING" } }] })).items;
  A.deepEqual([t[0].n, t[0].y, t[1].m], ["Café \"Eck\" {1}", 51.1, "rad"]); A.equal(ZA.moveOf("MOTORCYCLING"), "motor"); A.equal(ZA.moveOf("IN_TRAIN"), "bahn");
  A.equal(ZA.read('{"a":[{"b":1}]}').seen, false); A.equal(ZA.read(zfile([zv("2026-12-28T08:00:00Z", "2026-12-28T09:00:00Z", "A")]).slice(0, 300)).whole, false); A.equal(ZA.pos("0.0°, 0.0°"), null);
});
const zt = h => +new Date("2026-12-30T" + h), zp = (h, y, x, acc) => [zt(h), y, x, acc || 30], zh = h => { const d = new Date(h); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
test("Zeitachse: eigene Messpunkte werden Aufenthalte und Wege", () => {
  const P = [zp("06:00", 52.5, 13.4), zp("06:15", 52.5002, 13.4001, 80), zp("06:30", 52.51, 13.41, 180), zp("06:45", 52.5001, 13.4), zp("07:30", 52.5, 13.4001), zp("07:35", 52.51, 13.41), zp("07:40", 52.52, 13.43), zp("07:45", 52.53, 13.45), zp("08:00", 52.5301, 13.4501), zp("10:00", 52.53, 13.45), zp("12:00", 52.53, 13.45), zp("12:05", 52.525, 13.44), zp("12:10", 52.52, 13.43)];
  const old = [{ a: zt("06:00") - 9e7, b: zt("06:00") - 8e7, y: 52.5004, x: 13.4, p: "HAUS", t: "h" }], T = ZA.track(P, old, {}, {}, []), N = T.list.slice(1);
  A.deepEqual(N.map(x => [x.m || "v", zh(x.a), zh(x.b)]), [["v", "06:00", "07:30"], ["weg", "07:30", "07:45"], ["v", "07:45", "12:00"], ["weg", "12:00", "12:10"]]); // der ungenaue Ausreißer um 06:30 beendet nichts
  A.equal(ZA.name(N[0], {}, []), "Zuhause"); A.match(N[2].p, /^@/); A.ok(N[1].km > 4000 && N[1].km < 5500); A.equal(T.drop, zt("07:45")); A.equal(T.ch, true); A.equal(ZA.track(P, T.list, {}, {}, []).ch, false);
  // später weiter, nur mit den noch nicht verworfenen Punkten: der Ort behält Kennung und Namen, Früheres bleibt
  const Q = P.filter(p => p[0] >= T.drop).concat([zp("12:20", 52.5, 13.4), zp("13:00", 52.5, 13.4), zp("15:00", 52.53, 13.45), zp("15:30", 52.53, 13.4502)]), U = ZA.track(Q, T.list, { [N[2].p]: "Büro" }, {}, []);
  A.deepEqual(U.list.filter(x => !x.m).map(x => ZA.name(x, { [N[2].p]: "Büro" }, [])), ["Zuhause", "Zuhause", "Büro", "Zuhause", "Büro"]); A.equal(U.list.length, 7); // zwischen 13 und 15 Uhr fehlt jede Messung, das ist kein Weg
  A.equal(ZA.track(P, [], {}, { [zt("07:45") + "v"]: 1 }, []).list.some(x => x.a === zt("07:45") && !x.m), false); A.equal(ZA.track([], old, {}, {}, []).list, old);
  A.deepEqual(ZA.points("5,52.5,13.4,30\nkaputt\n3,52.5,13.4,20\n5,52.6,13.4,9\n7,52.5,13.4,900\n"), [[3, 52.5, 13.4, 20], [5, 52.5, 13.4, 30]]);
});
test("Zeitachse: Lücken überbrücken, aber nicht über einen halben Tag", () => {
  const S = ZA.stays([zp("00:00", 52.5, 13.4), zp("07:00", 52.5, 13.4)]); A.equal(S.length, 1); A.equal(ZA.stays([zp("00:00", 52.5, 13.4), zp("13:00", 52.5, 13.4)]).length, 0); A.equal(ZA.stays([zp("08:00", 52.5, 13.4), zp("08:05", 52.51, 13.4), zp("08:10", 52.52, 13.4)]).length, 0);
  A.equal(ZA.stays([zp("10:00", 52.5, 13.4), zp("10:10", 52.5, 13.4), zp("17:00", 52.5, 13.4), zp("17:10", 52.5, 13.4)]).length, 2); // am Tag nicht so tun, als wärst du sieben Stunden dort gewesen
});
test("Zeitachse: ein Tag zeigt jede Messung und jede Lücke", () => {
  const P = [zp("08:00", 52.5, 13.4), zp("08:20", 52.5, 13.4), zp("10:30", 52.52, 13.42), zp("12:00", 52.54, 13.45), zp("12:02", 52.54, 13.45), zp("17:00", 52.5, 13.4), zp("17:30", 52.5, 13.4), zp("17:36", 52.505, 13.4), zp("17:41", 52.505, 13.4), zp("17:46", 52.5, 13.4), zp("18:30", 52.5, 13.4)], T = ZA.track(P, [], {}, {}, []), D = ZA.day(zt("08:00"));
  A.deepEqual(T.list.map(x => [x.m || (ZA.seen(x) ? "kurz" : "v"), zh(x.a)]), [["v", "08:00"], ["kurz", "10:30"], ["kurz", "12:00"], ["v", "17:00"], ["weg", "17:30"], ["v", "17:36"], ["weg", "17:41"], ["v", "17:46"]]);
  A.equal(T.list[0].p, T.list[3].p); A.equal(ZA.track(P, T.list, {}, {}, []).ch, false); A.equal(ZA.spots(T.list, {}).length, 2); A.deepEqual(ZA.put({ list: [], names: {}, gone: {}, rec: null }, Object.assign({}, ...Object.values(ZA.flat({ list: T.list, names: {}, gone: {}, rec: null })))).list, T.list);
  A.deepEqual(ZA.holes(T.list, D, zt("08:00"), zt("18:30")).map(h => [zh(h.from), zh(h.to)]), [["08:20", "10:30"], ["10:31", "12:00"], ["12:02", "17:00"]]); A.equal(ZA.holes([], D, 0, zt("18:30")).length, 1);
});
test("Zeitachse: Google-Datei und eigene Aufzeichnung ohne Doppeltes", () => {
  const own = [{ a: zt("08:00"), b: zt("12:00"), y: 52.5, x: 13.4, p: "@1", o: 1 }, { a: zt("12:00"), b: zt("12:30"), m: "weg", km: 3000, o: 1 }, { a: zt("12:30"), b: zt("18:00"), y: 52.6, x: 13.4, p: "@2", o: 1 }], G = [{ a: zt("08:02"), b: zt("12:10"), y: 52.5, x: 13.4, p: "g" }];
  const M = ZA.merge(own, G); A.deepEqual(M.list.map(x => [x.p || x.m, zh(x.a), zh(x.b)]), [["g", "08:02", "12:10"], ["weg", "12:10", "12:30"], ["@2", "12:30", "18:00"]]); A.equal(M.list[1].km, 2000); A.equal(M.add, 1);
  const T = ZA.track([zp("11:00", 52.5, 13.4), zp("13:00", 52.5, 13.4)], G, {}, {}, []); A.deepEqual(T.list.map(x => zh(x.a)), ["08:02", "12:10"]); A.equal(T.list[1].p, "g");
});
test("Zeitachse: Abgleich und Sicherung geben alles unverändert zurück", () => {
  const D = { list: [{ a: zt("08:00"), b: zt("09:00"), y: 52.5, x: 0 }, { a: zt("09:00"), b: zt("09:20"), m: "weg", km: 900, o: 1 }, { a: zt("09:20"), b: zt("10:00"), y: 52.6, x: 13.4, p: "@a/b", t: "h", n: "X", o: 1 }], names: { "@a/b": "Oma" }, gone: { "5v": 1 }, rec: { g: "d1", n: "Handy" } }, leer = { list: [], names: {}, gone: {}, rec: null };
  const B = ZA.flat(D), X = Object.assign({}, ...Object.values(B)); A.deepEqual(Object.keys(B).sort(), ["zeit-2026m12", "zeit-x"]); A.deepEqual(ZA.put(leer, X), D); const E = ZA.put(D, { ["za/" + zt("08:00") + "v"]: null, "zn/@a/b": null, zr: null }); A.deepEqual([E.list.length, E.names, E.rec, D.names["@a/b"]], [2, {}, null, "Oma"]);
  const R = ZA.read(JSON.stringify({ app: "Familien-App", ortsnamen: [{ ort: "@a/b", name: "Oma" }], zeitachse: D.list.map(x => ({ id: ZA.id(x), v: ZA.pack(x) })) })); A.equal(R.seen, true); A.deepEqual(R.items, [{ ort: "@a/b", name: "Oma" }].concat(D.list)); A.equal(ZA.unpack("5v", ["x"]), null);
});
test("Zeitachse: Gegend und Dauer rechnet das Gerät selbst", () => {
  const g = ZA.areas(JSON.parse(require("fs").readFileSync(require("path").join(__dirname, "../geo/gegend-1.json"), "utf8"))), n = (y, x) => g(y, x).n;
  A.deepEqual([[52.4562, 13.3204], [52.5163, 13.3777], [52.5074, 13.3040], [52.5030, 13.4240], [52.4430, 13.5740], [52.5352, 13.1980], [52.5860, 13.2850]].map(p => n(...p)), ["Steglitz-Zehlendorf", "Mitte", "Charlottenburg-Wilmersdorf", "Friedrichshain-Kreuzberg", "Treptow-Köpenick", "Spandau", "Reinickendorf"]); A.equal(g(52.4562, 13.3204).bz, 1);
  A.deepEqual([[52.3906, 13.0645], [52.4070, 13.2200], [52.7550, 13.2400], [55.6730, 12.5650], [55.6180, 12.6500], [55.6050, 13.0000], [40.9900, 29.0280], [41.0080, 28.9780], [37.9750, 23.7300], [38.2460, 21.7350], [48.1400, 11.5600]].map(p => n(...p)), ["Potsdam", "Berliner Umland", "Berliner Umland", "Kopenhagen", "Kopenhagen", "Malmö", "Istanbul", "Istanbul", "Athen", "Pátra", "München"]);
  A.equal(g(0, -150).n, ""); A.equal(typeof g(-89.9, 179.99).k, "string"); A.deepEqual([0, 9.9, 10, 39, 40, 119, 120, 9e4].map(m => ZA.stayOf(m * 6e4)).join(""), "kkmmllxx");
  const S = ZA.spots([{ a: 0, b: 5 * 6e4, y: 51, x: 7, p: "1" }, { a: 1e7, b: 1e7 + 50 * 6e4, y: 51, x: 7, p: "1" }, { a: 2e7, b: 2e7 + 3 * 6e4, y: 51, x: 7, p: "1" }], {}); A.equal(S[0].max, 50 * 6e4);
});
test("Zeitachse: stückweise gelesen kommt dasselbe heraus", () => {
  const s = zfile([zv("2026-12-28T08:00:00Z", "2026-12-28T09:00:00Z", "A\\\"}"), zv("2026-12-28T10:00:00Z", "2026-12-28T11:00:00Z", "Ü")]), all = ZA.read(s).items; A.equal(all.length, 2);
  for (const n of [1, 2, 7, 64]) { const out = [], r = ZA.reader(x => out.push(x)); for (let i = 0; i < s.length; i += n) r.push(s.slice(i, i + n)); A.deepEqual(out, all); A.equal(r.end().whole, true); }
});
test("Zeitachse: Nachladen ersetzt nur die Tage aus der Datei", () => {
  const v = (d, a, b, p) => ({ a: +new Date(d + "T" + a), b: +new Date(d + "T" + b), y: 51, x: 7, p }), old = [v("2026-12-20", "08:00", "09:00", "a"), v("2026-12-21", "08:00", "09:00", "b"), v("2026-12-21", "10:00", "12:00", "c"), v("2026-12-22", "08:00", "09:00", "d")];
  const M = ZA.merge(old, [v("2026-12-21", "10:00", "13:00", "c"), v("2026-12-23", "08:00", "09:00", "e")]); A.deepEqual(M.list.map(x => x.p), ["a", "b", "c", "d", "e"]); A.equal(M.list[2].b, +new Date("2026-12-21T13:00")); A.equal(M.add, 2);
  A.equal(ZA.merge(M.list, M.list).add, 0); A.deepEqual(ZA.merge([], old, { [ZA.id(old[0])]: 1 }).list.map(x => x.p), ["b", "c", "d"]);
  const night = [{ a: +new Date("2026-12-21T22:00"), b: +new Date("2026-12-22T07:00"), y: 51, x: 7 }], T = ZA.ofDay(night, "2026-12-22"); A.equal(T.length, 1); A.equal(T[0].from, +new Date("2026-12-22T00:00")); A.equal(ZA.ofDay(night, "2026-12-23").length, 0);
});
test("Zeitachse: Namen der Orte", () => {
  const v = { a: 1, b: 2, y: 51, x: 7, p: "q", t: "w", n: "Schulzentrum" }, P = [{ n: "Schule", lat: 51.0005, lon: 7, r: 200 }]; A.equal(ZA.name(v, {}, []), "Schulzentrum"); A.equal(ZA.name(v, {}, P), "Schule"); A.equal(ZA.name(v, { q: "Kolleg" }, P), "Kolleg"); A.equal(ZA.name({ y: 51, x: 7, t: "h" }), "Zuhause"); A.equal(ZA.name({ y: 51, x: 7 }), "");
  const S = ZA.spots([{ a: 1, b: 2, y: 51, x: 7, p: "1" }, { a: 5, b: 9, y: 51, x: 7.1, p: "2" }, { a: 3, b: 4, m: "auto" }, { a: 10, b: 11, y: 50, x: 7 }], { 1: "Oma", 2: "oma" }); A.deepEqual([S.length, S[0].c, S[0].last], [2, 2, 9]);
});
test("Tätigkeits-Tags: frühere Texte werden gedeutet, nichts geht verloren", () => {
  const W = require("../taetig.js"), I = W.index(W.tags([]), []), P = s => W.parse(I, s).map(t => (t.loose ? "~" : "") + t.n);
  [["IT und Unterricht", ["IT", "Unterricht"]], ["IT-Betreuung", ["IT"]], ["Schul-IT / Konferenz", ["IT", "Konferenz"]], ["Noten und Zeugnisse", ["Noten und Zeugnisse"]], ["IT, Netzwerk und WLAN", ["IT", "Netzwerk und WLAN"]], ["Aufbau und Abbau der Bühne", ["~Aufbau und Abbau der Bühne"]], ["Unterricht und Serverumzug", ["Unterricht", "~Serverumzug"]], ["IT, Schul-IT", ["IT"]], ["", []]].forEach(x => A.deepEqual(P(x[0]), x[1]));
  W.tags([]).forEach(t => A.deepEqual(P(t.n), [t.n])); const all1 = W.tags([]); A.deepEqual(W.parse(I, W.join(all1)).map(t => t.k), all1.map(t => t.k)); A.equal(W.clean(" Drucker, neu; "), "Drucker neu");
});
test("Tätigkeits-Tags: eigene, umbenannte und von Hand zugeordnete", () => {
  const W = require("../taetig.js"), C = [{ id: "a1", wt: 1, n: "Drucker einrichten", g: "it", h: 55 }, { id: "a2", wt: 1, b: "it", n: "Schul-Technik", h: 300, old: ["IT"] }, { id: "a3", wt: 1, n: "Garten AG", g: "", h: 145 }, { id: "a4", wt: 1, n: "Beet", g: "weg", h: 95 }, { id: "a5", wa: 1, k: "aufbau aula", t: "Aufbau Aula", to: ["Verwaltung", "Beet"] }], T = W.tags(C), I = W.index(T, C), P = s => W.parse(I, s).map(t => t.n);
  A.deepEqual(P("IT, Drucker einrichten"), ["Schul-Technik", "Drucker einrichten"]); A.deepEqual(P("aufbau aula"), ["Verwaltung", "Beet"]); A.equal(T.find(t => t.n === "Beet").g, "weiteres"); A.equal(T.find(t => t.n === "Garten AG").g, "");
  const S = W.sums(I, [{ job: "IT, Drucker einrichten, Korrekturen", m: 60 }, { job: "Drucker einrichten", m: 30 }, { job: "Rätsel", m: 5 }, { job: "", m: 7 }], w => w.m);
  A.deepEqual(S.G.map(g => [g.t.n, g.min, g.S.map(s => [s.t.n, s.min])]), [["Schul-Technik", 90, [["Drucker einrichten", 90]]], ["Unterricht", 60, [["Korrekturen", 60]]], ["Noch nicht zugeordnet", 5, [["Rätsel", 5]]]]); A.equal(S.multi, true); A.equal(S.none, 7);
});
test("Ausgabenkategorien: jede hat ihre eigene Farbe", () => {
  const s = require("fs").readFileSync(__dirname + "/../zeichen.js", "utf8"), K = new Function("TG", s + ";return { KATF, katCol, GROUPS }")(require("../tags.js"));
  require("../logic.js").CATS.forEach(c => A.ok(K.KATF[c], c)); const C = require("../logic.js").CATS.map(K.katCol); A.equal(new Set(C).size, C.length); A.equal(K.katCol("Balkon"), K.katCol("Balkon")); const G = K.GROUPS.flatMap(g => g.keys); A.equal(new Set(G).size, G.length); A.equal(new Set(K.GROUPS.map(g => g.area)).size, K.GROUPS.length);
});
test("Rezepte: Zutatenzeilen in vielen Schreibweisen", () => {
  const R = require("../rezepte.js"), z = s => { const x = R.ingLine1(s); return [x.lo == null ? x.q : [x.lo, x.q], x.u, x.n]; };
  [["300 g Mehl", 300, "g", "Mehl"], ["1 ½ TL Zimt", 1.5, "TL", "Zimt"], ["1½ tl Zimt", 1.5, "TL", "Zimt"], ["1/2 Bund Petersilie", 0.5, "Bund", "Petersilie"], ["2-3 Zehe/n Knoblauch", [2, 3], "Zehen", "Knoblauch"], ["1 Zwiebel(n)", 1, "", "Zwiebel"], ["2 Zwiebel(n), rot", 2, "", "Zwiebeln, rot"], ["1 Prise(n) Salz", 1, "Prise", "Salz"], ["etwas Öl", null, "etwas", "Öl"], ["n. B. Pfeffer", null, "nach Belieben", "Pfeffer"], ["Salz und Pfeffer", null, "", "Salz und Pfeffer"], ["1 TL, gestr. Backpulver", 1, "TL gestrichen", "Backpulver"], ["0,5 l Milch", 0.5, "l", "Milch"], ["250g Quark", 250, "g", "Quark"], ["4 große Eier", 4, "", "große Eier"], ["2 Dosen Mandarinen", 2, "Dosen", "Mandarinen"]].forEach(x => A.deepEqual(z(x[0]), x.slice(1), x[0]));
  const I = R.ings("Für den Teig:\n300 g Mehl\n\nBelag:\n2–3 Äpfel"); A.deepEqual(I.map(x => x.grp), ["Für den Teig", "Belag"]); A.deepEqual(R.ings(R.ingText(I)), I); A.equal(R.nice(0.5, "TL"), "½"); A.equal(R.nice(0.5, "l"), "0,5"); A.equal(R.nice(1.999, ""), "2");
});
test("Rezepte: Fließtext in Schritte und Abschnitte", () => {
  const R = require("../rezepte.js"), S = R.steps("Teig: Das Mehl mit ca. 60 ml Wasser verkneten und den Teig gut 30 Min. ruhen lassen. Danach den Ofen auf 180 °C vorheizen. Den Teig ausrollen, z. B. mit einer Flasche.\nFüllung:\n1. Alles mischen.\n2) Füllen.", true);
  A.deepEqual(S.map(s => s.h), ["Teig", "Teig", "Teig", "Füllung", "Füllung"]); A.match(S[0].x, /ruhen lassen\.$/); A.match(S[2].x, /z\. B\. mit einer Flasche/); A.equal(S[3].x, "Alles mischen."); A.deepEqual(R.steps(R.stepText({ steps: S })), S);
  A.equal(R.steps("Nudeln kochen.\nSoße rühren.").length, 2); A.equal(R.steps("Tipp: Schmeckt auch kalt.", true)[0].h, undefined);
});
test("Rezepte: Mengen in jedem Schritt", () => {
  const R = require("../rezepte.js"), q = (ing, steps, f) => R.plan({ ing: R.ings(ing), steps: R.steps(steps) }, f).map(s => s.z.map(z => [(z.all ? "insgesamt " : "") + z.a, z.n].join(" ").trim()));
  A.deepEqual(q("300 g Mehl\n200 g Butter\n1 Ei(er)", "Den Teig aus Mehl, Butter und Ei kneten.\n30 Min. kalt stellen."), [["300 g Mehl", "200 g Butter", "1 Ei"], []]);
  A.deepEqual(q("450 g Butter", "250 g Butter rühren.\n200 g weiche Butter schlagen."), [["250 g Butter"], ["200 g Butter"]]);
  A.deepEqual(q("2 Zwiebeln\n500 g Mehl", "Zwiebeln schälen.\nZwiebelringe braten, mit Mehl bestäuben."), [["insgesamt 2 Zwiebeln"], ["insgesamt 2 Zwiebeln", "500 g Mehl"]]);
  A.deepEqual(q("100 g Butter\n500 ml Buttermilch\n200 ml Kokosmilch", "Buttermilch einrühren.\nMit Kokosmilch ablöschen.\nButter zugeben."), [["500 ml Buttermilch"], ["200 ml Kokosmilch"], ["100 g Butter"]]);
  A.deepEqual(q("500 g Weizenmehl\n3 EL Olivenöl", "Mehl sieben.\nÖl zugeben."), [["500 g Weizenmehl"], ["3 EL Olivenöl"]]); A.deepEqual(q("200 g Zucker\n1 Pck. Vanillezucker", "Zucker rühren."), [["200 g Zucker"]]);
  A.deepEqual(q("200 g Zucker", "Die Hälfte des Zuckers rühren.\nDen restlichen Zucker zugeben."), [["100 g Zucker"], ["100 g Zucker"]]); A.deepEqual(q("100 ml Milch", "20 Minuten warten, dann Milch zugeben."), [["100 ml Milch"]]);
  A.deepEqual(q("Teig:\n250 g Butter\nCreme:\n200 g Butter", "Teig:\nButter rühren.\nCreme:\nButter schlagen."), [["250 g Butter"], ["200 g Butter"]]);
  A.deepEqual(q("Teig:\n250 g Butter, weich\nCreme:\n200 g Butter", "Teig:\nButter rühren.\nCreme:\nButter schlagen."), [["250 g Butter, weich"], ["200 g Butter"]]);
  const M = { ing: R.ings("Teig:\n250 g Butter\n3 Eier\nCreme:\n200 g Butter\n2 Eier"), steps: R.steps("Teig:\nButter rühren.\nEier zugeben.\nCreme:\nButter schlagen.") }, F = R.flat(M); A.deepEqual(F, ["Teig: Butter rühren.", "Eier zugeben.", "Creme: Butter schlagen."]); A.deepEqual(R.plan({ ing: M.ing, steps: F }).map(s => s.z.map(z => z.a)), [["250 g"], ["3"], ["200 g"]]);
  A.deepEqual(q("1 rote Zwiebel\n2 Zwiebeln", "Die rote Zwiebel hacken.\nZwiebeln braten."), [["1 rote Zwiebel"], ["2 Zwiebeln"]]);
  A.deepEqual(q("300 g Mehl\n2 Eier\nSalz", "Mehl sieben.\nDie restlichen Zutaten unterrühren und salzen."), [["300 g Mehl"], ["2 Eier", "Salz"]]);
  A.deepEqual(q("Butter, Zimmertemperatur", "Auf Zimmertemperatur abkühlen."), [[]]);
});
test("Rezepte: Portionen umrechnen, auch im Text, und Mengen von Hand", () => {
  const R = require("../rezepte.js"), r = { por: 2, ing: R.ings("2 Eier\n120 ml Brühe\n2-4 EL Essig"), steps: R.steps("2 Eier und 120 ml Brühe mit 2–4 EL Essig 10 Min. bei 180 °C garen, je 50 g Reis dazu.") }, p = R.plan(r, 2)[0];
  A.equal(p.x, "4 Eier und 240 ml Brühe mit 4–8 EL Essig 10 Min. bei 180 °C garen, je 50 g Reis dazu."); A.deepEqual(p.z.map(z => z.a), ["4", "240 ml", "4–8 EL"]); A.deepEqual(R.scaled(r.ing, 0.5).map(z => z.q), [1, 60, 2]);
  r.steps[0].z = [{ n: "Brühe", q: 60, u: "ml" }, { n: "Weg", q: 1, u: "g" }]; A.deepEqual(R.plan(r, 2)[0].z.map(z => z.a + " " + z.n), ["120 ml Brühe", "2 g Weg"]);
  A.deepEqual(R.flat({ steps: ["Alt.", { h: "Teig", x: "Neu." }] }), ["Alt.", "Teig: Neu."]);
});
test("Rezepte einlesen: Kochseite, Vorlage, Text", () => {
  const R = require("../rezepte.js"), page = { "@context": "https://schema.org", "@graph": [{ "@type": "WebSite", name: "x" }, { "@type": ["Recipe"], name: "K&auml;se &amp; Brot".replace("&auml;", "ä"), recipeYield: "4 Portionen", totalTime: "P0DT1H15M", recipeIngredient: ["300 g Mehl", "1 Prise(n) Salz"], recipeInstructions: [{ "@type": "HowToSection", name: "Teig", itemListElement: [{ "@type": "HowToStep", text: "Mehl &amp; Salz mischen." }] }], mainEntityOfPage: { "@id": "https://example.org/r" }, keywords: "Vegetarisch, xyz" }] };
  const a = R.read(`<html><script type="application/ld+json">${JSON.stringify(page)}</script></html>`)[0]; A.deepEqual([a.title, a.por, a.min, a.src, a.tags, a.steps], ["Käse & Brot", 4, 75, "https://example.org/r", ["Vegetarisch"], [{ h: "Teig", x: "Mehl & Salz mischen." }]]);
  const b = R.read('Gern!\n```json\n{"rezepte":[{"titel":"Brei","portionen":2,"quelle":"javascript:alert(1)","zutaten":[{"name":"Milch","menge":"2-3","einheit":"EL"}],"schritte":[{"abschnitt":"Kochen","text":"Kochen.","zutaten":[{"name":"Milch","menge":1,"einheit":"EL"}]}]},{"titel":"leer","zutaten":[]}]}\n```'); A.equal(b.length, 1); A.equal(b.bad, 1); A.equal(b[0].src, ""); A.deepEqual([b[0].ing[0].lo, b[0].ing[0].q], [2, 3]); A.equal(R.plan(b[0])[0].z[0].a, "1 EL");
  const c = R.read("Pfannkuchen\n4 Portionen, Gesamtzeit: 1 Std. 10 Min.\nZutaten\n250 g Mehl\n3 Eier\nZubereitung\nMehl und Eier verrühren."); A.deepEqual([c[0].title, c[0].por, c[0].min, c[0].ing.length, c[0].steps.length], ["Pfannkuchen", 4, 70, 2, 1]);
  A.equal(R.read("nur Text").bad, 1); A.equal(R.read("<html><script>1</script></html>").bad, 1); A.equal(R.read("").length, 0);
});
test("Zeitachse: Kartenausschnitt liegt mit dem Ort in der Mitte", () => {
  const v = { y: 52.5163, x: 13.3777 }, T = ZA.tiles(v, 16, 360, 230), n = 2 ** 16; const c = T.find(t => t.l <= 180 && t.l + 256 > 180 && t.t <= 115 && t.t + 256 > 115); A.deepEqual([c.x, c.y], [35203, 21493]);
  A.ok(T.every(t => t.l < 360 && t.l + 256 >= 0 && t.t < 230 && t.t + 256 >= 0)); A.ok(T.length <= 6); A.ok(ZA.tiles({ y: 0, x: 179.999 }, 5, 600, 230).every(t => t.x >= 0 && t.x < 32 && t.y < n)); A.deepEqual([v, { y: 40, x: -3 }, { y: 40, x: -74 }].map(ZA.maxZoom), [18, 16, 13]);
});
test("Zeitachse: Namensvorschläge aus der Umgebung", () => {
  const v = { y: 52.45604, x: 13.32101 }, f = (n, k, o, y, x) => ({ properties: { name: n, osm_key: k, osm_value: o }, geometry: { coordinates: [x, y] } });
  const S = ZA.near({ features: [f("Schloßstraße", "highway", "residential", 52.456, 13.321), f("Das Schloss", "shop", "mall", 52.4565, 13.3215), f("Rathaus Steglitz", "railway", "subway_entrance", 52.4561, 13.321), f("Weit weg", "amenity", "cafe", 52.46, 13.33), f(undefined, "amenity", "cafe", 52.456, 13.321)] }, v); A.deepEqual(S.map(s => [s.n, s.k]), [["Rathaus Steglitz", "Bahnhof"], ["Das Schloss", "Einkaufszentrum"]]);
  const O = ZA.near({ elements: [{ type: "way", center: { lat: 52.4562, lon: 13.321 }, tags: { name: "Praxis Muster", amenity: "doctors" } }, { type: "node", lat: 52.4562, lon: 13.3212, tags: { name: "Rathaus Steglitz", public_transport: "station" } }, { type: "node", lat: 52.456, lon: 13.321, tags: { name: "Rathaus Steglitz", railway: "subway_entrance" } }, { type: "node", lat: 52.456, lon: 13.321, tags: { name: "Bank", amenity: "bench" } }] }, v); A.deepEqual(O.map(s => s.n), ["Rathaus Steglitz", "Praxis Muster"]); A.deepEqual(ZA.near({}, v), []);
  A.equal(ZA.ask(v), ZA.ask({ y: 52.4562, x: 13.3212 })); A.doesNotMatch(ZA.ask(v), /45604|32101/); const [s, w, n, e] = ZA.area(v).box.split(",").map(Number); A.ok(L.dist({ lat: v.y, lon: v.x }, { lat: s, lon: v.x }) >= 200 && L.dist({ lat: v.y, lon: v.x }, { lat: v.y, lon: w }) >= 200 && n > v.y && e > v.x);
});
test("Tätigkeits-Tags: Räume zählen getrennt von den Tätigkeiten", () => {
  const W = require("../taetig.js"), C = [{ id: "r1", wt: 1, n: "2/04", g: "raeume", h: 25 }], I = W.index(W.tags(C), C), S = W.sums(I, [{ job: "IT, 2/04", m: 60 }, { job: "Korrekturen, Lehrerzimmer, 2/04", m: 30 }, { job: "Computerraum", m: 10 }], w => w.m);
  A.deepEqual(S.G.map(g => [g.t.n, g.min]), [["IT", 60], ["Unterricht", 30]]); A.deepEqual(S.R.map(x => [x.t.n, x.min]), [["2/04", 90], ["Lehrerzimmer", 30], ["Computerraum", 10]]); A.equal(S.multi, false); A.equal(S.none, 10);
});
test("Rezepte aus einer PDF-Druckansicht: Spalten, Gruppen, Schritte, zweite Seite", () => {
  const R = require("../rezepte.js"), t = (s, x, y, h) => ({ s, x, y, w: s.length * h * 0.5, h });
  const p1 = [t("Prüfkuchen mit Guss", 258, 760, 21), t("Vegetarisch", 258, 735, 10), t("Zutaten", 34, 600, 16), t("Zubereitung", 258, 600, 16), t("Für 1 Portionen", 34, 580, 11.9), t("1 Std. 10 Min.", 265, 582, 11.9), t("Gesamtzeit", 265, 566, 10),
    t("Für den Teig:", 34, 550, 13.4), t("200 g", 42, 525, 11.9), t("Mehl", 90, 525, 11.9), t("100 g", 42, 505, 11.9), t("Butter", 90, 505, 11.9), t("Zimmertemperatur", 90, 492, 10.4), t("Für den Guss:", 34, 465, 13.4), t("50 g", 42, 440, 11.9), t("Butter", 90, 440, 11.9), t("2 Pck.", 42, 420, 11.9), t("Vanillezucker", 90, 420, 11.9),
    t("1", 265, 540, 10), t("Mehl und Butter zu einem Teig ver-", 286, 540, 11.9), t("kneten und kalt stellen.", 286, 525, 11.9), t("2", 265, 495, 10), t("Für den Guss die Butter schmelzen und", 286, 495, 11.9)];
  const p2 = [t("mit dem Vanillezucker verrühren.", 62, 780, 11.9), t("Hält sich drei Tage.", 34, 740, 11.9), t("Nährwerte pro Portion", 34, 690, 16), t("1.234 kcal", 34, 670, 11.9)];
  const r = R.fromPdf([p1, p2]); A.ok(r); A.equal(r.title, "Prüfkuchen mit Guss"); A.equal(r.por, 1); A.equal(r.min, 70); A.equal(r.kcal, 1234); A.deepEqual(r.tags, ["Vegetarisch"]); A.match(r.note, /drei Tage/);
  A.deepEqual(r.ing.map(z => [z.grp, z.q, z.u, z.n]), [["Für den Teig", 200, "g", "Mehl"], ["Für den Teig", 100, "g", "Butter (Zimmertemperatur)"], ["Für den Guss", 50, "g", "Butter"], ["Für den Guss", 2, "Pck.", "Vanillezucker"]]);
  A.deepEqual(R.plan(r).map(s => [s.x, s.z.map(z => z.a + " " + z.n)]), [["Mehl und Butter zu einem Teig verkneten und kalt stellen.", ["200 g Mehl", "100 g Butter (Zimmertemperatur)"]], ["Für den Guss die Butter schmelzen und mit dem Vanillezucker verrühren.", ["50 g Butter", "2 Pck. Vanillezucker"]]]);
  A.equal(R.fromPdf([[t("Rechnung", 34, 700, 16)]]), null); A.equal(R.fromPdf([]), null);
});
test("Rezepte: „außer“, erste N Zutaten und gleiche Zutat in zwei Gruppen", () => {
  const R = require("../rezepte.js"), q = (ing, st) => R.plan({ ing: R.ings(ing), steps: R.steps(st) }).map(s => s.z.map(z => (z.a + " " + z.n).trim()));
  A.deepEqual(q("300 g Mehl\n2 Eier\n100 ml Milch", "Die ersten zwei Zutaten mischen.\nAlles außer Milch wiegen."), [["300 g Mehl", "2 Eier"], []]);
  A.deepEqual(q("Für den Teig:\n70 g Zucker\n300 g Mehl\nFür die Füllung:\n130 g Zucker\n2 TL Zimt", "Mehl und Zucker mischen.\nZucker und Zimt über den Teig streuen."), [["300 g Mehl", "70 g Zucker"], ["130 g Zucker", "2 TL Zimt"]]);
});
test("Rezepte aus PDF: Zeilenende-Marke verklebt keine Zutaten, umbrochene Namen bleiben zusammen", () => {
  const R = require("../rezepte.js"), t = (s, x, y, h, eol) => ({ s, x, y, w: s.length * h * 0.5, h, eol: !!eol });
  const r = R.fromPdf([[t("Prüfkuchen", 258, 760, 21), t("Zutaten", 34, 600, 16), t("Zubereitung", 258, 600, 16), t("Für 4 Portionen", 34, 580, 11.9), t("200 g", 42, 525, 11.9), t("Mehl", 90, 525, 11.9, 1), t("3", 42, 505, 11.9), t("Eier", 90, 505, 11.9, 1), t("50 g", 42, 485, 11.9), t("Zucker, sehr", 90, 485, 11.9, 1), t("feiner", 90, 471, 11.9), t("1", 265, 540, 10), t("Alles verrühren.", 286, 540, 11.9)]]);
  A.deepEqual(r.ing.map(z => [z.q, z.u, z.n]), [[200, "g", "Mehl"], [3, "", "Eier"], [50, "g", "Zucker, sehr feiner"]]);
});
test("Fotoalbum: Namen hin und zurück, nichts Fremdes", () => {
  const M = require("../album.js"), t = new Date(2026, 11, 30, 5, 4, 25).getTime(), n = M.ton(t, "Husten/Niesen_x", "Didi", "a1b2"); A.equal(n, "TON_2026-12-30_05-04-25_Husten Niesen x_Didi_a1b2.jpg");
  A.deepEqual(M.parse(n), { k: "TON", d: "2026-12-30", t: "05-04-25", art: "Husten Niesen x", who: "Didi", dev: "a1b2" }); A.equal(M.parse(n.replace(".jpg", " (1).jpg")).dev, "a1b2");
  A.deepEqual(M.target(M.parse(n), "Kim"), { dir: ["Schlaf - Didi", "Aufnahmen"], name: "2026-12-30 05_04_25 Familien-App Husten Niesen x.wav" }); A.deepEqual(M.target(M.parse("TON_2026-12-27_22-38-33.jpg"), "Didi"), { dir: ["Schlaf - Didi", "Aufnahmen"], name: "2026-12-27 22_38_33 Familien-App.wav" });
  const b = M.parse(M.bon("2026-10-01", "Bäcker: Müller & Söhne", "0123456789ab", "Kim", "00ff")); A.deepEqual([b.k, b.n, b.h, b.who], ["BON", "Bäcker Müller Söhne", "01234567", "Kim"]); A.equal(M.target(b).name, "2026-10-01 Bäcker Müller Söhne 01234567.jpg");
  A.equal(M.parse(M.dat(t, "Didi", "a1b2").normalize("NFD")).k, "DAT"); ["IMG_20261230_050425.jpg", "TON_Urlaub.jpg", "TON_2026-12-30_05-04-25_Video.mp4", "TON_2026-12-30_05-04-25_x/../y_Didi_a1b2.jpg", "DAT_2026-12-30_05-04-25_Didi.jpg", "Screenshot_2026-12-30.jpg", "MTON_2026-12-30_05-04-25.jpg"].forEach(x => A.equal(M.parse(x), null, x));
  A.ok(M.okPath("Geld/Geld 2026.csv")); ["../x.csv", "Geld/../x.csv", "/x/y.csv", "C:/y.csv", "Geld/x.exe", "Geld/a/b.csv", "Geld/.x.csv", "x.csv"].forEach(x => A.ok(!M.okPath(x), x));
});
test("Fotoalbum: Inhalt prüfen, Paket und mehrere Geräte", () => {
  const M = require("../album.js"), w = Buffer.alloc(100); w.write("RIFF"); w.writeUInt32LE(92, 4); w.write("WAVE", 8); const B = new Uint8Array(w), T = { k: "TON" }; A.ok(M.whole(T, B)); A.ok(!M.whole(T, B.subarray(0, 80))); A.ok(!M.whole({ k: "BON" }, B)); A.ok(!M.whole({ k: "DAT" }, B));
  const p = M.wrap(3, "abc123", new Uint8Array(40).fill(7)); A.ok(M.whole({ k: "DAT" }, p)); const o = M.open(p); A.deepEqual([o.gz, o.enc, o.kid, o.body.length, o.body[0]], [true, true, "abc123", 40, 7]);
  const x = (d, t, dev) => ({ p: { d, t, who: "Didi", dev } }), X = [x("2026-12-30", "08-00-00", "aaaa"), x("2026-12-31", "08-00-00", "aaaa"), x("2026-12-31", "07-00-00", "bbbb"), x("2026-12-29", "07-00-00", "cccc")];
  A.deepEqual(M.plan(X, { "Didi|cccc": "2026-12-2907-00-00" }).map(y => y.s), ["2026-12-3107-00-00", "2026-12-3108-00-00"]);
  A.ok(M.owner(null, "a", "")); A.ok(M.owner({ dev: "a", kid: "" }, "a", "")); A.ok(!M.owner({ dev: "a", kid: "" }, "b", "")); A.ok(M.owner({ dev: "a", kid: "k" }, "b", "k")); A.ok(!M.owner({ dev: "a", kid: "k" }, "b", "")); A.equal(M.beside("Schlaf 2026 Didi.csv", "b1b1"), "Schlaf 2026 Didi (Gerät b1b1).csv");
  const now = Date.now(), old = now - 63 * 864e5; A.ok(M.due(old, 5, { ok: 1, b: 5 }, now)); A.ok(!M.due(old, 5, { b: 5 }, now)); A.ok(!M.due(old, 6, { ok: 1, b: 5 }, now)); A.ok(!M.due(now - 60 * 864e5, 5, { ok: 1, b: 5 }, now)); A.ok(!M.due(old, 5, undefined, now));
});

test("Fernschalten: In der Android-App verschickt der Java-Teil das Päckchen, im Browser geht es nicht", async () => {
  const F = require("../fern.js"), key = Buffer.alloc(32, 7).toString("base64"), out = [], alt = globalThis.fetch;
  globalThis.document = {}; globalThis.fetch = async (u, o) => new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('{"event":"open"}\n')); o.signal.addEventListener("abort", () => c.error(new Error("zu"))); } }));
  try {
    A.equal(F.can(), false); await A.rejects(F.link(key).ask({ b: "stand" }), e => e.code === "app");
    let antwort = { status: 403, body: "" }; globalThis.FamNative = { fernSend: (id, fach, text) => { out.push([fach, text]); setTimeout(() => F.native(Object.assign({ id }, antwort)), 0); } };
    A.equal(F.can(), true); const frage = async () => { const l = F.link(key); try { await l.ask({ b: "stand" }, 50); } catch (e) { return e; } finally { l.close(); } };
    let e = await frage(); A.equal(e.code, "server"); A.match(e.message, /403.*An deinem Internet liegt es nicht/);
    antwort = { err: true }; A.equal((await frage()).code, "netz"); antwort = { status: 429, body: '{"code":42908}' }; e = await frage(); A.equal(e.code, "voll"); A.match(e.message, /Tagesgrenze/);
    antwort = { status: 200, body: "{}" }; A.equal((await frage()).code, "stumm");
    A.ok(out.every(([f, t]) => /^sz[0-9a-f]{40}$/.test(f) && /^[A-Za-z0-9+/]+={0,2}$/.test(t)));
  } finally { delete globalThis.document; delete globalThis.FamNative; globalThis.fetch = alt; }
});
test("Stilregeln: eine Kennung aus einer Maske trifft nicht versehentlich eine andere", () => {
  const fs = require("fs"), dir = require("path").join(__dirname, ".."), css = fs.readFileSync(dir + "/style.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, ""), js = fs.readdirSync(dir).filter(f => /\.js$/.test(f)).map(f => fs.readFileSync(dir + "/" + f, "utf8"));
  const bare = new Set(); css.split("}").forEach(r => { const [sel, body] = r.split("{"); if (body && /position:\s*(absolute|fixed)/.test(body)) sel.split(",").forEach(x => { const m = x.trim().match(/^#([\w-]+)/); if (m) bare.add(m[1]); }); });
  bare.forEach(id => A.ok(js.reduce((n, t) => n + t.split('id="' + id + '"').length - 1, 0) < 2, "#" + id + " gibt es mehrfach"));
});

// ------------------------------------------------------------------ Essensplan mit einer Datei
const { planGuide } = require("../plan.js");
/** Kleiner Speicher wie in der App: Änderungen anwenden, dann mit dem neuen Stand weiterrechnen */
function kitchen(stock = [], today = "2027-01-09") {
  let n = 0; const S = {}, uid = () => "u" + ++n, all = t => Object.keys(S).filter(k => S[k].type === t).map(k => Object.assign({ id: k }, S[k].data));
  const put = o => { if (o.del) delete S[o.id]; else S[o.id] = JSON.parse(JSON.stringify({ type: o.type, data: o.data })); }; stock.forEach(d => put({ id: uid(), type: "stock", data: d }));
  const ctx = () => ({ today, now: Date.parse(today + "T12:00"), meals: all("meal"), recipes: all("recipe"), shop: all("shop"), stock: all("stock"), persons: 2 }), run = ops => ops.forEach(put);
  const K = { S, all, put, ctx, uid, run, plan: (p, C) => { const r = L.planImport(ctx(), L.parsePlan(typeof p === "string" ? p : JSON.stringify(p)), Object.assign({ rep: {}, rec: {}, home: {} }, C), uid); run(r.ops); return r; },
    change: ch => { const r = L.changeMeals(ctx(), ch, uid); run(r.ops); return r; }, list: () => all("shop").filter(x => !x.done).map(x => (L.fmtQ(x.q, x.u) + " " + x.n).trim()).sort(), meals: () => [...new Set(all("meal").map(m => m.date))].sort().flatMap(d => L.orderDay(all("meal").filter(m => m.date === d))),
    meal: t => all("meal").find(m => m.title === t && !m.cook), data: m => { const o = Object.assign({}, m); delete o.id; return o; } };
  return K;
}
const Z = (name, menge, einheit, x) => Object.assign({ name, menge, einheit }, x), MZ = (datum, mahlzeit, titel, zutaten, x) => Object.assign({ datum, mahlzeit, titel, zutaten }, x), PL = (mahlzeiten, x) => Object.assign({ format: "familie-essensplan", version: 2, id: "t", mahlzeiten }, x);
test("Plan: Obst und Süßes getrennt, freie Namen, mehrere Einträge im Feld, Reihenfolge der Datei", () => {
  const K = kitchen(); K.plan(PL([MZ("2027-01-11", "Obst", "Orange", [], { kcal: 85 }), MZ("2027-01-11", "Süßes", "Schokolade", [], { kcal: 55 }), MZ("2027-01-11", "Süßes", "Bananenbrot", [], { kcal: 210 }), MZ("2027-01-11", "Nach dem Sport", "Shake", []), MZ("2027-01-11", "Frühstück", "Brei", [])]));
  A.deepEqual(K.meals().map(m => [L.field(m), m.title, m.kcal || 0]), [["Obst", "Orange", 85], ["Süßes", "Schokolade", 55], ["Süßes", "Bananenbrot", 210], ["Nach dem Sport", "Shake", 0], ["Frühstück", "Brei", 0]]);
  K.all("meal").forEach(m => A.ok(["Frühstück", "Mittag", "Snack", "Abend"].includes(m.slot), "ältere Versionen kennen nur diese vier: " + m.slot));
  const o = K.meals()[0]; A.equal(L.field(Object.assign({}, o, { slot: "Abend" })), "Abend", "ein altes Gerät ändert slot, dann gilt dessen Wert");
});
test("Plan: erneutes Einlesen ersetzt die frühere Fassung, von Hand Eingetragenes bleibt", () => {
  const K = kitchen(); K.put({ id: "hand", type: "meal", data: { date: "2027-01-11", slot: "Abend", title: "Pizza bei Oma", ing: [], steps: [] } });
  const P = PL([MZ("2027-01-11", "Abend", "Suppe", [Z("Lauch", 2, "Stange")]), MZ("2027-01-12", "Abend", "Auflauf", [Z("Kartoffeln", 1, "kg")])]); const r = K.plan(P); A.equal(r.clash.length, 1); A.equal(r.clash[0].on, false);
  A.equal(K.all("meal").length, 3); K.plan(P); A.equal(K.all("meal").length, 3); A.deepEqual(K.list(), ["1 kg Kartoffeln", "2 Stange Lauch"]);
  P.mahlzeiten[1] = MZ("2027-01-12", "Abend", "Curry", [Z("Kichererbsen", 1, "Dose")]); const u = K.plan(P); A.ok(u.updated); A.deepEqual(K.meals().map(m => m.title).sort(), ["Curry", "Pizza bei Oma", "Suppe"]); A.deepEqual(K.list(), ["1 Dose Kichererbsen", "2 Stange Lauch"]);
  K.plan(P, { rep: { hand: true } }); A.ok(!K.S.hand, "nur mit Haken");
});
test("Plan: Speisekammer mit anderen Einheiten, ca., unklar und abgelaufen", () => {
  const K = kitchen([{ n: "Kartoffeln", q: 400, u: "g" }, { n: "Orangen", q: 5, u: "Stück" }, { n: "Milch", q: 2, u: "l", exp: "2027-01-01" }, { n: "Reis", q: 1, u: "kg" }, { n: "Kichererbsen", q: 1, u: "Dose" }]);
  const r = K.plan(PL([MZ("2027-01-11", "Mittag", "A", [Z("Kartoffeln", 1, "kg"), Z("Orangen", 0.91, "kg"), Z("Milch", 500, "ml"), Z("Basmatireis", 200, "g")]), MZ("2027-01-12", "Mittag", "B", [Z("Kichererbsen", 1, "Dose", { hinweis: "abgetropft" })]), MZ("2027-01-13", "Mittag", "C", [Z("Kichererbsen", 1, "Dose")])]));
  const q = n => r.list.find(z => L.fold(z.n).includes(n)); A.equal(L.fmtQ(q("kartoffel").q, q("kartoffel").u), "0,6 kg"); A.ok(!q("orange"), "0,91 kg sind etwa fünf Stück"); A.ok(q("milch"), "Abgelaufenes zählt nicht"); A.equal(q("kichererbsen").q, 1, "die eine Dose wird nicht zweimal verrechnet");
});
test("Plan: glutenfrei wird strikt verglichen", () => {
  const P = h => PL([MZ("2027-01-11", "Frühstück", "Brei", [Z("Haferflocken", 300, "g", h ? { hinweis: "glutenfrei" } : {})])]);
  let K = kitchen([{ n: "Haferflocken", q: 500, u: "g" }]); K.plan(P(true)); A.equal(K.list().length, 1); A.equal(K.all("shop")[0].note, "glutenfrei");
  K = kitchen([{ n: "Haferflocken glutenfrei", q: 500, u: "g" }]); K.plan(P(true)); A.deepEqual(K.list(), []);
});
test("Plan: nichts doppelt einkaufen, Ändern und Löschen passt die offene Menge an", () => {
  const K = kitchen(); K.put({ id: "s", type: "shop", data: { n: "Zwiebeln", q: 3, u: "Stück", d: "Obst & Gemüse" } }); K.plan(PL([MZ("2027-01-11", "Abend", "Suppe", [Z("Zwiebeln", 2, "Stück"), Z("Lauch", 2, "Stange")])]));
  const ids = [K.meal("Suppe").id]; A.deepEqual(L.missing(K.ctx(), ids).filter(z => z.on), [], "steht schon auf der Liste"); const lauch = K.all("shop").find(x => x.n === "Lauch");
  K.put({ id: lauch.id, type: "shop", data: Object.assign(K.data(lauch), { done: 1, doneAt: Date.parse("2027-01-09") }) }); A.deepEqual(L.missing(K.ctx(), ids).filter(z => z.on), [], "gekauft zählt auch");
  const m = K.meal("Suppe"); K.change({ [m.id]: Object.assign(K.data(m), { ing: m.ing.map(z => /Zwiebel/.test(z.n) ? Object.assign({}, z, { q: 4 }) : z) }) }); A.deepEqual(K.list(), ["7 Stück Zwiebeln"]);
  K.change({ [m.id]: null }); A.deepEqual(K.list(), ["3 Stück Zwiebeln"], "von Hand Eingetragenes bleibt"); A.ok(K.S[lauch.id], "Abgehaktes bleibt");
});
test("Plan: einmal kochen, mehrmals essen", () => {
  const soup = { titel: "Linsensuppe", portionen: 4, zutaten: [Z("Rote Linsen", 300, "g")], schritte: [{ text: "Kochen" }] }, E = d => ({ datum: d, mahlzeit: "Mittag", rezept: "Linsensuppe", portionen: 2 }), K = kitchen();
  K.plan(PL([E("2027-01-11"), E("2027-01-12")], { rezepte: [soup], kochen: [{ datum: "2027-01-10", rezept: "Linsensuppe", portionen: 4 }] })); const pot = K.all("meal").find(m => m.cook);
  A.deepEqual(K.list(), ["300 g Rote Linsen"]); A.equal(pot.date, "2027-01-10"); A.equal(K.all("recipe").length, 1); K.all("meal").filter(m => !m.cook).forEach(m => { A.equal(m.from, pot.id); A.equal(m.rid, K.all("recipe")[0].id); });
  const k2 = kitchen(); k2.plan(PL([E("2027-01-11")], { rezepte: [soup] })); A.deepEqual(k2.list(), ["150 g Rote Linsen"], "ohne Kochtag nach Portionen");
  const two = K.plan(PL([E("2027-01-18")], { id: "zwei", rezepte: [soup] })); A.equal(two.recipes[0].st, "gleich"); A.equal(K.all("recipe").length, 1);
});
test("Plan: Variante umschalten ändert Kalorien und Liste", () => {
  const K = kitchen(); K.plan(PL([MZ("2027-01-11", "Frühstück", "Brei", [Z("Haferflocken", 100, "g")], { kcal: 400, variante: "Brei", alternativen: [{ name: "Stullen", titel: "Stullen", kcal: 480, zutaten: [Z("Brot", 4, "Scheibe")] }] })]));
  const m = K.meal("Brei"); A.match(K.list()[0], /Haferflocken/); K.change({ [m.id]: L.pickVar(K.data(m), 1) }); const s = K.meal("Stullen"); A.equal(s.kcal, 480); A.equal(s.id, m.id); A.equal(K.list().length, 1); A.match(K.list()[0], /Brot/);
  K.change({ [m.id]: L.pickVar(K.data(s), 0) }); A.equal(K.meal("Brei").kcal, 400); A.match(K.list()[0], /Haferflocken/);
  const H = kitchen(), P = JSON.parse(planGuide().match(/```json\n([\s\S]*?)```/)[1]), k = L.planImport(H.ctx(), L.parsePlan(JSON.stringify(P)), { rep: {}, rec: {}, home: {} }, H.uid).ask[0].k; H.plan(P, { home: { [k]: true } }); const zimt = () => H.list().some(x => /Zimt/.test(x)); A.ok(zimt());
  const b = H.meal("Porridge"); H.change({ [b.id]: L.pickVar(H.data(b), 1) }); A.ok(!zimt()); H.change({ [b.id]: L.pickVar(H.data(H.meal("Stullen mit Käse")), 0) }); A.ok(zimt(), "als fehlend angetippt bleibt fehlend");
});
test("Plan: altes Format geht weiter, Formatbeschreibung ist gültig", () => {
  const K = kitchen([], "2026-12-20"); K.plan('Hier:\n```json\n{"mahlzeiten":[{"datum":"2026-12-28","mahlzeit":"Abend","titel":"Suppe","kcal":450,"zutaten":[{"name":"Lauch","menge":2,"einheit":"Stange","abteilung":"Obst & Gemüse"}],"zubereitung":["Schneiden"]}],"einkauf":[{"name":"Lauch","menge":2,"einheit":"Stange","abteilung":"Obst & Gemüse"}]}\n```');
  A.equal(K.meal("Suppe").steps[0], "Schneiden"); A.deepEqual(K.list(), ["2 Stange Lauch"]);
  const p = L.parsePlan(planGuide()); A.deepEqual(p.bad, []); A.equal(p.meals.length, 5); A.equal(p.recipes.length, 2); A.equal(p.cooks.length, 1); A.equal(p.newer, false); const G = kitchen(), r = G.plan(planGuide()); A.deepEqual(r.warn, []); A.equal(r.list.length, 5); A.deepEqual(r.ask.map(z => z.n), ["Zimt"]);
  A.equal(require("fs").readFileSync(require("path").join(__dirname, "../FORMAT-ESSENSPLAN.md"), "utf8"), planGuide());
});
