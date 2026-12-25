"use strict";
/* Überblick über die nächsten Tage, je Person und gemeinsam, zum Lesen und zum Vorlesen */
function overview(from, n) {
  const to = L.addDays(from, n - 1), P = users().concat(persons().filter(p => p.kid)), by = {}, add = (who, k, x) => { const s = by[who && P.some(p => p.id === who) ? who : ""] = by[who && P.some(p => p.id === who) ? who : ""] || { D: {}, daily: [], ev: 0 }; if (k) (s.D[k] = s.D[k] || []).push(x); else s.daily.push(x); if (x.e) s.ev++; };
  S.events.forEach(e => { const a = L.evFrom(e), b = L.evTo(e); if (b < from || a > to) return; const k = a < from ? from : a; add(evWho(e), k, { h: e.ad || a < from ? "" : time(e.s), h2: e.ad || b > a ? "" : time(e.e), t: e.t, till: b > k ? b : "", loc: e.loc, e }); });
  rems().forEach(r => { const every = r.rep && remText(r).startsWith("täglich"), X = remDays(r, from, to); if (!X.length) return; if (every && X.length > 1) add(r.who, "", { h: r.h, t: r.t, r }); else X.forEach(k => add(r.who, k, { h: r.h, t: r.t, r })); });
  all("todo").forEach(x => { if (!x.done && x.due && x.due >= from && x.due <= to) add(x.who, x.due, { h: "", t: x.title, todo: x }); });
  const open = all("todo").filter(x => !x.done && !x.due);
  const sec = P.filter(p => !p.kid || by[p.id]).map(p => [p.id, p.name, p.color]).concat([["", "Gemeinsam", ""]]).map(([id, name, color]) => { const s = by[id] || { D: {}, daily: [], ev: 0 }; return { id, n: name, color, daily: s.daily, open: open.filter(x => (P.some(p => p.id === x.who) ? x.who : "") === id).map(x => x.title), count: s.ev === 0 ? "keine Termine" : s.ev === 1 ? "ein Termin" : s.ev + " Termine", days: Object.keys(s.D).sort().map(k => ({ k, list: s.D[k].sort((a, b) => a.h < b.h ? -1 : a.h > b.h ? 1 : 0) })) }; });
  return { from, to, n, sec };
}
/** Sätze für die Sprachausgabe: Uhrzeiten und Daten ausgeschrieben */
function speech(o, only) {
  const day = k => L.WDL[L.wday(k)] + ", " + +k.slice(8) + ". " + MON[+k.slice(5, 7) - 1], clock = h => { const a = h.split(":"); return (+a[0] === 1 ? "ein" : +a[0]) + " Uhr" + (+a[1] ? " " + +a[1] : ""); }, t = today();
  const out = [o.n === 1 ? "Überblick für " + day(o.from) + "." : "Überblick von " + day(o.from) + ", bis " + day(o.to) + "."];
  o.sec.filter(s => only == null || s.id === only).forEach(s => {
    out.push(s.n + ": " + s.count + ".");
    s.days.forEach(d => { const w = L.diff(t, d.k); out.push((w === 0 ? "Heute, " : w === 1 ? "Morgen, " : "") + day(d.k) + "."); d.list.forEach(x => { const what = x.t.replace(/\s*\(ohne Titel\)/, "Termin ohne Titel"); out.push((x.todo ? "Zu erledigen: " + what : (x.r ? (x.h ? "Um " + clock(x.h) + " Erinnerung: " : "Erinnerung: ") : x.h ? "Um " + clock(x.h) + ": " : "Ganztägig: ") + what) + (x.loc ? ", Ort: " + x.loc.split(",")[0] : "") + (x.till ? ", bis " + day(x.till) : x.h2 && x.h2 !== x.h ? ", bis " + clock(x.h2) : "") + "."); }); });
    if (s.daily.length) out.push("Dazu täglich: " + s.daily.map(x => "um " + clock(x.h) + " " + x.t).join(", ") + "."); if (s.open.length) out.push("Offen ohne Frist: " + s.open.slice(0, 5).join(", ") + (s.open.length > 5 ? " und " + (s.open.length - 5) + " weitere" : "") + ".");
  });
  return out;
}
/** Sprachausgabe: auf Android über das Handy, sonst über den Browser. Der Ton geht dorthin, wo auch Musik läuft, also auch auf Kopfhörer. */
const SPEAK = (() => {
  let on = false, run = 0; const nat = () => !!(NATIVE && NATIVE.speak), can = () => nat() || "speechSynthesis" in window && !!window.SpeechSynthesisUtterance;
  const state = v => { on = v; if ($("ws")) $("ws").textContent = v ? "Stopp" : "Vorlesen"; };
  const stop = () => { run++; if (nat()) NATIVE.speakStop(); else if (can()) speechSynthesis.cancel(); state(false); };
  function say(list) {
    if (!can()) return toast("Dieses Gerät kann nicht vorlesen"); stop(); const id = run; state(true); if (nat()) return NATIVE.speak(JSON.stringify(list));
    const go1 = i => { if (id !== run) return; if (i >= list.length) return state(false); const u = new SpeechSynthesisUtterance(list[i]), v = speechSynthesis.getVoices().filter(x => /^de/i.test(x.lang)); u.lang = "de-DE"; const best = v.find(x => /^de.DE/i.test(x.lang) && x.localService) || v[0]; if (best) u.voice = best; u.onend = () => go1(i + 1); u.onerror = e => { if (id !== run) return; state(false); if (e.error !== "canceled" && e.error !== "interrupted") toast("Das Vorlesen hat nicht geklappt. Fehlt eine deutsche Stimme auf diesem Gerät?", 5000); }; SPEAK.u = u; speechSynthesis.speak(u); }; go1(0);
  }
  return { say, stop, can, on: () => on, native: d => { if (d && d.msg) toast(d.msg, 6000); state(false); } };
})();
PAGES.woche = { t: "Überblick und Vorlesen", s: () => "Die nächsten Tage für jeden und gemeinsam", r: v => {
  // Am Sonntag geht es um die nächste Woche, sonst um die nächsten sieben Tage
  const t = today(), sun = L.wday(t) === 6, W = V.ow = V.ow || { wk: sun, n: 7, tm: false, who: null }, from = W.wk ? L.addDays(L.monday(t), 7) : L.addDays(t, W.tm ? 1 : 0), o = overview(from, W.wk ? 7 : W.n), sec = o.sec.filter(s => W.who == null || s.id === W.who), N = [2, 3, 4, 5, 6, 7, 10, 14];
  const row = x => `<${x.e ? `button class="ev" data-ev="${esc(x.e.id)}" data-cal="${esc(x.e.cal)}"` : 'div class="ev"'} ><time>${x.h ? esc(x.h) + (x.h2 && x.h2 !== x.h ? "<small>" + esc(x.h2) + "</small>" : "") : x.e ? "ganz-<br>tägig" : mini("todo")}</time>${x.e || x.todo ? TAGS.swatch(x.e || x.todo) : "<i></i>"}<span><b>${esc(x.t)}</b><small>${x.r ? mini("erinnern") : ""}${esc([x.r ? "Erinnerung" : x.todo ? "To-do" : "", ...(x.e || x.todo ? TAGS.names(x.e || x.todo) : []), x.loc, x.till ? "bis " + L.wdm(x.till) : ""].filter(Boolean).join(" · "))}</small></span></${x.e ? "button" : "div"}>`;
  v.innerHTML = `<div class="chips wrap" role="group" aria-label="Zeitraum"><button class="chip" data-wk aria-pressed="${W.wk}">Nächste Woche</button>${N.map(n => `<button class="chip" data-n="${n}" aria-pressed="${!W.wk && W.n === n}">${n} Tage</button>`).join("")}</div>
    <div class="two"><label class="f">Eigene Zahl an Tagen<input type="number" id="wn1" min="1" max="60" inputmode="numeric" value="${W.wk ? "" : W.n}"></label><label class="f">Beginn<select id="wb"${W.wk ? " disabled" : ""}>${opts([["", "heute"], ["1", "morgen"]], W.tm ? "1" : "")}</select></label></div>
    <div class="chips wrap" role="group" aria-label="Für wen"><button class="chip" data-w="*" aria-pressed="${W.who == null}">Alle</button>${o.sec.map(s => `<button class="chip" data-w="${esc(s.id)}" aria-pressed="${W.who === s.id}">${esc(s.n)}</button>`).join("")}</div>
    <div class="row"><button class="btn main" id="ws">${SPEAK.on() ? "Stopp" : "Vorlesen"}</button></div><p class="mute">${esc(L.wdm(o.from))} bis ${esc(L.wdm(o.to))}</p>
    ${sec.map(s => `<h2>${esc(s.n)}</h2>${s.days.map(d => `<h3 class="dayh">${esc(L.WDL[L.wday(d.k)] + ", " + L.dm(d.k))}</h3>${d.list.map(row).join("")}`).join("") || (s.daily.length ? "" : '<p class="empty">Nichts eingetragen.</p>')}${s.daily.length ? `<p class="mute">Täglich: ${esc(s.daily.map(x => x.t + " um " + x.h).join(", "))}</p>` : ""}${s.open.length ? `<p class="mute">Offene To-dos ohne Frist: ${esc(s.open.join(", "))}</p>` : ""}`).join("")}
    <p class="mute">Zu wem ein Termin gehört, stellst du im Termin unter „Für wen“ ein oder für einen ganzen Kalender unter „Familie und Kalender“.</p>`;
  const set = x => { SPEAK.stop(); Object.assign(W, x); render(); };
  v.querySelector("[data-wk]").onclick = () => set({ wk: true }); v.querySelectorAll("[data-n]").forEach(b => { b.onclick = () => set({ wk: false, n: +b.dataset.n }); }); v.querySelectorAll("[data-w]").forEach(b => { b.onclick = () => set({ who: b.dataset.w === "*" ? null : b.dataset.w }); });
  $("wn1").onchange = () => { const n = Math.round(+$("wn1").value); if (n >= 1) { $("wn1").blur(); set({ wk: false, n: Math.min(60, n) }); } }; $("wb").onchange = () => set({ tm: !!$("wb").value });
  $("ws").onclick = () => SPEAK.on() ? SPEAK.stop() : SPEAK.say(speech(o, W.who)); bindEv(v);
} };
/** Sonntags ab der eingestellten Zeit auf „Heute“, auch auf Geräten, die nicht selbst melden können */
const weekCard = () => { const w = REMIND.set(); return w.wk && L.wday(today()) === 6 && Date.now() >= at0(today(), w.wkAt) ? `<section class="hint"><h3>${badge("woche")}<span>Eure nächste Woche</span></h3><p>Alle Termine für jeden und gemeinsam, auch zum Vorlesen.</p><div class="row"><button class="btn small main" data-open="mehr:woche">Überblick öffnen</button></div></section>` : ""; };
