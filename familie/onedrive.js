"use strict";
/* Sicherung nach OneDrive übers Internet, ohne PC. Die Geräte schicken ihre Dateien an den Google-Teil, nur der hat Zugang zu OneDrive.
   Gemeinsames liegt dort offen im Ordner der App, Privates unter „Privat/<Person>“ und braucht zum Zurückholen den Schlüssel dieser Person.
   Ein Gerät je Person schreibt die Tabellen. Tonaufnahmen und Bonfotos schickt jedes Gerät, auf dem sie entstanden sind.
   Vom Gerät genommen werden nur Aufnahmen und Fotos, älter als zwei Monate, und nur, wenn OneDrive sie kurz vorher mit der richtigen Größe gemeldet hat. */
const ODM = (() => {
  const DAYS = 62, MAXB = 3e6;
  /** Aufnahme → { p: Pfad in OneDrive }. Ohne Kategorie, damit sich der Name nicht ändert, wenn man sie später einordnet. */
  const clipPath = n => "Tonaufnahmen/" + n.replace(/^(.*\/\S+ \d\d-\d\d-\d\d).*\.wav$/, "$1.wav");
  /** Pakete, die zusammen in eine Anfrage passen */
  function packs(L1, max, n) { const out = []; let p = [], s = 0; L1.forEach(x => { if (p.length && (s + x.b > (max || MAXB) || p.length >= (n || 8))) { out.push(p); p = []; s = 0; } p.push(x); s += x.b; }); if (p.length) out.push(p); return out; }
  /** Was darf vom Gerät? files: [{ k, p, b, t }], cloud: { Pfad: Größe }. Größe und Alter müssen stimmen. */
  const due = (files, cloud, now) => files.filter(f => f.b > 44 && now - f.t > DAYS * 864e5 && Object.prototype.hasOwnProperty.call(cloud, f.p) && cloud[f.p] === f.b);
  /** Welche Dateien sind privat? Alles, was ohne die privaten Angaben nicht oder anders entstünde. */
  function split(open, all) { const O = {}, id = f => f.dir + "/" + f.name; open.forEach(f => { O[id(f)] = f.text; }); return { open, priv: all.filter(f => O[id(f)] !== f.text) }; }
  /** Private Sicherungsdateien einmal je Monat behalten, damit ein Fehler nicht die einzige Fassung ersetzt */
  const nameOf = (f, month) => f.dir + "/" + (f.dir === "Sicherung" ? f.name.replace(/\.json$/, " " + month + ".json") : f.name);
  return { DAYS, clipPath, packs, due, split, nameOf };
})();
if (typeof module === "object" && module.exports) module.exports = ODM;

if (typeof document !== "undefined") window.OD = (() => {
  const KEY = "familie-onedrive", enc = new TextEncoder(); let C = {}; try { C = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* neu beginnen */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(C)); return true; } catch (e) { return false; } };
  const b64u = B => btoa(String.fromCharCode(...new Uint8Array(B))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), sha = async s => b64u(await crypto.subtle.digest("SHA-256", enc.encode(s)));
  const b64 = async blob => { const u = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); }); return u.slice(u.indexOf(",") + 1); }, bytes = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
  const st = () => S.od || {}, mine = () => (st().p || {})[S.me], dev = () => { const g = HEALTH.data(); if (!g.dev) { g.dev = uid().slice(0, 10); HEALTH.keep(); } return g.dev; }, lead = () => !!mine() && mine().dev === dev(), ready = () => !DEMO && !!S.conn && !!S.me && !!st().on && C.who === S.me && !!C.key;
  const cell = () => { const c = navigator.connection; return !!c && c.type === "cellular"; };
  let run = null, prog = "", poll = null, msg = "";
  const od = async (f, o) => { const r = await call(Object.assign({ a: "od", f }, o)); if (r.od) { S.od = r.od; save(); } return r; }, priv = o => Object.assign({ who: S.me, key: C.key }, o);

  /** Schlüssel für den privaten Ordner. Geräte unter „Meine Geräte“ leiten ihn aus ihrem gemeinsamen Schlüssel ab und kennen ihn deshalb alle. */
  async function join(asLead) {
    const os = HEALTH.data().os, old = C.who === S.me ? C.key : ""; if (!os && old && !asLead) return;
    const k = os ? await sha("familie-onedrive|" + os.k) : old || b64u(crypto.getRandomValues(new Uint8Array(32))); if (k === old && !asLead) return;
    await od("ich", { who: S.me, key: k, old: old || "", lead: asLead ? 1 : 0, dev: dev(), n: HEALTH.devName(), dir: BACKUP.file(pname(S.me)) }); if (C.who !== S.me) C = { h: {}, ph: {} }; C.who = S.me; C.key = k; if (asLead) C.since = Date.now(); keep();
  }

  // ---------------------------------------------------------------- Sichern
  const say = t => { prog = t; if ($("od1")) $("od1").textContent = t; };
  /** Dateien schicken, die sich geändert haben. Liefert true, wenn alles drüben ist. */
  async function send(L1, isPriv, end, label) {
    const H = C.h = C.h || {}, out = []; for (const f of L1) { const k = (isPriv ? "p|" : "o|") + f.p, h = await sha(f.cmp); if (H[k] !== h) out.push({ p: f.p, t: f.text, b: enc.encode(f.text).length, k, h }); }
    let n = 0; for (const P of ODM.packs(out)) { if (Date.now() > end) return false; say(label + ", noch " + (out.length - n) + (out.length - n === 1 ? " Datei" : " Dateien")); await od("leg", Object.assign(isPriv ? priv() : {}, { files: P.map(x => ({ p: x.p, t: x.t })) })); P.forEach(x => { H[x.k] = x.h; }); n += P.length; keep(); } return true;
  }
  async function tables(manual, end) {
    const G = await HEALTH.forBackup(), me = {}; if (G[S.me]) me[S.me] = G[S.me]; if (me[S.me] && me[S.me].bad) throw new Error("Private Angaben eines anderen Geräts sind noch nicht vollständig angekommen. Die App versucht es später noch einmal.");
    // Ältere Termine zu holen dauert, deshalb einmal in der Woche und nur bei offener App
    const cal = !BG && (manual || !C.kal || Date.now() - C.kal > 7 * 864e5), KE = cal ? await BACKUP.oldEvents() : null, ZT = await ZEIT.forBackup(), F = ODM.split(BACKUP.files(null, {}, KE, null), BACKUP.files(null, me, KE, ZT)), month = today().slice(0, 7);
    const n = Object.values(me).reduce((s, x) => s + ["stats", "days", "steps", "sp"].reduce((a, k) => a + Object.keys(x.d[k] || {}).length, 0) + (x.d.rt || []).length, 0) + (ZT ? ZT.list.length : 0);
    if (C.n > 20 && n < C.n / 2 && !(manual && confirm("Auf diesem Gerät sind nur noch " + n + " private Angaben, bei der letzten Sicherung waren es " + C.n + ". Trotzdem sichern?"))) throw new Error("Auf diesem Gerät sind viel weniger private Angaben als beim letzten Mal. Prüfe das bitte und sichere dann von Hand.");
    const map = L1 => L1.map(f => { const text = BACKUP.stamped(f); return { p: ODM.nameOf(f, month), text, cmp: BACKUP.body(text) }; });
    if (!await send(map(F.open), false, end, "Tabellen") || !await send(map(F.priv), true, end, "Private Angaben")) return false; if (KE) C.kal = Date.now(); C.n = n; C.day = today(); keep(); await od("fertig", priv()); return true;
  }
  const clips = () => NATIVE && !DEMO ? NACHT.clipList().filter(c => c.b > 44).map(c => ({ id: c.id, f: c.f, b: c.b, t: c.t, p: ODM.clipPath(c.n) })) : [];
  async function sounds(end) {
    const A = C.cl = C.cl || {}, all1 = clips(), k = c => c.id + "/" + c.f, L1 = all1.filter(c => A[k(c)] !== c.b); Object.keys(A).forEach(x => { if (!all1.some(c => k(c) === x)) delete A[x]; }); let n = 0; for (const P of ODM.packs(L1)) {
      if (Date.now() > end) return false; say("Tonaufnahmen, noch " + (L1.length - n)); const files = [], got = [];
      for (const c of P) { const r = await fetch("/native/clip/" + c.id + "/" + c.f); if (!r.ok) continue; const B = await r.blob(); if (B.size !== c.b) continue; files.push({ p: c.p, b: await b64(B) }); got.push(c); }
      if (files.length) { await od("leg", priv({ files })); got.forEach(c => { A[k(c)] = c.b; }); keep(); } n += P.length;
    } return true;
  }
  /** Bonfotos: C.ph[Eintrag] = { h: Prüfsumme des Stands, f: [Pfade], b: { Pfad: Größe }, w: 1 vom Gerät genommen }. Der Name enthält die Prüfsumme, ein neues Foto ersetzt also nie ein altes. */
  async function photos(end) {
    const P = C.ph = C.ph || {}; for (const e of await BONPIC.list()) {
      if (Date.now() > end) return false; const o = P[e.id] || {}; if (o.at === e.at) continue; const h = await sha(e.p.join("|")), m = get(e.id) || {}, files = [], f = [], b = Object.assign({}, o.b);
      for (const u of e.p) { const t = u.slice(u.indexOf(",") + 1), p = "Kassenbons/" + BACKUP.file([m.d, m.t].filter(Boolean).join(" ") || "Bon").slice(0, 60).trim() + " " + e.id.slice(0, 12) + " " + (await sha(u)).replace(/[-_]/g, "a").slice(0, 8) + ".jpg"; f.push(p); if (!b[p]) { files.push({ p, b: t }); } b[p] = bytes(t).length; }
      say("Fotos von Kassenbons"); for (const x of files) await od("leg", priv({ files: [x] })); P[e.id] = { h, at: e.at, f: o.w ? [...new Set(o.f.concat(f))] : f, b, w: o.w }; keep();
    } return true;
  }
  /** Aufräumen, höchstens einmal am Tag: OneDrive wird vorher frisch gefragt */
  async function trim() {
    if (BG || C.tr === today()) return; const now = Date.now(), old = clips().filter(c => now - c.t > ODM.DAYS * 864e5), cloud = {};
    for (const d of new Set(old.map(c => c.p.replace(/\/[^/]*$/, "")))) (await od("liste", priv({ p: d }))).l.forEach(x => { if (!x.d) cloud[d + "/" + x.n] = x.b; });
    const safe = ODM.due(old, cloud, now); old.filter(c => !safe.includes(c)).forEach(c => { delete C.cl[c.id + "/" + c.f]; }); // fehlt drüben: beim nächsten Mal noch einmal schicken
    safe.forEach(c => NACHT.away(c.id, c.f));
    const E = (await BONPIC.list()).filter(e => { const o = C.ph[e.id]; return o && now - e.at > ODM.DAYS * 864e5; });
    if (E.length) { const L1 = {}; (await od("liste", priv({ p: "Kassenbons" }))).l.forEach(x => { L1["Kassenbons/" + x.n] = x.b; }); for (const e of E) { const o = C.ph[e.id]; if (!o.f.length || o.h !== await sha(e.p.join("|")) || !o.f.every(p => L1[p] === o.b[p])) { delete o.at; continue; } const was = o.w; o.w = 1; if (!keep()) { if (!was) delete o.w; break; } await BONPIC.away(e.id); } }
    C.tr = today(); keep();
  }
  /** Läuft nach jedem Abgleich. ms: so lange darf es im Hintergrund dauern */
  function tick(ms) { if (DEMO || !S.conn || !S.me || !st().on || run) return run || Promise.resolve(); return go1(false, Date.now() + (ms || 9e5)); }
  function go1(manual, end) {
    return run = (async () => {
      try {
        const m = mine(); if (C.who !== S.me || !C.key || HEALTH.data().os) { if (!m || C.who !== S.me && !HEALTH.data().os) return; await join(false); }
        if (!ready()) return; if (C.c !== st().c) { C.c = st().c; C.h = {}; C.cl = {}; C.day = C.kal = C.tr = ""; Object.values(C.ph || {}).forEach(o => { delete o.at; if (!o.w) o.b = {}; }); } if (manual) { C.h = {}; C.tr = ""; } // neu verbunden: vielleicht ein anderes OneDrive
        if (lead() && (manual || C.day !== today())) await tables(manual, end); if ((manual || !cell()) && await sounds(end) && await photos(end)) await trim(); C.err = ""; C.at = Date.now(); if (manual) { await od("jetzt"); toast(st().err || "In OneDrive gesichert", 5000); }
      } catch (e) { C.err = e.code === "odkey" ? e.message : e instanceof TypeError ? "Keine Internetverbindung. Die Sicherung geht später weiter." : e.message || "Das Sichern hat nicht geklappt."; if (manual) toast(C.err, 6000); }
    })().then(() => { run = null; prog = ""; keep(); if (V.sub === "sicherung" && $("modal").classList.contains("hidden")) quiet(render); });
  }

  // ---------------------------------------------------------------- Zurückholen
  const load = async (p, isPriv) => bytes((await od("hole", isPriv ? priv({ p }) : { p })).b);
  /** Fotos eines Bons, die nicht mehr auf dem Gerät liegen. null: keine Verbindung oder nicht zu bekommen */
  async function photo(id) { const o = (C.ph || {})[id]; if (!o || !o.w || !ready()) return o && o.w ? null : []; try { const out = []; for (const p of o.f) out.push("data:image/jpeg;base64," + (await od("hole", priv({ p }))).b); return out; } catch (e) { return null; } }
  const photoBack = id => { const o = (C.ph || {})[id]; if (o && o.w) { delete o.w; keep(); } };
  /** Aufnahmen einer Nacht aus OneDrive, auf jedem eigenen Gerät. have: Uhrzeiten, die schon da sind */
  function nightHtml() { return ready() ? '<div id="on"><div class="row"><button type="button" class="btn small" id="onb">Aufnahmen aus OneDrive zeigen</button></div></div>' : ""; }
  function bindNight(n, have) {
    const b = $("onb"), box = $("on"); if (!b) return; const urls = [], d = new Date(n.on), day = d.getHours() < 12 ? L.addDays(L.keyOf(d), -1) : L.keyOf(d), dir = "Tonaufnahmen/Nacht " + day;
    b.onclick = async () => {
      b.disabled = true; let X; try { X = (await od("liste", priv({ p: dir }))).l.filter(x => !x.d && /\.wav$/.test(x.n) && !have.includes(dir + "/" + x.n)); } catch (e) { b.disabled = false; return toast(e instanceof TypeError ? "Dafür brauchst du Internet." : e.message, 5000); } if (!box.isConnected) return;
      box.innerHTML = X.length ? `<h3>In OneDrive</h3>${X.map((x, i) => `<div class="clip"><div><b>${esc(x.n.slice(11, 16).replace("-", ":"))}</b><button type="button" class="btn small" data-oi="${i}">Anhören</button></div></div>`).join("")}` : '<p class="mute">In OneDrive liegen zu dieser Nacht keine weiteren Aufnahmen.</p>';
      box.querySelectorAll("[data-oi]").forEach(y => { y.onclick = async () => { y.disabled = true; y.textContent = "Wird geholt …"; try { const u = URL.createObjectURL(new Blob([await load(dir + "/" + X[y.dataset.oi].n, true)], { type: "audio/wav" })); urls.push(u); setTimeout(() => URL.revokeObjectURL(u), 36e5); const a = document.createElement("audio"); a.controls = true; a.src = u; y.closest(".clip").append(a); y.remove(); a.play().catch(() => { }); } catch (e) { y.disabled = false; y.textContent = "Anhören"; toast(e instanceof TypeError ? "Dafür brauchst du Internet." : e.message, 5000); } }; });
    };
  }
  async function restoreSheet() {
    sheet('<h2>Aus OneDrive zurückholen</h2><p role="status">Sicherungen werden gesucht …</p>'); const box = $("sheet"), live = () => box.querySelector("#oz") || box.querySelector("[role=status]"); let A = [];
    try { const a = await od("liste", { p: "Sicherung" }); A = a.l.filter(x => /\.json$/.test(x.n)).map(x => Object.assign({ pr: false }, x)); if (ready()) A = A.concat((await od("liste", priv({ p: "Sicherung" }))).l.filter(x => /\.json$/.test(x.n)).map(x => Object.assign({ pr: true }, x))); } catch (e) { if (live()) sheet(`<h2>Aus OneDrive zurückholen</h2><p class="late">${esc(e instanceof TypeError ? "Dafür brauchst du Internet." : e.message)}</p><div class="row"><button class="btn" data-x>Schließen</button></div>`); return; }
    if (!live()) return; A.sort((a, b) => b.at - a.at); const row = (x, i) => `<li><button class="body" data-oz="${i}">${esc(x.n.replace(/\.json$/, ""))}<small>${esc(BACKUP.when(x.at))}, ${NACHT.mb(x.b)}</small></button></li>`;
    sheet(`<h2>Aus OneDrive zurückholen</h2><p>Zurück kommt nur, was hier fehlt. Was da ist, bleibt unverändert.</p><div id="oz">${[["Gemeinsames", false], ["Nur für dich", true]].map(g => { const X = A.map((x, i) => [x, i]).filter(x => x[0].pr === g[1]); return X.length ? `<h3>${g[0]}</h3><ul class="list">${X.map(x => row(...x)).join("")}</ul>` : ""; }).join("") || '<p class="empty">Dort liegt noch keine Sicherung.</p>'}</div><div class="row"><button class="btn" data-x>Schließen</button></div>`, s => {
      s.querySelectorAll("[data-oz]").forEach(b => { b.onclick = async () => { const x = A[b.dataset.oz]; b.disabled = true; b.querySelector("small").textContent = "Wird geholt …"; let t; try { t = new TextDecoder().decode(await load("Sicherung/" + x.n, x.pr)); } catch (e) { b.disabled = false; b.querySelector("small").textContent = e instanceof TypeError ? "Dafür brauchst du Internet." : e.message; return; } if (!b.isConnected) return; closeSheet(); BACKUP.restoreText(t); }; });
    });
  }

  // ---------------------------------------------------------------- Seite
  const age = () => Math.max(0, ...[st().at, mine() && mine().at, lead() && !mine().at && C.since].filter(Boolean).map(x => L.diff(L.keyOf(new Date(x)), today())));
  /** Hinweis auf „Heute“, wenn die Sicherung hängt */
  const card = () => { if (DEMO || !st().on) return ""; const late = age() > 3; if (!st().err && !late) return ""; return `<section class="hint"><h3>Die Sicherung nach OneDrive hängt</h3><p>${esc(st().err || C.err || "Seit mehr als drei Tagen ist nichts Neues angekommen.")}</p><div class="row"><button class="btn small main" data-od>Ansehen</button></div></section>`; };
  const bindCard = v => v.querySelectorAll("[data-od]").forEach(b => { b.onclick = () => go("mehr", "sicherung"); });
  const ALL = "Geld, Steuer, Arbeit, Auto, Essen, Inventar, Pflanzen, Listen, Kalender, Schlaf, Tagesprotokoll, Schritte, Sport, Rauchfrei, Reaktionstest, Zyklus, Zeitachse, Tonaufnahmen und Fotos von Kassenbons";
  function html() {
    const s = st(), m = mine(), H = t => `<h2>OneDrive übers Internet</h2>${msg ? `<p class="late" role="alert">${esc(msg)}</p>` : ""}${t}`;
    if (DEMO) return ""; if (!S.conn) return H("<p>Dafür muss die App mit Google verbunden sein.</p>"); if (!S.od) return H('<p>Damit sichert die App alles nach OneDrive, ohne dass ein PC an sein muss. Dein Google-Teil kann das noch nicht. Füg dort das neue <b>Code.gs</b> ein und stell es als neue Version bereit.</p>');
    if (!s.on && s.wait) return H(`<p>Öffne <b>${esc(s.wait.url.replace(/^https:\/\/(www\.)?/, ""))}</b>, gib diesen Code ein und melde dich mit dem Microsoft-Konto an, zu dem dein OneDrive gehört:</p><p class="big">${esc(s.wait.code)}</p><div class="row"><button class="btn main" id="oa">Seite öffnen</button><button class="btn" id="oc">Code kopieren</button><button class="btn" id="ox">Abbrechen</button></div><p class="mute" role="status">Die App wartet auf deine Anmeldung. Der Code gilt etwa 15 Minuten.</p>`);
    if (!s.on) return H(`<p>Die App sichert dann jeden Tag von selbst nach OneDrive, auch wenn kein PC an ist: ${ALL}.</p><p>Du brauchst einmal eine Anwendungs-ID von Microsoft. Wie du sie bekommst, steht in der Anleitung, Abschnitt 12.</p><form id="of"><label class="f">Anwendungs-ID (Client-ID)<input type="text" name="id" required autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(s.id)}" placeholder="1234abcd-12ab-34cd-56ef-1234567890ab"></label><div class="row"><button class="btn main">Bei Microsoft anmelden</button></div></form><p class="mute">Die App bekommt nur ihren eigenen Ordner „Apps“, „Familien-App“, nicht deine anderen Dateien. Die Dateien dort sind lesbar und liegen bei Microsoft. Auf dem Weg gehen sie durch deinen Google-Teil, gespeichert werden sie dort nicht.</p>`);
    const when = x => x ? "zuletzt " + BACKUP.when(x) : "noch nicht gesichert", other = m && !lead();
    return H(`<p id="od1" role="status">${esc(prog || (m ? "Dein Bereich: " + when(m.at) + "." : "Deine privaten Angaben werden noch nicht gesichert."))}</p>${s.err ? `<p class="late">${esc(s.err)}</p>` : ""}${C.err ? `<p class="late">${esc(C.err)}</p>` : ""}<p>Gemeinsames: ${esc(when(s.at))}. Das läuft jede Nacht, auch wenn alle Geräte aus sind.</p>
      ${m ? `<p>${other ? "Deine privaten Angaben sichert „" + esc(m.n) + "“. " : "Dieses Gerät sichert deine privaten Angaben einmal am Tag, sobald es online ist. "}${ready() ? "Tonaufnahmen und Fotos von Kassenbons schickt das Gerät, auf dem sie entstanden sind, im WLAN von selbst. Nach zwei Monaten verschwinden sie von dort, wenn sie sicher in OneDrive liegen. Anhören und ansehen kannst du sie weiter." : ""}</p>` : `<p>Schalte ein, dass auch deine privaten Angaben gesichert werden: Schlaf, Tagesprotokoll, Sport, Rauchfrei, Reaktionstest, Zyklus, Zeitachse, Tonaufnahmen und Fotos von Kassenbons. Wer das OneDrive öffnen kann, kann sie dort lesen.</p>`}
      <div class="row">${m && ready() ? '<button class="btn main" id="o1">Jetzt sichern</button>' : ""}${!m ? '<button class="btn main" id="o2">Meine Angaben mitsichern</button>' : other ? '<button class="btn" id="o2">Auf dieses Gerät umstellen</button>' : ""}<button class="btn" id="o3">Zurückholen</button><button class="btn bad" id="o4">Trennen</button></div>`);
  }
  function watch() { clearInterval(poll); if (st().on || !st().wait) return; let busy1 = false; poll = setInterval(async () => { if (busy1 || document.hidden) return; if (!(V.tab === "mehr" && V.sub === "sicherung")) return clearInterval(poll); busy1 = true; try { const r = await od("frage"); if (r.neu) { clearInterval(poll); msg = ""; C = C.who === S.me ? { who: C.who, key: C.key, ph: C.ph } : {}; await join(true); render(); toast("OneDrive ist verbunden. Die erste Sicherung läuft.", 5000); tick(); } else if (!st().wait) { clearInterval(poll); render(); } } catch (e) { if (!(e instanceof TypeError) && e.code !== "netz") { clearInterval(poll); msg = e.message; if (S.od) S.od.wait = null; render(); } } busy1 = false; }, 6000); }
  const act = (b, f) => { if (b) b.onclick = async () => { b.disabled = true; msg = ""; try { await f(); } catch (e) { msg = e instanceof TypeError ? "Keine Internetverbindung." : e.message; } render(); }; };
  function bind() {
    if ($("of")) $("of").onsubmit = async e => { e.preventDefault(); const b = e.target.querySelector("button"); b.disabled = true; msg = ""; try { await od("start", { id: e.target.elements.id.value }); } catch (x) { msg = x instanceof TypeError ? "Keine Internetverbindung." : x.message; } render(); };
    if ($("oa")) $("oa").onclick = () => openUrl(st().wait.url); if ($("oc")) $("oc").onclick = () => copy(st().wait.code, "Code kopiert"); act($("ox"), () => { clearInterval(poll); return od("aus"); }); watch();
    if ($("o1")) $("o1").onclick = () => { $("o1").disabled = true; if (run) return toast("Die Sicherung läuft schon"); say("Wird gesichert …"); go1(true, Date.now() + 36e5); };
    act($("o2"), async () => { await join(true); C.day = ""; keep(); toast("Eingeschaltet. Die Sicherung läuft.", 4000); tick(); }); if ($("o3")) $("o3").onclick = restoreSheet;
    if ($("o4")) $("o4").onclick = async () => { const w = Object.values(C.ph || {}).filter(o => o.w).length; if (!confirm("Die Verbindung zu OneDrive für die ganze Familie trennen? Die Dateien dort bleiben liegen. Neues wird nicht mehr gesichert, und Aufnahmen und Fotos" + (w ? ", darunter " + w + " ausgelagerte von diesem Gerät," : "") + " lassen sich hier erst nach erneutem Verbinden wieder öffnen.")) return; try { await od("aus"); } catch (e) { toast(e instanceof TypeError ? "Keine Internetverbindung." : e.message, 5000); } render(); };
  }
  const drop = id => { if ((C.ph || {})[id]) { delete C.ph[id]; keep(); } };
  return { tick, html, bind, card, bindCard, photo, photoBack, drop, nightHtml, bindNight, ready, sum: () => st().on ? st().at ? "OneDrive, zuletzt " + BACKUP.when(st().at) : "OneDrive verbunden" : "" };
})();
