/* Erfundene Beispieldaten zum Ausprobieren, ohne Verbindung zu Google. */
window.familieDemo = function (L, t) {
  "use strict";
  const items = {}, events = [], hist = [], iso = (k, h) => new Date(k + "T" + h).toISOString(); let n = 0;
  const add = (type, data, id) => { items[id || "d" + (++n)] = { type, data }; };
  add("person", { name: "Robin", color: "#0f766e", pos: 0 }, "p1"); add("person", { name: "Kim", color: "#c2410c", pos: 1 }, "p2"); add("person", { name: "Mika", color: "#1d6fb8", kid: true, pos: 2 }, "p3");
  add("cfg", { cals: { robin: { on: true, who: "p1" }, kim: { on: true, who: "p2" }, familie: { on: true } }, loadLimit: 4 }, "cfg");
  const ev = (d, a, b, title, cal, loc) => events.push({ id: "e" + (++n), cal, t: title, ad: !a, s: a ? iso(L.addDays(t, d), a) : L.addDays(t, d), e: a ? iso(L.addDays(t, d), b) : L.addDays(t, d + 1), loc });
  const m = L.diff(t, L.addDays(L.monday(t), 7));
  ev(0, "09:00", "10:30", "Besprechung Projektstart", "robin"); ev(0, "16:00", "17:00", "Schwimmkurs Mika", "familie", "Hallenbad"); ev(1, "18:00", "19:30", "Elternabend", "kim", "Schule"); ev(2, null, null, "Papiertonne", "familie");
  ev(m, "09:00", "12:00", "Fortbildung", "robin"); ev(m + 1, "14:00", "17:00", "Konferenz", "robin"); ev(m + 1, "15:00", "16:00", "Zahnarzt Mika", "familie"); ev(m + 2, "18:30", "20:30", "Meeting mit dem Vorstand", "robin"); ev(m + 3, "08:00", "13:00", "Dienstreise Leipzig", "robin"); ev(m + 5, "15:00", "18:00", "Kindergeburtstag", "familie");
  ev(-12, "19:00", "22:00", "Kochen mit Jule", "familie");
  [[-75, "Wandern mit Sam"], [-130, "Kino mit Sam"], [-190, "Grillen bei Sam"], [-40, "Jule zum Kaffee"]].forEach(x => hist.push({ t: x[1], s: L.addDays(t, x[0]), e: L.addDays(t, x[0]), ad: true }));
  add("friend", { name: "Sam", every: 42 }); add("friend", { name: "Jule", every: 28 }); add("friend", { name: "Familie Berger", words: "Bergers", every: 91, last: L.addDays(t, -60) });
  [["Milch", 2, "l", "Kühlregal"], ["Joghurt", 500, "g", "Kühlregal"], ["Tomaten", 6, "Stück", "Obst & Gemüse"], ["Zwiebeln", 1, "Netz", "Obst & Gemüse"], ["Rote Linsen", 1, "Packung", "Trockenes & Konserven"], ["Spülmittel", null, "", "Drogerie & Haushalt"]].forEach(x => add("shop", { n: x[0], q: x[1], u: x[2], d: x[3], done: false }));
  add("shop", { n: "Brot", q: 1, u: "", d: "Backen", done: true, doneAt: Date.now() });
  add("todo", { title: "Paket zur Post bringen", due: t, who: "p1", done: false }); add("todo", { title: "Geschenk für den Kindergeburtstag", due: L.addDays(t, 4), who: "p2", done: false }); add("todo", { title: "Stromzähler ablesen", due: null, done: false });
  add("chore", { title: "Bad putzen", every: 7, who: ["p1", "p2"], last: L.addDays(t, -8), lastBy: "p2" }); add("chore", { title: "Bettwäsche wechseln", every: 14, who: ["p1", "p2"], last: L.addDays(t, -9), lastBy: "p1" }); add("chore", { title: "Blumen gießen", every: 4, who: ["p3"], last: L.addDays(t, -2), lastBy: "p3" });
  const meal = (d, slot, title, kcal, ing, steps) => add("meal", { date: L.addDays(t, d), slot, title, kcal, por: 3, ing: (ing || []).map(z => ({ n: z[0], q: z[1], u: z[2], d: z[3] })), steps: steps || [] });
  meal(0, "Frühstück", "Haferbrei mit Beeren", 420); meal(0, "Abend", "Rote-Linsen-Dal mit Reis", 630, [["Rote Linsen", 200, "g", "Trockenes & Konserven"], ["Basmatireis", 180, "g", "Trockenes & Konserven"], ["Kokosmilch", 1, "Dose", "Trockenes & Konserven"], ["Zwiebeln", 2, "Stück", "Obst & Gemüse"]], ["Reis kochen.", "Zwiebeln andünsten, Linsen und Kokosmilch dazugeben und 20 Minuten köcheln lassen."]);
  meal(1, "Abend", "Kartoffelsuppe", 480, [["Kartoffeln", 800, "g", "Obst & Gemüse"], ["Lauch", 1, "Stange", "Obst & Gemüse"]]); meal(2, "Abend", "Ofengemüse mit Feta", 560, [["Feta", 200, "g", "Kühlregal"], ["Paprika", 3, "Stück", "Obst & Gemüse"], ["Zwiebeln", 2, "Stück", "Obst & Gemüse"]]);
  return { conn: null, me: "p1", items, events, hist, out: [], synced: Date.now(), cals: [{ id: "robin", name: "Robin", rw: true, primary: true }, { id: "kim", name: "Kim", rw: true }, { id: "familie", name: "Familie", rw: true, color: "#6d4bb5" }] };
};
