"use strict";
/* Reaktionstest nach dem Aufwachen: zehn Runden auf dem ganzen Bildschirm, vorher ist festgelegt, welches Bild zählt.
   Je Runde stehen drei bis fünf Bilder in wechselnder Größe an zufälligen Stellen. In zwei Runden fehlt das Ziel, dann darf man nichts antippen. Ergebnisse bleiben auf diesem Gerät. */
const RT = (() => {
  /** Figur: Schlüssel, Name, im Nominativ und Akkusativ mit Platz für die Farbe */
  const KIND = [["rakete", "Rakete", "die %e Rakete", "die %e Rakete"], ["astro", "Astronaut", "der %e Astronaut", "den %en Astronauten"], ["planet", "Planet", "der %e Planet", "den %en Planeten"]], COL = [["gelb", "gelb"], ["blau", "blau"]];
  /** Alle Bilder als „figur-farbe“ */
  const ALL = KIND.flatMap(k => COL.map(c => k[0] + "-" + c[0])), nameOf = (g, acc) => { const [k, c] = g.split("-"); return KIND.find(x => x[0] === k)[acc ? 3 : 2].replace("%", COL.find(x => x[0] === c)[1]); };
  /** Zehn Runden: { p: Bilder, ok: Stelle des Ziels darin oder -1 }. Die gleiche Figur in der anderen Farbe ist immer dabei, sonst ginge es ohne Nachdenken. Die erste Runde hat immer ein Ziel, zwei Runden ohne Ziel folgen nie direkt aufeinander. */
  function plan(goal, rnd) {
    rnd = rnd || Math.random; const twin = ALL.find(x => x !== goal && x.split("-")[0] === goal.split("-")[0]), O = ALL.filter(x => x !== goal && x !== twin), mix = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    let a, b; do { a = 1 + Math.floor(rnd() * 9); b = 1 + Math.floor(rnd() * 9); } while (Math.abs(a - b) < 2);
    return Array.from({ length: 10 }, (_, i) => { const no = i === a || i === b, n = 3 + Math.floor(rnd() * 3), p = mix([twin].concat(no ? [] : goal, mix(O.slice())).slice(0, n)); return { p, ok: p.indexOf(goal) }; });
  }
  /** Größe und Platz für n Bilder auf w mal h Punkten: [{ x, y, s }], ohne Überlappung, mindestens 72 Punkte groß, solange der Platz reicht */
  function place(n, w, h, rnd) {
    rnd = rnd || Math.random; const gap = 14, m = Math.min(w, h), big = Math.max(84, Math.min(230, m * .46));
    for (let t = 0; t < 60; t++) {
      const max = Math.max(72, big * (1 - t / 80)), S = Array.from({ length: n }, (_, i) => Math.round(72 + (max - 72) * (i + rnd()) / n)).reverse(), out = [];
      for (const s of S) for (let k = 0; k < 60; k++) { const q = { s, x: Math.round(rnd() * (w - s)), y: Math.round(rnd() * (h - s)) }; if (q.x >= 0 && q.y >= 0 && out.every(o => q.x + s + gap <= o.x || o.x + o.s + gap <= q.x || q.y + s + gap <= o.y || o.y + o.s + gap <= q.y)) { out.push(q); break; } }
      if (out.length === n) { for (let i = n - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; }
    }
    // Sehr kleines Fenster: gleichmäßig verteilen
    const c = w > h ? n : Math.ceil(Math.sqrt(n)), r = Math.ceil(n / c), s = Math.floor(Math.min(w / c, h / r) - 6); return Array.from({ length: n }, (_, i) => ({ s, x: Math.round(w / c * (i % c + .5) - s / 2), y: Math.round(h / r * (Math.floor(i / c) + .5) - s / 2) }));
  }
  /** Welches Bild wurde getroffen? Knapp daneben zählt noch dazu. */
  const hit = (P, x, y) => P.map((o, i) => ({ i, d: Math.max(o.x - x, x - o.x - o.s, o.y - y, y - o.y - o.s) })).filter(o => o.d <= 7).sort((a, b) => a.d - b.d).map(o => o.i)[0];
  const med = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2); };
  /** R: je Runde { ok: "z", wenn das Ziel da war, sonst "", tap: "z" Ziel, "x" anderes Bild, "" nichts, ms } */
  function score(R) { const go = R.filter(r => r.ok), hit = go.filter(r => r.tap === r.ok), no = R.filter(r => !r.ok); return { ms: med(hit.map(r => r.ms)), fast: hit.length ? Math.round(Math.min(...hit.map(r => r.ms))) : null, hit: hit.length, wrong: go.filter(r => r.tap && r.tap !== r.ok).length, miss: go.filter(r => !r.tap).length, fa: no.filter(r => r.tap).length, right: hit.length + no.filter(r => !r.tap).length }; }
  const api = { KIND, ALL, nameOf, plan, place, hit, med, score, V: 2 }; if (typeof module === "object" && module.exports) module.exports = api; return api;
})();

if (typeof document !== "undefined") {
window.WACH = (() => {
  const G = () => HEALTH.data(), list = () => G().rt || [], H2 = 72e5, cur2 = x => x.v === RT.V;
  const PIC = {
    rakete: '<path d="M50 6c14 12 19 28 19 44v18H31V50C31 34 36 18 50 6z" fill="A1"/><path d="M50 6c7 6 12 13 15 21H35C38 19 43 12 50 6z" fill="A2"/><circle cx="50" cy="42" r="8" fill="#f3f6f9" stroke="#7c8b99" stroke-width="3"/><path d="M31 50 17 66v14l14-8zM69 50l14 16v14l-14-8z" fill="A2"/><path d="M40 70h20l-4 8H44z" fill="#7c8b99"/><path d="M43 79h14c0 8-3 12-7 16-4-4-7-8-7-16z" fill="#f3f6f9"/>',
    astro: '<rect x="24" y="44" width="52" height="34" rx="10" fill="#a9b6c2"/><path d="M33 48h34v26c0 4-3 7-7 7H40c-4 0-7-3-7-7z" fill="A1"/><path d="M35 52 20 66l7 7 12-9zM65 52l15 14-7 7-12-9z" fill="A1"/><path d="M37 78h11v16H34zM52 78h11l3 16H52z" fill="A1"/><circle cx="50" cy="28" r="21" fill="A3"/><rect x="35" y="18" width="30" height="21" rx="10" fill="#26364d"/><path d="M41 25c2-3 5-4 8-4" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/><rect x="42" y="58" width="16" height="10" rx="2" fill="A2"/>',
    planet: '<circle cx="50" cy="50" r="27" fill="A1"/><path d="M25 41h50M23 52h54M27 63h46" stroke="A2" stroke-width="5"/><path d="M27 38C10 45 1 55 4 60c5 8 32 4 56-7s40-25 36-33c-2-5-13-5-29-1" fill="none" stroke="A3" stroke-width="6" stroke-linecap="round"/>'
  };
  /** Die Farbe steckt in den großen Flächen: gelb oder blau, auch bei Farbenschwäche gut zu unterscheiden */
  const TINT = { gelb: ["#ffd23f", "#b98900", "#fff1b8"], blau: ["#4b9bff", "#1c5fb8", "#cfe4ff"] };
  const pic = g => { const [k, c] = g.split("-"), t = TINT[c]; return `<svg viewBox="0 0 100 100" aria-hidden="true">${PIC[k].replace(/A1/g, t[0]).replace(/A2/g, t[1]).replace(/A3/g, t[2])}</svg>`; };
  /** Letztes Aufwachen, wenn es höchstens zwei Stunden her ist */
  const woke = () => { const n = HEALTH.nights().filter(x => x.off <= Date.now()).slice(-1)[0], b = n && Math.max(n.off, 0); return b && Date.now() - b <= H2 ? b : 0; };
  let run = null;
  function start(up) {
    if (run) return; const goal = RT.ALL[Math.floor(Math.random() * RT.ALL.length)], P = RT.plan(goal), R = [], box = document.createElement("div"); let early = 0, timer = 0, t0 = 0, cur = null, at = [], i = -1, F = null; box.className = "rtx"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Reaktionstest"); document.body.append(box);
    const full = () => document.fullscreenElement === box, end = () => { clearTimeout(timer); document.removeEventListener("visibilitychange", hid); if (full()) document.exitFullscreen().catch(() => { }); box.remove(); run = null; }, hid = () => { if (document.hidden) { end(); toast("Der Test wurde abgebrochen", 4000); } }; run = { stop: end };
    box.innerHTML = `<div class="rth"><span id="xn"></span><button class="btn small" id="xx">Abbrechen</button></div><div class="rtg"><p>Tippe nur auf</p>${pic(goal)}<h2>${RT.nameOf(goal, true)}</h2><p>In jeder Runde erscheinen mehrere Bilder, mal groß, mal klein und immer woanders. Achte auf Figur und Farbe. Manchmal ist ${RT.nameOf(goal)} nicht dabei. Dann tippe nichts an.</p><button class="btn main wide" id="xs">Los</button></div>`;
    $("xx").onclick = end; $("xs").onclick = () => { document.addEventListener("visibilitychange", hid); if (document.fullscreenEnabled && box.requestFullscreen) box.requestFullscreen().catch(() => { }); box.classList.add("on"); F = box.querySelector(".rtg"); F.className = "rtf"; F.innerHTML = ""; F.addEventListener("pointerdown", tap); next(); };
    function next() { cur = null; t0 = 0; F.innerHTML = ""; if (++i >= P.length) return done(); $("xn").textContent = "Runde " + (i + 1) + " von 10"; wait(); }
    function wait() { clearTimeout(timer); timer = setTimeout(show, 1000 + Math.random() * 2000); }
    function show() { requestAnimationFrame(() => { if (!run) return; const p = P[i], r = F.getBoundingClientRect(), pad = 12, top = 60; at = RT.place(p.p.length, r.width - 2 * pad, r.height - top - pad).map(o => ({ s: o.s, x: o.x + pad, y: o.y + top })); F.innerHTML = p.p.map((k, j) => `<i data-k="${k}" style="left:${at[j].x}px;top:${at[j].y}px;width:${at[j].s}px;height:${at[j].s}px">${pic(k)}</i>`).join(""); cur = p; requestAnimationFrame(t => { t0 = t; }); timer = setTimeout(() => log("", 0), p.ok >= 0 ? 4000 : 2500); }); }
    function log(tap1, ms) { clearTimeout(timer); R.push({ ok: cur.ok >= 0 ? "z" : "", tap: tap1, ms }); next(); }
    /** Schneller als eine Zehntelsekunde kann niemand reagieren, das ist geraten. Ein Tippen neben alle Bilder zählt nicht. */
    function tap(e) { e.preventDefault(); if (i >= P.length) return; if (!cur) { early++; if (navigator.vibrate) navigator.vibrate(30); return wait(); } if (!t0) return; const r = F.getBoundingClientRect(), j = RT.hit(at, e.clientX - r.left, e.clientY - r.top), ms = Math.round(e.timeStamp - t0); if (j == null) return; if (ms < 100) { early++; return log("?", ms); } log(j === cur.ok ? "z" : "x", ms); }
    /** Das letzte Antippen löst beim Loslassen noch einen Klick aus. Er soll nicht das Ergebnis schließen oder etwas auf der Seite darunter treffen. */
    function done() { $("xn").textContent = "Fertig"; timer = setTimeout(finish, 450); }
    function finish() { end(); const s = Object.assign({ at: Date.now(), v: RT.V, up: up ? Math.max(0, Math.round((Date.now() - up) / 6e4)) : null, early }, RT.score(R)); G().rt = list().concat(s); HEALTH.keep(); render(); result(s); }
  }
  const words = s => [s.right + " von 10 richtig", s.wrong ? s.wrong + "-mal das falsche Bild" : "", s.miss ? s.miss + "-mal verpasst" : "", s.fa ? s.fa + "-mal getippt, obwohl das Ziel fehlte" : "", s.early ? s.early + "-mal zu früh getippt" : ""].filter(Boolean).join(", ");
  const am = s => s.up != null && s.up <= 120;
  function result(s) {
    const old = list().filter(x => x !== s && cur2(x) && am(x) && x.ms).slice(-14), m = RT.med(old.map(x => x.ms));
    sheet(`<h2>Dein Ergebnis</h2><div class="big">${s.ms == null ? "–" : (s.ms / 1000).toFixed(2).replace(".", ",")}<small> Sekunden im Mittel</small></div><p>${esc(words(s))}.${s.fast ? " Am schnellsten: " + (s.fast / 1000).toFixed(2).replace(".", ",") + " Sekunden." : ""}</p>${s.ms && am(s) && old.length >= 3 ? `<p>Dein üblicher Wert nach dem Aufwachen: ${(m / 1000).toFixed(2).replace(".", ",")} Sekunden. ${Math.abs(s.ms - m) < 25 ? "Heute liegst du im üblichen Bereich." : "Heute bist du " + Math.abs(s.ms - m) + " Millisekunden " + (s.ms < m ? "schneller." : "langsamer.")}</p>` : ""}<div class="row"><button class="btn main" data-x>Fertig</button></div>`);
  }
  /** Ohne bekannte Aufwachzeit einmal fragen, damit sich die Werte vergleichen lassen */
  function begin() {
    const w = woke(); if (w) return start(w);
    sheet('<h2>Reaktionstest</h2><p>Wann bist du aufgewacht? Verglichen werden nur Tests bis zwei Stunden danach.</p><label class="f">Aufgewacht um<input type="time" id="wt"></label><button class="btn main wide" id="w1a">Weiter</button><div class="row"><button class="btn" id="w2a">Ohne Angabe testen</button><button class="btn" data-x>Abbrechen</button></div>', () => {
      $("w2a").onclick = () => { closeSheet(); start(0); }; $("w1a").onclick = () => { const t = $("wt").value; if (!t) return toast("Bitte eine Uhrzeit wählen"); let a = new Date(today() + "T" + t).getTime(); if (a > Date.now()) a = new Date(L.addDays(today(), -1) + "T" + t).getTime(); closeSheet(); start(a); };
    });
  }
  function chart(X) {
    const W = 640, H = 220, x0 = 62, y0 = 14, h = H - 46, v = X.map(x => x.ms), lo = Math.max(0, Math.floor((Math.min(...v) - 30) / 100) * 100), hi = Math.max(lo + 200, Math.ceil((Math.max(...v) + 20) / 100) * 100), st = Math.ceil((hi - lo) / 400) * 100, Y = m => y0 + h - (m - lo) / (hi - lo) * h, w = (W - x0 - 14) / X.length, C = i => x0 + w * (i + .5); let g = "";
    for (let m = lo; m <= hi; m += st) g += `<line x1="${x0}" x2="${W}" y1="${Y(m)}" y2="${Y(m)}" class="gr"/><text x="${x0 - 8}" y="${Y(m) + 5}" text-anchor="end">${(m / 1000).toFixed(1).replace(".", ",")}</text>`;
    g += `<polyline class="ln" points="${X.map((x, i) => C(i) + "," + Y(x.ms)).join(" ")}"/>`; X.forEach((x, i) => { g += `<circle class="dt" cx="${C(i)}" cy="${Y(x.ms)}" r="5"/><rect class="hit" x="${x0 + w * i}" y="0" width="${w}" height="${H}" data-r="${i}"><title>${esc(L.wdm(L.keyOf(new Date(x.at))) + ": " + (x.ms / 1000).toFixed(2).replace(".", ",") + " Sekunden, " + x.right + " von 10 richtig")}</title></rect>`; });
    [0, X.length - 1].forEach((i, j) => { if (!j || i) g += `<text x="${j ? W - 4 : x0}" y="${H - 6}" text-anchor="${j ? "end" : "start"}">${esc(L.dm(L.keyOf(new Date(X[i].at))))}</text>`; }); return `<svg class="tbc" viewBox="0 0 ${W} ${H}" role="img" aria-label="Reaktionszeit in Sekunden, die letzten Tests">${g}</svg><p class="mute" id="rb" role="status">Sekunden bis zum Tippen, weniger ist schneller. Tippe in das Diagramm für einzelne Werte.</p>`;
  }
  PAGES.wach = { t: "Reaktionstest", s: () => { const l = list().slice(-1)[0]; return l && l.ms ? "Zuletzt " + (l.ms / 1000).toFixed(2).replace(".", ",") + " Sekunden" : "Aufmerksamkeit nach dem Aufwachen"; }, r: v => {
    const X = list(), A = X.filter(x => cur2(x) && am(x) && x.ms).slice(-30), old = X.some(x => !cur2(x)), avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
    v.innerHTML = `<p>Zehn kurze Runden auf dem ganzen Bildschirm, etwa eine Minute. Vorher siehst du, welches Bild du antippen sollst. Danach suchst du es zwischen anderen Bildern, die immer woanders und verschieden groß erscheinen. Am besten machst du den Test in den ersten zwei Stunden nach dem Aufwachen.</p><button class="btn main wide" id="wg">Test starten</button>
      ${A.length ? `<h2>Verlauf nach dem Aufwachen</h2>${chart(A)}<div class="nums"><div><b>${(RT.med(A.slice(-7).map(x => x.ms)) / 1000).toFixed(2).replace(".", ",")} Sek.</b><small>Mitte der letzten ${Math.min(7, A.length)}</small></div><div><b>${avg(A.slice(-7).map(x => x.right)).toFixed(1).replace(".", ",")} von 10</b><small>richtig</small></div></div>` : ""}${old ? '<p class="mute">Der Test ist jetzt schwieriger als früher. Der Verlauf und dein üblicher Wert beginnen deshalb neu. Ältere Ergebnisse stehen unten als „alte Fassung“.</p>' : ""}
      ${X.length ? `<h2>Alle Tests</h2><ul class="list">${X.map((x, i) => `<li><span class="body">${esc(L.wdm(L.keyOf(new Date(x.at))))}, ${time(x.at)}: ${x.ms ? (x.ms / 1000).toFixed(2).replace(".", ",") + " Sekunden" : "kein Treffer"}<small>${esc(words(x))}, ${x.up == null ? "ohne Aufwachzeit" : am(x) ? x.up + " Min. nach dem Aufwachen" : "später am Tag"}${cur2(x) ? "" : ", alte Fassung"}</small></span><button class="btn small" data-rd="${i}" aria-label="Diesen Test löschen">Löschen</button></li>`).reverse().slice(0, 60).join("")}</ul>` : ""}
      <label class="c"><input type="checkbox" id="wo"${G().rtOff ? "" : " checked"}> <span>Nach dem Aufwachen auf „Heute“ anbieten<small>Wenn die App deinen Schlaf gemessen hat, bis zwei Stunden danach.</small></span></label><p class="mute">Der Test bleibt auf diesem Gerät, solange du ihn nicht unter „Sicherung“ freigibst. Er zeigt deinen eigenen Verlauf und sagt nichts darüber, ob du fahrtüchtig bist. Die Werte hängen auch vom Handy ab.</p>`;
    $("wg").onclick = begin; $("wo").onchange = e => { G().rtOff = !e.target.checked; HEALTH.keep(); }; v.querySelectorAll("[data-rd]").forEach(b => { b.onclick = () => { if (!confirm("Diesen Test löschen?")) return; G().rt = X.filter((x, i) => i !== +b.dataset.rd); HEALTH.keep(); render(); }; });
    v.querySelectorAll("[data-r]").forEach(r => { r.onclick = r.onpointerenter = () => { $("rb").textContent = r.querySelector("title").textContent; v.querySelectorAll(".hit.on").forEach(x => x.classList.remove("on")); r.classList.add("on"); }; });
  } };
  return {
    card: () => { const w = !G().rtOff && woke(); return w && !list().some(x => x.at > w) ? `<button class="hint jub" data-wach>${badge("wach")}<span><b>Wie wach bist du?</b><small>Reaktionstest, etwa eine Minute</small></span></button>` : ""; },
    bind: v => { const b = v.querySelector("[data-wach]"); if (b) b.onclick = begin; }, stop: () => { if (!run) return false; run.stop(); return true; }, busy: () => !!run,
    restore: a => { let n = 0; (Array.isArray(a) ? a : []).forEach(x => { if (!x || typeof x.at !== "number" || list().some(y => y.at === x.at)) return; const o = {}; ["at", "v", "up", "ms", "fast", "hit", "wrong", "miss", "fa", "right", "early"].forEach(k => { o[k] = typeof x[k] === "number" ? x[k] : null; }); if (!o.v) delete o.v; G().rt = list().concat(o).sort((p, q) => p.at - q.at); n++; }); return n; }
  };
})();
}
