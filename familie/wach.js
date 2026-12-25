"use strict";
/* Reaktionstest nach dem Aufwachen: zehn Runden, vorher ist festgelegt, welches Bild zählt.
   In acht Runden steht es neben einem falschen, in zwei fehlt es und man darf nichts antippen. Ergebnisse bleiben auf diesem Gerät. */
const RT = (() => {
  const KIND = [["rakete", "Rakete", "die Rakete"], ["astro", "Astronaut", "den Astronauten"], ["planet", "Planet", "den Planeten"]];
  /** Zehn Runden: { l, r: Bilder links und rechts, ok: Seite des Ziels oder "" }. Die erste Runde hat immer ein Ziel, zwei Runden ohne Ziel folgen nie direkt aufeinander. */
  function plan(goal, rnd) {
    rnd = rnd || Math.random; const O = KIND.map(k => k[0]).filter(k => k !== goal); let a, b; do { a = 1 + Math.floor(rnd() * 9); b = 1 + Math.floor(rnd() * 9); } while (Math.abs(a - b) < 2);
    return Array.from({ length: 10 }, (_, i) => { const s = rnd() < .5, no = i === a || i === b, x = no ? O[0] : goal, y = no ? O[1] : O[Math.floor(rnd() * 2)]; return { l: s ? x : y, r: s ? y : x, ok: no ? "" : s ? "l" : "r" }; });
  }
  const med = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2); };
  /** R: je Runde { ok: Seite des Ziels, tap: Seite oder "", ms } */
  function score(R) { const go = R.filter(r => r.ok), hit = go.filter(r => r.tap === r.ok), no = R.filter(r => !r.ok); return { ms: med(hit.map(r => r.ms)), fast: hit.length ? Math.round(Math.min(...hit.map(r => r.ms))) : null, hit: hit.length, wrong: go.filter(r => r.tap && r.tap !== r.ok).length, miss: go.filter(r => !r.tap).length, fa: no.filter(r => r.tap).length, right: hit.length + no.filter(r => !r.tap).length }; }
  const api = { KIND, plan, med, score }; if (typeof module === "object" && module.exports) module.exports = api; return api;
})();

if (typeof document !== "undefined") {
window.WACH = (() => {
  const G = () => HEALTH.data(), list = () => G().rt || [], H2 = 72e5, nameOf = (g, i) => RT.KIND.find(k => k[0] === g)[i];
  const PIC = {
    rakete: '<path d="M50 6c14 12 19 28 19 44v18H31V50C31 34 36 18 50 6z" fill="#e8eef4"/><path d="M50 6c7 6 12 13 15 21H35C38 19 43 12 50 6z" fill="#d6453d"/><circle cx="50" cy="42" r="8" fill="#3b7dc4" stroke="#7c8b99" stroke-width="3"/><path d="M31 50 17 66v14l14-8zM69 50l14 16v14l-14-8z" fill="#d6453d"/><path d="M40 70h20l-4 8H44z" fill="#7c8b99"/><path d="M43 79h14c0 8-3 12-7 16-4-4-7-8-7-16z" fill="#f5a524"/>',
    astro: '<rect x="24" y="44" width="52" height="34" rx="10" fill="#a9b6c2"/><path d="M33 48h34v26c0 4-3 7-7 7H40c-4 0-7-3-7-7z" fill="#f3f6f9"/><path d="M35 52 20 66l7 7 12-9zM65 52l15 14-7 7-12-9z" fill="#dfe6ec"/><path d="M37 78h11v16H34zM52 78h11l3 16H52z" fill="#dfe6ec"/><circle cx="50" cy="28" r="21" fill="#f3f6f9"/><rect x="35" y="18" width="30" height="21" rx="10" fill="#26364d"/><path d="M41 25c2-3 5-4 8-4" stroke="#fff" stroke-width="3" stroke-linecap="round" fill="none"/><rect x="42" y="58" width="16" height="10" rx="2" fill="#3b7dc4"/>',
    planet: '<circle cx="50" cy="50" r="27" fill="#d99a4e"/><path d="M25 41h50M23 52h54M27 63h46" stroke="#b87732" stroke-width="5"/><path d="M27 38C10 45 1 55 4 60c5 8 32 4 56-7s40-25 36-33c-2-5-13-5-29-1" fill="none" stroke="#f0d9b5" stroke-width="6" stroke-linecap="round"/>'
  };
  const pic = k => `<svg viewBox="0 0 100 100" aria-hidden="true">${PIC[k]}</svg>`;
  /** Letztes Aufwachen, wenn es höchstens zwei Stunden her ist */
  const woke = () => { const n = HEALTH.nights().filter(x => x.off <= Date.now()).slice(-1)[0], b = n && Math.max(n.off, 0); return b && Date.now() - b <= H2 ? b : 0; };
  let run = null;
  function start(up) {
    if (run) return; const goal = RT.KIND[Math.floor(Math.random() * 3)][0], P = RT.plan(goal), R = [], box = document.createElement("div"); let early = 0, timer = 0, t0 = 0, cur = null, i = -1; box.className = "rtx"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Reaktionstest"); document.body.append(box);
    const end = () => { clearTimeout(timer); document.removeEventListener("visibilitychange", hid); box.remove(); run = null; }, hid = () => { if (document.hidden) { end(); toast("Der Test wurde abgebrochen", 4000); } }; run = { stop: end };
    box.innerHTML = `<div class="rth"><span id="xn"></span><button class="btn small" id="xx">Abbrechen</button></div><div class="rtg"><p>Tippe nur auf</p>${pic(goal)}<h2>${nameOf(goal, 2)}</h2><p>Tippe so schnell du kannst. Manchmal ist ${nameOf(goal, 2).replace("den Astronauten", "der Astronaut").replace("den Planeten", "der Planet")} nicht dabei. Dann tippe nichts an.</p><button class="btn main wide" id="xs">Los</button></div>`;
    $("xx").onclick = end; $("xs").onclick = () => { document.addEventListener("visibilitychange", hid); const g = box.querySelector(".rtg"); g.className = "rtf"; g.innerHTML = '<div data-s="l"></div><div data-s="r"></div>'; box.querySelector(".rtf").addEventListener("pointerdown", tap); next(); };
    const cells = () => box.querySelectorAll("[data-s]");
    function next() { cur = null; t0 = 0; cells().forEach(c => { c.innerHTML = ""; }); if (++i >= P.length) return done(); $("xn").textContent = "Runde " + (i + 1) + " von 10"; wait(); }
    function wait() { clearTimeout(timer); timer = setTimeout(show, 1000 + Math.random() * 2000); }
    function show() { const p = P[i]; requestAnimationFrame(() => { if (!run) return; const c = cells(); c[0].innerHTML = pic(p.l); c[1].innerHTML = pic(p.r); cur = p; requestAnimationFrame(t => { t0 = t; }); timer = setTimeout(() => log("", 0), p.ok ? 3000 : 2000); }); }
    function log(tap1, ms) { clearTimeout(timer); R.push({ ok: cur.ok, tap: tap1, ms }); next(); }
    /** Schneller als eine Zehntelsekunde kann niemand reagieren, das ist geraten */
    function tap(e) { e.preventDefault(); if (!cur) { early++; if (navigator.vibrate) navigator.vibrate(30); return wait(); } const c = e.target.closest("[data-s]"); if (!c || !t0) return; const ms = Math.round(e.timeStamp - t0); if (ms < 100) { early++; R.push({ ok: cur.ok, tap: "?", ms }); clearTimeout(timer); return next(); } log(c.dataset.s, ms); }
    function done() { end(); const s = Object.assign({ at: Date.now(), up: up ? Math.max(0, Math.round((Date.now() - up) / 6e4)) : null, early }, RT.score(R)); G().rt = list().concat(s); HEALTH.keep(); render(); result(s); }
  }
  const words = s => [s.right + " von 10 richtig", s.wrong ? s.wrong + "-mal das falsche Bild" : "", s.miss ? s.miss + "-mal verpasst" : "", s.fa ? s.fa + "-mal getippt, obwohl das Ziel fehlte" : "", s.early ? s.early + "-mal zu früh getippt" : ""].filter(Boolean).join(", ");
  const am = s => s.up != null && s.up <= 120;
  function result(s) {
    const old = list().filter(x => x !== s && am(x) && x.ms).slice(-14), m = RT.med(old.map(x => x.ms));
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
    const X = list(), A = X.filter(x => am(x) && x.ms).slice(-30), avg = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
    v.innerHTML = `<p>Zehn kurze Runden, etwa eine Minute. Vorher siehst du, welches Bild du antippen sollst. Am besten machst du den Test in den ersten zwei Stunden nach dem Aufwachen.</p><button class="btn main wide" id="wg">Test starten</button>
      ${A.length ? `<h2>Verlauf nach dem Aufwachen</h2>${chart(A)}<div class="nums"><div><b>${(RT.med(A.slice(-7).map(x => x.ms)) / 1000).toFixed(2).replace(".", ",")} Sek.</b><small>Mitte der letzten ${Math.min(7, A.length)}</small></div><div><b>${avg(A.slice(-7).map(x => x.right)).toFixed(1).replace(".", ",")} von 10</b><small>richtig</small></div></div>` : ""}
      ${X.length ? `<h2>Alle Tests</h2><ul class="list">${X.map((x, i) => `<li><span class="body">${esc(L.wdm(L.keyOf(new Date(x.at))))}, ${time(x.at)}: ${x.ms ? (x.ms / 1000).toFixed(2).replace(".", ",") + " Sekunden" : "kein Treffer"}<small>${esc(words(x))}, ${x.up == null ? "ohne Aufwachzeit" : am(x) ? x.up + " Min. nach dem Aufwachen" : "später am Tag"}</small></span><button class="btn small" data-rd="${i}" aria-label="Diesen Test löschen">Löschen</button></li>`).reverse().slice(0, 60).join("")}</ul>` : ""}
      <label class="c"><input type="checkbox" id="wo"${G().rtOff ? "" : " checked"}> <span>Nach dem Aufwachen auf „Heute“ anbieten<small>Wenn die App deinen Schlaf gemessen hat, bis zwei Stunden danach.</small></span></label><p class="mute">Der Test bleibt auf diesem Gerät. Er zeigt deinen eigenen Verlauf und sagt nichts darüber, ob du fahrtüchtig bist. Die Werte hängen auch vom Handy ab.</p>`;
    $("wg").onclick = begin; $("wo").onchange = e => { G().rtOff = !e.target.checked; HEALTH.keep(); }; v.querySelectorAll("[data-rd]").forEach(b => { b.onclick = () => { if (!confirm("Diesen Test löschen?")) return; G().rt = X.filter((x, i) => i !== +b.dataset.rd); HEALTH.keep(); render(); }; });
    v.querySelectorAll("[data-r]").forEach(r => { r.onclick = r.onpointerenter = () => { $("rb").textContent = r.querySelector("title").textContent; v.querySelectorAll(".hit.on").forEach(x => x.classList.remove("on")); r.classList.add("on"); }; });
  } };
  return {
    card: () => { const w = !G().rtOff && woke(); return w && !list().some(x => x.at > w) ? `<button class="hint jub" data-wach>${badge("wach")}<span><b>Wie wach bist du?</b><small>Reaktionstest, etwa eine Minute</small></span></button>` : ""; },
    bind: v => { const b = v.querySelector("[data-wach]"); if (b) b.onclick = begin; }, stop: () => { if (!run) return false; run.stop(); return true; }, busy: () => !!run,
    restore: a => { let n = 0; (Array.isArray(a) ? a : []).forEach(x => { if (!x || typeof x.at !== "number" || list().some(y => y.at === x.at)) return; const o = {}; ["at", "up", "ms", "fast", "hit", "wrong", "miss", "fa", "right", "early"].forEach(k => { o[k] = typeof x[k] === "number" ? x[k] : null; }); G().rt = list().concat(o).sort((p, q) => p.at - q.at); n++; }); return n; }
  };
})();
}
