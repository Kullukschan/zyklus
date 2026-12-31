"use strict";
/* Kassenbon für jeden Einkauf: filmen oder fotografieren, Posten einzeln bestätigen, Kategorie antippen, für Umtausch oder Garantie aufheben. Gelesen wird auf dem Gerät. */

/** Beim Filmen zeigt jedes Bild nur einen Abschnitt des Bons. Hier wachsen die Abschnitte zu einer Liste zusammen. Ohne Oberfläche, damit es sich testen lässt.
    Posten: { id, n, c, N: Lesarten des Namens, C: Lesarten des Preises, seen, miss, ok: bestätigt, off: verworfen, own: von Hand geändert } */
const LIVE = (() => {
  const node = typeof window === "undefined", L1 = node ? require("./logic.js") : L, B1 = () => node ? require("./beleg.js") : BELEG, flat = s => L1.fold(s).replace(/ /g, "");
  /** Ähnlichkeit zweier Namen von 0 bis 1 */
  function sim(a, b) {
    a = flat(a); b = flat(b); if (!a || !b) return 0; if (a === b) return 1; const n = Math.max(a.length, b.length); let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; } return 1 - p[b.length] / n;
  }
  const start = () => ({ items: [], T: {}, D: {}, S: {}, num: 0 }), top = o => Object.keys(o).sort((a, b) => o[b] - o[a])[0], vote = (o, k) => { o[k] = (o[k] || 0) + 1; };
  /** Könnte der eine Preis ein verlesener anderer sein? Gleich lang und nur eine Ziffer anders */
  const slip = (a, b) => { a = String(a); b = String(b); return a.length === b.length && [...a].filter((x, i) => x !== b[i]).length === 1; };
  /** Passt der gelesene Posten f zum Eintrag x? 0 heißt nein */
  function fit(x, f) { const s = sim(x.n, f.n), same = x.c === f.c || x.C[f.c]; if (same) return s >= .7 ? 3 + s : s >= .4 || !f.n || !x.n ? 2 : 0; return s >= .75 && x.c > 0 && f.c > 0 && slip(x.c, f.c) ? 1 + s : 0; }
  /** r: { items, total, date, store } eines Bildes. Liefert, wie viele Posten neu sind. */
  function feed(st, r) {
    const X = st.items, F = r.items.filter(f => f.c != null && f.n), n = X.length, m = F.length; if (r.total) vote(st.T, r.total); if (r.date) vote(st.D, r.date); if (r.store) vote(st.S, r.store); if (!m) return 0;
    // Beste Zuordnung in gleicher Reihenfolge
    const W = X.map(x => F.map(f => fit(x, f))), B = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) B[i][j] = Math.max(B[i + 1][j], B[i][j + 1], W[i][j] ? W[i][j] + B[i + 1][j + 1] : 0);
    const P = new Array(m).fill(-1); for (let i = 0, j = 0; i < n && j < m;) { if (W[i][j] && B[i][j] === W[i][j] + B[i + 1][j + 1]) { P[j] = i; i++; j++; } else if (B[i][j] === B[i + 1][j]) i++; else j++; }
    const hit = P.filter(i => i >= 0); let add = 0;
    F.forEach((f, j) => { if (P[j] < 0) return; const x = X[P[j]]; x.seen++; x.miss = 0; if (x.own || x.ok) return; vote(x.N, f.n); vote(x.C, f.c); const c = +top(x.C); if (x.C[c] > (x.C[x.c] || 0)) x.c = c; x.n = Object.keys(x.N).sort((a, b) => x.N[b] - x.N[a] || b.length - a.length)[0]; });
    // Was zwischen zwei wiedergefundenen Zeilen fehlt und nur einmal gelesen wurde, war ein Lesefehler
    if (hit.length > 1) for (let i = hit[0] + 1; i < hit[hit.length - 1]; i++) if (!hit.includes(i)) X[i].miss++;
    const out = [], neu = f => { add++; return { id: ++st.num, n: f.n, c: f.c, N: { [f.n]: 1 }, C: { [f.c]: 1 }, seen: 1, miss: 0 }; }; let j = 0;
    if (!hit.length) out.push(...X, ...F.map(neu)); else { X.forEach((x, i) => { const at = P.indexOf(i); if (at >= 0) { while (j < at) { if (P[j] < 0) out.push(neu(F[j])); j++; } out.push(x); j = at + 1; while (j < m && P[j] < 0) { out.push(neu(F[j])); j++; } } else out.push(x); }); }
    st.items = out.filter(x => x.ok || x.own || x.off || x.seen > 1 || x.miss < 2); return add;
  }
  const best = o => { const k = top(o); return k == null ? null : k; };
  const total = st => st.total != null ? st.total : best(st.T) == null ? null : +best(st.T), date = st => best(st.D), store = st => best(st.S) || "";
  const live = st => st.items.filter(x => !x.off), sum = (st, ok) => live(st).filter(x => !ok || x.ok).reduce((a, x) => a + (x.c || 0), 0);
  /** Wie ein gelesener Bon, damit die Prüfung danach dieselbe ist */
  const result = st => B1().rabs({ store: store(st), date: date(st), total: total(st), items: live(st).map(x => Object.assign({ n: x.n, c: x.c, take: true }, x.ok ? {} : { chk: true })), lines: [] }); // Rabattzeilen gehen in eine Summe
  /** Zeilen wie auf einem Bon, für die Mengen der Speisekammer */
  const text = r => [r.store].concat(r.items.filter(x => x.n).map(x => x.n + "   " + ((x.c || 0) / 100).toFixed(2).replace(".", ",") + " A"), r.total ? "SUMME   " + (r.total / 100).toFixed(2).replace(".", ",") : "", r.date ? r.date.split("-").reverse().join(".") : "").filter(Boolean).join("\n");
  return { start, feed, sim, total, date, store, live, sum, result, text };
})();
if (typeof module === "object" && module.exports) module.exports = LIVE;

if (typeof document !== "undefined") {
// ------------------------------------------------------------------ Auswahl mit Knöpfen
/** Knöpfe statt Auswahlliste; der Wert steht in einem versteckten Feld. free: noch einmal antippen hebt die Wahl auf */
window.pick = (name, list, v, free) => `<input type="hidden" name="${name}" value="${esc(v || "")}"><div class="chips wrap pk" data-pk="${name}"${free ? " data-free" : ""}>${list.map(x => `<button type="button" class="chip" data-pv="${esc(x[0])}" aria-pressed="${x[0] === (v || "")}">${name === "cat" ? katDot(x[0]) : ""}${esc(x[1])}</button>`).join("")}</div>`;
/** Wert setzen und Knöpfe nachziehen */
window.pkSet = (el, v) => { el.value = v || ""; const b = el.form.querySelector(`[data-pk="${el.name}"]`); if (b) b.querySelectorAll("[data-pv]").forEach(x => x.setAttribute("aria-pressed", x.dataset.pv === el.value)); };
document.addEventListener("click", e => {
  const b = e.target.closest && e.target.closest("[data-pv]"); if (!b || !b.closest("form")) return; const w = b.closest("[data-pk]"), el = b.closest("form").elements[w.dataset.pk], v = b.dataset.pv;
  pkSet(el, "free" in w.dataset && el.value === v ? "" : v); el.dispatchEvent(new Event("change", { bubbles: true }));
});
window.catList = v => L.CATS.concat(v && v !== "Einnahme" && !L.CATS.includes(v) ? [v] : []).map(c => [c, c]);

// ------------------------------------------------------------------ Fotos von Bons, nur auf diesem Gerät
window.BONPIC = (() => {
  const DB = "familie-bons", tx = async (mode, f) => { const d = await new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore("o"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); try { return await new Promise((ok, no) => { const t = d.transaction("o", mode), q = f(t.objectStore("o")); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error); }); } finally { d.close(); } };
  /** Ältere Fotos liegen nur noch in OneDrive. full merkt sich, wofür wirklich alle da waren; lost, wo OneDrive nicht erreichbar war. */
  const full = new Set(), lost = new Set();
  const load = async id => { let a = []; try { a = (await tx("readonly", s => s.get(id)) || {}).p || []; } catch (e) { /* kein Speicher */ } const c = await OD.photo(id); if (c === null) { lost.add(id); full.delete(id); return a; } lost.delete(id); full.add(id); return [...new Set(c.concat(a))]; };
  const list = async () => { if (DEMO) return []; const K = await tx("readonly", s => s.getAllKeys()), V1 = await tx("readonly", s => s.getAll()); return K.map((id, i) => ({ id, at: V1[i].at, p: V1[i].p })).filter(x => x.p && x.p.length); }, away = id => tx("readwrite", s => s.delete(id));
  const save1 = async (id, p) => { await tx("readwrite", s => p.length ? s.put({ at: Date.now(), p }, id) : s.delete(id)); if (full.has(id)) OD.photoBack(id); }, drop = async id => { try { await tx("readwrite", s => s.delete(id)); } catch (e) { /* kein Speicher */ } OD.drop(id); };
  /** Fotos zu Einträgen, die es seit über einem Monat nicht mehr gibt */
  const tidy = async () => { if (DEMO || !all("money").length) return; try { const K = await tx("readonly", s => s.getAllKeys()); for (const k of K) if (!S.items[k]) { const o = await tx("readonly", s => s.get(k)); if (o && Date.now() - o.at > 26e8) await drop(k); } } catch (e) { /* kein Speicher */ } };
  /** Blob oder Bild → kleines JPEG */
  async function small(src) {
    if (typeof src === "string") return src; const im = await createImageBitmap(src), k = Math.min(1, 1000 / im.width, 3000 / im.height), c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", .65);
  }
  function show(p) { const d = document.createElement("div"); d.className = "pv"; d.innerHTML = '<button type="button" class="btn">Schließen</button><div></div>'; p.forEach(s => { const i = new Image(); i.src = s; i.alt = "Foto vom Kassenbon"; d.lastChild.append(i); }); d.firstChild.onclick = () => d.remove(); $("modal").append(d); d.firstChild.focus(); }
  return { lost, list, away, load, save: save1, drop, tidy, small, show };
})();

// ------------------------------------------------------------------ Bon vorhanden? Aufheben für Umtausch und Garantie
const plusYears = (d, n) => { const k = +d.slice(0, 4) + n + d.slice(4); return L.isDay(k) ? k : +d.slice(0, 4) + n + "-02-28"; };
window.keepFields = x => `<div id="kw"><div class="f"><span>Kassenbon</span>${pick("bl", [["ja", "Habe ich"], ["nein", "Kein Kassenbon vorhanden"]], x.bl || "", true)}</div>
  <div id="kd"><p class="lbl">Bon aufheben für</p>${[["um", "Umtausch", "Wie lange das geht, legt das Geschäft fest."], ["ga", "Garantie", "Gegen Mängel gelten zwei Jahre Gewährleistung. Eine Garantie des Herstellers kann länger laufen."]].map(k => `<label class="c"><input type="checkbox" name="${k[0]}o"${x[k[0]] ? " checked" : ""}> <span>${k[1]}</span></label><label class="f sub">${k[1]} bis<input type="date" name="${k[0]}" value="${esc(x[k[0]])}"><small>${k[2]}</small></label>`).join("")}
  <label class="f" id="ko">Wo liegt der Bon?<input type="text" name="wo" maxlength="60" autocomplete="off" list="kol" value="${esc(x.wo)}" placeholder="z. B. Ordner im Flur"></label><datalist id="kol">${[...new Set(all("money").map(m => m.wo).filter(Boolean))].slice(0, 20).map(o => `<option value="${esc(o)}">`).join("")}</datalist><div id="kp"></div></div></div>`;
/** x: Eintrag (auch neu), pics: gerade gemachte Fotos, back: Umtauschfrist vom Bon. → { read(d), save(id) } */
window.bindKeep = (x, pics, back) => {
  const f = $("kw").closest("form"), F = f.elements, day = () => (F.d && F.d.value) || x.d || today(); let P = null, dirty = false, own = false, far = false; const fresh = (pics || []).slice(0, 6);
  const up = () => { const no = F.bl.value === "nein"; $("kd").classList.toggle("hidden", no); ["um", "ga"].forEach(k => { const on = F[k + "o"].checked; F[k].closest("label").classList.toggle("hidden", !on); if (on && !F[k].value) F[k].value = k === "um" ? back && back >= day() ? back : L.addDays(day(), 14) : plusYears(day(), 2); }); $("ko").classList.toggle("hidden", !F.umo.checked && !F.gao.checked && !x.wo); auto(); };
  // Zum Aufheben gehört ein Foto, weil Thermopapier verblasst. Wer den Haken selbst setzt oder wegnimmt, behält seine Wahl.
  function auto() { const c = $("kf"); if (c && !own) c.checked = F.umo.checked || F.gao.checked || !!(F.tx && F.tx.value); }
  const paint = () => {
    if (!$("kp")) return; $("kp").innerHTML = `${P && P.length ? `<div class="bpics">${P.map((s, i) => `<button type="button" data-bp="${i}" aria-label="Foto ${i + 1} vom Bon ansehen"><img src="${s}" alt=""></button>`).join("")}</div>` : ""}${far ? '<p class="mute">${BONPIC.lost.has(x.id) ? "Das Foto liegt in OneDrive. Dafür braucht dieses Gerät gerade Internet." : "Das Foto liegt auf dem Gerät, mit dem es gemacht wurde."}</p>' : ""}${fresh.length ? `<label class="c"><input type="checkbox" id="kf"> <span>Foto vom Bon behalten<small>${OD.ready() ? "Es wird in OneDrive gesichert." : "Es bleibt nur auf diesem Gerät."} Thermopapier verblasst mit der Zeit.</small></span></label>` : ""}<div class="row">${!fresh.length ? '<label class="btn small">Foto dazu<input type="file" id="kn" accept="image/*" capture="environment"></label>' : ""}${P && P.length ? '<button type="button" class="btn small" id="kx">Fotos entfernen</button>' : ""}</div>`;
    if ($("kf")) $("kf").onchange = () => { own = true; }; if ($("kn")) $("kn").onchange = async e => { const b = e.target.files[0]; if (!b) return; try { P = (P || []).concat(await BONPIC.small(b)); dirty = sheetGuard = true; far = false; paint(); } catch (er) { toast("Dieses Bild lässt sich nicht öffnen."); } };
    if ($("kx")) $("kx").onclick = () => { P = []; dirty = true; paint(); }; $("kp").querySelectorAll("[data-bp]").forEach(b => { b.onclick = () => BONPIC.show([P[b.dataset.bp]]); }); auto();
  };
  F.bl.addEventListener("change", up); F.umo.onchange = F.gao.onchange = up; if (F.tx) F.tx.addEventListener("change", auto); if (F.d) F.d.addEventListener("change", () => { if (!x.id && !F.um.dataset.own && F.umo.checked) { F.um.value = ""; up(); } }); F.um.oninput = () => { F.um.dataset.own = 1; };
  paint(); up(); if (x.id && x.ph) BONPIC.load(x.id).then(p => { if (dirty) return; P = p; far = !p.length; paint(); });
  return {
    read: d => { const no = d.bl === "nein", um = !no && d.umo && d.um || null, ga = !no && d.gao && d.ga || null, n = dirty ? P.length : (x.ph || 0) + ($("kf") && $("kf").checked ? fresh.length : 0); return { bl: d.bl || (um || ga ? "ja" : null), um, ga, wo: um || ga || x.wo ? d.wo.trim() || null : null, ph: no ? null : n || null, keep: !no && !!$("kf") && $("kf").checked }; },
    save: async (id, r) => { try { if (r.bl === "nein") return x.ph ? BONPIC.drop(id) : null; if (dirty) await BONPIC.save(id, P); if (r.keep) { const A = await BONPIC.load(id); for (const b of fresh) A.push(await BONPIC.small(b)); await BONPIC.save(id, A); } } catch (e) { toast("Das Foto ließ sich auf diesem Gerät nicht speichern", 5000); } }
  };
};
/** keep ist nur für das Speichern des Fotos da und gehört nicht in den Eintrag */
window.keepData = r => { const o = Object.assign({}, r); delete o.keep; return o; };

/** Aufgehobene Bons: Fristen auf „Heute“, als Erinnerung und als Seite */
window.KEEP = (() => {
  const list = () => all("money").filter(m => !m.in && (m.um || m.ga)), name = m => m.t || m.cat;
  const mine = m => !person(m.who) || m.who === S.me;
  const hints = () => { const t = today(); return list().filter(mine).flatMap(m => [m.um && m.um >= t && m.um <= L.addDays(t, 3) ? { k: "bon", pr: 6, title: "Umtausch endet " + relDay(t, m.um) + ": " + name(m), text: E(m.c) + (m.wo ? ". Der Bon liegt hier: " + m.wo : "") + "." } : null, m.ga && m.ga >= t && m.ga <= L.addDays(t, 30) ? { k: "bon", pr: 4, title: "Garantie läuft ab: " + name(m), text: "Sie endet am " + L.wdm(m.ga) + ". Prüf, ob noch alles in Ordnung ist." + (m.wo ? " Der Bon liegt hier: " + m.wo + "." : "") } : null]).filter(Boolean); };
  const rem = () => list().filter(mine).flatMap(m => [m.um && { id: m.id + "-um", k: L.addDays(m.um, -2), t: "Umtausch nur noch bis " + L.wdm(m.um), x: name(m) + (m.wo ? ", Bon: " + m.wo : "") }, m.ga && { id: m.id + "-ga", k: L.addDays(m.ga, -30), t: "Garantie endet am " + L.wdm(m.ga), x: name(m) + (m.wo ? ", Bon: " + m.wo : "") }]).filter(Boolean);
  PAGES.aufheben = { t: "Aufgehobene Bons", s: () => { const n = list().filter(m => (m.um || "") >= today() || (m.ga || "") >= today()).length; return n ? n === 1 ? "Ein Bon für Umtausch oder Garantie" : n + " Bons für Umtausch und Garantie" : "Umtausch und Garantie im Blick"; }, r: v => {
    const t = today(), w = whoKey(V.kw), X = list().filter(m => ofWho(m, w)), D = d => L.dm(d) + d.slice(0, 4);
    const row = (m, k) => `<li data-find="${esc(L.fold([m.t, m.cat, m.wo, (m.pos || []).map(p => p.n).join(" ")].filter(Boolean).join(" ")))}"><button class="body" data-km="${esc(m.id)}">${esc(name(m))}<small>${esc([k === "alt" ? "Frist war " + D([m.um, m.ga].filter(Boolean).sort().pop()) : "bis " + D(m[k]), "gekauft " + D(m.d), m.wo ? "Bon: " + m.wo : "", m.ph ? "mit Foto" : "", w ? "" : wname(m.who)].filter(Boolean).join(" · "))}</small></button>${k === "alt" ? `<button class="btn small" data-kz="${esc(m.id)}">Kann weg</button>` : `<b class="amt">${E(m.c)}</b>`}</li>`;
    const U = X.filter(m => m.um >= t).sort((a, b) => a.um < b.um ? -1 : 1), G = X.filter(m => m.ga >= t).sort((a, b) => a.ga < b.ga ? -1 : 1), Z = X.filter(m => !((m.um || "") >= t) && !((m.ga || "") >= t)), ul = (A, k) => `<ul class="list">${A.map(m => row(m, k)).join("")}</ul>`;
    v.innerHTML = `${whoChips(w, "kw", "Alle")}<div class="row"><button class="btn main" id="ks">Kassenbon aufnehmen</button></div>${X.length > 8 ? '<div class="add"><input type="text" id="kq" placeholder="Suchen" aria-label="Aufgehobene Bons durchsuchen" autocomplete="off"></div>' : ""}
      <h2>Umtausch</h2>${U.length ? ul(U, "um") : '<p class="empty">Gerade läuft keine Umtauschfrist.</p>'}<h2>Garantie</h2>${G.length ? ul(G, "ga") : '<p class="empty">Setz bei einem Kauf den Haken „Garantie“, dann steht er hier.</p>'}
      ${Z.length ? `<h2>Frist vorbei</h2><p class="mute">Bons für die Steuer hebst du bis zum fertigen Bescheid auf.</p>${ul(Z, "alt")}` : ""}<p class="mute">Zwei Tage vor Ende der Umtauschfrist und 30 Tage vor Ende der Garantie erinnert dich die App.</p>`;
    $("ks").onclick = () => receiptScan(); v.querySelectorAll("[data-kw]").forEach(b => { b.onclick = () => { V.kw = b.dataset.kw; render(); }; }); v.querySelectorAll("[data-km]").forEach(b => { b.onclick = () => spendSheet(get(b.dataset.km)); });
    v.querySelectorAll("[data-kz]").forEach(b => { b.onclick = () => { const m = get(b.dataset.kz); put("money", Object.assign(m, { um: null, ga: null, wo: null }, m.tx ? {} : { ph: null })); if (!m.tx) BONPIC.drop(m.id); toast(m.tx ? "Aus der Liste genommen. Für die Steuer heb den Bon noch auf." : "Aus der Liste genommen", 4000); }; });
    if ($("kq")) $("kq").oninput = () => { const q = L.fold($("kq").value); v.querySelectorAll("[data-find]").forEach(x => x.classList.toggle("hidden", !!q && !x.dataset.find.includes(q))); }; BONPIC.tidy();
  } };
  return { hints, rem };
})();

// ------------------------------------------------------------------ Bon filmen
/** o.film(r) bekommt den Bon, wie ihn sonst das Foto liefert */
window.canFilm = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
window.filmSheet = o => {
  let cam = null, moved = 0, hush = false; const st = LIVE.start(), pics = []; let back = "", known = 0;
  sheet(`<h2>Bon filmen</h2><p id="fk" role="status">Die Kamera startet …</p><div class="cam film" id="fv"><video playsinline muted autoplay></video><div id="fo" aria-hidden="true"></div></div><div class="row" id="fb"><button type="button" class="btn small" id="fp">Pause</button><button type="button" class="btn small hidden" id="ft">Licht an</button></div>
    <p id="fs"></p><div id="fl"></div><div class="row hidden" id="fa0"><button type="button" class="btn small" id="fa">Alle bestätigen</button></div><details id="fd" class="hidden"><summary></summary><div id="fc"></div></details>
    <p class="mute">Das Video bleibt auf diesem Gerät und wird nicht gespeichert.</p><div class="row stick"><button type="button" class="btn" data-x>Abbrechen</button><button type="button" class="btn main" id="fw" disabled>Weiter</button></div>`, () => { });
  const video = $("fv").querySelector("video"), say = t => { const e = $("fk"); if (e && e.textContent !== t) e.textContent = t; }, item = e => { const b = e.target.closest("[data-i]"); return b && st.items.find(x => x.id === +b.dataset.i); };
  const stop = () => { if (cam) { cam.stop = true; cam.s.getTracks().forEach(t => t.stop()); cam = null; } };
  // ---- Liste: Zeilen bleiben stehen, damit beim Tippen nichts springt
  const row = x => `<div class="fm${BELEG.isRab(x) ? " rab" : ""}" data-i="${x.id}"><input type="text" data-f="n" maxlength="80" autocomplete="off" aria-label="Posten"><input type="text" inputmode="decimal" data-f="c" autocomplete="off" aria-label="Preis"><button type="button" class="yes" data-y aria-label="Bestätigen">✓</button><button type="button" class="no" data-n aria-label="Verwerfen">×</button></div>`;
  function paint() {
    if (!$("fl")) return; const X = LIVE.live(st), P = X.filter(x => !x.ok), K = X.filter(x => x.ok), box = $("fl"), have = new Map([...box.children].map(b => [+b.dataset.i, b]));
    have.forEach((b, id) => { if (!P.some(x => x.id === id)) b.remove(); }); let prev = null;
    P.forEach(x => { let b = have.get(x.id); if (!b) { const t = document.createElement("div"); t.innerHTML = row(x); b = t.firstChild; b.classList.add("neu"); } const at = prev ? prev.nextSibling : box.firstChild; if (at !== b) box.insertBefore(b, at); prev = b; const [n, c] = b.querySelectorAll("input"); if (!x.own && document.activeElement !== n && document.activeElement !== c) { if (n.value !== x.n) n.value = x.n; if (c.value !== amount(x.c)) c.value = amount(x.c); } b.classList.toggle("sure", x.seen > 1); });
    const tot = LIVE.total(st), sum = LIVE.sum(st), fits = tot && sum === tot; $("fs").innerHTML = [LIVE.store(st) && `<b>${esc(LIVE.store(st))}</b>`, LIVE.date(st) && esc(L.wdm(LIVE.date(st))), tot ? "Summe " + E(tot) : ""].filter(Boolean).join(" · ") + (X.length ? `<br><span class="${fits ? "fit" : "mute"}">${fits ? "✓ Die Posten ergeben genau die Summe." : tot ? sum < tot ? "Bisher " + E(sum) + ", es fehlen noch " + E(tot - sum) + "." : "Die Posten ergeben " + E(sum) + ", das ist mehr als die Summe. Prüf die Preise." : "Bisher " + E(sum) + ". Geh weiter bis zur Summe."}</span>` : "");
    $("fa0").classList.toggle("hidden", P.length < 2); $("fa").textContent = `Alle ${P.length} bestätigen`; $("fd").classList.toggle("hidden", !K.length); $("fd").firstChild.textContent = `Bestätigt: ${K.length}, zusammen ${E(LIVE.sum(st, true))}`;
    $("fc").innerHTML = K.map(x => `<div class="fok" data-i="${x.id}"><span>${esc(x.n)}</span><b>${E(x.c)}</b><button type="button" class="btn small" data-u>Ändern</button></div>`).join(""); $("fw").disabled = !X.length && !tot; $("fw").textContent = X.length ? `Weiter mit ${X.length === 1 ? "einem" : X.length} Posten` : "Weiter"; sheetGuard = X.length > 0;
    if (fits && known !== tot) { known = tot; if (navigator.vibrate) navigator.vibrate(80); }
  }
  const read1 = (x, b) => { const v = b.querySelectorAll("input"), c = L.cents(v[1].value.replace(/^\s*[-−]/, "")); if (c == null) { toast("Bitte einen Preis wie 2,49 eintragen"); v[1].focus(); return false; } x.n = v[0].value.trim() || x.n; x.c = /^\s*[-−]/.test(v[1].value) ? -c : c; return true; };
  $("fl").oninput = e => { const x = item(e); if (x) x.own = true; };
  $("fl").onclick = e => { const x = item(e); if (!x) return; if ("y" in e.target.dataset) { if (read1(x, e.target.closest("[data-i]"))) { x.ok = true; paint(); } } else if ("n" in e.target.dataset) { x.off = true; paint(); } };
  $("fl").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); e.target.closest("[data-i]").querySelector("[data-y]").click(); } };
  $("fc").onclick = e => { const x = item(e); if (x && "u" in e.target.dataset) { x.ok = false; x.own = true; paint(); const b = $("fl").querySelector(`[data-i="${x.id}"]`), v = b.querySelectorAll("input"); v[0].value = x.n; v[1].value = amount(x.c); v[1].focus(); } };
  $("fa").onclick = () => { for (const b of [...$("fl").children]) { const x = st.items.find(z => z.id === +b.dataset.i); if (!read1(x, b)) break; x.ok = true; } paint(); };
  $("fp").onclick = () => { hush = !hush; $("fp").textContent = hush ? "Weiterfilmen" : "Pause"; if (hush) { video.pause(); say("Angehalten. Bestätige in Ruhe."); } else video.play().catch(() => { }); };
  $("fw").onclick = () => { for (const b of [...$("fl").children]) { const x = st.items.find(z => z.id === +b.dataset.i); if (x.own && !read1(x, b)) return; } stop(); OCR.stop(); const r = Object.assign(LIVE.result(st), { pics, back, film: true }); o.film(r); };
  // ---- Kamera: lesen, sobald das Bild steht
  const small = document.createElement("canvas"), big = document.createElement("canvas"); small.width = 48; small.height = 36;
  /** Der sichtbare Ausschnitt des Videos */
  const part = () => { const vw = video.videoWidth, vh = video.videoHeight, cw = video.clientWidth || 1, ch = video.clientHeight || 1, k = Math.max(cw / vw, ch / vh), w = cw / k, h = ch / k; return [(vw - w) / 2, (vh - h) / 2, w, h]; };
  let last = null; function motion(p) { const c = small.getContext("2d", { willReadFrequently: true }); c.drawImage(video, ...p, 0, 0, 48, 36); const d = c.getImageData(0, 0, 48, 36).data, g = new Uint8Array(1728); let s = 0; for (let i = 0; i < 1728; i++) { g[i] = d[i * 4 + 1]; if (last) s += Math.abs(g[i] - last[i]); } const m = last ? s / 1728 : 99; last = g; return m; }
  function marks(F, r, w, h) {
    const B = F.lines.map(l => ({ b: l.bbox, c: BELEG.prices(l.text).map(p => p.c).find(c => r.items.some(x => x.c === c) || c === r.total) })).filter(x => x.c != null), ok = c => LIVE.live(st).some(x => x.ok && x.c === c);
    $("fo").innerHTML = B.map(x => `<span class="${ok(x.c) ? "ok" : ""}" style="top:${x.b.y0 / h * 100}%;height:${(x.b.y1 - x.b.y0) / h * 100}%;left:${x.b.x0 / w * 100}%;right:${100 - x.b.x1 / w * 100}%"><b>${E(x.c)}</b></span>`).join(""); $("fo").classList.remove("alt");
  }
  async function loop(me) {
    let still = 0, same = 0;
    while (!me.stop) {
      if (!video.isConnected) { stop(); OCR.stop(); break; } if (hush || !video.videoWidth || document.visibilityState !== "visible") { await new Promise(r => setTimeout(r, 200)); continue; }
      const p = part(), m = motion(p); if (m > 9) { still = 0; same = 0; moved++; $("fo").classList.add("alt"); if (moved > 3) say("Kurz ruhig halten, dann lese ich."); if (moved < 14) { await new Promise(r => setTimeout(r, 130)); continue; } } else still++;
      if (still < 2 && moved < 14) { await new Promise(r => setTimeout(r, 110)); continue; } moved = 0;
      const w = big.width = Math.round(Math.min(1100, Math.max(700, p[2]))), h = big.height = Math.round(p[3] * w / p[2]), c = big.getContext("2d", { willReadFrequently: true }); c.drawImage(video, ...p, 0, 0, w, h); const shot = pics.length < 6 && document.createElement("canvas"); if (shot) { shot.width = w; shot.height = h; shot.getContext("2d").drawImage(big, 0, 0); }
      let F; try { F = await OCR.frame(big); } catch (e) { if (me.stop) return; say(e.message || "Das Lesen hat nicht geklappt."); return; } if (me.stop || !$("fk")) return;
      const r = BELEG.raw(F.text, today(), true), head = /(?<!\d)\d{5}\s+[A-ZÄÖÜ]/.test(F.text); r.store = BELEG.brand(F.text) || (head && !LIVE.store(st) ? r.store : ""); const n = LIVE.feed(st, r), was = LIVE.total(st); if (!back) back = BELEG.back(F.text, LIVE.date(st) || today());
      if (shot && (n || r.total && !st.shot)) { if (r.total) st.shot = 1; pics.push(shot.toDataURL("image/jpeg", .6)); } same = n ? 0 : same + 1; marks(F, r, w, h); paint();
      const X = LIVE.live(st); say(!r.items.length && !r.total ? "Hier erkenne ich keine Preise. Geh näher heran und achte auf gutes Licht." : was && LIVE.sum(st) === was ? "Alles gelesen. Bestätige die Posten und tippe auf „Weiter“." : same > 2 && X.length ? "Diesen Abschnitt habe ich. Geh langsam nach unten weiter." : "Ich lese mit. Halte den Bon ruhig."); if (same > 3) await new Promise(z => setTimeout(z, 700));
    }
  }
  (async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } } }); if (!$("fv") || !video.isConnected) { s.getTracks().forEach(t => t.stop()); return; }
      const me = cam = { s }, tr = s.getVideoTracks()[0], can = tr.getCapabilities ? tr.getCapabilities() : {}; video.srcObject = s; video.play().catch(() => { }); if ((can.focusMode || []).includes("continuous")) tr.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => { });
      if (can.torch) { let on = false; $("ft").classList.remove("hidden"); $("ft").onclick = () => { on = !on; tr.applyConstraints({ advanced: [{ torch: on }] }).then(() => { $("ft").textContent = on ? "Licht aus" : "Licht an"; }, () => { }); }; }
      say("Halte die Kamera über den Anfang des Bons, so nah, dass er die Breite füllt."); loop(me);
    } catch (e) { stop(); if (!$("fk")) return; $("fv").classList.add("hidden"); $("fb").classList.add("hidden"); say(e.name === "NotAllowedError" ? "Die Kamera ist nicht erlaubt. Erlaube sie in den Einstellungen oder mach ein Foto." : e.name === "NotFoundError" ? "Hier gibt es keine Kamera. Wähle ein Foto aus." : "Die Kamera ließ sich nicht starten. Mach stattdessen ein Foto."); $("fw").textContent = "Zum Foto"; $("fw").disabled = false; $("fw").onclick = () => { sheetGuard = false; o.again(); }; }
  })();
};

// ------------------------------------------------------------------ Kassenbon für jeden Einkauf
const BUYASK = `Lies diesen Kassenbon und antworte mit genau einem JSON-Block, damit ich ihn in unsere Familien-App einfügen kann. Schreib Abkürzungen aus. Der Preis ist der Gesamtpreis der Zeile, Rabatte sind eigene Posten mit negativem Preis:
\`\`\`json
{"laden":"","datum":"JJJJ-MM-TT","summe":0.00,"posten":[{"name":"","preis":0.00}]}
\`\`\``;
/** o.tax: gleich für die Steuer. o.show: andere Auswertung, wenn der Bon zu einer vorhandenen Ausgabe gehört */
window.receiptScan = o => {
  o = o || {}; const show = r => buySheet(r, o);
  scanSheet(Object.assign({ t: o.tax ? "Kassenbon für die Steuer" : "Kassenbon", info: o.tax ? "<p>Der ganze Bon zählt für die Steuer. Was privat ist, nimmst du danach heraus.</p>" : "<p>Die Kategorie wählst du danach.</p>", ask: BUYASK, show, film: r => (o.show || show)(Object.assign(r, { way: "film" })), answer: txt => { const A = BELEG.answers(txt, today()); A.forEach(r => { r.way = "text"; }); if (A.length > 1 && !o.show) { closeSheet(); BONS.review(A, []); return null; } return A[0]; }, hand: pics => (o.show || show)({ way: "hand", store: "", date: null, total: null, items: [], lines: [], pics }),
    read: txt => { const r = BELEG.parse(txt, today()); if (!r.items.length && !r.total) throw new Error("Auf dem Bild habe ich keine Beträge erkannt. Versuch es mit mehr Licht und ohne Knicke."); r.way = "foto"; return r; } }, o));
};
/** Auswahl, ob der Bon eine vorhandene Ausgabe ergänzt, etwa aus dem Konto oder einem Import. M: Treffer aus BELEG.match */
window.twinOpts = (M, v) => opts([["", "Neue Ausgabe eintragen"]].concat(M.map(x => [x.m.id, `${x.m.t || x.m.cat}, ${L.dm(x.m.d)}${x.m.d.slice(0, 4)}, ${E(x.m.c)}`])), v);
const FOODCAT = ["Wocheneinkauf", "Lebensmittel"];
window.buySheet = (r, o) => {
  o = o || {}; const X = r.items, tx0 = o.tax ? BELEG.category(X, r.store) : "", g0 = BELEG.split(X, r.total, r.rab), n0 = X.length, cat0 = BELEG.what(X, r.store, all("money"), r.cat) || L.taxCat(tx0), eats = x => !!L.food(x.n) && !L.NONFOOD.test(x.n), back = r.back || BELEG.back(r.txt, r.date || today());
  sheet(`<h2>Stimmt das so?</h2><form id="tf"><div class="two"><label class="f">Geschäft<input type="text" id="t1" maxlength="40" autocomplete="off" value="${esc(r.store)}"></label><label class="f">Datum<input type="date" id="t2" name="d" required max="${today()}" value="${esc(r.date || today())}">${r.date ? "" : '<small class="late">Nicht erkannt, bitte prüfen</small>'}</label></div><label class="f">Summe auf dem Bon in Euro<input type="text" inputmode="decimal" id="t3" required value="${amount(r.total || g0.tax || null)}"><small>Bezahlt, also nach Abzug der Rabatte</small></label>
    <div class="f" id="tc"><span>Wofür war der Einkauf?</span>${pick("cat", catList(cat0), cat0)}</div>${tagField({})}${taxFields({ tx: tx0 })}
    ${posField.replace("Was war auf dem Bon? Der Preis ist freiwillig.", "Haken weg heißt: gehört nicht zu dieser Kategorie, zum Beispiel ein Geschenk im Wocheneinkauf.")}${amountField("rab", r.rab || null, "Rabatte auf dem Bon zusammen in Euro", true)}<p id="tg" role="status"></p>${(r.lines || []).length && (!n0 || g0.gap) ? `<details${n0 ? "" : " open"}><summary>Zeilen vom Bon übernehmen</summary><p class="mute">Das konnte ich lesen, aber keinem Preis zuordnen. Antippen fügt es als Posten ein.</p><div class="chips" id="tv">${r.lines.map((l, i) => `<button type="button" class="chip" data-l="${i}">${esc(l)}</button>`).join("")}</div></details>` : ""}
    <div class="hidden" id="t7"><label class="c"><input type="checkbox" id="t8" checked> <span>Den Rest als eigene Ausgabe eintragen<small id="t9"></small></span></label><label class="f sub">Kategorie für den Rest<select id="t0">${opts([["", "Bitte wählen"]].concat(catList()), "")}</select></label></div>
    <label class="f">Für wen<select id="tw0">${whoOpts(o.tax ? S.me : defWho())}</select></label><label class="f hidden" id="tn1">Gehört der Bon zu einer Ausgabe, die schon eingetragen ist?<select id="tn2"></select><small id="tn3"></small></label>
    ${keepFields({ bl: "ja" })}<label class="c hidden" id="ts1"><input type="checkbox" id="ts2"${localStorage.getItem("familie-bon-vorrat") === "0" ? "" : " checked"}> <span>Lebensmittel danach in die Speisekammer legen</span></label>
    <div class="row"><button type="button" class="btn" data-x>Verwerfen</button><button class="btn main" id="tz"></button></div></form>`, () => {
    sheetGuard = true; let own = false, was = "", M = [], g = g0, catOwn = false, restOwn = false; const F = $("tf").elements, old1 = () => { const m = M.find(x => x.m.id === $("tn2").value); return m ? m.m : null; };
    const KP = bindKeep({ bl: "ja" }, r.pics, back), named = () => X.filter(x => x.n.trim() || x.c != null);
    const up = () => {
      const all1 = L.cents($("t3").value), N = named(), T = N.filter(x => x.take); g = BELEG.split(N, all1, L.cents(F.rab.value) || 0); const d1 = $("t2").value || today(); M = BELEG.match(all("money"), all1, d1, $("t1").value.trim());
      const v = own && (!was || M.some(x => x.m.id === was)) ? was : M[0] && M[0].sure ? M[0].m.id : ""; $("tn2").innerHTML = twinOpts(M, v); if (v !== was) { was = v; pick1(); }
      if (!catOwn && !(old1() || {}).cs) { const c = BELEG.what(T, $("t1").value.trim(), all("money"), r.cat) || L.taxCat(F.tx.value); if (c) pkSet(F.cat, c); }
      if (!restOwn && g.off) { const c = BELEG.what(N.filter(x => !x.take), "", []); if (c && c !== F.cat.value) $("t0").value = c; }
      $("tg").className = g.gap ? "late" : "mute"; $("tg").textContent = !N.length ? "Einzelne Posten sind freiwillig. Es zählt die Summe." : N.some(x => !x.take && x.c == null) ? "Bei einer abgewählten Zeile fehlt der Preis. Ohne ihn kann ich sie nicht abziehen." : g.gap ? `Die Posten ergeben ${E(all1 - g.gap)}${L.cents(F.rab.value) ? " nach Abzug der Rabatte" : ""}, auf dem Bon stehen ${E(all1)}. Vielleicht fehlt einer oder ein Preis ist falsch gelesen. ${g.off ? "Prüf die Preise der abgewählten Zeilen, sie werden von der Summe abgezogen." : "Es zählt die Summe."}` : g.off ? `${T.length} von ${N.length} Posten gehören zu dieser Kategorie.${g.rabOff ? " Der Rabatt ist anteilig aufgeteilt." : ""}` : "";
      $("tz").textContent = E(g.tax) + " eintragen"; $("tz").disabled = !g.tax || N.length > 0 && !T.length; $("t7").classList.toggle("hidden", !g.off); $("t9").textContent = E(g.off);
      $("ts1").classList.toggle("hidden", !(FOODCAT.includes(F.cat.value) || N.some(eats)) || !N.length); const o1 = old1(); $("tn1").classList.toggle("hidden", !M.length); $("tn3").textContent = o1 ? "Die Posten kommen zu diesem Eintrag, es entsteht keine zweite Ausgabe." + (o1.c !== all1 && all1 ? ` Eingetragen sind bisher ${E(o1.c)}, danach zählt der Bon.` : "") : "Mit „Neue Ausgabe“ zählt der Betrag zusätzlich.";
    };
    /** Kategorie, Steuerbereich und Anteil des vorhandenen Eintrags gelten weiter */
    function pick1() { const q = old1(); if (!q) return; if (q.cs && !catOwn) pkSet(F.cat, q.cat); if (q.tx) { pkSet(F.tx, q.tx); F.txp.value = q.txp == null ? 100 : q.txp; taxUp(); } }
    tagBind(); const taxUp = bindTax(); $("tn2").onchange = () => { own = true; was = $("tn2").value; pick1(); up(); }; F.cat.addEventListener("change", () => { catOwn = true; up(); }); F.tx.addEventListener("change", () => up()); $("t0").onchange = () => { restOwn = true; };
    const put1 = bindPos(X, true, up, g0.gap || !n0 ? r.count : 0); if ($("tv")) $("tv").onclick = e => { if (!e.target.dataset.l) return; put1(r.lines[e.target.dataset.l]); e.target.remove(); };
    ["t1", "t2", "t3"].forEach(i => { $(i).oninput = up; }); F.rab.oninput = up; up();
    $("tf").onsubmit = e => {
      e.preventDefault(); if (readAmount($("t3").value) == null) return; if (!F.cat.value) { $("tc").scrollIntoView({ block: "center" }); return toast("Wofür war der Einkauf? Tippe eine Kategorie an.", 4000); }
      const old = $("tn2").value ? get($("tn2").value) : null, rest = g.off && ($("t8").checked || old); if (rest && !$("t0").value) { $("t0").focus(); return toast("Welche Kategorie hat der Rest?", 4000); }
      const store = $("t1").value.trim(), d = $("t2").value, N = named(), T = N.filter(x => x.take), f = fd(e.target), K = KP.read(f), src = SRC(r.way || "bon"), TG1 = tagRead(F.cat.value).tags, tax = F.tx.value ? taxRead(f) : {}, t = BELEG.label(N, store), base = Object.assign({ cat: F.cat.value, cs: 1 }, keepData(K), tax), for1 = $("tw0").value || null, food = !$("ts1").classList.contains("hidden") && $("ts2").checked, restCat = $("t0").value; let id;
      if (!$("ts1").classList.contains("hidden")) localStorage.setItem("familie-bon-vorrat", $("ts2").checked ? "1" : "0"); closeSheet();
      if (old) { if (old.ph && K.ph) base.ph = old.ph + K.ph; else if (old.ph) base.ph = old.ph; ["um", "ga", "wo"].forEach(k => { if (!base[k]) base[k] = old[k]; }); id = put("money", Object.assign(old, { c: g.tax, t: old.t || t, rab: BELEG.moreRab(old, posList(T), g.rab), pos: BELEG.join(old.pos, posList(T)), sp: src }, base, TG1.length ? { tags: [...new Set((old.tags || []).concat(TG1))].filter(z => z !== base.cat) } : {})); } else id = put("money", Object.assign({ d, c: g.tax, t, in: false, who: for1, pos: posList(T) }, g.rab ? { rab: g.rab } : {}, base, { src }, TG1.length ? { tags: TG1 } : {}), uid());
      KP.save(id, K); const day = old ? old.d : d;
      // Ohne den Rest würde eine ergänzte Ausgabe Geld verlieren, das ausgegeben wurde
      if (rest) put("money", { d: day, c: g.off, t: store || "Kassenbon", cat: restCat, cs: 1, in: false, who: old ? old.who : for1, tx: "", bl: "ja", rab: g.rabOff || null, pos: posList(N.filter(x => !x.take)), src }, uid());
      if (o.tax) { V.ty = +day.slice(0, 4); go("mehr", "steuer"); } else { V.ym = day.slice(0, 7) === today().slice(0, 7) ? "" : day.slice(0, 7); go("mehr", "geld"); }
      toast([E(g.tax) + " unter „" + base.cat + "“" + (tax.tx ? ", für die Steuer als „" + tax.tx + "“" : ""), rest ? E(g.off) + " unter „" + restCat + "“" : ""].filter(Boolean).join(", ") + " eingetragen", 5000);
      if (food) { const all2 = { store, date: d, total: null, items: N }, z = L.parseReceipt(r.txt && !r.film ? r.txt : LIVE.text(all2), all("alias")); if (z.items.length) bonSheet(Object.assign(z, { date: d, store }), id); }
    };
  });
};
}
