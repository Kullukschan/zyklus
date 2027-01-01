/* Lampen und Steckdosen über die Schaltzentrale schalten, das alte Handy zu Hause. Der Weg dorthin steht in fern.js, Google und Tuya sind nicht beteiligt.
   Der Vermittler nimmt nur eine begrenzte Zahl Nachrichten am Tag an. Deshalb fragt die App nur nach dem Stand, wenn man die Knöpfe sieht. */
"use strict";
const SMARTM = (() => {
  /** Kennung für die eigenen Angaben zu einem Schalter in der gemeinsamen Tabelle */
  const key = (i, d) => "sm" + i + "-" + d, sw = d => d.k.filter(x => x.a === "schalter");
  /** Ein Eintrag je Schalter. own: { Kennung: { n: eigener Name, h: auf Heute, x: ausgeblendet } }. Regler hängen am ersten Schalter des Geräts. */
  const rows = (dev, own) => (dev || []).flatMap(d => sw(d).map((s, i) => { const k = key(d.i, s.d), o = (own || {})[k] || {}, n = sw(d).length > 1 ? d.n + ", " + (s.n || "Schalter " + (i + 1)) : d.n; return { k, id: d.i, dp: s.d, v: !!s.v, on: !!d.e, kind: d.l ? "lampe" : "dose", raum: d.r || "", c: !i && d.c || null, reg: i ? [] : d.k.filter(x => x.a !== "schalter"), n: o.n || n, n0: n, h: !!o.h, x: !!o.x }; })).sort((a, b) => a.n.localeCompare(b.n, "de"));
  const find = (dev, id, dp) => { const d = (dev || []).find(x => x.i === id); return d && d.k.find(x => x.d === dp); };
  /** Wert im gemerkten Stand ändern; liefert false, wenn es ihn nicht gibt */
  const set = (dev, id, dp, v) => { const x = find(dev, id, dp); if (x) x.v = v; return !!x; };
  /** Farbe im gemerkten Stand ändern; h leer: weißes Licht. Beides schaltet die Lampe an. */
  const tint = (dev, id, h, s) => { const d = (dev || []).find(x => x.i === id); if (!d || !d.c) return false; d.c = h == null ? Object.assign({}, d.c, { m: false }) : { h, s, m: true }; sw(d).forEach(x => { x.v = true; }); return true; };
  /** Feste Farben: Name und Farbton. Weiß hat keinen. */
  const FARBEN = [["Weiß", null], ["Rot", 0], ["Orange", 25], ["Gelb", 50], ["Grün", 120], ["Türkis", 175], ["Blau", 235], ["Lila", 275], ["Rosa", 325]];
  const sel = (c, h) => h == null ? !c.m : !!c.m && Math.abs(c.h - h) < 8;
  /** Nach Raum gruppiert, Geräte ohne Raum zuletzt */
  const rooms = R => [...new Set(R.map(r => r.raum))].sort((a, b) => !a - !b || a.localeCompare(b, "de")).map(raum => ({ raum, rows: R.filter(r => r.raum === raum) }));
  return { key, rows, set, rooms, tint, FARBEN, sel };
})();
if (typeof module === "object" && module.exports) module.exports = SMARTM;

if (typeof document !== "undefined") window.SMART = (() => {
  // Der Schlüssel bleibt auf diesem Gerät: nicht im Abgleich, nicht in der Sicherung
  const KEY = "familie-haus", FRESH = 54e4, wait = {}; let P = null, L1 = null, run = null, err = "", asked = 0; try { P = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* noch nicht gekoppelt */ }
  const keep = () => { try { P ? localStorage.setItem(KEY, JSON.stringify(P)) : localStorage.removeItem(KEY); } catch (e) { toast("Der Speicher des Browsers ist voll"); } };
  const T = () => DEMO ? S.haus || (S.haus = FAKE()) : P || {}, own = () => Object.fromEntries(all("cfg").filter(x => x.sm).map(x => [x.id, x])), list = () => SMARTM.rows(T().dev, own());
  const FAKE = () => ({ at: Date.now(), dev: [{ i: "demo1", n: "Fernseher", r: "Wohnzimmer", l: false, e: true, k: [{ d: 1, a: "schalter", v: false }] }, { i: "demo2", n: "Stehlampe", r: "Wohnzimmer", l: true, e: true, k: [{ d: 20, a: "schalter", v: true }, { d: 22, a: "helligkeit", v: 70 }, { d: 23, a: "waerme", v: 30 }], c: { h: 235, s: 100, m: false } }, { i: "demo3", n: "Lichterkette", r: "Balkon", l: false, e: false, k: [{ d: 1, a: "schalter", v: false }] }] });
  const REG = { helligkeit: "Helligkeit", waerme: "Warm bis kalt" }, state = r => wait[r.k] ? "Wird geschaltet …" : !r.on ? "Nicht erreichbar" : r.v ? "An" : "Aus";
  const tints = r => `<div class="smf" role="group" aria-label="Farbe von ${esc(r.n)}">${SMARTM.FARBEN.map(([n, h]) => `<button type="button" aria-label="${n}" title="${n}" aria-pressed="${SMARTM.sel(r.c, h)}" data-smc="${esc(r.id)}|${h == null ? "" : h}" style="--c:${h == null ? "#fff" : `hsl(${h} 85% 52%)`}"${r.on ? "" : " disabled"}></button>`).join("")}</div><label>Farbton<input class="hue" type="range" min="0" max="359" value="${r.c.h % 360}" data-smh="${esc(r.id)}"${r.on ? "" : " disabled"}></label>`;
  const row = (r, reg) => `<li class="smr"><button class="body" data-sme="${esc(r.k)}">${badge(r.kind === "lampe" ? "lampe" : "smart")}<span><b>${esc(r.n)}</b><small data-smt="${esc(r.k)}">${state(r)}</small></span></button><button class="tog" role="switch" aria-checked="${r.v}" aria-label="${esc(r.n)}" data-smk="${esc(r.k)}"${wait[r.k] ? " disabled" : ""}><i></i></button></li>` +
    (reg && (r.reg.length || r.c) ? `<li class="smg">${r.reg.map(x => `<label>${REG[x.a] || esc(x.a)}<input type="range" min="0" max="100" value="${x.v}" data-smv="${esc(r.id + "|" + x.d + "|" + x.a)}"${r.on ? "" : " disabled"}></label>`).join("")}${r.c ? tints(r) : ""}</li>` : "");
  /** Nur die Schalter auffrischen, ohne die Seite neu zu bauen */
  function paint() {
    const X = list(), by = Object.fromEntries(X.map(r => [r.k, r])), rg = Object.fromEntries(X.flatMap(r => r.reg.map(x => [r.id + "|" + x.d + "|" + x.a, [x, r]])));
    document.querySelectorAll("[data-smk]").forEach(b => { const r = by[b.dataset.smk]; if (r) { b.setAttribute("aria-checked", r.v); b.disabled = !!wait[r.k]; } }); document.querySelectorAll("[data-smt]").forEach(x => { const r = by[x.dataset.smt]; if (r) x.textContent = state(r); });
    document.querySelectorAll("[data-smv]").forEach(x => { const y = rg[x.dataset.smv]; if (y) { x.disabled = !y[1].on; if (!x.matches(":active")) x.value = y[0].v; } });
    const co = Object.fromEntries(X.filter(r => r.c).map(r => [r.id, r]));
    document.querySelectorAll("[data-smc]").forEach(x => { const [id, h] = x.dataset.smc.split("|"), r = co[id]; if (r) { x.disabled = !r.on; x.setAttribute("aria-pressed", SMARTM.sel(r.c, h === "" ? null : +h)); } });
    document.querySelectorAll("[data-smh]").forEach(x => { const r = co[x.dataset.smh]; if (r) { x.disabled = !r.on; if (!x.matches(":active")) x.value = r.c.h % 360; } });
  }
  const shape = () => JSON.stringify([err, !P, list().map(r => [r.k, r.n, r.raum, r.reg.length, !!r.c])]), after = was => shape() !== was ? quiet(render) : paint();
  function line() {
    return L1 = L1 || FERN.link(P.key, { off: P.off, clock: o => { P.off = o; keep(); }, on: dev => {
      if (!P) return; const was = shape(), held = list().filter(r => wait[r.k]); P.dev = dev; P.at = Date.now(); held.forEach(r => SMARTM.set(P.dev, r.id, r.dp, r.v)); err = ""; keep(); after(was);
    }, gone: () => { const n = P; P = null; L1 = null; keep(); if (n) { toast("Dieses Gerät wurde in der Schaltzentrale entfernt", 6000); quiet(render); } } });
  }
  /** Stand holen. Solange die Leitung steht, meldet die Schaltzentrale Änderungen von selbst. */
  function look(now) {
    if (DEMO || BG || !P || !FERN.can()) return Promise.resolve(); if (run) return run; const age = Date.now() - asked; if (!now && (L1 && L1.live() && age < FRESH || age < 6e4)) return Promise.resolve(); asked = Date.now();
    const was = shape(); return run = line().ask({ b: "stand" }).then(() => { err = ""; }, e => { err = e.message; }).then(() => { run = null; after(was); });
  }
  const send = b => DEMO ? new Promise(r => setTimeout(r, 300)) : line().ask(b);
  /** Schalten. v: an oder aus. Liefert true, wenn das Gerät den Befehl angenommen hat. */
  async function put1(k, v) {
    const r = list().find(x => x.k === k); if (!r || wait[k]) return false; wait[k] = true; paint();
    try { await send({ b: "schalte", g: r.id, dp: r.dp, an: v }); SMARTM.set(T().dev, r.id, r.dp, v); asked = Date.now(); if (!DEMO) keep(); return true; } catch (e) { toast(r.n + ": " + e.message, 6000); return false; } finally { delete wait[k]; paint(); }
  }
  async function level(x) { const [g, dp, art] = x.dataset.smv.split("|"), p = +x.value; SMARTM.set(T().dev, g, +dp, p); try { await send({ b: "stelle", g, art, p }); } catch (e) { toast(e.message, 6000); look(true); } }
  /** Farbe einstellen, h leer: weißes Licht */
  async function tint(id, h) { if (!SMARTM.tint(T().dev, id, h, 100)) return; paint(); try { await send(h == null ? { b: "weiss", g: id } : { b: "farbe", g: id, h, s: 100 }); asked = Date.now(); if (!DEMO) keep(); } catch (e) { toast(e.message, 6000); look(true); } }
  function bind(v) {
    v.querySelectorAll("[data-smc]").forEach(b => { b.onclick = () => { const [id, h] = b.dataset.smc.split("|"); tint(id, h === "" ? null : +h); }; });
    v.querySelectorAll("[data-smh]").forEach(x => { x.onchange = () => tint(x.dataset.smh, +x.value); });
    v.querySelectorAll("[data-smk]").forEach(b => { b.onclick = () => put1(b.dataset.smk, b.getAttribute("aria-checked") !== "true"); });
    v.querySelectorAll("[data-sme]").forEach(b => { b.onclick = () => edit(b.dataset.sme); });
    v.querySelectorAll("[data-smv]").forEach(x => { x.onchange = () => level(x); });
  }
  function edit(k) {
    const r = list().find(x => x.k === k); if (!r) return;
    sheet(`<h2>${esc(r.n)}</h2><form id="smf"><label class="f">Name in der App<input type="text" name="n" maxlength="60" value="${esc(r.n)}" autocomplete="off"></label><label class="c"><input type="checkbox" name="h"${r.h ? " checked" : ""}><span>Auf „Heute“ zeigen</span></label><label class="c"><input type="checkbox" name="x"${r.x ? " checked" : ""}><span>In der Liste ausblenden</span></label><p class="mute">Gilt für alle verbundenen Geräte der Familie. In der Schaltzentrale heißt es „${esc(r.n0)}“.</p><div class="row"><button type="button" class="btn" data-x>Abbrechen</button><button class="btn main">Speichern</button></div></form>`, () => {
      $("smf").onsubmit = e => { e.preventDefault(); const d = fd(e.target), n = d.n.trim(); closeSheet(); put("cfg", { sm: 1, n: n && n !== r.n0 ? n : "", h: !!d.h && !d.x, x: !!d.x }, k); };
    });
  }
  /** Mit dem Code vom Bildschirm der Schaltzentrale koppeln */
  async function join(code) {
    closeSheet(); toast("Wird gekoppelt …", 20000);
    try {
      const key = await FERN.pair(code, ((S.me && pname(S.me)) || "Handy")); if (L1) L1.close(); L1 = null; P = { key, dev: [], at: 0 }; keep(); err = ""; asked = 0; toast("Gekoppelt. Die Geräte werden geholt …", 4000);
      await new Promise(r => setTimeout(r, 1200)); const p = look(true); quiet(render); await p;
    } catch (e) { toast(e.message, 8000); }
  }
  const INTRO = `<p>Lampen und Steckdosen schaltet die App <b>Schaltzentrale</b> auf dem alten Handy zu Hause. Kopple dieses Gerät einmal damit, dann geht es auch von unterwegs.</p><ol class="steps"><li>Öffne auf dem alten Handy die <b>Schaltzentrale</b>, tippe unten auf <b>Familie-App</b> und dann auf <b>Handy koppeln</b>.</li><li>Tippe hier auf <b>Code scannen</b> und halte die Kamera davor.</li></ol><div class="row"><button class="btn main" id="smq">Code scannen</button></div><p class="mute">Jedes Gerät der Familie wird einzeln gekoppelt und bekommt einen eigenen Schlüssel. In der Schaltzentrale kannst du es jederzeit wieder entfernen.</p>`;
  PAGES.smart = { t: "Lampen und Steckdosen", s: () => { const X = list().filter(r => !r.x), n = X.filter(r => r.v && r.on).length; return X.length ? n ? n === 1 ? "Eins ist an" : n + " sind an" : "Alles aus" : "Schalten, auch von unterwegs"; }, r: v => {
    if (!DEMO && !FERN.can()) { v.innerHTML = `<p><b>Hier geht das Schalten nicht.</b> Lampen und Steckdosen schaltest du in der Android-App der Familie, ab Version 1.47. Im Browser und auf dem iPhone geht es nicht, weil der Vermittler ntfy.sh keine Befehle von Webseiten annimmt.</p>`; return; }
    if (!DEMO && !P) { v.innerHTML = INTRO; $("smq").onclick = () => SCAN.open("haus", join); return; }
    look(); const X = list(), A = X.filter(r => !r.x), H = X.filter(r => r.x), G = SMARTM.rooms(A);
    v.innerHTML = (err ? `<p class="late" role="status">${esc(err)}${X.length ? " Der angezeigte Stand kann veraltet sein." : ""}</p>` : "") +
      (A.length ? G.map(g => (G.length > 1 || g.raum ? `<h2>${esc(g.raum || "Ohne Raum")}</h2>` : "") + `<ul class="list">${g.rows.map(r => row(r, true)).join("")}</ul>`).join("") + '<p class="mute">Tippe auf einen Namen, um ihn zu ändern oder das Gerät auf „Heute“ zu zeigen.</p>' : run ? '<p class="empty" role="status">Geräte werden geholt …</p>' : H.length ? '<p class="empty">Alle Geräte sind ausgeblendet.</p>' : err ? "" : '<p class="empty">In der Schaltzentrale ist noch kein Gerät eingerichtet.</p>') +
      (H.length ? `<details><summary><span>Ausgeblendet<small>${H.length}</small></span></summary><ul class="list">${H.map(r => row(r)).join("")}</ul></details>` : "") +
      `<div class="row">${X.length ? '<button class="btn" id="sma">Alles aus</button>' : ""}<button class="btn" id="smn">Stand neu holen</button>${DEMO ? "" : '<button class="btn" id="smd">Entkoppeln</button>'}</div>`;
    bind(v); $("smn").onclick = () => { $("smn").disabled = true; look(true).then(() => { if (v.isConnected) quiet(render); }); };
    if ($("sma")) $("sma").onclick = async () => { $("sma").disabled = true; try { await send({ b: "allesaus" }); if (DEMO) list().forEach(r => SMARTM.set(T().dev, r.id, r.dp, false)); paint(); toast("Alles ist aus"); } catch (e) { toast(e.message, 8000); } if ($("sma")) $("sma").disabled = false; };
    if ($("smd")) $("smd").onclick = () => { if (!confirm("Dieses Gerät von der Schaltzentrale trennen? Entferne es danach auch dort.")) return; if (L1) L1.close(); L1 = null; P = null; keep(); render(); };
  } };
  document.addEventListener("visibilitychange", () => { if (document.hidden && L1 && !run && !Object.keys(wait).length) { L1.close(); asked = 0; } });
  /** Auf „Heute“: nur, was dafür ausgewählt ist */
  const card = () => { if (!DEMO && (!P || !FERN.can() || !Object.values(own()).some(o => o.h))) return ""; if (!DEMO) setTimeout(() => look(), 0); const X = list().filter(r => r.h || DEMO); return X.length ? sec("smart", "Lampen und Steckdosen") + (err ? `<p class="late" role="status">${esc(err)}</p>` : "") + `<ul class="list">${X.map(r => row(r)).join("")}</ul>` : ""; };
  return { card, bind, put: put1, list, look, join };
})();
