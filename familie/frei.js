"use strict";
/* Jubiläen für beliebige Anlässe und der Rauchfrei-Zähler.
   Gemeinsame Jubiläen liegen als „cfg“ mit jb:1 im Abgleich, private nur in HEALTH auf diesem Gerät. Rauchfrei liegt nur auf diesem Gerät, außer es ist für die Sicherung freigegeben. */
const JB = (() => {
  const L = typeof require === "function" && typeof module === "object" ? require("./logic.js") : FL, N = n => n.toLocaleString("de-DE");
  /** Tag plus Monate; am Monatsende der letzte vorhandene Tag */
  function mon(k, n) { const i = +k.slice(0, 4) * 12 + +k.slice(5, 7) - 1 + n, y = Math.floor(i / 12), m = i % 12, last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return String(y).padStart(4, "0") + "-" + String(m + 1).padStart(2, "0") + "-" + String(Math.min(+k.slice(8), last)).padStart(2, "0"); }
  /** Besondere Tage nach d in [from, to]: [{ k, t }]. Fallen zwei auf einen Tag, gewinnt der Zeitraum in Jahren oder Monaten. */
  function marks(d, from, to) {
    const by = {}, put = (k, t) => { if (k > d && k >= from && k <= to && !by[k]) by[k] = { k, t }; }, y0 = +d.slice(0, 4);
    for (let y = Math.max(1, +from.slice(0, 4) - y0); y <= +to.slice(0, 4) - y0; y++) put(mon(d, 12 * y), y === 1 ? "1 Jahr" : y + " Jahre");
    put(mon(d, 1), "1 Monat"); put(mon(d, 3), "3 Monate"); put(mon(d, 6), "Ein halbes Jahr"); put(L.addDays(d, 7), "1 Woche"); [100, 500].forEach(n => put(L.addDays(d, n), n + " Tage")); for (let n = Math.max(1, Math.floor(L.diff(d, from) / 1000)); n <= L.diff(d, to) / 1000; n++) put(L.addDays(d, 1000 * n), N(1000 * n) + " Tage");
    return Object.keys(by).sort().map(k => by[k]);
  }
  const next = (d, t) => marks(d, t, L.addDays(t < d ? d : t, 370))[0] || null, pl = (n, a, b) => n + " " + (n === 1 ? a : b);
  /** „3 Jahre, 2 Monate und 5 Tage“ */
  function span(d, t) { let m = 0; const y = Math.max(0, +t.slice(0, 4) - +d.slice(0, 4) - 1) * 12; for (m = y; mon(d, m + 1) <= t; m++); const X = [[Math.floor(m / 12), "Jahr", "Jahre"], [m % 12, "Monat", "Monate"], [L.diff(mon(d, m), t), "Tag", "Tage"]].filter(x => x[0]).map(x => pl(...x)); return X.length > 1 ? X.slice(0, -1).join(", ") + " und " + X[X.length - 1] : X[0] || "heute"; }
  /** Zähler: volle Tage und Stunden nach der Uhr an der Wand, damit die Zeitumstellung keine Stunde schluckt */
  function run(a, b) { const w = ms => ms - new Date(ms).getTimezoneOffset() * 6e4, h = Math.max(0, Math.floor((w(b) - w(a)) / 36e5)); return { d: Math.floor(h / 24), h: h % 24 }; }
  const saved = (a, b, cost) => Math.max(0, Math.round((b - a) / 864e5 * cost));
  /** Was sich verändern kann. h: Stunden seit der letzten Zigarette, q: Quellen */
  const BODY = [
    [1 / 3, "20 Minuten", "Puls und Blutdruck sinken.", "WHO"],
    [24, "1 Tag", "Im Blut ist praktisch kein Nikotin mehr.", "CDC"],
    [48, "2 Tage", "Das Kohlenmonoxid im Blut ist nach zwölf Stunden bis wenigen Tagen so niedrig wie bei Menschen, die nicht rauchen. Riechen und Schmecken können besser werden.", "WHO, NHS, TK"],
    [72, "3 Tage", "Das Atmen kann leichter fallen, weil sich die Atemwege entspannen.", "NHS"],
    [168, "1 Woche", "Entzugserscheinungen sind meist nach einigen Tagen weitgehend verschwunden. Bei manchen dauert es länger.", "DKFZ"],
    [336, "2 bis 12 Wochen", "Der Kreislauf wird besser und die Lungenfunktion nimmt zu.", "WHO"],
    [1080, "Etwa 6 Wochen", "In einer kleinen Studie mit 28 Personen konnten die Teilnehmenden 45 Tage nach dem Aufhören Gerüche messbar besser unterscheiden und erkennen.", "Studie"],
    [2190, "1 bis 9 Monate", "Husten und Kurzatmigkeit lassen nach.", "WHO"],
    [8766, "1 Jahr", "Das Risiko für einen Herzinfarkt sinkt deutlich. Die WHO nennt für die koronare Herzkrankheit nach einem Jahr etwa die Hälfte des Risikos von Rauchenden, die CDC eine Halbierung des zusätzlichen Risikos nach drei bis sechs Jahren.", "WHO, CDC"],
    [43830, "5 bis 15 Jahre", "Das Schlaganfallrisiko sinkt auf das von Menschen, die nicht rauchen.", "WHO"],
    [87660, "10 Jahre", "Das Risiko für Lungenkrebs ist etwa halb so hoch wie bei Menschen, die weiter rauchen.", "WHO"]
  ].map(x => ({ h: x[0], n: x[1], t: x[2], q: x[3] }));
  const SRC = [["WHO", "https://www.who.int/news-room/q-a-detail/health-benefits-of-smoking-cessation"], ["CDC (USA)", "https://www.cdc.gov/tobacco/about/benefits-of-quitting.html"], ["NHS (Großbritannien)", "https://www.nhs.uk/better-health/quit-smoking/ready-to-quit-smoking/what-could-happen-when-you-quit-smoking"], ["Techniker Krankenkasse", "https://www.tk.de/techniker/gesundheit-und-medizin/behandlungen-und-medizin/sucht/rauchenentwoehnung-nach-der-letzten-zigarette-2015692"], ["Deutsches Krebsforschungszentrum", "https://www.dkfz.de/fileadmin/user_upload/Krebspraevention/Download/pdf/Infografiken_und_Faltblaetter/2026_10-hilfreiche-Tipps-damit-der-Rauchstopp-gelingt.pdf"], ["Studie zum Riechen", "https://avesis.gazi.edu.tr/yayin/f2b228b7-3222-4987-b47f-ff9c6a2550a3/smoking-cessation-improves-olfactory-functions"]];
  const api = { mon, marks, next, span, run, saved, BODY, SRC, pl }; if (typeof module === "object" && module.exports) module.exports = api; return api;
})();

if (typeof document !== "undefined") {
// ---------------------------------------------------------------- Jubiläen
window.JUBEL = (() => {
  const G = () => HEALTH.data(), list = () => all("cfg").filter(x => x.jb).concat((G().jub || []).map(x => Object.assign({ mine: true }, x))).sort((a, b) => a.t.localeCompare(b.t, "de"));
  const line = x => { const t = today(), n = JB.next(x.d, t); return x.d > t ? "in " + JB.span(t, x.d) : [x.d === t ? "heute" : "seit " + JB.span(x.d, t).replace(/Monate(?!n)/, "Monaten").replace(/Jahre(?!n)/, "Jahren").replace(/Tage(?!n)/, "Tagen"), n && (n.k === t ? "heute " + n.t : n.t + " am " + L.dm(n.k) + n.k.slice(0, 4))].filter(Boolean).join(", "); };
  function edit(x) {
    const o = x || { t: "", d: today(), show: false };
    form(x ? "Jubiläum ändern" : "Neues Jubiläum", `<label class="f">Was<input type="text" name="t" required maxlength="80" autocomplete="off" value="${esc(o.t)}" placeholder="z. B. In der neuen Wohnung"></label><label class="f">Seit wann, oder an welchem Tag<input type="date" name="d" required value="${esc(o.d)}"></label><label class="c"><input type="checkbox" name="show"${o.show ? " checked" : ""}> <span>Jeden Tag auf „Heute“ mitzählen<small>Sonst erscheint es dort nur an besonderen Tagen.</small></span></label><label class="c"><input type="checkbox" name="mine"${o.mine ? " checked" : ""}> <span>Nur für mich<small>Bleibt auf diesem Gerät und wird nicht abgeglichen.</small></span></label>`, d => {
      const y = { t: d.t.trim(), d: d.d, show: !!d.show }; if (!y.t || !L.isDay(y.d)) return false; if (x) drop(x); if (d.mine) { G().jub = (G().jub || []).concat(Object.assign({ id: x && x.mine ? x.id : "jb" + uid() }, y)); HEALTH.keep(); render(); } else put("cfg", Object.assign({ jb: 1 }, y), x && !x.mine ? x.id : "jb" + uid()); toast("Gespeichert");
    }, x ? () => { drop(x, true); render(); } : null);
  }
  /** Beim Wechsel zwischen privat und gemeinsam die alte Fassung entfernen */
  function drop(x, gone) { if (x.mine) { G().jub = (G().jub || []).filter(y => y.id !== x.id); HEALTH.keep(); } else if (gone || $("ff") && $("ff").elements.mine.checked) del(x.id); }
  PAGES.jubel = { t: "Jubiläen", s: () => { const n = list().length; return n ? n === 1 ? "Ein Anlass" : n + " Anlässe" : "Runde Tage und Jahrestage mitzählen"; }, r: v => {
    const X = list(); v.innerHTML = `<div class="row"><button class="btn main" id="jn">Neues Jubiläum</button></div>${X.length ? `<ul class="list">${X.map(x => `<li><button class="body" data-j="${esc(x.id)}">${esc(x.t)}<small>${esc(line(x))}${x.mine ? ", nur für dich" : ""}</small></button></li>`).join("")}</ul>` : '<p class="empty">Zum Beispiel der Tag, an dem ihr zusammengekommen seid, der Einzug oder ein neuer Anfang.</p>'}
      <p class="mute">Die App meldet sich nach 1 Woche, nach 1, 3 und 6 Monaten, nach 100 und 500 Tagen, alle 1.000 Tage und zu jedem Jahrestag. Diese Tage stehen auch im Kalender der App. Geburtstage trägst du am besten weiter als Termin ein.</p>`;
    $("jn").onclick = () => edit(null); v.querySelectorAll("[data-j]").forEach(b => { b.onclick = () => edit(list().find(x => x.id === b.dataset.j)); });
  } };
  const marksOn = k => list().flatMap(x => x.d === k && k > today() ? [{ x, t: "" }] : JB.marks(x.d, k, k).map(m => ({ x, t: m.t })));
  const row = (a, b) => `<button class="hint jub" data-open="mehr:jubel">${badge("jubel")}<span><b>${esc(a)}</b><small>${esc(b)}</small></span></button>`;
  return {
    onDay: k => marksOn(k).map(m => row(m.x.t, m.t ? m.t : "Heute ist es so weit")).join(""),
    card: () => { const t = today(), M = marksOn(t), on = new Set(M.map(m => m.x.id)); return M.map(m => row(m.x.t, "Heute: " + m.t)).concat(list().filter(x => x.show && !on.has(x.id)).map(x => row(x.t, line(x)))).join(""); },
    rem: days => { const t = today(); return list().flatMap(x => JB.marks(x.d, t, L.addDays(t, days)).map(m => ({ id: x.id, at: at0(m.k, "09:00"), t: x.t, x: "Heute: " + m.t, go: "mehr:jubel" }))); },
    restore: a => { let n = 0; (Array.isArray(a) ? a : []).forEach(x => { if (x && /^jb[\w-]+$/.test(x.id) && L.isDay(x.d) && x.t && !(G().jub || []).some(y => y.id === x.id)) { G().jub = (G().jub || []).concat({ id: x.id, t: String(x.t).slice(0, 80), d: x.d, show: !!x.show }); n++; } }); return n; }
  };
})();

// ---------------------------------------------------------------- Rauchfrei
window.FREI = (() => {
  const G = () => HEALTH.data(), F = () => G().sf, keep = () => HEALTH.keep(), on = () => !!(F() && F().since && !F().off), dt = ms => { const d = new Date(ms); return L.keyOf(d) + "T" + String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
  const runs = () => on() ? (F().runs || []).concat({ a: F().since, b: Date.now() }) : [], total = () => runs().reduce((s, r) => s + JB.saved(r.a, r.b, F().cost), 0);
  const since = () => { const r = JB.run(F().since, Date.now()); return (r.d ? JB.pl(r.d, "Tag", "Tagen") + (r.d < 14 && r.h ? " und " : "") : "") + (r.d < 14 && (r.h || !r.d) ? JB.pl(r.h, "Stunde", "Stunden") : ""); };
  /** Tage, die ganz in einer rauchfreien Zeit liegen */
  const days = () => runs().flatMap(r => { const out = [], end = L.keyOf(new Date(r.b)), open = r.b > Date.now() - 6e4; for (let k = L.addDays(L.keyOf(new Date(r.a)), 1); k < end || open && k === end; k = L.addDays(k, 1)) out.push(k); return out; }), covers = k => days().includes(k);
  function edit() {
    const f = F() || {}, s = f.since || new Date(today() + "T00:00").getTime();
    form(on() ? "Zähler ändern" : "Rauchfrei begleiten", `<label class="f">Letzte Zigarette<input type="datetime-local" name="a" required max="${dt(Date.now())}" value="${dt(s)}"><small>Ungefähr reicht.</small></label><div class="two"><label class="f">Ausgaben pro Tag in €<input type="text" inputmode="decimal" name="c" required value="${esc(((f.cost == null ? 700 : f.cost) / 100).toLocaleString("de-DE", { minimumFractionDigits: 2 }))}"></label><label class="f">Zigaretten pro Tag<input type="number" inputmode="numeric" name="n" min="0" max="100" value="${f.n == null ? 20 : f.n}"></label></div>
      <label class="c"><input type="checkbox" name="card"${f.card === false ? "" : " checked"}> Auf „Heute“ anzeigen</label><label class="c"><input type="checkbox" name="rem"${f.rem === false ? "" : " checked"}> <span>An besonderen Tagen melden<small>Auf dem Sperrbildschirm steht nicht, worum es geht.</small></span></label><p class="mute">Bleibt auf diesem Gerät, solange du es nicht unter „Sicherung“ freigibst.</p>`, d => {
      const a = new Date(d.a).getTime(), c = L.cents(d.c); if (!(a <= Date.now())) { toast("Der Zeitpunkt liegt noch in der Zukunft"); return false; } if (c == null || c < 0) { toast("Bitte einen Betrag eintragen"); return false; } const last = (f.runs || []).slice(-1)[0]; if (last && a < last.b) { toast("Das liegt vor deinem letzten Neustart"); return false; }
      G().sf = Object.assign({}, f, { since: a, cost: c, n: +d.n || 0, card: !!d.card, rem: !!d.rem }); keep(); if (d.rem) REMIND.need(); REMIND.soon(); render(); toast("Gespeichert");
    });
  }
  function slip(k) {
    const now = Date.now(), at = k && k !== today() ? new Date(k + "T20:00").getTime() : now;
    sheet(`<h2>Du hast geraucht</h2><p>Das passiert vielen und macht die rauchfreie Zeit nicht ungeschehen. Entscheide selbst, wie du weiterzählen willst.</p><label class="f">Wann ungefähr?<input type="datetime-local" id="s1" max="${dt(now)}" value="${dt(at)}"></label><button class="btn main wide" id="s2">Ausrutscher notieren und weiterzählen</button><div class="row"><button class="btn" id="s3">Ab da neu zählen</button><button class="btn" data-x>Abbrechen</button></div><p class="mute">Beim Neuzählen bleiben deine bisherige Zeit und das gesparte Geld stehen.</p>`, () => {
      const go1 = fresh => { const a = new Date($("s1").value).getTime(), f = F(); if (!(a <= Date.now()) || a < f.since) return toast("Der Zeitpunkt passt nicht zum Zähler"); f.slips = (f.slips || []).concat(a); if (fresh) { f.runs = (f.runs || []).concat({ a: f.since, b: a }); f.since = a; } NACHT.setFact(L.keyOf(new Date(a)), "rauch", 1); keep(); REMIND.soon(); closeSheet(); render(); toast(fresh ? "Neu gestartet. Was du geschafft hast, bleibt." : "Notiert. Weiter geht es.", 4000); };
      $("s2").onclick = () => go1(false); $("s3").onclick = () => go1(true);
    });
  }
  function urge() {
    sheet(`<h2>Es geht vorbei</h2><p>Ein starkes Verlangen dauert meist nur einige Minuten, höchstens etwa eine Viertelstunde. Das hilft vielen:</p><ul class="adv"><li><b>Aufschieben:</b> Warte zehn Minuten und entscheide dann neu.</li><li><b>Ausweichen:</b> Geh aus der Situation, in der du sonst geraucht hast.</li><li><b>Abhauen:</b> Verlass den Raum, wenn andere rauchen.</li><li><b>Ablenken:</b> Trink ein Glas Wasser, geh ein paar Schritte, ruf jemanden an.</li></ul><button class="btn main wide" id="u1">Geschafft</button><div class="row"><a class="btn" href="tel:08008313131">Beratung anrufen</a><button class="btn" data-x>Schließen</button></div><p class="mute">Die Rauchfrei-Beratung des Bundesinstituts für Öffentliche Gesundheit ist kostenlos: 0800 8313131, montags bis donnerstags 10 bis 22 Uhr, freitags bis sonntags 10 bis 18 Uhr.</p>`, () => { $("u1").onclick = () => { F().won = (F().won || 0) + 1; keep(); closeSheet(); render(); toast("Stark. Das war Nummer " + F().won + "."); }; });
  }
  function note(i) {
    const N = F().notes || [], x = N[i]; form(x ? "Beobachtung ändern" : "Was fällt dir auf?", `<label class="f">Beobachtung<textarea name="t" rows="3" required maxlength="500">${esc(x ? x.t : "")}</textarea></label><label class="f">Tag<input type="date" name="d" required max="${today()}" value="${x ? x.d : today()}"></label><p class="mute">Zum Beispiel Gerüche, Geschmack, Schlaf, Husten, Stimmung oder Appetit.</p>`, d => { const y = { d: d.d, t: d.t.trim() }; F().notes = (x ? N.map((z, j) => j === i ? y : z) : N.concat(y)).sort((a, b) => a.d < b.d ? -1 : 1); keep(); render(); }, x ? () => { F().notes = N.filter((z, j) => j !== i); keep(); render(); } : null);
  }
  const dayNo = d => L.diff(L.keyOf(new Date(F().since)), d);
  PAGES.rauchfrei = { t: "Rauchfrei", s: () => on() ? "Seit " + since() : "Beim Aufhören begleiten, nur für dich", r: v => {
    if (!on()) { const old = F() && F().since; v.innerHTML = `<p>Der Zähler zeigt dir, wie lange du schon nicht mehr rauchst, was du gespart hast und was sich im Körper verändern kann.</p><button class="btn main wide" id="fe">${old ? "Wieder einschalten" : "Einschalten"}</button><p class="mute">Alles bleibt auf diesem Gerät, solange du es nicht unter „Sicherung“ freigibst.</p>`; $("fe").onclick = () => { if (!old) return edit(); F().off = false; keep(); REMIND.soon(); render(); toast("Der Zähler läuft weiter"); }; return; }
    const f = F(), now = Date.now(), r = JB.run(f.since, now), H = (now - f.since) / 36e5, nx = JB.BODY.find(b => b.h > H), m = JB.next(L.keyOf(new Date(f.since)), today()), R = f.runs || [], N = f.notes || [], hm = time(f.since), best = Math.max(...runs().map(x => JB.run(x.a, x.b).d));
    v.innerHTML = `<div class="big" style="margin-top:16px">${r.d}<small> ${r.d === 1 ? "Tag" : "Tage"} </small>${r.h}<small> Std. rauchfrei</small></div><p>Seit ${esc(L.wdm(L.keyOf(new Date(f.since))))}, ${hm} Uhr. ${r.h || !r.d ? `Um ${hm} Uhr ${r.d === 0 ? "ist der erste Tag" : "sind es " + (r.d + 1) + " volle Tage"}${r.d === 0 ? " geschafft" : ""}.` : ""}</p>
      <div class="nums"><div><b>${L.euro(JB.saved(f.since, now, f.cost))}</b><small>gespart</small></div>${f.n ? `<div><b>${Math.floor((now - f.since) / 864e5 * f.n).toLocaleString("de-DE")}</b><small>Zigaretten nicht geraucht</small></div>` : ""}<div><b>${f.won || 0}-mal</b><small>Verlangen überstanden</small></div></div>
      ${m ? `<p>Als Nächstes: <b>${esc(m.t)}</b> ${esc(rel(m.k))}</p>` : ""}<div class="row"><button class="btn main" id="fu">Ich habe Verlangen</button><button class="btn" id="fs">Ich habe geraucht</button></div>
      <h2>Deine Beobachtungen</h2>${N.length ? `<ul class="list">${N.map((x, i) => `<li><button class="body" data-nt="${i}">${esc(x.t)}<small>${esc(L.wdm(x.d))}${dayNo(x.d) >= 0 ? ", Tag " + (dayNo(x.d) || 1) : ""}</small></button></li>`).reverse().join("")}</ul>` : '<p class="empty">Halte fest, was du an dir bemerkst, zum Beispiel dass du Gerüche stärker wahrnimmst.</p>'}<div class="row"><button class="btn" id="fn">Beobachtung eintragen</button></div>
      <h2>Was sich im Körper verändern kann</h2><ul class="list steps">${JB.BODY.map(b => `<li class="${b.h <= H ? "ok" : b === nx ? "nx" : ""}"><i aria-hidden="true">${b.h <= H ? "✓" : ""}</i><span class="body">${esc(b.n)}${b === nx ? " <em>als Nächstes</em>" : ""}<small>${esc(b.t)}</small><small class="mute">${esc(b.q)}</small></span></li>`).join("")}</ul>
      <p class="mute">Das sind Durchschnittswerte. Bei dir kann es früher, später oder anders sein. Der Appetit nimmt oft zu, weil der Körper laut Techniker Krankenkasse etwa 200 Kilokalorien weniger am Tag verbraucht. Geht es dir nicht gut, sprich mit einer Arztpraxis.</p><p class="mute">Quellen: ${JB.SRC.map(s => `<a href="${s[1]}" target="_blank" rel="noopener">${esc(s[0])}</a>`).join(", ")}</p>
      ${R.length || (f.slips || []).length ? `<h2>Bisher</h2><p>Insgesamt ${runs().reduce((s, x) => s + JB.run(x.a, x.b).d, 0)} volle rauchfreie Tage und ${L.euro(total())} gespart. Die längste Zeit am Stück: ${JB.pl(best, "Tag", "Tage")}.</p><ul class="list">${R.map(x => `<li><span class="body">${JB.pl(JB.run(x.a, x.b).d, "Tag", "Tage")} rauchfrei<small>${esc(L.dm(L.keyOf(new Date(x.a))))} bis ${esc(L.dm(L.keyOf(new Date(x.b))))}</small></span></li>`).join("")}</ul>` : ""}
      <div class="row"><button class="btn" id="fe">Zähler ändern</button><button class="btn" id="fx">Ausschalten</button></div>`;
    $("fe").onclick = edit; $("fu").onclick = urge; $("fs").onclick = () => slip(); $("fn").onclick = () => note(-1); v.querySelectorAll("[data-nt]").forEach(b => { b.onclick = () => note(+b.dataset.nt); });
    $("fx").onclick = () => { if (!confirm("Zähler ausschalten? Beginn, Verlauf und Beobachtungen bleiben gespeichert, du kannst ihn jederzeit wieder einschalten.")) return; f.off = true; keep(); REMIND.soon(); render(); };
  } };
  return {
    covers, days, slip,
    card: () => { if (!on() || F().card === false) return ""; const m = JB.marks(L.keyOf(new Date(F().since)), today(), today())[0]; return `<button class="hint jub" data-open="mehr:rauchfrei">${badge("rauchfrei")}<span><b>Rauchfrei seit ${esc(since())}</b><small>${esc(L.euro(JB.saved(F().since, Date.now(), F().cost)))} gespart${m ? ", heute um " + time(F().since) + " Uhr: " + esc(m.t) : ""}</small></span></button>`; },
    bind: () => { }, rem: days => { if (!on() || F().rem === false) return []; const t = today(); return JB.marks(L.keyOf(new Date(F().since)), t, L.addDays(t, days)).map(m => ({ id: "jbf", at: Math.max(at0(m.k, "09:00"), Math.min(F().since + L.diff(L.keyOf(new Date(F().since)), m.k) * 864e5, at0(m.k, "20:00"))), t: m.t + " geschafft", x: "Schau dir an, was sich getan hat.", go: "mehr:rauchfrei" })); },
    restore: s => { if (!s || typeof s !== "object" || F()) return 0; const ms = x => typeof x === "number" && x >= 0 && x <= Date.now(); if (!ms(s.since) || typeof s.cost !== "number") return 0; G().sf = { since: s.since, cost: s.cost, n: +s.n || 0, off: !!s.off, card: s.card !== false, rem: s.rem !== false, won: +s.won || 0, runs: (s.runs || []).filter(r => r && ms(r.a) && ms(r.b)).map(r => ({ a: r.a, b: r.b })), slips: (s.slips || []).filter(ms), notes: (s.notes || []).filter(x => x && L.isDay(x.d)).map(x => ({ d: x.d, t: String(x.t).slice(0, 500) })) }; return 1; }
  };
})();
}
