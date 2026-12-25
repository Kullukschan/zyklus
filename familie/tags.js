"use strict";
/* Tags für Termine und To-dos: Farbe, Ein- und Ausblenden, Zuordnung von selbst. Dazu die To-dos im Google Kalender.
   Ein Tag liegt als Eintrag „cfg“ mit tg:1 (n: Name, h: Farbton 0 bis 359 oder -1 für Grau, w: Wörter, t: genaue Titel, c: Kalender, pos: Rang).
   Eigene Angaben eines Termins stehen in seinem Zusatz (erinnern.js) als tg und col, bei To-dos direkt im Eintrag. Ohne eigene Angabe gelten die Regeln der Tags. */

// ---------------------------------------------------------------- Rechnen, ohne Oberfläche
const TG = (() => {
  const HUES = [[25, "Rot"], [55, "Orange"], [95, "Ocker"], [145, "Grün"], [195, "Türkis"], [255, "Blau"], [300, "Violett"], [350, "Pink"], [-1, "Grau"]], INK = "#13211f";
  /** OKLCH in sRGB: gleiche Helligkeit sieht bei jedem Farbton gleich hell aus. Zu kräftige Farben werden blasser, nicht heller. */
  function hex(l, c, h) {
    for (; ; c -= .005) {
      const a = Math.max(0, c) * Math.cos(h * Math.PI / 180), b = Math.max(0, c) * Math.sin(h * Math.PI / 180), x = (l + .3963377774 * a + .2158037573 * b) ** 3, y = (l - .1055613458 * a - .0638541728 * b) ** 3, z = (l - .0894841775 * a - 1.291485548 * b) ** 3;
      const R = [4.0767416621 * x - 3.3077115913 * y + .2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - .3413193965 * z, -.0041960863 * x - .7034186147 * y + 1.707614701 * z];
      if (c <= 0 || R.every(v => v >= -.0005 && v <= 1.0005)) return "#" + R.map(v => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)).toString(16).padStart(2, "0"); }).join("");
    }
  }
  const lum = h => { const v = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const memo = {};
  /** kind: "d" dunkel, "l" hell, "g" gemeinsam (zwei Mitteltöne für die Schraffur), "k" Mittelton ohne Schraffur. c, c2: Flächen, k: Schrift, r: Rand */
  function tone(h, kind) {
    const key = h + kind; if (memo[key]) return memo[key]; const g = h < 0, H = g ? 190 : h, f = (l, c) => hex(l, g ? .012 : c, H);
    return memo[key] = kind === "d" ? { c: f(.4, .13), k: "#ffffff", r: f(.62, .13) } : kind === "l" ? { c: f(.925, .06), k: INK, r: f(.66, .13) } : kind === "g" ? { c: f(.7, .14), c2: f(.86, .09), k: INK, r: f(.58, .14) } : { c: f(.77, .12), k: INK, r: f(.58, .14) };
  }
  const list = s => [...new Set(String(s || "").toLowerCase().split(/[,;\n]/).map(x => x.trim()).filter(Boolean))], flat = s => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
  /** Regeln eines Tags vorbereiten. Wörter zählen am Wortanfang: „arzt“ findet „Arzttermin“, aber nicht „Zahnarzt“. */
  function rule(t) { const W = list(t.w); return { T: new Set((t.t || []).map(flat)), C: new Set(t.c || []), re: W.length ? new RegExp("(^|[^\\p{L}\\p{N}])(" + W.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "u") : null }; }
  const hits = (r, title, cal) => r.T.has(flat(title)) || !!cal && r.C.has(cal) || !!r.re && r.re.test(String(title || "").toLowerCase());
  /** Titel zusammenzählen: [{ t, n, last }], häufige zuerst */
  function groups(A) { const by = {}; A.forEach(x => { const k = flat(x.t); if (!k) return; const g = by[k] = by[k] || { k, t: x.t, n: 0, last: "" }; g.n++; if (x.d > g.last) { g.last = x.d; g.t = x.t; } }); return Object.values(by).sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : -1)); }

  // ---- To-do als ganztägiger Termin in Google Kalender
  const MARK = /^famtd/, OPEN = "☐ ", DONE = "✓ ";
  /** Terminkennung aus der Kennung des To-dos, auf jedem Gerät dieselbe. n zählt hoch, weil Google gelöschte Kennungen nicht noch einmal annimmt. */
  const gid = (id, n) => "famtd" + n.toString(32) + "v" + (/^[a-v0-9]{8,40}$/.test(id) ? id : Array.from(String(id), c => c.codePointAt(0).toString(16)).join("").slice(0, 46).padStart(8, "0"));
  const sig = x => { let a = 5381; for (const c of x.due + "|" + (x.done ? 1 : 0) + "|" + x.title + "|" + (x.who || "")) a = Math.imul(a, 33) ^ c.codePointAt(0); return (a >>> 0).toString(36); };
  /** Was ist für ein To-do zu tun? cal: Zielkalender, "" für nicht eintragen. gone: in Google von Hand gelöscht. Liefert { ops, gc } oder null. gc: { c: Kalender, s: Stand, n: Zähler } */
  function mirror(x, cal, who, rem, gone) {
    const g = x.gc || { n: 0 }, had = !!g.s, s = sig(x), want = !!(cal && x.due && (!x.done || had)), id = gid(x.id, g.n), ops = [];
    if (!want) return had ? { ops: gone ? [] : [{ op: "evDel", id, cal: g.c }], gc: { n: g.n + 1 } } : null;
    if (had && g.s === s && g.c === cal) return null;
    const ev = { t: ((x.done ? DONE : OPEN) + x.title).slice(0, 300), d1: x.due, d2: x.due, loc: "", desc: "To-do aus der Familien-App" + (who ? " für " + who : "") + ". Bitte dort ändern und abhaken, Änderungen in Google Kalender kommen nicht in die App." };
    if (!had || gone) { const n = gone ? g.n + 1 : g.n, i = gid(x.id, n); ops.push({ op: "evPut", id: i, cal, isNew: true, ev }); if (rem) ops.push({ op: "evRem", id: i, cal, m: [] }); return { ops, gc: { c: cal, s, n } }; }
    ops.push({ op: "evPut", id, cal: g.c, toCal: g.c !== cal ? cal : undefined, ev }); return { ops, gc: { c: cal, s, n: g.n } };
  }
  const own = e => MARK.test(e.id || "") || !e.id && (String(e.t).startsWith(OPEN) || String(e.t).startsWith(DONE));
  return { HUES, INK, hex, contrast, tone, list, flat, rule, hits, groups, gid, sig, mirror, own, MARK, OPEN, DONE };
})();
if (typeof module !== "undefined") module.exports = TG;

// ---------------------------------------------------------------- Zuordnung und Aussehen
if (typeof PAGES !== "undefined") var TAGS = (() => {
  let C = null; const KEY = "familie-tags-aus";
  /** Tags nach Rang, mit vorbereiteten Regeln; gilt für einen Durchlauf der Anzeige */
  const list = () => { if (!C) { C = all("cfg").filter(x => x.tg === 1).sort((a, b) => (a.pos || 0) - (b.pos || 0)).map(t => Object.assign(t, { R: TG.rule(t) })); queueMicrotask(() => { C = null; }); } return C; };
  const auto = (title, cal) => list().filter(t => TG.hits(t.R, title, cal));
  const isTodo = x => x.title !== undefined, own = x => isTodo(x) ? x : evMore(evKey(x)) || {};
  const of = x => { const o = own(x); return o.tg ? list().filter(t => o.tg.includes(t.id)) : auto(isTodo(x) ? x.title : x.t, x.cal); };
  const whoOf = x => isTodo(x) ? (person(x.who) ? x.who : "") : evWho(x);
  /** Wer bekommt den dunklen Ton? Sonst die erste Person. */
  const dark = () => { const A = adults(), d = cfg().tone; return A.some(p => p.id === d) ? d : (A[0] || {}).id; };
  const kind = w => { const A = adults(); return !w ? "g" : !A.some(p => p.id === w) ? "k" : w === dark() ? "d" : "l"; };
  const KN = { d: "dunkel", l: "hell", g: "schraffiert", k: "Mittelton" };
  const letters = w => (w ? [person(w)] : adults()).filter(Boolean).map(p => p.name.slice(0, 1).toUpperCase()).join("");
  const css = (h, k) => { const t = TG.tone(h, k); return `class="tn t-${k}" style="--c:${t.c};--c2:${t.c2 || t.c};--k:${t.k};--r:${t.r}"`; };
  /** Klasse und Farben eines Eintrags. Die eigene Farbe geht vor, danach zählt der oberste Tag. Ganz ohne Tags bleibt es bei den Farben der Personen. */
  function attr(x, more) {
    const o = own(x), T = of(x), w = whoOf(x), h = o.col != null ? o.col : T.length ? T[0].h : list().length ? -1 : null; let a;
    if (h != null) a = css(h, kind(w)); else { const c = isTodo(x) ? (person(w) || {}).color || "#5d6d6a" : calColor(x), f = /^#[0-9a-f]{6}$/i.test(c); a = `class="tn t-o" style="--c:${esc(c)};--k:${f && TG.contrast(c, "#ffffff") < 3.6 ? TG.INK : "#fff"};--r:${esc(c)}"`; }
    return more ? a.replace('class="', 'class="' + more + " ") : a;
  }
  /** Kürzel im Monatsbild: Kästchen für ein To-do, Buchstabe für eine einzelne Person */
  const mark = x => { const w = whoOf(x); return (isTodo(x) ? "<s></s>" : "") + (w ? `<u>${esc(letters(w))}</u>` : ""); };
  const swatch = x => `<i ${attr(x, "sw")}>${esc(letters(whoOf(x)))}</i>`, sample = (h, w) => `<i ${css(h, kind(w)).replace('class="', 'class="sw ')}>${esc(letters(w))}</i>`;

  // ---- Ein- und Ausblenden, je Gerät
  let off = null; const hid = () => { if (!off) { try { off = new Set(JSON.parse(localStorage.getItem(KEY)) || []); } catch (e) { off = new Set(); } } return off; };
  const flip = k => { const s = hid(); if (s.has(k)) s.delete(k); else s.add(k); if (!DEMO) try { localStorage.setItem(KEY, JSON.stringify([...s])); } catch (e) { /* gilt dann nur jetzt */ } };
  const shown = x => { const s = hid(); if (!s.size) return true; if (isTodo(x) && s.has("todo")) return false; const T = of(x); return T.length ? !T.some(t => s.has(t.id)) : !s.has("none") || !list().length; };
  const bar = () => { const T = list(), s = hid(), b = (k, i, n) => `<button type="button" class="tgb" data-tf="${esc(k)}" aria-pressed="${!s.has(k)}">${i}${esc(n)}</button>`; return `<div class="tgbar" role="group" aria-label="Ein- und ausblenden">${T.map(t => b(t.id, `<i ${css(t.h, "k")}></i>`, t.n)).join("")}${T.length ? b("none", `<i ${css(-1, "k")}></i>`, "Ohne Tag") : ""}${b("todo", mini("todo"), "To-dos")}<button type="button" class="tgb ed" id="tge">${T.length ? "Bearbeiten" : "Tags anlegen"}</button></div>`; };
  const bindBar = v => { v.querySelectorAll("[data-tf]").forEach(b => { b.onclick = () => { const x = b.parentNode.scrollLeft; flip(b.dataset.tf); render(); const n = $("view").querySelector(".tgbar"); if (n) { n.scrollLeft = x; const f = n.querySelector(`[data-tf="${b.dataset.tf}"]`); if (f) f.focus({ preventScroll: true }); } }; }); if ($("tge")) $("tge").onclick = () => go("mehr", "tags"); };
  const key = () => { const A = adults(); return A.length && list().length ? A.map(p => `<span>${sample(-1, p.id)}nur ${esc(p.name)}</span>`).join("") + `<span>${sample(-1, "")}gemeinsam</span>` : persons().map(p => `<span><i style="background:${esc(p.color)}"></i>${esc(p.name)}</span>`).join(""); };

  // ---- Auswahl in den Masken von Termin und To-do
  const colOpts = v => opts([["", "Wie der Tag"]].concat(TG.HUES, v != null && !TG.HUES.some(h => h[0] === v) ? [[v, "Wie bisher"]] : []), v == null ? "" : v);
  const field = o => `<div class="f"><span>Tags</span><div class="chips wrap tgs" id="tgs"></div><label class="f hidden" id="tgn">Name des neuen Tags<input type="text" id="tgi" maxlength="30" autocomplete="off" enterkeyhint="done"></label></div><label class="f">Farbe<select name="col">${colOpts(o.col)}</select></label>`;
  /** title(), cal(): aktuelle Eingaben. read() liefert tg (undefined: nach den Regeln) und col */
  function bind(F, o, title, cal) {
    let sel = o.tg ? o.tg.filter(id => list().some(t => t.id === id)) : null; const cur = () => sel || auto(title(), cal()).map(t => t.id);
    const paint = () => { const a = cur(); $("tgs").innerHTML = list().map(t => `<button type="button" class="chip" data-tt="${esc(t.id)}" aria-pressed="${a.includes(t.id)}"><i ${css(t.h, "k")}></i>${esc(t.n)}</button>`).join("") + '<button type="button" class="chip edit" id="tga">Neuer Tag</button>';
      $("tgs").querySelectorAll("[data-tt]").forEach(b => { b.onclick = () => { const k = b.dataset.tt, a1 = cur(); sel = a1.includes(k) ? a1.filter(x => x !== k) : a1.concat(k); paint(); }; }); $("tga").onclick = () => { $("tgn").classList.remove("hidden"); $("tgi").focus(); }; };
    const add = () => { const n = $("tgi").value.trim(); if (!n) return; $("tgi").value = ""; $("tgn").classList.add("hidden"); const have = list().find(t => TG.flat(t.n) === TG.flat(n)), a = cur(), id = have ? have.id : create({ n }); sel = a.includes(id) ? a : a.concat(id); C = null; paint(); };
    $("tgi").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); add(); } }; $("tgi").onblur = add; paint();
    return { again: () => { if (!sel) paint(); }, read: () => { add(); const a = auto(title(), cal()).map(t => t.id); return { tg: sel && (sel.length !== a.length || sel.some(k => !a.includes(k))) ? sel : undefined, col: F.col.value === "" ? undefined : +F.col.value }; } };
  }
  const nextHue = () => { const u = list().map(t => t.h); return ([145, 255, 55, 300, 25, 195, 350, 95].find(h => !u.includes(h)) || 145); };
  function create(t) { const id = "tg" + uid(); S.items[id] = { type: "cfg", data: Object.assign({ tg: 1, h: nextHue(), w: "", t: [], c: [], pos: list().reduce((m, x) => Math.max(m, x.pos || 0), 0) + 1 }, t) }; C = null; const d = S.items[id].data; S.out.push({ op: "put", id, type: "cfg", data: d }); save(); syncSoon(); return id; }
  const store = (t, ch) => { const d = Object.assign({}, t, ch); delete d.R; C = null; put("cfg", d, t.id); };

  // ---- Seite
  /** Startvorschläge mit üblichen Wörtern; angehakt wird, was im Kalender vorkommt */
  const START = () => [["Arbeit", 145, cfg().workWords != null ? cfg().workWords : L.WORK_WORDS, Object.keys(cfg().cals || {}).filter(k => cfg().cals[k].work)], ["Arzt", 25, "arzt, zahnarzt, kinderarzt, hausarzt, frauenarzt, augenarzt, hautarzt, ärztin, physio, impfung, praxis"], ["Sport", 55, "sport, training, yoga, fitness, laufen, schwimm, joggen, fußball, turnen"], ["Geburtstage", 350, "geburtstag, kindergeburtstag"], ["Schule und Kita", 255, "schule, kita, kindergarten, klassenfahrt, schulfest, einschulung"], ["Freunde", 300, "treffen, besuch, grillen, kino, kochen mit"], ["Haushalt", 195, "müll, papiertonne, biotonne, restmüll, gelbe tonne, abfall, sperrmüll, handwerker, einkauf, wocheneinkauf"], ["Reisen", 95, "urlaub, reise, flug, hotel, ferien, zug nach"]].map(a => ({ n: a[0], h: a[1], w: a[2], c: a[3] || [] }));
  let older = null;
  const every = () => { const seen = {}, out = []; const add = (t, d, cal, e) => { const k = d + "|" + cal + "|" + t; if (!seen[k]) { seen[k] = 1; out.push({ t, d, cal, e }); } }; calEvents().concat(older || []).forEach(e => add(e.t, L.evFrom(e), e.cal, e)); S.hist.forEach(e => add(e.t, e.s, e.cal, null)); return out; };
  const tagged = x => x.e ? of(x.e).length > 0 : auto(x.t, x.cal).length > 0;
  function startSheet() {
    const E = every(), X = START().filter(t => !list().some(x => TG.flat(x.n) === TG.flat(t.n))).map(t => { const r = TG.rule(t); return Object.assign(t, { k: E.filter(x => TG.hits(r, x.t, x.cal)).length }); });
    form("Tags vorschlagen", `<p class="mute">Diese Tags ordnen Termine nach Wörtern im Titel zu, auch künftige. Alles lässt sich später ändern.</p>${X.map((t, i) => `<label class="c"><input type="checkbox" name="s${i}"${t.k || t.n === "Arbeit" ? " checked" : ""}> <i ${css(t.h, "k").replace('class="', 'class="sw ')}></i><span>${esc(t.n)}<small>${t.k ? "passt zu " + (t.k === 1 ? "einem Termin" : t.k + " Terminen") : "noch kein passender Termin"}</small></span></label>`).join("")}`,
      d => { const L1 = X.filter((_, i) => d["s" + i]); let p = list().reduce((m, x) => Math.max(m, x.pos || 0), 0); putMany(L1.map(t => ({ id: "tg" + uid(), type: "cfg", data: { tg: 1, n: t.n, h: t.h, w: t.w, t: [], c: t.c, pos: ++p } }))); if (L1.length) toast("Tags angelegt"); });
  }
  function tagSheet(t) {
    const x = t || { n: "", h: nextHue(), w: "", t: [], c: [] }; let h = x.h;
    form(t ? "Tag ändern" : "Neuer Tag", `<label class="f">Name<input type="text" name="n" required maxlength="30" autocomplete="off" value="${esc(x.n)}"></label><div class="chips wrap hues" id="hu" role="group" aria-label="Farbe">${TG.HUES.map(a => `<button type="button" class="chip" data-h="${a[0]}"><i ${css(a[0], "k")}></i>${a[1]}</button>`).join("")}</div>
      <label class="f">Farbton fein einstellen<input type="range" id="hr" min="0" max="359" value="${h < 0 ? 0 : h}"></label><div class="key" id="hp"></div>
      <h3>Von selbst zuordnen</h3><label class="f">Wörter im Titel, durch Kommas getrennt<textarea name="w" placeholder="konferenz, besprechung">${esc(x.w)}</textarea><small>Jedes Wort zählt am Wortanfang.</small></label>
      ${S.cals.length ? `<fieldset class="f"><legend>Alles aus diesen Kalendern</legend>${S.cals.filter(c => calIds().includes(c.id)).map((c, i) => `<label class="c"><input type="checkbox" name="k${i}" value="${esc(c.id)}"${(x.c || []).includes(c.id) ? " checked" : ""}> ${esc(c.name)}</label>`).join("")}</fieldset>` : ""}
      ${(x.t || []).length ? `<details><summary><span>Genaue Titel<small>${x.t.length}</small></span></summary><label class="f">Ein Titel pro Zeile<textarea name="t" rows="8">${esc(x.t.join("\n"))}</textarea></label></details>` : ""}`,
      d => { const c = Object.keys(d).filter(k => /^k\d+$/.test(k)).map(k => d[k]), y = { n: d.n.trim(), h, w: d.w.trim(), c: c.concat((x.c || []).filter(k => !calIds().includes(k))), t: d.t != null ? [...new Set(d.t.split("\n").map(z => z.trim()).filter(Boolean))] : x.t || [] }; if (!y.n) return false; if (t) store(t, y); else { create(y); render(); } },
      t ? () => { if (!confirm("„" + t.n + "“ löschen? Die Termine und To-dos bleiben.")) return; C = null; del(t.id); } : null);
    const up = () => { $("hu").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", +b.dataset.h === h)); $("hp").innerHTML = adults().map(p => `<span>${sample(h, p.id)}nur ${esc(p.name)}</span>`).join("") + `<span>${sample(h, "")}gemeinsam</span>`; };
    $("hu").querySelectorAll("button").forEach(b => { b.onclick = () => { h = +b.dataset.h; if (h >= 0) $("hr").value = h; up(); }; }); $("hr").oninput = () => { h = +$("hr").value; up(); }; up();
  }
  /** Vorhandene Termine nach Titel gesammelt taggen. Gemerkt wird der Titel, deshalb gilt es auch für frühere und künftige gleichnamige Termine. */
  function bulkSheet(to) {
    let q = "", pick = new Set(), n = 60, wait = ""; if (!list().length) return tagSheet(null); let tag = to && list().find(t => t.id === to) || list()[0];
    const nearTo = t => { const st = START().find(s => TG.flat(s.n) === TG.flat(t.n)), r = st && TG.rule(st), W = [...new Set([...t.R.T].flatMap(z => z.split(" ")).filter(w => w.length > 4))]; return k => !!r && TG.hits(r, k) || W.some(w => k.includes(w)); };
    const draw = () => {
      C = null; tag = list().find(t => t.id === tag.id) || list()[0]; const near = nearTo(tag), G = TG.groups(every().filter(x => !tagged(x))).filter(g => !q || g.k.includes(q)).map(g => Object.assign(g, { s: near(g.k) })).sort((a, b) => b.s - a.s);
      $("bg").innerHTML = `<div class="chips wrap" role="group" aria-label="Tag">${list().map(t => `<button type="button" class="chip" data-bt="${esc(t.id)}" aria-pressed="${t.id === tag.id}"><i ${css(t.h, "k")}></i>${esc(t.n)}</button>`).join("")}</div>
        ${G.length ? `<div class="row"><button type="button" class="btn small" id="ba">${pick.size ? "Auswahl aufheben" : "Alle angezeigten wählen"}</button></div>${G.slice(0, n).map(g => `<label class="c"><input type="checkbox" data-bk="${esc(g.k)}"${pick.has(g.k) ? " checked" : ""}> <span>${esc(g.t)}<small>${g.s ? "Vorschlag, " : ""}${g.n === 1 ? "einmal" : g.n + "-mal"}, zuletzt ${esc(L.dm(g.last) + g.last.slice(0, 4))}</small></span></label>`).join("")}${G.length > n ? `<div class="row"><button type="button" class="btn small" id="bm">Weitere anzeigen (${G.length - n})</button></div>` : ""}` : `<p class="empty">${q ? "Kein passender Termin ohne Tag." : "Alle geladenen Termine haben einen Tag."}</p>`}
        ${S.conn && !DEMO && !older ? `<div class="row"><button type="button" class="btn small" id="bo"${wait ? " disabled" : ""}>${wait || "Auch ältere Termine laden"}</button></div>` : ""}`;
      $("bs").textContent = pick.size ? (pick.size === 1 ? "Einen Titel" : pick.size + " Titel") + " mit „" + tag.n + "“ taggen" : "Titel auswählen"; $("bs").disabled = !pick.size;
      $("bg").querySelectorAll("[data-bt]").forEach(b => { b.onclick = () => { tag = list().find(t => t.id === b.dataset.bt); draw(); }; }); $("bg").querySelectorAll("[data-bk]").forEach(b => { b.onchange = () => { if (b.checked) pick.add(b.dataset.bk); else pick.delete(b.dataset.bk); draw(); const f = [...$("bg").querySelectorAll("[data-bk]")].find(z => z.dataset.bk === b.dataset.bk); if (f) f.focus({ preventScroll: true }); }; });
      if ($("ba")) $("ba").onclick = () => { if (pick.size) pick.clear(); else G.slice(0, n).forEach(g => pick.add(g.k)); draw(); }; if ($("bm")) $("bm").onclick = () => { n += 100; draw(); };
      if ($("bo")) $("bo").onclick = async () => { const out = []; let y = +today().slice(0, 4), empty = 0; try { for (let i = 0; i < 10 && empty < 2; i++, y--) { wait = "Termine aus " + y + " werden geladen …"; if ($("bg")) draw(); const E = await fetchEvents(y + "-01-01", y + "-12-31"); out.push(...E); empty = E.length ? 0 : empty + 1; } older = out; } catch (e) { toast(e instanceof TypeError ? "Keine Verbindung" : e.message, 5000); } wait = ""; if ($("bg")) draw(); };
      $("bs").onclick = () => { const by = {}; every().forEach(x => { by[TG.flat(x.t)] = x.t; }); const T = [...new Set((tag.t || []).concat([...pick].map(k => by[k] || k)))]; if (JSON.stringify(T).length > 4e4) return toast("So viele Titel passen nicht in einen Tag. Trag unter „Wörter im Titel“ ein gemeinsames Wort ein.", 6000); store(tag, { t: T }); toast(pick.size === 1 ? "Ein Titel getaggt" : pick.size + " Titel getaggt"); pick.clear(); draw(); };
    };
    sheet(`<h2>Vorhandene Termine taggen</h2><p class="mute">Gleichnamige Termine werden zusammen getaggt, auch frühere und künftige. Wähle erst den Tag, dann die Titel.</p><label class="f">Suchen<input type="text" id="bq" enterkeyhint="search" autocomplete="off"></label><div id="bg"></div><div class="row stick"><button type="button" class="btn" data-x>Fertig</button><button type="button" class="btn main" id="bs"></button></div>`, () => { $("bq").oninput = () => { q = TG.flat($("bq").value); n = 60; draw(); }; draw(); });
  }
  PAGES.tags = { t: "Tags und Farben", s: () => { const T = list(); return T.length ? T.slice(0, 4).map(t => t.n).join(", ") + (T.length > 4 ? " und mehr" : "") : "Termine und To-dos nach Thema färben"; }, r: v => {
    const T = list(), A = adults(), E = every(), none = E.filter(x => !tagged(x)).length, cnt = t => E.filter(x => (x.e ? of(x.e) : auto(x.t, x.cal)).some(z => z.id === t.id)).length, W = S.cals.filter(c => c.rw && calIds().includes(c.id)), m = cfg().tdCal;
    v.innerHTML = `${T.length ? `<ul class="list">${T.map((t, i) => { const n = cnt(t); return `<li><i ${css(t.h, "g").replace('class="', 'class="sw ')}></i><button class="body" data-te="${esc(t.id)}">${esc(t.n)}<small>${n === 1 ? "ein Termin" : n + " Termine"}</small></button>${i ? `<button class="btn small" data-up="${i}" aria-label="${esc(t.n)} nach oben">↑</button>` : ""}</li>`; }).join("")}</ul>${T.length > 1 ? '<p class="mute">Hat ein Eintrag mehrere Tags, bestimmt der oberste die Farbe.</p>' : ""}` : "<p>Ein Tag fasst Termine und To-dos zu einem Thema zusammen, zum Beispiel „Arbeit“ in Grün. Im Kalender blendest du ein Thema mit einem Tipp aus und wieder ein.</p>"}
      <div class="row"><button class="btn${T.length ? "" : " main"}" id="tg1">Tags vorschlagen</button><button class="btn" id="tg2">Neuer Tag</button></div>${T.length ? `<div class="row"><button class="btn${none ? " main" : ""}" id="tg3">Vorhandene Termine taggen${none ? " (" + none + " ohne Tag)" : ""}</button></div>` : ""}
      <h2>Helle und dunkle Farben</h2>${A.length > 1 ? `<p class="mute">Der Ton zeigt, wen ein Eintrag betrifft. Ohne Tag ist er grau.</p><label class="f">Dunkel für<select id="tg4">${opts(A.map(p => [p.id, p.name]), dark())}</select></label>` : ""}<div class="key">${A.map(p => `<span>${sample(T.length ? T[0].h : 145, p.id)}nur ${esc(p.name)}: ${KN[kind(p.id)]}</span>`).join("")}<span>${sample(T.length ? T[0].h : 145, "")}gemeinsam: ${KN.g}</span></div>
      <h2>To-dos im Google Kalender</h2>${S.cals.length || DEMO ? `<label class="f">Wohin?<select id="tg5">${opts([["", "Passend zur Person"]].concat(W.map(c => [c.id, c.name]), [["-", "Nicht eintragen"]]), m || "")}</select></label><p class="mute">To-dos mit Frist stehen dort ganztägig am letzten Tag, mit ☐ vor dem Titel. Nach dem Abhaken steht dort ✓. Ändere sie in der App, Änderungen in Google Kalender kommen nicht zurück.</p>` : '<p class="empty">Geht, sobald die App mit Google verbunden ist.</p>'}`;
    v.querySelectorAll("[data-te]").forEach(b => { b.onclick = () => tagSheet(list().find(t => t.id === b.dataset.te)); }); v.querySelectorAll("[data-up]").forEach(b => { b.onclick = () => { const O = T.slice(), i = +b.dataset.up; O.splice(i - 1, 0, O.splice(i, 1)[0]); C = null; putMany(O.map((t, j) => [t, j]).filter(a => a[0].pos !== a[1]).map(([t, j]) => { const d = Object.assign({}, t, { pos: j }); delete d.R; delete d.id; return { id: t.id, type: "cfg", data: d }; })); }; });
    $("tg1").onclick = startSheet; $("tg2").onclick = () => tagSheet(null); if ($("tg3")) $("tg3").onclick = () => bulkSheet(); if ($("tg4")) $("tg4").onchange = e => { const c = cfg(); c.tone = e.target.value; put("cfg", c, "cfg"); }; if ($("tg5")) $("tg5").onchange = e => { const c = cfg(); c.tdCal = e.target.value || undefined; put("cfg", c, "cfg"); TODOCAL.step(); };
  } };
  return { fresh: () => { C = null; }, list, of, attr, mark, swatch, shown, bar, bindBar, key, field, bind, names: x => of(x).map(t => t.n), any: () => list().length > 0, hidden: a => a.filter(x => !shown(x)).length };
})();

// ---------------------------------------------------------------- To-dos im Google Kalender
/* Nur in eine Richtung: Die App schreibt, Google zeigt. Zurückgelesene Einträge fallen beim Abgleich heraus, damit in der App nichts doppelt steht. */
if (typeof PAGES !== "undefined") var TODOCAL = (() => {
  const bad = {}; let orph = {};
  /** Zielkalender: "" heißt nicht eintragen, null heißt derzeit unbekannt */
  function target(x) {
    const m = cfg().tdCal; if (m === "-") return ""; const K = cfg().cals || {}, W = S.cals.filter(c => c.rw && (K[c.id] || {}).on); if (!W.length) return null; if (m && W.some(c => c.id === m)) return m;
    const w = person(x.who) ? x.who : ""; return ((w && W.find(c => K[c.id].who === w)) || W.find(c => !K[c.id].who) || W.find(c => c.primary) || W[0]).id;
  }
  /** Fehlt der Eintrag in Google, obwohl er dort stehen müsste? */
  const gone = x => { const g = x.gc, s = S.td; return !!(g && g.s && s && s.at > (g.at || 0) && calIds().includes(g.c) && g.d >= s.from && g.d <= s.to && !s.ids.includes(TG.gid(x.id, g.n))); };
  function plan(x) { if (DEMO || !S.conn || !S.cals.length) return null; const c = target(x); if (c == null || Date.now() - (bad[x.id] || 0) < 36e5) return null; const r = TG.mirror(x, c, pname(x.who), S.srvRem, gone(x)); if (r && r.gc.s) { r.gc.d = x.due; r.gc.at = Date.now(); } return r; }
  /** Ein To-do wird gespeichert: Stand für Google gleich mitnehmen */
  function onPut(id, d) { const r = plan(Object.assign({ id }, d)); if (!r) return d; S.out.push(...r.ops); return Object.assign({}, d, { gc: r.gc }); }
  function onDel(id) { const x = S.items[id]; if (!x || x.type !== "todo" || !x.data.gc || !x.data.gc.s || DEMO) return; S.out.push({ op: "evDel", id: TG.gid(id, x.data.gc.n), cal: x.data.gc.c }); }
  /** Nach dem Abgleich: vorhandene, von Claude angelegte und anderswo geänderte To-dos nachziehen */
  function step() {
    if (DEMO || !S.conn) return; let n = 0;
    all("todo").forEach(x => { const id = x.id, r = plan(x); if (!r) return; const d = Object.assign({}, x, { gc: r.gc }); delete d.id; S.items[id] = { type: "todo", data: d }; S.out = S.out.filter(o => !(o.op === "put" && o.id === id && !o.sent)).concat(r.ops, { op: "put", id, type: "todo", data: d }); n++; });
    // Offenes in Google ohne To-do in der App: erst nach zehn Minuten entfernen, denn der Eintrag kann noch unterwegs sein
    const s = S.td; if (s && s.open) { const now = Date.now(), have = new Set(all("todo").filter(x => x.gc).map(x => TG.gid(x.id, x.gc.n))), next = {}; s.open.forEach(o => { if (have.has(o.id) || S.out.some(q => q.id === o.id)) return; next[o.id] = orph[o.id] || now; if (now - next[o.id] > 6e5 && s.at > next[o.id] + 6e5) { S.out.push({ op: "evDel", id: o.id, cal: o.cal }); delete next[o.id]; n++; } }); orph = next; }
    if (n) save(); return n;
  }
  /** Termine aus Google ohne die gespiegelten To-dos; merkt sich, welche dort stehen */
  function sift(ev, win) { const A = ev.filter(e => TG.own(e)); if (win) S.td = { at: Date.now(), from: win.from, to: win.to, ids: A.map(e => e.id), open: A.filter(e => e.t.startsWith(TG.OPEN)).map(e => ({ id: e.id, cal: e.cal })) }; return A.length ? ev.filter(e => !TG.own(e)) : ev; }
  /** Meldungen des Google-Teils zu gespiegelten To-dos. In Google Gelöschtes entsteht beim nächsten Mal neu, alles andere ruht eine Stunde. Liefert die übrigen Fehler. */
  function errors(list) {
    return list.filter(e => { if (!e.ev || !TG.MARK.test(e.id)) return true; const x = all("todo").find(t => t.gc && TG.gid(t.id, t.gc.n) === e.id); if (!x) return false; const d = Object.assign({}, x, { gc: { n: x.gc.n + (/nicht gefunden/.test(e.msg) ? 1 : 0) } }); delete d.id; bad[x.id] = Date.now() - (/nicht gefunden/.test(e.msg) ? 354e4 : 0); S.items[x.id] = { type: "todo", data: d }; S.out.push({ op: "put", id: x.id, type: "todo", data: d }); return false; });
  }
  return { onPut, onDel, step, sift, errors, target };
})();
