"use strict";
/* Sicherung am Computer: schreibt lesbare Textdateien und eine vollständige Sicherungsdatei in einen selbst gewählten Ordner, zum Beispiel in OneDrive. Den Ordner gibt der Browser frei, hochgeladen wird er von OneDrive selbst. */
const BACKUP = (() => {
  const KEY = "familie-sicherung", MARK = "Diese Datei schreibt die Familien-App bei jeder Sicherung neu.", NL = "\r\n";
  let dir = null, running1 = false, info = {}; try { info = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* neu beginnen */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(info)); } catch (e) { /* Speicher voll */ } }, can = () => !NATIVE && !!window.showDirectoryPicker;

  // ---------------------------------------------------------------- Ordner merken (der Browser speichert ihn nur in seiner Datenbank)
  const db = () => new Promise((ok, no) => { const r = indexedDB.open(KEY, 1); r.onupgradeneeded = () => r.result.createObjectStore("o"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const store = async (mode, f) => { const d = await db(); try { return await new Promise((ok, no) => { const q = f(d.transaction("o", mode).objectStore("o")); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }); } finally { d.close(); } };
  const allowed = async ask => { const o = { mode: "readwrite" }; if (!dir) return false; if (await dir.queryPermission(o) === "granted") return true; return ask ? await dir.requestPermission(o) === "granted" : false; };

  // ---------------------------------------------------------------- Texte
  const D = k => k ? k.split("-").reverse().join(".") : "", eur = c => E(c), file = s => String(s).replace(/[\\/:*?"<>|\x00-\x1f]+/g, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "").slice(0, 80) || "Ohne Namen";
  const tg = n => n === 1 ? "1 Tag" : n + " Tage", bul = (a, none) => a.length ? a.map(x => "- " + x) : [none || "- nichts eingetragen"], join1 = (...a) => a.filter(x => x != null && x !== "").join(", "), H1 = t => ["", t, "=".repeat(t.length)], names = a => (a || []).map(pname).filter(Boolean).join(", ");
  const yearsOf = (...lists) => [...new Set(lists.flat().map(x => (x.d || "").slice(0, 4)).filter(Boolean))].sort();
  function files() {
    const F = [], add = (dir, name, L1) => F.push({ dir, name: file(name) + ".txt", text: L1.join(NL) + NL }), C = context(), t = today(), W = all("work").filter(w => !isOpen(w)), P = adults().map(p => ({ id: p.id, n: p.name })), known = new Set(P.map(p => p.id)), gem = { id: null, n: "gemeinsam" }, mine = (x, p) => p.id ? x.who === p.id : !known.has(x.who);
    // Feste Posten zählen je Fälligkeit, deshalb Monat für Monat über L.money
    const y1 = +t.slice(0, 4), firstBill = C.bills.map(b => +(b.due || t).slice(0, 4)), Y = [...new Set(yearsOf(C.money).concat(...firstBill.map(a => Array.from({ length: Math.max(0, y1 - a + 1) }, (_, i) => String(a + i)))))].filter(y => +y <= y1 && +y > 2000).sort();
    const book = {}; Y.forEach(y => { book[y] = []; for (let i = 1; i <= 12; i++) book[y].push(...L.money(C, y + "-" + String(i).padStart(2, "0")).list.filter(x => x.d <= t)); book[y].sort((a, b) => a.d < b.d ? -1 : 1); });

    cars().forEach(c => add("Auto", c.n, ["Auto: " + join1(c.n, c.plate)].concat(c.note ? ["", c.note] : [], H1("Fristen"), bul((c.due || []).slice().sort((a, b) => a.d < b.d ? -1 : 1).map(u => dueName(u) + ": " + dueText(u) + (u.every ? " (" + (AGAIN.find(a => a[0] === u.every) || [0, "alle " + u.every + " Monate"])[1] + ")" : "") + (u.note ? ", " + u.note : ""))),
      H1("Erledigt"), bul((c.log || []).map(x => D(x.d) + " " + x.n + (x.c ? ", " + eur(x.c) : ""))), Y.slice().reverse().flatMap(y => { const K = carCosts(c.id, y); return K.sum ? H1("Kosten " + y + ": " + eur(K.sum)).concat(K.by.map(k => k[0] + ": " + eur(k[1])), "", K.list.map(x => D(x.d) + "  " + (x.t || x.cat) + "  " + eur(x.c))) : []; }))));

    P.concat(gem).forEach(p => {
      const money = C.money.filter(x => mine(x, p)), bills = C.bills.filter(x => mine(x, p)), w = p.id ? W.filter(x => x.who === p.id) : [];
      [...new Set(Y.concat(yearsOf(w)))].forEach(y => {
        const T = L.taxYear(Object.assign({}, C, { money, bills }), y), r = L.workYear(w, +y); if (!T.groups.length && !r.days) return;
        add("Steuer", "Steuer " + y + " " + p.n, ["Steuer " + y + ", " + p.n].concat(r.days ? H1("Arbeitstage").concat(["Tage mit Arbeit: " + r.days + ", zusammen " + L.hm(r.min)], r.erste ? ["Fahrten zur ersten Tätigkeitsstätte: " + tg(r.erste) + ", " + eur(r.ersteC) + (r.noKm ? " (bei " + r.noKm + " fehlt die Entfernung)" : "")] : [], r.homeAll ? ["Homeoffice-Pauschale: " + tg(r.home) + ", " + eur(r.homeC)] : [], r.aus ? ["Auswärts: " + tg(r.aus) + ", Fahrten " + eur(r.kmC) + ", Verpflegung " + eur(r.mealC)] : [], ["Überschlag mit den Pauschalen, keine Steuerberatung."]) : [],
          H1("Markierte Ausgaben: " + eur(T.c)), T.groups.length ? T.groups.flatMap(g => ["", g.n + ", " + g.area + ": " + eur(g.c)].concat(g.list.map(x => "- " + join1(D(x.d) + " " + (x.t || x.cat), eur(x.part) + (x.txp != null && x.txp < 100 ? " (" + x.txp + " % von " + eur(x.c) + ")" : ""), "Beleg: " + (x.bl || "offen"), (x.pos || []).length ? "Posten: " + posText(x.pos) : "", x.note)))) : ["- nichts markiert"]));
      });
      yearsOf(w).forEach(y => { const X = w.filter(x => x.d.slice(0, 4) === y).sort((a, b) => a.d + (a.a || "") < b.d + (b.a || "") ? -1 : 1);
        add("Arbeit", "Arbeitszeiten " + y + " " + p.n, ["Arbeitszeiten " + y + ", " + p.n, "Zusammen: " + L.hm(X.reduce((a, x) => a + L.workMin(x), 0))].concat(...[...new Set(X.map(x => x.d.slice(0, 7)))].map(m => H1(mName(m)).concat(X.filter(x => x.d.slice(0, 7) === m).map(x => "- " + L.WD[L.wday(x.d)] + " " + D(x.d) + "  " + join1(x.a && x.b ? x.a + " bis " + x.b + (+x.pause ? " (Pause " + x.pause + " Min)" : "") : "", L.workMin(x) ? L.hm(L.workMin(x)) : "ohne Uhrzeit", x.ort + " (" + L.KINDW[x.kind] + ")", x.job, x.zweck, x.extra ? "extra hingefahren" : "", x.km ? String(x.km).replace(".", ",") + " km" + (x.kind === "erste" ? " einfach" : " gefahren") : "", x.h8 ? "über 8 Stunden weg" : "", x.note)))))); });
    });

    Y.forEach(y => { if (!book[y].length) return; const out = book[y].filter(x => !x.in), inn = book[y].filter(x => x.in), sum = a => a.reduce((s, x) => s + x.c, 0);
      add("Geld", "Geld " + y, ["Einnahmen und Ausgaben " + y, "Einnahmen: " + eur(sum(inn)), "Ausgaben: " + eur(sum(out))].concat(H1("Ausgaben nach Bereich"), L.CATS.map(c => [c, sum(out.filter(x => x.cat === c))]).filter(c => c[1]).map(c => c[0] + ": " + eur(c[1])), ...[...new Set(book[y].map(x => x.d.slice(0, 7)))].map(m => H1(mName(m)).concat(book[y].filter(x => x.d.slice(0, 7) === m).map(x => "- " + join1(D(x.d) + " " + (x.t || x.cat), (x.in ? "+" : "") + eur(x.c), x.in ? "Einnahme" : x.cat, pname(x.who), (x.pos || []).length && !x.tx ? "Posten: " + posText(x.pos) : "")))))); });
    if (C.bills.length || C.budgets.length || all("goal").length) add("Geld", "Feste Posten, Budgets und Sparziele", ["Feste Posten, Budgets und Sparziele"].concat(H1("Feste Posten"), bul(C.bills.map(b => join1(b.t, (b.in ? "+" : "") + eur(b.c), (EVERY.find(e => e[0] === +b.every) || [0, ""])[1], "erstmals " + D(b.due), b.end ? "bis " + D(b.end) : "", pname(b.who)))), H1("Budgets im Monat"), bul(C.budgets.map(b => b.cat + ": " + eur(b.c))), H1("Sparziele"), bul(all("goal").map(g => join1(g.t, "Ziel " + eur(g.target), "bisher " + eur(L.goal(g, C.money, t).saved), g.by ? "bis " + D(g.by) : "")))));

    // Nur Monate, die der Abgleich vollständig enthält; frühere Dateien bleiben unverändert liegen
    if (S.events.length) { const from = L.addDays(t, -44), to = L.addDays(t, 199), cal = id => (S.cals.find(c => c.id === id) || {}).name || ""; let m = from.slice(8) === "01" ? from.slice(0, 7) : L.mAdd(from.slice(0, 7), 1);
      for (; monEnd(m + "-01") <= to; m = L.mAdd(m, 1)) { const X = S.events.filter(e => L.evFrom(e) <= monEnd(m + "-01") && L.evTo(e) >= m + "-01").sort((a, b) => L.evFrom(a) + (a.ad ? "" : a.s) < L.evFrom(b) + (b.ad ? "" : b.s) ? -1 : 1); if (X.length) add("Kalender", "Termine " + m, ["Termine im " + mName(m), ""].concat(X.map(e => "- " + L.WD[L.wday(L.evFrom(e))] + " " + D(L.evFrom(e)) + (L.evTo(e) !== L.evFrom(e) ? " bis " + D(L.evTo(e)) : "") + "  " + join1(e.ad ? "" : time(e.s) + " bis " + time(e.e), e.t, e.loc, cal(e.cal), e.desc ? e.desc.replace(/\s+/g, " ") : "")))); } }

    const ing = z => [L.fmtQ(z.q, z.u), z.n].filter(Boolean).join(" "), meals = all("meal"); [...new Set(meals.map(m => (m.date || "").slice(0, 7)).filter(Boolean))].forEach(m => add("Essen", "Essensplan " + m, ["Essensplan " + mName(m), ""].concat(meals.filter(x => x.date.slice(0, 7) === m).sort((a, b) => a.date + L.SLOTS.indexOf(a.slot) < b.date + L.SLOTS.indexOf(b.slot) ? -1 : 1).map(x => "- " + D(x.date) + " " + x.slot + ": " + x.title))));
    const seen = {}, R = all("recipe").concat(meals.filter(m => (m.ing || []).length)).filter(r => { const k = L.norm(r.title || r.t || r.n); return k && !seen[k] && (seen[k] = 1); }).sort((a, b) => (a.title || "").localeCompare(b.title || "", "de")); if (R.length) add("Essen", "Rezepte", ["Rezepte"].concat(...R.map(r => H1(r.title || r.t || r.n).concat(r.por ? ["Für " + r.por + " Portionen"] : [], bul((r.ing || []).map(ing)), (r.steps || []).map((s, i) => i + 1 + ". " + s)))));
    const st = all("stock").filter(s => s.q > 0); if (st.length) add("Essen", "Speisekammer", ["Speisekammer"].concat(...L.PLACES.map(p => H1(p).concat(bul(st.filter(s => s.place === p).sort((a, b) => a.n.localeCompare(b.n, "de")).map(s => join1(s.n, L.fmtQ(s.q, s.u), s.exp ? "haltbar bis " + D(s.exp) : "")))))));
    const sh = all("shop").filter(s => !s.done), td = all("todo"), ch = all("chore"); if (sh.length || td.length || ch.length || rems().length) add("Listen", "Einkauf, To-dos und Haushalt", ["Einkauf, To-dos, Erinnerungen und Haushalt"].concat(H1("Einkaufsliste"), bul(sh.map(ing)), H1("To-dos"), bul(td.filter(x => !x.done).map(x => join1(x.title, x.due ? "bis " + D(x.due) : "", pname(x.who)))), H1("Erinnerungen"), bul(rems().map(r => join1(r.t, D(r.d) + " " + r.h + " Uhr", remText(r), pname(r.who), r.note))), H1("Haushalt"), bul(ch.map(c => join1(c.title, "alle " + c.every + " Tage", names(Array.isArray(c.who) ? c.who : [c.who]), c.last ? "zuletzt " + D(c.last) : "")))));
    const Pl = plants(); if (Pl.length) add("Pflanzen", "Zimmerpflanzen", ["Zimmerpflanzen, " + Pl.length].concat(...Pl.map(p => { const o = p.pot || {}, W = (p.w || []).filter(x => x.s !== "x"), lab = (a, v) => v ? (a.find(z => z[0] === v) || [0, ""])[1] : ""; return H1(p.n).concat([join1((PF.spOf(p) || {}).n, p.lat || (PF.spOf(p) || {}).lat, p.place)].filter(Boolean), W.length ? ["Zuletzt gegossen: " + W.slice(-8).map(x => D(x.d)).join(", ")] : [], [["Topf: " + join1(o.cm ? nq(o.cm) + " cm" : "", lab(PF.MAT, o.m), lab(PF.FILL, o.fill), o.hole === "nein" ? "ohne Loch" : o.hole === "ja" ? "mit Loch" : "", o.rep ? "umgetopft " + D(o.rep) : "", (o.st || []).map(k => lab(PF.STATE, k)).join(", "))].filter(t => t !== "Topf: ")][0], (p.log || []).map(l => "- " + D(l.d) + " " + l.t), p.note ? [p.note] : []); })));
    const I = all("inv"); if (I.length) add("Inventar", "Inventar", ["Inventar, " + I.length + (I.length === 1 ? " Sache" : " Sachen")].concat(...invKinds().filter(k => I.some(x => x.kind === k)).map(k => H1(k).concat(I.filter(x => x.kind === k).sort((a, b) => a.n.localeCompare(b.n, "de")).map(x => "- " + join1(x.n, x.by, x.year, x.q !== 1 ? "Anzahl " + nq(x.q) : "", x.place, x.c ? "Wert " + eur(x.c) : "", x.code ? "Nummer " + x.code : "", x.note))))));
    const Fr = all("friend"); if (Fr.length) add("Freunde und Familie", "Kontakte", ["Freunde und Familie", ""].concat(Fr.sort((a, b) => a.name.localeCompare(b.name, "de")).map(f => "- " + join1(f.name, f.talk ? "Kontakt alle " + f.talk + " Tage" : "", f.tlast ? "zuletzt gesprochen " + D(f.tlast) : "", f.every ? "Treffen alle " + f.every + " Tage" : "", f.last ? "zuletzt gesehen " + D(f.last) : ""))));
    return F;
  }
  /** Alles zum Wiederherstellen, ohne Verbindungsdaten und ohne die verschlüsselten Gesundheitsfreigaben */
  const items = () => Object.fromEntries(Object.entries(S.items).filter(x => x[1].type !== "share"));
  const full = () => JSON.stringify({ app: "Familien-App", hinweis: MARK, version: 1, tag: today(), items: items() }, null, 1);

  // ---------------------------------------------------------------- Schreiben
  const body = s => s.replace(/^\ufeff/, "").split(/\r?\n/).filter(l => !/^Stand: |^ "tag": /.test(l)).join("\n");
  /** Eigene Dateien werden erneuert, wenn sich etwas geändert hat. Eine fremde Datei gleichen Namens bleibt unberührt. */
  async function write(d, name, text) {
    let h = null; for (const n of [name, name.replace(/(\.\w+)$/, " (Familien-App)$1")]) { let old = null; try { old = await (await (await d.getFileHandle(n)).getFile()).text(); } catch (e) { if (e.name !== "NotFoundError") throw e; } if (old == null || old.includes(MARK) || !old.trim()) { if (old != null && body(old) === body(text)) return false; h = await d.getFileHandle(n, { create: true }); break; } }
    if (!h) throw new Error("In „" + name + "“ steht schon etwas anderes."); const w = await h.createWritable(); try { await w.write(text); await w.close(); } catch (e) { try { await w.abort(); } catch (x) { /* schon zu */ } throw e; } return true;
  }
  async function run(manual) {
    if (running1 || DEMO) return; running1 = true; paint("Wird gesichert …");
    try {
      if (!await allowed(manual)) { if (manual) throw new Error("Der Browser darf nicht in den Ordner schreiben. Tippe noch einmal auf „Jetzt sichern“ und erlaube es."); return; }
      if (manual && S.conn) await sync();
      const n = Object.keys(items()).length; if (!n) throw new Error("Hier ist noch nichts eingetragen, was sich sichern lässt."); 
      // Schutz: Ist plötzlich viel weniger da, soll das die gute Sicherung nicht still ersetzen
      if (info.n > 20 && n < info.n / 2 && !(manual && confirm("Hier sind nur noch " + n + " Einträge, bei der letzten Sicherung waren es " + info.n + ". Trotzdem sichern?"))) { if (!manual) info.err = "Es sind viel weniger Einträge da als beim letzten Mal. Bitte prüfe das und sichere dann von Hand."; return; }
      const F = files(), stamp = D(today()) + ", " + time(new Date()) + " Uhr"; let done = 0; const bad = [];
      for (const f of F) { try { const L1 = f.text.split(NL), t = "\ufeff" + [L1[0], "Stand: " + stamp, MARK, "Eigene Notizen gehören in eine andere Datei."].concat(L1.slice(1)).join(NL); if (await write(await dir.getDirectoryHandle(f.dir, { create: true }), f.name, t)) done++; } catch (e) { if (e.name === "NotAllowedError") throw e; bad.push(f.dir + "/" + f.name); } }
      const j = "Familie-Sicherung " + today().slice(0, 7) + ".json"; if (await write(await dir.getDirectoryHandle("Sicherung", { create: true }), j, full())) done++;
      Object.assign(info, { at: Date.now(), n, files: F.length + 1, err: bad.length ? "Nicht geschrieben: " + bad.slice(0, 3).join(", ") + (bad.length > 3 ? " und " + (bad.length - 3) + " weitere" : "") + ". Ist die Datei gerade geöffnet?" : "" });
      if (manual) toast(bad.length ? info.err : S.conn && S.err ? "Gesichert, aber mit dem letzten Stand dieses Computers: " + S.err : done ? "Gesichert, " + (done === 1 ? "eine Datei" : done + " Dateien") + " erneuert" : "Alles war schon gesichert", 6000);
    } catch (e) {
      info.err = e.name === "NotFoundError" ? "Den Ordner gibt es nicht mehr. Bitte wähle ihn neu." : e.name === "NotAllowedError" ? "Der Browser darf nicht in den Ordner schreiben." : e.message || "Das Sichern hat nicht geklappt."; if (manual) toast(info.err, 6000);
    } finally { keep(); running1 = false; if (V.sub === "sicherung" && $("modal").classList.contains("hidden")) render(); }
  }
  const paint = t => { if ($("sb1")) { $("sb1").textContent = t; } if ($("sb2")) $("sb2").disabled = true; };
  async function choose() {
    try { const d = await showDirectoryPicker({ id: "familie-sicherung", mode: "readwrite", startIn: "documents" }); dir = d; info = { name: d.name, auto: info.auto !== false }; keep(); await store("readwrite", o => o.put(d, "dir")); await run(true); }
    catch (e) { if (e.name !== "AbortError") toast("Dieser Ordner lässt sich nicht freigeben. Nimm am besten einen eigenen Unterordner in OneDrive.", 7000); render(); }
  }
  /** Nach jedem Abgleich: einmal am Tag von selbst, sofern der Browser den Ordner dauerhaft freigegeben hat */
  async function tick() { if (!can() || DEMO || !dir || info.auto === false || running1 || info.at && L.keyOf(new Date(info.at)) === today()) return; if (await allowed(false)) run(false); }
  async function start() { if (!can() || !info.name) return; try { dir = await store("readonly", o => o.get("dir")) || null; } catch (e) { dir = null; } render(); tick(); }
  const age = () => info.at ? L.diff(L.keyOf(new Date(info.at)), today()) : null;
  const card = () => can() && dir && !DEMO && age() > 6 ? `<section class="hint"><h3>Die letzte Sicherung ist ${age()} Tage alt</h3><div class="row"><button class="btn small main" data-sb>Jetzt sichern</button></div></section>` : "";

  // ---------------------------------------------------------------- Zurückholen
  function restore(inp) {
    const f = inp.files[0]; inp.value = ""; if (!f) return; f.text().then(txt => {
      let o; try { o = JSON.parse(txt.replace(/^\ufeff/, "")); } catch (e) { /* unten gemeldet */ } if (!o || o.app !== "Familien-App" || !o.items) return toast("Das ist keine Sicherungsdatei der Familien-App", 5000);
      const merged = new Set(persons().flatMap(p => p.was || [])), N = { person: "Personen", cfg: "Autos, Pflanzen, Jubiläen und Erinnerungen", shop: "Einkauf", todo: "To-dos", chore: "Haushalt", meal: "Essensplan", recipe: "Rezepte", friend: "Freunde und Familie", money: "Ausgaben und Einnahmen", bill: "Feste Posten", budget: "Budgets", goal: "Sparziele", stock: "Speisekammer", use: "Verbrauch", dish: "Gekochtes", alias: "Gelerntes vom Bon", work: "Arbeitszeiten", inv: "Inventar" };
      const X = Object.keys(o.items).filter(k => /^[A-Za-z0-9_-]{1,64}$/.test(k) && k !== "cfg" && !S.items[k] && !merged.has(k)).map(k => ({ id: k, type: o.items[k].type, data: o.items[k].data })).filter(x => N[x.type] && x.data && typeof x.data === "object"), T = [...new Set(X.map(x => x.type))];
      if (!X.length) return toast("Aus dieser Sicherung fehlt hier nichts", 4000);
      sheet(`<h2>Fehlendes zurückholen</h2><p>Sicherung vom ${esc(D(o.tag))}. Was hier noch da ist, bleibt unverändert. Zurück kommt nur, was fehlt, also auch absichtlich Gelöschtes.</p><form id="rf">${T.map(t => `<label class="c"><input type="checkbox" name="${t}" checked> <span>${N[t]}<small>${X.filter(x => x.type === t).length}</small></span></label>`).join("")}<div class="row"><button type="button" class="btn" data-x>Abbrechen</button><button class="btn main">Zurückholen</button></div></form>`, () => { $("rf").onsubmit = e => { e.preventDefault(); const d = fd(e.target), Y = X.filter(x => d[x.type]); closeSheet(); if (Y.length) putMany(Y); toast(Y.length + (Y.length === 1 ? " Eintrag" : " Einträge") + " zurückgeholt", 4000); }; });
    });
  }
  PAGES.sicherung = { t: "Sicherung", s: () => info.at ? "Zuletzt " + (age() === 0 ? "heute" : age() === 1 ? "gestern" : "vor " + age() + " Tagen") : can() ? "In einen Ordner, zum Beispiel OneDrive" : "Am Computer in einen Ordner, zum Beispiel OneDrive", r: v => {
    v.innerHTML = `${can() ? `<p>Die App legt in einem Ordner auf diesem Computer lesbare Textdateien ab, sortiert nach Auto, Steuer, Arbeit, Geld und den anderen Bereichen. Liegt der Ordner in OneDrive, lädt OneDrive ihn hoch.</p>
      ${dir ? `<h2>Ordner „${esc(dir.name)}“</h2><p id="sb1" role="status">${info.at ? "Zuletzt gesichert am " + esc(D(L.keyOf(new Date(info.at)))) + " um " + time(info.at) + ", " + info.files + " Dateien." : "Noch nicht gesichert."}</p>${info.err ? `<p class="late">${esc(info.err)}</p>` : ""}<div class="row"><button class="btn main" id="sb2">Jetzt sichern</button><button class="btn" id="sb3">Anderer Ordner</button></div><label class="c"><input type="checkbox" id="sb4"${info.auto !== false ? " checked" : ""}> <span>Einmal am Tag von selbst sichern<small>Sobald du die App hier öffnest. Fragt der Browser nach dem Ordner, wähle „Bei jedem Besuch erlauben“.</small></span></label>`
        : `<ol class="steps"><li>Leg in OneDrive einen Ordner an, zum Beispiel „Familien-App“.</li><li>Tippe hier auf „Ordner wählen“, such ihn aus und erlaube dem Browser, dort zu speichern.</li></ol>${info.err ? `<p class="late">${esc(info.err)}</p>` : ""}<div class="row"><button class="btn main" id="sb3">Ordner wählen</button></div>`}`
      : `<p>In einen Ordner sichern geht am Computer mit Chrome oder Edge. Öffne dort die App im Browser, verbinde sie mit dem Familien-Code und geh auf diese Seite:</p><p class="code" style="overflow-wrap:anywhere">${APP_URL}</p>`}
      <h2>Einzelne Datei</h2><div class="row"><button class="btn" id="sb5">Sicherung speichern</button><label class="btn">Aus Sicherung zurückholen<input type="file" id="sb6" accept="application/json,.json"></label></div>
      <p class="mute">Nicht enthalten sind Zyklus, Schlaf, Schritte, Tagesangaben, Rauchfrei und Reaktionstest (dafür gibt es unter „Rückblick“ eine eigene Datei), genaue Standorte und die Verbindung zu Google. Geldbeträge und Arbeitszeiten stehen lesbar in den Dateien. Wer den Ordner in OneDrive sehen darf, kann sie lesen.</p>`;
    if ($("sb2")) { $("sb2").onclick = () => run(true); $("sb4").onchange = () => { info.auto = $("sb4").checked; keep(); }; } if ($("sb3")) $("sb3").onclick = () => DEMO ? toast("Mit Beispieldaten gibt es nichts zu sichern") : choose();
    $("sb5").onclick = () => saveFile("Familie-Sicherung_" + today() + ".json", full()); $("sb6").onchange = e => restore(e.target);
  } };
  return { start, tick, card, run, files };
})();
