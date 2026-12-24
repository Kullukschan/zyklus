"use strict";
/* Arbeitszeit mit Ort und Steuer-Übersicht. Rechnen steht in logic.js. Genaue Standorte bleiben auf diesem Gerät, geteilt werden nur Zeiten und Ortsnamen. */
const PKEY = "familie-orte";
let demoPl = null;
function places() { if (DEMO) return demoPl || (demoPl = [{ id: "s", n: "Schule", kind: "erste", lat: 0, lon: 0, km: 14 }, { id: "h", n: "Zu Hause", kind: "home", lat: 1, lon: 1, nd: true }]); try { return JSON.parse(localStorage.getItem(PKEY)) || []; } catch (e) { return []; } }
function setPlaces(P) {
  if (DEMO) { demoPl = P; return; } try { localStorage.setItem(PKEY, JSON.stringify(P)); } catch (e) { toast("Der Speicher ist voll"); }
  geoPush();
}
/** Dem Handy sagen, an welchen Orten es Ankunft und Abfahrt melden soll. Zu Hause gehört nicht dazu. */
function geoPush() { if (NATIVE && NATIVE.geoSet && !DEMO) NATIVE.geoSet(JSON.stringify(places().filter(p => p.kind !== "home" && p.lat != null).map(p => ({ id: p.id, n: p.n, lat: p.lat, lon: p.lon, r: p.r || 200 })))); }
const geoState = () => { if (!NATIVE || !NATIVE.geoState || DEMO) return null; try { return JSON.parse(NATIVE.geoState()); } catch (e) { return null; } };
const nowHM = () => time(new Date()), myWork = () => all("work").filter(w => w.who === S.me), isOpen = w => !w.b && w.min == null, running = () => myWork().find(isOpen) || null, KW = [["erste", "Erste Tätigkeitsstätte"], ["home", "Zu Hause, Homeoffice"], ["aus", "Woanders (auswärts)"]];
const jobs = () => [...new Set(all("work").filter(w => w.who === S.me && w.job).sort((a, b) => a.d < b.d ? 1 : -1).map(w => w.job))].slice(0, 8);
const byNew = (a, b) => a.d === b.d ? (a.a < b.a ? 1 : -1) : a.d < b.d ? 1 : -1;

function locate() {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error("Dieses Gerät kann seinen Standort nicht bestimmen."));
    navigator.geolocation.getCurrentPosition(p => ok({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }), e => no(new Error(e.code === 1 ? "Der Standort ist für die App nicht erlaubt." : "Der Standort ließ sich gerade nicht bestimmen.")), { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });
  });
}
/** Eintrag aus einem gemerkten Ort. Es werden nur Name und Angaben übernommen, keine Koordinaten. */
const fromPlace = p => ({ kind: p.kind, ort: p.n, km: p.kind === "home" ? null : p.km || null, nd: p.kind === "home" && !!p.nd, auto: p.kind === "aus" && !!p.auto, job: p.job || "" });

// ------------------------------------------------------------------ Beginnen und beenden
function startWork() {
  if (running()) return; const a = nowHM(), d = today(), P = places(); let off = false;
  const begin = (p, how) => { off = true; closeSheet(); const w = Object.assign({ d, a, b: null, pause: 0, who: S.me }, fromPlace(p)); if (p.kind === "erste" && L.wday(d) >= 5) return workSheet(w, { neu: true, t: "Arbeit am Wochenende" }); put("work", w, uid()); toast("Beginn " + a + " · " + p.n + (how ? " am Standort erkannt" : ""), 4000); };
  const other = (msg, pos) => { off = true; workSheet({ d, a, b: null, pause: 0, who: S.me, kind: P.length ? "aus" : "erste", ort: "" }, { neu: true, t: "Wo arbeitest du gerade?", msg, pos }); };
  sheet(`<h2>Arbeit beginnen</h2><p id="wl" role="status">Der Standort wird bestimmt …</p><progress id="wp"></progress>${P.length ? `<h3>Oder selbst wählen</h3><div class="col">${P.map((p, i) => `<button class="btn" data-pl="${i}">${esc(p.n)}</button>`).join("")}<button class="btn" id="wo">Woanders</button></div>` : '<div class="row"><button class="btn" id="wo">Ohne Standort eintragen</button></div>'}<div class="row"><button class="btn" data-x>Abbrechen</button></div>`, s => {
    s.querySelectorAll("[data-pl]").forEach(b => { b.onclick = () => begin(P[+b.dataset.pl]); }); $("wo").onclick = () => other("");
    const mine = $("wl"), live = () => !off && $("wl") === mine && !$("modal").classList.contains("hidden");
    locate().then(pos => {
      if (!live()) return; const r = L.placeAt(P, pos); if (r.place) return begin(r.place, true);
      if (r.unsure && P.length) { mine.textContent = "Der Standort ist gerade zu ungenau." + (r.near ? " Vielleicht bist du bei „" + r.near.n + "“." : "") + " Bitte wähle selbst."; $("wp").remove(); return; }
      other(P.length ? "Du bist an keinem gemerkten Arbeitsort. Bitte halte fest, wo und wofür du arbeitest." : "Das ist dein erster Eintrag. Gib dem Ort einen Namen, dann erkennt ihn die App beim nächsten Mal.", pos);
    }, e => { if (!live()) return; mine.textContent = e.message + (P.length ? " Bitte wähle selbst." : ""); $("wp").remove(); });
  });
}
function stopWork(at) {
  const w = running(); if (!w) return; const same = w.d === today();
  form("Arbeit beenden", `<p class="mute">${esc(w.ort)}, seit ${same ? "" : esc(L.wdm(w.d)) + " "}${esc(w.a)}</p><div class="two"><label class="f">Ende<input type="time" name="b" required value="${esc(at || nowHM())}"></label><label class="f">Pause in Minuten<input type="number" name="pause" min="0" max="600" value="${w.pause || 0}"></label></div>${jobField(w)}${w.kind === "aus" ? awayFields(w) : ""}<p id="wt" role="status"></p>`,
    d => { const n = Object.assign({}, w, { b: d.b, pause: Math.round(+d.pause || 0), job: d.job.trim() }, w.kind === "aus" ? awayRead(d) : {}); if (!okTime(n)) return false; put("work", n); toast("Eingetragen: " + L.hm(L.workMin(n))); });
  const f = $("ff"), up = () => { const m = L.workMin({ a: w.a, b: f.elements.b.value, pause: f.elements.pause.value }); $("wt").textContent = m ? "Arbeitszeit " + L.hm(m) : ""; if (f.elements.h8 && !f.dataset.h) f.elements.h8.checked = m > 480; }; f.oninput = e => { if (e.target.name === "h8") f.dataset.h = 1; up(); }; up();
}
function okTime(w) { if (!w.b) return true; const m = L.workMin(w); if (!m) { toast("Beginn, Ende und Pause passen nicht zusammen", 4000); return false; } return m <= 14 * 60 || confirm("Das sind " + L.hm(m) + ". Stimmt das?"); }
const jobField = w => `<label class="f">Tätigkeit<input type="text" name="job" maxlength="120" list="jl" autocomplete="off" value="${esc(w.job)}" placeholder="z. B. Unterricht, Korrekturen, Schul-IT"></label><datalist id="jl">${jobs().map(j => `<option value="${esc(j)}">`).join("")}</datalist>`;
const awayFields = w => `<label class="f">Anlass<input type="text" name="zweck" maxlength="160" value="${esc(w.zweck)}" placeholder="z. B. Fortbildung, Schulausflug"></label><label class="f">Gefahrene Kilometer, hin und zurück<input type="text" inputmode="decimal" name="kmA" value="${w.km ? String(w.km).replace(".", ",") : ""}"></label><label class="c"><input type="checkbox" name="auto"${w.auto ? " checked" : ""}> <span>Mit dem eigenen Auto</span></label><label class="c"><input type="checkbox" name="h8"${w.h8 ? " checked" : ""}> <span>Mehr als 8 Stunden von zu Hause weg</span></label>`;
const awayRead = d => ({ zweck: (d.zweck || "").trim(), km: L.num(d.kmA) || null, auto: !!d.auto, h8: !!d.h8 });

/** Eintrag anlegen oder ändern. o.pos: Standort, der auf Wunsch als Ort gemerkt wird */
function workSheet(w0, o) {
  o = o || {}; const w = w0 || { d: today(), a: "08:00", b: nowHM(), pause: 0, who: S.me, kind: "erste", ort: "" }, neu = !w.id, P = places();
  form(o.t || (neu ? "Arbeitszeit nachtragen" : "Arbeitszeit ändern"), `${o.msg ? `<p>${esc(o.msg)}</p>` : ""}${!o.pos && P.length ? `<label class="f">Tätigkeitsstätte<select name="pl">${opts([["", "anderer Ort"]].concat(P.map((p, i) => [i, p.n])), P.findIndex(p => p.n === w.ort) < 0 ? "" : P.findIndex(p => p.n === w.ort))}</select></label>` : ""}<label class="f">Ort<input type="text" name="ort" required maxlength="120" autocomplete="off" value="${esc(w.ort)}" placeholder="Name oder Adresse"></label><label class="f">Was ist das für ein Ort?<select name="kind">${opts(KW, w.kind)}</select></label>
    <label class="f">Datum<input type="date" name="d" required max="${today()}" value="${esc(w.d)}"></label><div class="two"><label class="f">Beginn<input type="time" name="a"${w.min == null ? " required" : ""} value="${esc(w.a)}"></label><label class="f">Ende<input type="time" name="b"${w.b ? " required" : ""} value="${esc(w.b)}"></label></div>${w.min == null ? "" : `<label class="f">Oder nur die Dauer in Stunden<input type="text" inputmode="decimal" name="hrs" value="${w.min ? String(L.r2(w.min / 60)).replace(".", ",") : ""}"><small>Leer heißt: Arbeitstag ohne Uhrzeit.</small></label>`}<label class="f">Pause in Minuten<input type="number" name="pause" min="0" max="600" value="${w.pause || 0}"></label>${jobField(w)}
    <div id="kE"><label class="f">Einfache Entfernung zur Arbeit in km<input type="text" inputmode="decimal" name="kmE" value="${w.kind === "erste" && w.km ? String(w.km).replace(".", ",") : ""}"></label><label class="c"><input type="checkbox" name="extra"${w.extra ? " checked" : ""}> <span>Extra dafür hingefahren<small>zum Beispiel an einem freien Tag, am Wochenende oder in den Ferien</small></span></label></div>
    <div id="kH"><label class="c"><input type="checkbox" name="nd"${w.nd ? " checked" : ""}> <span>Für diese Arbeit habe ich im Betrieb keinen eigenen Arbeitsplatz<small>Das gilt oft für Lehrkräfte beim Vorbereiten. Dann zählt der Homeoffice-Tag auch, wenn du am selben Tag dort warst.</small></span></label></div>
    <div id="kA">${awayFields(w)}</div><label class="f">Notiz<textarea name="note" maxlength="1000" rows="2">${esc(w.note)}</textarea></label>${o.pos || neu ? `<div id="kK"><label class="c"><input type="checkbox" name="keep"${o.pos && !P.length ? " checked" : ""}> <span>Als Tätigkeitsstätte merken<small>${o.pos ? "Der genaue Standort bleibt auf diesem Handy." : "Den Standort kannst du später ergänzen."}</small></span></label></div>` : ""}`,
    d => {
      const k = d.kind, n = Object.assign({}, w, { d: d.d, a: d.a, b: d.b || null, pause: Math.round(+d.pause || 0), ort: d.ort.trim(), kind: k, job: d.job.trim(), extra: k === "erste" && !!d.extra, nd: k === "home" && !!d.nd, note: d.note.trim(), zweck: "", km: k === "erste" ? L.num(d.kmE) || null : null, auto: false, h8: false }, k === "aus" ? awayRead(d) : {});
      if (w.min != null) { if (n.a && n.b) n.min = null; else { const h = d.hrs.trim() ? L.num(d.hrs) : 0; if (h == null || h < 0 || h > 24) { toast("Die Dauer kann ich nicht lesen"); return false; } Object.assign(n, { a: "", b: null, min: Math.round(h * 60) }); } }
      if (isOpen(n) && d.d !== today() && neu) { toast("Bitte auch das Ende eintragen"); return false; } if (isOpen(n) && myWork().some(x => isOpen(x) && x.id !== w.id)) { toast("Es läuft schon eine Arbeitszeit. Bitte trag das Ende ein.", 4000); return false; } if (!okTime(n)) return false;
      if (d.keep && !P.some(p => L.fold(p.n) === L.fold(n.ort))) setPlaces(P.concat([Object.assign({ id: uid().slice(0, 12), n: n.ort, kind: k, r: 200, km: n.km, nd: n.nd, auto: n.auto, job: k === "home" ? "" : n.job }, o.pos ? { lat: o.pos.lat, lon: o.pos.lon } : {})]));
      put("work", n, w.id || uid());
    }, neu ? null : () => del(w.id));
  const F = $("ff").elements, up = () => { const k = F.kind.value; $("kE").classList.toggle("hidden", k !== "erste"); $("kH").classList.toggle("hidden", k !== "home"); $("kA").classList.toggle("hidden", k !== "aus"); if ($("kK")) $("kK").classList.toggle("hidden", !!F.pl && F.pl.value !== ""); }; F.kind.onchange = up; up();
  if (F.pl) F.pl.onchange = () => { const p = F.pl.value === "" ? null : P[F.pl.value]; if (!p) return up(); if ($("kK")) F.keep.checked = false; F.ort.value = p.n; F.kind.value = p.kind; if (p.kind === "erste") F.kmE.value = p.km ? String(p.km).replace(".", ",") : ""; if (p.kind === "aus") { F.kmA.value = p.km ? String(p.km).replace(".", ",") : ""; F.auto.checked = !!p.auto; } F.nd.checked = !!p.nd; if (p.job && (!F.job.value || P.some(x => x.job === F.job.value))) F.job.value = p.job; up(); };
}
/** Nach einem Umzug stimmt der Arbeitsweg nicht mehr */
function kmSheet() {
  const P = places().filter(p => p.kind === "erste"); if (!P.length) return;
  form("Wie weit ist es jetzt zur Arbeit?", `<p>Dein Zuhause liegt woanders. Trag die neue einfache Entfernung ein. Schon eingetragene Arbeitstage bleiben, wie sie sind.</p>${P.map((p, i) => `<label class="f">${esc(p.n)}, km<input type="text" inputmode="decimal" name="k${i}" value="${p.km ? String(p.km).replace(".", ",") : ""}"></label>`).join("")}`,
    d => { setPlaces(places().map(x => { const i = P.findIndex(p => p.id === x.id); return i < 0 ? x : Object.assign({}, x, { km: L.num(d["k" + i]) || null }); })); render(); });
}
const KP = [["erste", "Erste Tätigkeitsstätte"], ["aus", "Weitere Tätigkeitsstätte"], ["home", "Zuhause"]];
/** k0: vorgewählte Art bei einem neuen Ort */
function placeSheet(p0, k0) {
  const A = places(), p = p0 || { n: "", kind: k0 || (A.some(x => x.kind === "erste") ? "aus" : "erste"), r: 200 }; let pos = p.lat != null ? { lat: p.lat, lon: p.lon } : null;
  form(p0 ? p0.kind === "home" ? "Zuhause ändern" : "Tätigkeitsstätte ändern" : p.kind === "home" ? "Neues Zuhause" : "Neue Tätigkeitsstätte", `<label class="f">Name oder Adresse<input type="text" name="n" required maxlength="120" autocomplete="off" value="${esc(p.n)}" placeholder="z. B. Schule, Musterweg 5"></label><label class="f">Was ist das für ein Ort?<select name="kind">${opts(KP, p.kind)}</select></label><p class="mute" id="kx"></p><div id="kJ"><label class="f">Arbeit dort<input type="text" name="job" maxlength="120" autocomplete="off" value="${esc(p.job)}" placeholder="z. B. Unterricht oder Name des Arbeitgebers"><small>Wird bei neuen Arbeitszeiten als Tätigkeit vorgeschlagen.</small></label></div>
    <p id="gs" role="status"></p><div class="row"><button type="button" class="btn" id="gh">${pos ? "Standort neu setzen" : "Ich bin gerade hier"}</button></div><label class="f">Oder Koordinaten einfügen<input type="text" name="co" autocomplete="off" placeholder="51.12345, 7.12345"><small>In Google Maps lange auf den Ort tippen, dann stehen sie im Suchfeld.</small></label><label class="f">Umkreis<select name="r">${opts([[100, "100 Meter"], [200, "200 Meter"], [400, "400 Meter"], [800, "800 Meter"]], p.r || 200)}</select></label>
    <div id="kE"><label class="f"><span id="kl"></span><input type="text" inputmode="decimal" name="km" value="${p.km ? String(p.km).replace(".", ",") : ""}"></label><label class="c" id="kc"><input type="checkbox" name="auto"${p.auto ? " checked" : ""}> <span>Dorthin fahre ich mit dem eigenen Auto</span></label></div><div id="kH"><label class="c"><input type="checkbox" name="nd"${p.nd ? " checked" : ""}> <span>Für diese Arbeit habe ich im Betrieb keinen eigenen Arbeitsplatz<small>Das gilt oft für Lehrkräfte beim Vorbereiten.</small></span></label></div>${p0 ? '<p class="mute">Änderungen gelten ab jetzt. Schon eingetragene Arbeitstage behalten Ort und Kilometer.</p>' : ""}`,
    d => { if (A.some(x => x.id !== p.id && L.fold(x.n) === L.fold(d.n))) { toast("Diesen Namen gibt es schon. Bitte wähle einen anderen.", 4000); return false; } if (d.co.trim()) { pos = L.coords(d.co); if (!pos) { toast("Die Koordinaten kann ich nicht lesen. Richtig wäre zum Beispiel 51.12345, 7.12345", 5000); return false; } }
      const homes = places().filter(x => x.kind === "home" && x.lat != null), old = p0 ? homes.find(x => x.id === p0.id) : homes[0], moved = d.kind === "home" && pos && old && L.dist(old, pos) > 200; if (moved) setTimeout(kmSheet, 0);
      const q = Object.assign({}, p, { id: p.id || uid().slice(0, 12), n: d.n.trim(), kind: d.kind, r: +d.r, km: d.kind === "home" ? null : L.num(d.km) || null, nd: d.kind === "home" && !!d.nd, job: d.kind === "home" ? "" : d.job.trim(), auto: d.kind === "aus" && !!d.auto }, pos ? { lat: pos.lat, lon: pos.lon } : {}); setPlaces(p0 ? places().map(x => x.id === q.id ? q : x) : places().concat([q])); V.po = true; render(); }, p0 ? () => { setPlaces(places().filter(x => x.id !== p0.id)); render(); } : null);
  const F = $("ff").elements, up = () => { const k = F.kind.value; $("kE").classList.toggle("hidden", k === "home"); $("kH").classList.toggle("hidden", k !== "home"); $("kl").textContent = k === "erste" ? "Einfache Entfernung von zu Hause in km" : "Gefahrene Kilometer, hin und zurück"; $("kc").classList.toggle("hidden", k !== "aus"); $("kJ").classList.toggle("hidden", k === "home"); $("kx").textContent = k === "erste" ? "Dort bist du dauerhaft zugeordnet. Je Arbeitsverhältnis gibt es höchstens eine erste. Hast du einen zweiten Arbeitgeber, kannst du noch eine anlegen." : k === "aus" ? "Zum Beispiel eine zweite Schule desselben Arbeitgebers. Solche Tage zählen für die Steuer als auswärts." : ""; }, gs = t => { $("gs").textContent = t; }; F.kind.onchange = up; up();
  gs(pos ? "Der Standort ist gespeichert." : "Noch ohne Standort. Tippe auf den Knopf, wenn du dort bist, dann erkennt die App den Ort."); $("gh").onclick = () => { gs("Der Standort wird bestimmt …"); locate().then(x => { if (!$("gs")) return; if (x.acc > 400) return gs("Der Standort ist zu ungenau (etwa " + Math.round(x.acc) + " Meter). Versuch es draußen noch einmal."); pos = x; gs("Standort übernommen, auf etwa " + Math.max(5, Math.round(x.acc)) + " Meter genau."); }, e => { if ($("gs")) gs(e.message); }); };
}

// ------------------------------------------------------------------ Vom Handy gemeldete Besuche
function pendingVisits() {
  if (!NATIVE || !NATIVE.geoEvents || DEMO) return []; let ev = []; try { ev = JSON.parse(NATIVE.geoEvents()); } catch (e) { return []; } const P = places(), W = myWork(), done = visitDone();
  const mm = d => new Date(d).getTime();
  return L.visits(ev).map(v => ({ v, p: P.find(p => p.id === v.p) })).filter(x => x.p && !done.includes(x.v.p + x.v.from) && !W.some(w => { const s = mm(w.d + "T" + w.a); let e = w.b ? mm(w.d + "T" + w.b) : Date.now(); if (e < s) e += 864e5; return w.b ? s < (x.v.to || Date.now()) && e > x.v.from : !x.v.to || w.ort !== x.p.n && s < x.v.to; }));
}
const visitDone = () => { try { return JSON.parse(localStorage.getItem(PKEY + "-ok")) || []; } catch (e) { return []; } }, visitSkip = v => localStorage.setItem(PKEY + "-ok", JSON.stringify(visitDone().concat([v.p + v.from]).slice(-100)));
function visitCards() {
  const R = running(); return pendingVisits().slice(-3).map(x => { const d = L.keyOf(new Date(x.v.from)), key = esc(x.v.p + "|" + x.v.from), when = (d === today() ? "Heute" : L.wdm(d)) + " " + time(x.v.from), end = R && R.ort === x.p.n && x.v.to;
    return `<section class="hint"><h3>${end ? "Feierabend bei " + esc(x.p.n) + "?" : "Arbeit bei " + esc(x.p.n) + "?"}</h3><p>${end ? "Du bist gegen " + time(x.v.to) + " gegangen, die Arbeitszeit läuft noch." : esc(when) + (x.v.to ? " bis " + time(x.v.to) : " angekommen") + ". Die Zeit kann eine halbe Stunde danebenliegen."}</p><div class="row"><button class="btn small" data-vno="${key}">Nein</button><button class="btn small main" data-vok="${key}">${end ? "Beenden" : "Eintragen"}</button></div></section>`; }).join("");
}
function bindVisits(v) {
  const f = k => pendingVisits().find(x => x.v.p + "|" + x.v.from === k);
  v.querySelectorAll("[data-vno]").forEach(b => { b.onclick = () => { const x = f(b.dataset.vno); if (x) visitSkip(x.v); render(); }; });
  v.querySelectorAll("[data-vok]").forEach(b => { b.onclick = () => { const x = f(b.dataset.vok); if (!x) return render(); const R = running(); if (R && R.ort === x.p.n && x.v.to) return stopWork(time(x.v.to)); const w = Object.assign({ d: L.keyOf(new Date(x.v.from)), a: time(x.v.from), b: x.v.to ? time(x.v.to) : null, pause: 0, who: S.me }, fromPlace(x.p)); if (!x.v.to && w.d === today() && !R) return workSheet(w, { neu: true, t: "Seit wann arbeitest du?", msg: "Lass das Ende leer, dann läuft die Arbeitszeit weiter." }); workSheet(Object.assign(w, { b: w.b || (w.d === today() ? nowHM() : "") }), { t: "Stimmt das so?" }); }; });
}

// ------------------------------------------------------------------ Heute und Seite „Arbeitszeit“
function runCard() {
  const w = running(); if (!w) return '<div class="row"><button class="btn main" data-wstart>Arbeit beginnen</button></div>';
  const m = Math.max(0, Math.round((Date.now() - new Date(w.d + "T" + w.a)) / 6e4)), long = m > 12 * 60;
  return `<div class="run${long ? " late" : ""}"><span><b>${esc(w.ort)}</b><small>${esc(L.KINDW[w.kind])}, seit ${w.d === today() ? "" : esc(L.wdm(w.d)) + " "}${esc(w.a)}${m >= 1 ? " (" + L.hm(m) + ")" : ""}${long ? ". Feierabend vergessen?" : ""}</small></span><button class="btn main" data-wstop>Beenden</button></div>`;
}
function workCard() { if (!running() && !places().length) return ""; return "<h2>Arbeit</h2>" + visitCards() + runCard(); }
function bindWork(v) { v.querySelectorAll("[data-wstart]").forEach(b => { b.onclick = startWork; }); v.querySelectorAll("[data-wstop]").forEach(b => { b.onclick = () => stopWork(); }); bindVisits(v); }
const workLine = w => [w.min != null ? (w.min ? "" : "ohne Uhrzeit") : w.b ? w.a + " bis " + w.b : "seit " + w.a, L.KINDW[w.kind], w.job, w.zweck, w.extra ? "extra hingefahren" : ""].filter(Boolean).join(" · ");

PAGES.arbeit = { t: "Arbeitszeit", s: () => { const w = running(); return w ? "Läuft seit " + w.a + ", " + w.ort : "Zeiten mit Ort: Betrieb, Homeoffice, auswärts"; }, r: v => {
  const now = today().slice(0, 7), ym = V.wm || now, W = myWork().filter(w => w.d.slice(0, 7) === ym).sort(byNew), P = places(), g = geoState(), sum = k => W.filter(w => !k || w.kind === k).reduce((a, w) => a + L.workMin(w), 0), days = k => new Set(W.filter(w => w.kind === k).map(w => w.d)).size;
  const PL = (k, t) => { const X = P.filter(p => p.kind === k); return X.length ? `<h3>${t}</h3><ul class="list">${X.map(p => `<li><button class="body" data-pl="${esc(p.id)}">${esc(p.n)}<small>${[p.job ? esc(p.job) : "", p.km ? String(p.km).replace(".", ",") + (k === "erste" ? " km einfach" : " km hin und zurück") : k === "erste" ? '<b class="late">Entfernung fehlt noch</b>' : "", p.lat == null ? '<b class="late">Standort fehlt noch</b>' : ""].filter(Boolean).join(" · ") || "Standort gespeichert"}</small></button></li>`).join("")}</ul>` : ""; };
  v.innerHTML = `${visitCards()}${runCard()}<details id="wo2"${V.po || P.filter(p => p.kind !== "home").length < 1 ? " open" : ""}><summary>Tätigkeitsstätten und Zuhause (${P.length})</summary>${P.length ? PL("erste", "Erste Tätigkeitsstätte") + PL("aus", "Weitere Tätigkeitsstätten") + PL("home", "Zuhause") : '<p class="empty">Trag deine Tätigkeitsstätten und dein Zuhause ein. Dann erkennt die App am Standort, wo du bist.</p>'}<div class="row"><button class="btn" id="wp2">Tätigkeitsstätte hinzufügen</button>${P.some(p => p.kind === "home") ? "" : '<button class="btn" id="wp3">Zuhause hinzufügen</button>'}</div></details><div class="mnav"><button id="wa" aria-label="Vorheriger Monat">‹</button><button class="mid" id="wb">${esc(mName(ym))}</button><button id="wc" aria-label="Nächster Monat"${ym >= now ? " disabled" : ""}>›</button></div>
    ${W.length ? `<div class="big">${L.hm(sum())}<small> gearbeitet</small></div><div class="nums"><div><b>${days("erste")}</b><small>Tage im Betrieb</small></div><div><b>${days("home")}</b><small>Tage Homeoffice</small></div><div><b>${days("aus")}</b><small>Tage auswärts</small></div></div><ul class="list">${W.map(w => `<li><button class="body" data-w="${esc(w.id)}">${esc(L.wdm(w.d))}, ${esc(w.ort)}<small>${esc(workLine(w))}</small></button><b class="amt">${isOpen(w) ? "läuft" : w.min === 0 ? "" : L.hm(L.workMin(w))}</b></li>`).join("")}</ul>` : '<p class="empty">In diesem Monat ist nichts eingetragen.</p>'}
    <div class="row"><button class="btn" id="wn2">Nachtragen</button><button class="btn" id="wx">Zur Steuer</button><button class="btn" id="wi">Importieren</button></div>
    ${g ? `<h2>Ankommen und Gehen merken</h2><p>${g.on ? "Eingeschaltet. An deinen Arbeitsorten, außer zu Hause, meldet sich das Handy beim Ankommen und Gehen. " + (NATIVE.os === "ios" ? "Die Meldung kann ein paar Minuten später kommen, bitte prüf die Uhrzeit." : "Um Akku zu sparen, prüft Android den Ort nur etwa alle 30 Minuten. Die Meldung kann also später kommen, bitte prüf die Uhrzeit.") : "Das Handy kann an deinen Arbeitsorten, außer zu Hause, von selbst Bescheid geben. Dafür braucht die App den Standort „" + (NATIVE.os === "ios" ? "Immer" : "Immer zulassen") + "“."}</p><div class="row"><button class="btn" id="gb">${g.on ? "Ausschalten" : "Einschalten"}</button></div>` : ""}
    <p class="mute">Zeiten und Ortsnamen liegen in eurer Google-Tabelle, alle verbundenen Handys können sie sehen. Die genauen Standorte bleiben auf diesem Handy. An Claude geht davon nichts.</p>`;
  bindWork(v); const mv = d => { V.wm = L.mAdd(ym, d); render(); }; $("wa").onclick = () => mv(-1); $("wc").onclick = () => mv(1); $("wb").onclick = () => { V.wm = ""; render(); };
  $("wn2").onclick = () => workSheet(null); $("wx").onclick = () => go("mehr", "steuer"); $("wi").onclick = importSheet; $("wp2").onclick = () => placeSheet(null); if ($("wp3")) $("wp3").onclick = () => placeSheet(null, "home"); $("wo2").ontoggle = () => { V.po = $("wo2").open; }; if ($("gb")) $("gb").onclick = () => { if (g.on) { NATIVE.geoOff(); render(); } else { geoPush(); NATIVE.geoRequest(); } };
  v.querySelectorAll("[data-w]").forEach(b => { b.onclick = () => workSheet(get(b.dataset.w)); }); v.querySelectorAll("[data-pl]").forEach(b => { b.onclick = () => placeSheet(places().find(p => p.id === b.dataset.pl)); });
} };

// ------------------------------------------------------------------ Steuer
async function saveFile(name, text) {
  if (NATIVE && NATIVE.saveFile) return NATIVE.saveFile(name, text);
  const file = new File([text], name, { type: "text/csv" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === "AbortError") return; } }
  const a = document.createElement("a"), u = URL.createObjectURL(file); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 20000);
}
function exportWork(y) {
  const R = all("work").filter(w => !isOpen(w) && w.d.slice(0, 4) === y).sort((a, b) => -byNew(a, b)); if (!R.length) return toast("In diesem Jahr gibt es keine Arbeitszeiten");
  saveFile("Arbeitszeiten_" + y + ".csv", L.csv([["Datum", "Person", "Beginn", "Ende", "Pause (Min)", "Stunden", "Art", "Ort", "Tätigkeit", "Anlass", "Extra hingefahren", "Einfache Entfernung km", "Gefahrene km auswärts", "Eigenes Auto", "Über 8 Std. weg", "Kein eigener Arbeitsplatz im Betrieb", "Notiz"]].concat(R.map(w => [w.d.split("-").reverse().join("."), pname(w.who), w.a, w.b, w.pause || 0, L.r2(L.workMin(w) / 60), L.KINDW[w.kind], w.ort, w.job, w.zweck, w.extra ? "ja" : "", w.kind === "erste" ? w.km : null, w.kind === "aus" ? w.km : null, w.auto ? "ja" : "", w.h8 ? "ja" : "", w.nd ? "ja" : "", w.note]))));
}
function exportTax(y) {
  const T = L.taxYear(context(), y); if (!T.tagged.length) return toast("In diesem Jahr ist keine Ausgabe markiert");
  saveFile("Steuer-Ausgaben_" + y + ".csv", L.csv([["Bereich", "Kategorie", "Datum", "Text", "Betrag Euro", "Anteil %", "Anrechenbar Euro", "Beleg", "Person", "Notiz"]].concat(T.groups.flatMap(g => g.list.map(x => [g.area, g.n, x.d.split("-").reverse().join("."), x.t || x.cat, x.c / 100, x.txp == null ? 100 : x.txp, x.part / 100, x.bl || "offen", pname(x.who) || "gemeinsam", x.note])))));
}
// ------------------------------------------------------------------ Kassenbon für die Steuer
const TAXBON = `Lies diesen Kassenbon und antworte mit genau einem JSON-Block, damit ich ihn in unsere Familien-App einfügen kann. Schreib Abkürzungen aus. Der Preis ist der Gesamtpreis der Zeile, Rabatte sind eigene Posten mit negativem Preis:
\`\`\`json
{"laden":"","datum":"JJJJ-MM-TT","summe":0.00,"posten":[{"name":"","preis":0.00}]}
\`\`\``;
function taxScan() {
  scanSheet({ t: "Kassenbon für die Steuer", info: "<p>Der ganze Bon zählt für die Steuer. Was privat ist, nimmst du danach heraus. In die Speisekammer kommt nichts.</p>", ask: TAXBON, show: taxBon, answer: txt => BELEG.answer(txt, today()),
    read: txt => { const r = BELEG.parse(txt, today()); if (!r.items.length && !r.total) throw new Error("Auf dem Bild habe ich keine Beträge erkannt. Versuch es mit mehr Licht und ohne Knicke, oder nimm den Weg über Claude."); return r; } });
}
/** Gleicher Betrag in den Tagen danach: wahrscheinlich schon aus dem Konto oder einem Import eingetragen */
const taxTwin = (c, d) => c ? all("money").filter(m => !m.in && !m.goal && m.c === c && m.d >= L.addDays(d, -1) && m.d <= L.addDays(d, 5)).sort((a, b) => Math.abs(L.diff(d, a.d)) - Math.abs(L.diff(d, b.d)))[0] || null : null;
function taxBon(r) {
  const X = r.items, cat0 = BELEG.category(X, r.store), g0 = BELEG.split(X, r.total);
  const row = (x, i) => `<div class="bon${x.take ? "" : " off"}" data-i="${i}"><input type="checkbox" data-f="take"${x.take ? " checked" : ""} aria-label="${esc(x.n || "Zeile")} zählt für die Steuer"><div class="b2 tax"><input type="text" data-f="n" value="${esc(x.n)}" maxlength="80" aria-label="Posten" autocomplete="off"><input type="text" inputmode="decimal" data-f="c" value="${amount(x.c)}" aria-label="Preis in Euro"></div>${x.chk ? '<small class="late">Bitte den Preis prüfen.</small>' : ""}</div>`;
  sheet(`<h2>Stimmt das so?</h2><p class="mute">Entferne den Haken bei allem, was nicht für die Steuer ist.</p><form id="tf"><div class="two"><label class="f">Geschäft<input type="text" id="t1" maxlength="40" autocomplete="off" value="${esc(r.store)}"></label><label class="f">Datum<input type="date" id="t2" required max="${today()}" value="${esc(r.date || today())}">${r.date ? "" : '<small class="late">Nicht erkannt, bitte prüfen</small>'}</label></div><label class="f">Summe auf dem Bon in Euro<input type="text" inputmode="decimal" id="t3" required value="${amount(r.total || g0.tax || null)}"></label>
    <div id="tl">${X.map(row).join("")}</div><p id="tg" role="status"></p><label class="f">Steuer<select id="t4">${opts(L.TAX.map(t => [t[0], t[0]]), cat0)}</select><small id="t5"></small></label><label class="f">Anteil in Prozent<input type="number" id="t6" min="1" max="100" required value="100"></label>
    <label class="c hidden" id="t7"><input type="checkbox" id="t8" checked> <span>Den Rest als normale Ausgabe eintragen<small id="t9"></small></span></label><label class="c hidden" id="tn1"><input type="checkbox" id="tn2" checked> <span>Vorhandene Ausgabe ergänzen<small id="tn3"></small></span></label>
    <p class="mute">Das Foto wird nicht gespeichert. Heb den Bon auf, Thermopapier verblasst mit der Zeit.</p><div class="row"><button type="button" class="btn" data-x>Verwerfen</button><button class="btn main" id="tz"></button></div></form>`, () => {
    sheetGuard = true; let twin = null, g = g0;
    const up = () => {
      const all1 = L.cents($("t3").value), T = X.filter(x => x.take); g = BELEG.split(X, all1); twin = taxTwin(all1, $("t2").value || today());
      const t = L.TAX.find(z => z[0] === $("t4").value); $("t5").textContent = [t[1], TAXNOTE[t[1]]].filter(Boolean).join(". ");
      $("tg").className = g.gap ? "late" : "mute"; $("tg").textContent = !X.length ? "Einzelne Posten konnte ich nicht lesen, es zählt die Summe." : g.gap ? `Die Zeilen ergeben ${E(all1 - g.gap)}, auf dem Bon stehen ${E(all1)}. Vermutlich ist eine Zeile falsch gelesen. ${g.off ? "Prüf die Preise der abgewählten Zeilen, sie werden von der Summe abgezogen." : "Es zählt die Summe."}` : `${T.length} von ${X.length} Zeilen zählen für die Steuer.`;
      $("tz").textContent = E(g.tax) + " eintragen"; $("tz").disabled = !g.tax || X.length > 0 && !T.length; $("t7").classList.toggle("hidden", !g.off); $("t9").textContent = E(g.off) + " ohne Steuer";
      $("tn1").classList.toggle("hidden", !twin); if (twin) $("tn3").textContent = `„${twin.t || twin.cat}“ vom ${L.dm(twin.d)} hat denselben Betrag. So steht nichts doppelt da.`;
    };
    $("tl").oninput = e => { const b = e.target.closest("[data-i]"), x = b && X[b.dataset.i], k = e.target.dataset.f; if (!x) return; if (k === "take") { x.take = e.target.checked; b.classList.toggle("off", !x.take); } else if (k === "n") x.n = e.target.value; else x.c = L.cents(e.target.value.replace(/^\s*[-−]/, "")) * (/^\s*[-−]/.test(e.target.value) ? -1 : 1); up(); };
    ["t2", "t3", "t4"].forEach(i => { $(i).oninput = up; }); up();
    $("tf").onsubmit = e => {
      e.preventDefault(); if (readAmount($("t3").value) == null) return; const store = $("t1").value.trim(), d = $("t2").value, T = X.filter(x => x.take), line = x => x.n + " " + amount(x.c), old = twin && $("tn2").checked ? get(twin.id) : null;
      const tax = { tx: $("t4").value, txp: Math.min(100, Math.max(1, +$("t6").value || 100)), bl: "ja" }, note = T.map(line).join("; ").slice(0, 1000), t = BELEG.label(X, store), cat = L.catOf(store || t, all("money")), rest = g.off && $("t8").checked; closeSheet();
      if (old) put("money", Object.assign(old, { c: g.tax, t: old.t || t, note: (old.note || "").includes(note) ? old.note : [old.note, note].filter(Boolean).join("; ").slice(0, 1000) }, tax)); else put("money", Object.assign({ d, c: g.tax, t, cat, in: false, who: S.me, note }, tax), uid());
      // Ohne den Rest würde eine ergänzte Ausgabe Geld verlieren, das ausgegeben wurde
      if (g.off && (rest || old)) put("money", { d: old ? old.d : d, c: g.off, t: store || "Kassenbon", cat: old ? old.cat : cat, in: false, who: old ? old.who : S.me, tx: "", note: X.filter(x => !x.take).map(line).join("; ").slice(0, 1000) }, uid());
      V.ty = +(old ? old.d : d).slice(0, 4); go("mehr", "steuer"); toast(E(g.tax) + " für die Steuer als „" + tax.tx + "“ eingetragen" + (g.off && (rest || old) ? ", " + E(g.off) + " als normale Ausgabe" : ""), 5000);
    };
  });
}
PAGES.steuer = { t: "Steuer", s: () => { const y = today().slice(0, 4), T = L.taxYear(context(), y); return T.tagged.length ? E(T.c, true) + " markiert für " + y : "Markierte Ausgaben und Arbeitstage fürs Jahr"; }, r: v => {
  const y0 = +today().slice(0, 4), y = V.ty || y0, C = context(), T = L.taxYear(C, String(y)), who = persons().filter(p => all("work").some(w => w.who === p.id && !isOpen(w) && w.d.slice(0, 4) === String(y)));
  const row = (t, s, c) => `<li><span class="body">${t}<small>${s}</small></span><b class="amt">${c}</b></li>`, tg = n => n === 1 ? "ein Tag" : n + " Tage";
  const work = p => { const r = L.workYear(all("work").filter(w => w.who === p.id), y); return `<h3>${bubble(p.id)} ${esc(p.name)}</h3><ul class="list">${r.erste ? row("Fahrten zur ersten Tätigkeitsstätte", tg(r.erste) + (r.extra ? ", davon " + r.extra + " extra gefahren" : "") + (r.noKm ? `, <b class="late">bei ${r.noKm} fehlt die Entfernung</b>` : "") + (r.multi ? `. An ${tg(r.multi).replace("ein Tag", "einem Tag").replace("Tage", "Tagen")} warst du an mehreren ersten Tätigkeitsstätten, gerechnet ist nur der längste Weg` : ""), E(r.ersteC)) : ""}${r.homeAll ? row("Homeoffice-Pauschale", tg(r.home) + " zu 6 €" + (r.homeAll > r.home ? ", " + (r.homeAll - r.home) + " weitere zählen nicht, weil du am selben Tag auch im Betrieb oder überwiegend woanders gearbeitet hast" : "") + (r.home > 210 ? ", höchstens 210 zählen" : ""), E(r.homeC)) : ""}${r.aus ? row("Auswärts: Fahrten", tg(r.aus) + ", " + String(L.r2(r.km)).replace(".", ",") + " km mit dem eigenen Auto", E(r.kmC)) : ""}${r.meal ? row("Auswärts: Verpflegung", tg(r.meal) + " über 8 Stunden", E(r.mealC)) : ""}</ul><p class="mute">Zusammen ${L.hm(r.min)} an ${tg(r.days).replace("ein Tag", "einem Tag").replace("Tage", "Tagen")}.</p>`; };
  v.innerHTML = `<div class="mnav"><button id="ta" aria-label="Vorheriges Jahr">‹</button><button class="mid" id="tb">${y}</button><button id="tc" aria-label="Nächstes Jahr"${y >= y0 ? " disabled" : ""}>›</button></div>
    <h2>Arbeitstage</h2>${who.map(work).join("") || '<p class="empty">Noch keine Arbeitszeiten in diesem Jahr.</p>'}<div class="row"><button class="btn" id="tw">Arbeitszeit öffnen</button><button class="btn" id="ti">Importieren</button>${who.length ? '<button class="btn" id="tx1">Tabelle speichern</button>' : ""}</div>
    <h2>Markierte Ausgaben</h2><div class="row"><button class="btn main" id="tk">Kassenbon fotografieren</button><button class="btn" id="tm2">Von Hand</button></div>${T.groups.length ? `<p>Zusammen ${E(T.c)}${T.open ? ", bei " + (T.open === 1 ? "einer" : T.open) + " ist der Beleg noch offen" : ""}.</p>` : '<p class="empty">Noch nichts markiert. Fotografiere einen Kassenbon oder wähle bei einer Ausgabe das Feld „Steuer“.</p>'}${T.groups.map(g => `<div class="dept">${esc(g.n)} <small>${esc(g.area)}</small> <b>${E(g.c)}</b></div><ul class="list">${g.list.map(x => `<li><button class="body" data-tb="${esc(x.bill || x.id)}">${esc(x.t || x.cat)}<small>${esc(L.dm(x.d))}${x.txp != null && x.txp < 100 ? ", " + x.txp + " % von " + E(x.c) : ""}${x.bl === "ja" ? ", Beleg vorhanden" : x.bl === "nein" ? ", kein Beleg" : ', <b class="late">Beleg offen</b>'}</small></button><b class="amt">${E(x.part)}</b></li>`).join("")}</ul>`).join("")}${T.groups.length ? '<div class="row"><button class="btn" id="tx2">Tabelle speichern</button></div>' : ""}
    ${T.maybe.length ? `<h2>Gehört das dazu?</h2><ul class="list">${T.maybe.slice(0, 10).map(x => `<li><span class="body">${esc(x.t)}<small>${esc([L.dm(x.d), E(x.c), L.taxGuess(x.t, C.money)].join(" · "))}</small></span><button class="btn small" data-tn="${esc(x.bill || x.id)}">Nein</button><button class="btn small main" data-ty="${esc(x.bill || x.id)}">Ja</button></li>`).join("")}</ul>` : ""}
    <p class="mute">Überschlag mit den Pauschalen, Stand Dezember 2026: ${y >= 2026 ? "38 Cent je Entfernungskilometer" : "30 Cent je Entfernungskilometer, ab dem 21. Kilometer 38 Cent"}, 6 € je Homeoffice-Tag (höchstens 1.260 € im Jahr), auswärts 30 Cent je gefahrenem Kilometer und 14 € Verpflegung bei mehr als 8 Stunden. Erstattet der Arbeitgeber etwas, zieh es ab. Das ist keine Steuerberatung.</p>`;
  const mv = d => { V.ty = y + d; render(); }; $("ta").onclick = () => mv(-1); $("tc").onclick = () => mv(1); $("tb").onclick = () => { V.ty = 0; render(); }; $("tw").onclick = () => go("mehr", "arbeit"); $("ti").onclick = importSheet; $("tk").onclick = taxScan; $("tm2").onclick = () => spendSheet(); if ($("tx1")) $("tx1").onclick = () => exportWork(String(y)); if ($("tx2")) $("tx2").onclick = () => exportTax(String(y));
  const edit = id => { const x = get(id); return S.items[id].type === "bill" ? billSheet(x) : spendSheet(x); }; v.querySelectorAll("[data-tb]").forEach(b => { b.onclick = () => edit(b.dataset.tb); });
  v.querySelectorAll("[data-tn]").forEach(b => { b.onclick = () => put(S.items[b.dataset.tn].type, Object.assign(get(b.dataset.tn), { tx: "" })); }); v.querySelectorAll("[data-ty]").forEach(b => { b.onclick = () => { const x = get(b.dataset.ty); put(S.items[x.id].type, Object.assign(x, { tx: L.taxGuess(x.t, C.money), txp: 100 })); }; });
} };
