/* Lampen und Steckdosen über Tuya schalten. Der Weg führt über den Google-Teil: Nur dort liegen die Zugangsdaten, und er lässt nur Lampen und Steckdosen zu.
   Das kostenlose Tuya-Kontingent ist begrenzt. Deshalb fragt die App nur nach dem Stand, wenn man die Knöpfe sieht, und nicht regelmäßig im Hintergrund. */
"use strict";
const SMARTM = (() => {
  const LAMPE = { switch_led_1: "Licht 1", switch_led_2: "Licht 2", switch_led_3: "Licht 3", switch_led_4: "Licht 4" };
  const part = c => LAMPE[c] || (/^switch_usb\d$/.test(c) ? "USB " + c.slice(-1) : /^switch_\d$/.test(c) ? "Schalter " + c.slice(-1) : c === "light" || c === "switch_led" ? "Licht" : "Schalter");
  /** Kennung für die eigenen Angaben zu einem Schalter in der gemeinsamen Tabelle */
  const key = (id, c) => "sm" + id + "-" + c;
  /** Ein Eintrag je Schalter. own: { Kennung: { n: eigener Name, h: auf Heute, x: ausgeblendet } } */
  const rows = (dev, own) => (dev || []).flatMap(d => d.sw.map(s => { const k = key(d.id, s.c), o = (own || {})[k] || {}, n = d.sw.length > 1 ? d.n + ", " + part(s.c) : d.n; return { k, id: d.id, c: s.c, v: s.v, on: d.on, kind: d.k, n: o.n || n, n0: n, h: !!o.h, x: !!o.x }; })).sort((a, b) => a.n.localeCompare(b.n, "de"));
  /** Schalter im gemerkten Stand umstellen; liefert false, wenn es ihn nicht gibt */
  const set = (dev, k, v) => { for (const d of dev || []) for (const s of d.sw) if (key(d.id, s.c) === k) { s.v = v; return true; } return false; };
  return { part, key, rows, set };
})();
if (typeof module === "object" && module.exports) module.exports = SMARTM;

if (typeof document !== "undefined") window.SMART = (() => {
  /** Ausgeblendet: Der Weg über ein Tuya-Entwicklerkonto wird nicht mehr verfolgt. Seite und Karte kommen zurück, wenn die Schaltzentrale für zu Hause angebunden ist. */
  const ON = false;
  const wait = {}; let run = null, err = "", old = false, tried = 0, checkT = null;
  const own = () => Object.fromEntries(all("cfg").filter(x => x.sm).map(x => [x.id, x])), T = () => S.tuya || {}, list = () => SMARTM.rows(T().dev, own());
  const FAKE = () => ({ at: Date.now(), set: true, other: 1, dev: [{ id: "demo000001", n: "Fernseher", k: "dose", on: true, sw: [{ c: "switch_1", v: false }] }, { id: "demo000002", n: "Stehlampe", k: "lampe", on: true, sw: [{ c: "switch_led", v: true }] }, { id: "demo000003", n: "Lichterkette", k: "dose", on: false, sw: [{ c: "switch_1", v: false }] }] });
  const state = r => wait[r.k] ? "Wird geschaltet …" : !r.on ? "Nicht erreichbar" : r.v ? "An" : "Aus";
  const row = r => `<li class="smr"><button class="body" data-sme="${esc(r.k)}">${badge(r.kind === "lampe" ? "lampe" : "smart")}<span><b>${esc(r.n)}</b><small data-smt="${esc(r.k)}">${state(r)}</small></span></button><button class="tog" role="switch" aria-checked="${!!r.v}" aria-label="${esc(r.n)}" data-smk="${esc(r.k)}"${wait[r.k] ? " disabled" : ""}><i></i></button></li>`;
  /** Nur die Schalter auffrischen, ohne die Seite neu zu bauen */
  function paint() { const by = Object.fromEntries(list().map(r => [r.k, r])); document.querySelectorAll("[data-smk]").forEach(b => { const r = by[b.dataset.smk]; if (r) { b.setAttribute("aria-checked", !!r.v); b.disabled = !!wait[r.k]; } }); document.querySelectorAll("[data-smt]").forEach(x => { const r = by[x.dataset.smt]; if (r) x.textContent = state(r); }); }
  /** Stand holen, wenn er älter als eine Minute ist; now: auf jeden Fall */
  function look(now) {
    if (DEMO) { if (!S.tuya) S.tuya = FAKE(); return Promise.resolve(); }
    if (BG || !S.conn) return Promise.resolve(); if (run) return now ? run.then(() => look(true)) : run; if (!now && Date.now() - Math.max(tried, T().at || 0) < 6e4) return Promise.resolve(); tried = Date.now();
    const shape = () => JSON.stringify([err, old, T().set, T().other, list().map(r => [r.k, r.n])]), was = shape(), url = S.conn.url;
    return run = call({ a: "tuya", f: "list" }).then(r => {
      if (!S.conn || S.conn.url !== url) return; err = ""; old = false; const keep = list().filter(x => wait[x.k]); S.tuya = { at: Date.now(), set: r.set, dev: r.dev, other: r.other }; keep.forEach(x => SMARTM.set(S.tuya.dev, x.k, x.v)); save();
    }).catch(e => { old = e.code === "format"; err = old ? "" : e instanceof TypeError ? "Keine Internetverbindung. Der angezeigte Stand kann veraltet sein." : e.message; }).then(() => { run = null; if (shape() !== was) quiet(render); else paint(); });
  }
  /** Schalten. v: an oder aus. Liefert true, wenn Tuya den Befehl angenommen hat. */
  async function put1(k, v) {
    const r = list().find(x => x.k === k); if (!r || wait[k]) return false; wait[k] = true; paint();
    try { if (!DEMO) await call({ a: "tuya", f: "put", id: r.id, c: r.c, v }); SMARTM.set(T().dev, k, v); save(); return true; }
    catch (e) { toast(r.n + ": " + (e instanceof TypeError ? "Keine Internetverbindung." : e.code === "format" ? "Im Google-Teil fehlt noch das neue Code.gs." : e.message), 6000); return false; }
    finally { delete wait[k]; paint(); if (!DEMO) { clearTimeout(checkT); checkT = setTimeout(() => look(true).then(() => { const n = list().find(x => x.k === k); if (n && !err && !wait[k] && n.v !== v) toast(n.n + " ist noch " + (n.v ? "an." : "aus."), 5000); }), 3000); } }
  }
  function bind(v) {
    v.querySelectorAll("[data-smk]").forEach(b => { b.onclick = () => put1(b.dataset.smk, b.getAttribute("aria-checked") !== "true"); });
    v.querySelectorAll("[data-sme]").forEach(b => { b.onclick = () => edit(b.dataset.sme); });
  }
  function edit(k) {
    const r = list().find(x => x.k === k); if (!r) return;
    sheet(`<h2>${esc(r.n)}</h2><form id="smf"><label class="f">Name in der App<input type="text" name="n" maxlength="60" value="${esc(r.n)}" autocomplete="off"></label><label class="c"><input type="checkbox" name="h"${r.h ? " checked" : ""}><span>Auf „Heute“ zeigen</span></label><label class="c"><input type="checkbox" name="x"${r.x ? " checked" : ""}><span>In der Liste ausblenden</span></label><p class="mute">Gilt für alle verbundenen Geräte der Familie. In der Tuya-App heißt es „${esc(r.n0)}“.</p><div class="row"><button type="button" class="btn" data-x>Abbrechen</button><button class="btn main">Speichern</button></div></form>`, () => {
      $("smf").onsubmit = e => { e.preventDefault(); const d = fd(e.target), n = d.n.trim(); closeSheet(); put("cfg", { sm: 1, n: n && n !== r.n0 ? n : "", h: !!d.h && !d.x, x: !!d.x }, k); };
    });
  }
  const STEPS = `<h2>Einmal einrichten</h2><ol><li>Koppelt eure Geräte in der App <b>Smart Life</b> oder <b>Tuya Smart</b>, falls noch nicht geschehen.</li><li>Leg am Computer auf <b>iot.tuya.com</b> ein kostenloses Entwicklerkonto und ein Cloud-Projekt an und verknüpfe dort dein App-Konto.</li><li>Trag Access ID und Access Secret im Google-Teil unter <b>Projekteinstellungen</b>, <b>Skripteigenschaften</b> ein. Schick sie niemandem, auch nicht in einem Chat.</li><li>Starte dort einmal <b>tuyaPruefen</b>.</li></ol><p>Jeder Schritt steht genau in der Anleitung, Abschnitt „Lampen und Steckdosen“.</p>`;
  if (ON) PAGES.smart = { t: "Lampen und Steckdosen", s: () => { const X = list().filter(r => !r.x), n = X.filter(r => r.v && r.on).length; return X.length ? n ? n === 1 ? "Eins ist an" : n + " sind an" : "Alles aus" : "Über Tuya schalten, auch von unterwegs"; }, r: v => {
    look(); const X = list(), A = X.filter(r => !r.x), H = X.filter(r => r.x), t = T();
    if (!DEMO && !S.conn) { v.innerHTML = '<p>Zum Schalten braucht die App den Google-Teil. Verbinde sie zuerst unter <b>Google und zweites Handy</b>.</p><div class="row"><button class="btn main" id="smg">Verbinden</button></div>'; $("smg").onclick = () => go("mehr", "google"); return; }
    v.innerHTML = (old ? '<p class="late">Dein Google-Teil kennt Tuya noch nicht. Füg dort das neue <b>Code.gs</b> ein und stell es als neue Version bereit.</p>' : err ? `<p class="late" role="status">${esc(err)}</p>` : "") +
      (A.length ? `<ul class="list">${A.map(row).join("")}</ul><p class="mute">Tippe auf einen Namen, um ihn zu ändern oder das Gerät auf „Heute“ zu zeigen.</p>` : t.set === false || old ? STEPS : run ? '<p class="empty" role="status">Geräte werden geholt …</p>' : H.length ? '<p class="empty">Alle Geräte sind ausgeblendet.</p>' : t.set ? '<p class="empty">Tuya meldet keine Lampe oder Steckdose. Ist dein App-Konto im Tuya-Projekt verknüpft?</p>' : "") +
      (H.length ? `<details><summary><span>Ausgeblendet<small>${H.length}</small></span></summary><ul class="list">${H.map(row).join("")}</ul></details>` : "") +
      (t.other ? `<p class="mute">${t.other === 1 ? "Ein weiteres Gerät wird" : t.other + " weitere Geräte werden"} hier nicht angeboten. Die App schaltet nur Lampen und Steckdosen.</p>` : "") + '<div class="row"><button class="btn" id="smn">Stand neu holen</button></div>';
    bind(v); $("smn").onclick = () => { $("smn").disabled = true; look(true).then(() => { if (v.isConnected) render(); }); };
  } };
  /** Auf „Heute“: nur, was dafür ausgewählt ist */
  const card = () => { if (!ON) return ""; if (!DEMO && !Object.values(own()).some(o => o.h)) return ""; if (DEMO) look(); else setTimeout(() => look(), 0); const X = list().filter(r => r.h || DEMO); return X.length ? sec("smart", "Lampen und Steckdosen") + `<ul class="list">${X.map(row).join("")}</ul>` : ""; };
  return { card, bind, put: put1, list, look };
})();
