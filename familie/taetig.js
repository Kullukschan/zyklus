"use strict";
/* Womit die Arbeitszeit verbracht wurde: beliebig viele Tätigkeits-Tags je Eintrag, geordnet nach Hauptbereichen, jeder mit eigener Farbe.
   Am Eintrag steht weiter nur der Text „job“, mehrere Tags mit Komma getrennt. So lesen ihn auch ältere Versionen, und frühere Texte bleiben, wie sie sind:
   Sie werden beim Anzeigen gedeutet („IT und Unterricht“ sind zwei Tags). Eigene und geänderte Tags liegen als Eintrag „cfg“ mit wt:1 (b: Kennung eines mitgelieferten Tags, n: Name, g: Kennung des Hauptbereichs oder "" für einen Hauptbereich, h: Farbton, off: nicht mehr anbieten, old: frühere Namen).
   Räume stehen genauso im Text, sagen aber, wo etwas war, nicht was. Sie tragen r und werden getrennt gezählt.
   Von Hand zugeordnete Texte liegen als „cfg“ mit wa:1 (k: Text ohne Sonderzeichen, t: Text, to: Tags). */
const WT = (() => {
  const L1 = typeof window === "undefined" ? require("./logic.js") : L, F = s => L1.fold(s);
  const BASE = [
    ["Unterricht", 255, "Lehrkraft|Lehrer|Lehrerin|Unterrichten|Lehrtätigkeit", [["Unterrichtsvorbereitung", 145, "Vorbereitung|Vorbereiten|Unterricht vorbereiten"], ["Nachbereitung", 195, "Unterrichtsnachbereitung|Unterricht nachbereiten"], ["Korrekturen", 25, "Korrektur|Korrigieren"], ["Klassenarbeit konzipieren", 350, "Klassenarbeit|Klassenarbeiten|Klassenarbeit erstellen|Klassenarbeiten konzipieren"], ["Noten und Zeugnisse", 95, "Noten|Zeugnisse"], ["Vertretung", 55, "Vertretungsstunde|Vertretungsunterricht"]]],
    ["IT", 195, "IT-Arbeit|IT-Betreuung|Schul-IT|EDV|IT-Support", [["Gerätewartung", 55, "Wartung|Geräte warten"], ["Programme installieren", 145, "Programminstallation|Software installieren|Softwareinstallation"], ["Windows neu installieren", 255, "Windows installieren|Windows-Installation|Neuinstallation"], ["Fehler beheben", 25, "Fehlerbehebung|Fehlersuche|Störung|Störung beheben"], ["Netzwerk und WLAN", 300, "Netzwerk|WLAN"], ["Hilfe und Einweisung", 95, "Einweisung"]]],
    ["Schulalltag", 300, "", [["Konferenz", 255, "Konferenzen|Dienstbesprechung|Lehrerkonferenz"], ["Elterngespräch", 350, "Elterngespräche|Elternsprechtag|Elternabend"], ["Aufsicht", 95, "Pausenaufsicht"], ["Fortbildung", 145, "Fortbildungen|Weiterbildung"], ["Ausflug und Klassenfahrt", 55, "Ausflug|Klassenfahrt|Wandertag"], ["Verwaltung", 195, "Organisation|Büro"]]],
    ["Weiteres", -1, "", []],
    ["Räume", 95, "", [["Klassenraum", 145, "Klassenzimmer"], ["Computerraum", 255, "PC-Raum|Informatikraum"], ["Lehrerzimmer", 55, ""]]]];
  const ROOM = "raeume", HUES = [25, 55, 95, 145, 195, 255, 300, 350];
  /** Alle Tags in Reihenfolge der Hauptbereiche. cfg: Einträge mit wt:1 → [{ k, n, g, h, off, own, al }]; g "" heißt Hauptbereich */
  function tags(cfg) {
    const by = {}; (cfg || []).filter(x => x.wt === 1).forEach(x => { if (x.b) by[x.b] = x; });
    const one = (n, h, al, g) => { const k = F(n), x = by[k] || {}; return { k, n: x.n || n, g, h: x.h == null ? h : x.h, off: !!x.off, own: false, id: x.id, al: [n].concat(al ? al.split("|") : [], x.old || []) }; };
    const own = (cfg || []).filter(x => x.wt === 1 && !x.b && x.n).map(x => ({ k: x.id, n: x.n, g: x.g || "", h: x.h == null ? -1 : x.h, off: !!x.off, own: true, id: x.id, al: x.old || [] })).sort((a, b) => a.n.localeCompare(b.n, "de"));
    const main = BASE.map(b => one(b[0], b[1], b[2], "")), room = main.pop(), rest = main.pop(), M = main.concat(own.filter(t => !t.g), rest, room), ids = new Set(M.map(t => t.k)); own.forEach(t => { if (t.g && !ids.has(t.g)) t.g = rest.k; });
    return M.flatMap(m => [m].concat((BASE.find(b => F(b[0]) === m.k) || [0, 0, 0, []])[3].map(s => one(s[0], s[1], s[2], m.k)), own.filter(t => t.g === m.k))).map(t => t.k === ROOM || t.g === ROOM ? Object.assign(t, { r: true }) : t);
  }
  /** Schnelles Nachschlagen: Namen gehen vor früheren Namen und ähnlichen Wörtern. A: Einträge mit wa:1 */
  function index(T, A) { const I = { T, name: new Map(), al: new Map(), wa: new Map(), memo: new Map() }; T.forEach(t => { const k = F(t.n); if (k && !I.name.has(k)) I.name.set(k, t); }); T.forEach(t => t.al.forEach(a => { const k = F(a); if (k && !I.al.has(k)) I.al.set(k, t); })); (A || []).forEach(x => { if (x.wa === 1) I.wa.set(x.k, x); }); return I; }
  const hit = (I, s) => I.name.get(F(s)) || I.al.get(F(s)) || null, free = s => ({ k: "~" + F(s), n: s, g: null, h: -1, loose: true });
  /** Text → Tags. Was die App nicht kennt, bleibt als freier Text stehen (loose), es geht nichts verloren. */
  function parse(I, text, raw) {
    const s = String(text || "").trim(); if (!s) return []; const m = I.memo.get(s); if (m && !raw) return m;
    const uniq = X => { const seen = new Set(); return X.filter(t => !seen.has(t.k) && seen.add(t.k)); }, w = raw ? null : I.wa.get(F(s)); let out;
    if (w) out = uniq(w.to.map(n => hit(I, n) || free(n)));
    else {
      const cut = (p, R) => { const h = hit(I, p); if (h || !R.length) return [h || free(p)]; const P = p.split(R[0]).map(x => x.trim()).filter(Boolean); if (P.length < 2) return cut(p, R.slice(1)); const X = P.flatMap(q => cut(q, R.slice(1))); return X.some(t => !t.loose) || R.length === 3 ? X : [free(p)]; };
      out = uniq(cut(s, [/,/, /[;+\/&|]|\s-\s|\s–\s/, /\s(?:und|sowie|u\.)\s/i]));
      if (out.every(t => t.loose) && out.length > 1 && !out.every(t => t.n.length <= 40)) out = [free(s)];
    }
    if (!raw) I.memo.set(s, out); return out;
  }
  const join = X => X.map(t => t.n).join(", "), clean = s => String(s || "").replace(/[,;]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  /** Farbton, den im selben Bereich noch niemand hat */
  const nextHue = (T, g) => { const n = {}; T.filter(t => t.g === g && !t.off).forEach(t => { n[t.h] = (n[t.h] || 0) + 1; }); return HUES.slice().sort((a, b) => (n[a] || 0) - (n[b] || 0))[0]; };
  /** Minuten je Hauptbereich und Tag. Ein Eintrag zählt je Bereich einmal und bei jedem seiner Tags voll. Räume zählen für sich in R: [{ t, min, n }]. → { G: [{ t, min, n, S: [{ t, min, n }] }], R, multi, none } */
  function sums(I, W, min) {
    const G = {}, Q = {}; let multi = false, none = 0; const main = t => t.loose ? { k: "~", n: "Noch nicht zugeordnet", g: "", h: -1, loose: true } : t.g ? I.T.find(x => x.k === t.g) : t;
    W.forEach(w => { const A = parse(I, w.job), X = A.filter(t => !t.r), m = min(w), seen = new Set(); A.filter(t => t.r).forEach(t => { const q = Q[t.k] = Q[t.k] || { t, min: 0, n: 0 }; q.min += m; q.n++; }); if (!X.length) { none += m; return; } if (X.length > 1) multi = true; X.forEach(t => { const M = main(t), g = G[M.k] = G[M.k] || { t: M, min: 0, n: 0, S: {} }; if (!seen.has(M.k)) { seen.add(M.k); g.min += m; g.n++; } if (t.g || t.loose) { const s = g.S[t.k] = g.S[t.k] || { t, min: 0, n: 0 }; s.min += m; s.n++; } }); });
    const o = (a, b) => (a.t.loose ? 1 : 0) - (b.t.loose ? 1 : 0) || b.min - a.min || a.t.n.localeCompare(b.t.n, "de"); return { G: Object.values(G).map(g => Object.assign(g, { S: Object.values(g.S).sort(o) })).sort(o), R: Object.values(Q).sort(o), multi, none };
  }
  return { tags, index, hit, parse, join, clean, nextHue, sums, HUES, ROOM, fold: F };
})();
if (typeof module === "object" && module.exports) module.exports = WT;

if (typeof document !== "undefined") {
var JOB = (() => {
  let C = null; const ix = () => { if (!C) { const A = all("cfg"); C = WT.index(WT.tags(A), A); queueMicrotask(() => { C = null; }); } return C; };
  const of = s => WT.parse(ix(), s), look = t => { const c = TG.tone(t.h, t.g ? "k" : "d"); return t.loose ? "" : `--c:${c.c};--k:${c.k}`; };
  const dot = t => `<i class="jd${t.loose ? " lo" : ""}" style="${look(t)}"></i>`;
  /** Bunte Schildchen zu einem Text */
  const chips = s => { const X = of(s); return X.length ? `<span class="jts">${X.map(t => `<span class="jt${t.loose ? " lo" : t.r ? " rm" : ""}" style="${look(t)}">${t.r ? dot(t) : ""}${esc(t.n)}</span>`).join("")}</span>` : ""; };
  const names = (s, room) => WT.join(room == null ? of(s) : of(s).filter(t => !!t.r === room));

  // ---- Auswahl in einer Maske
  const btn = (t, on) => `<button type="button" class="chip jc" data-jt="${esc(t.k)}" aria-pressed="${on}" style="${look(t)}">${dot(t)}${esc(t.n)}</button>`;
  const recent = who => { const n = {}; all("work").filter(w => w.who === who && w.job).sort((a, b) => a.d < b.d ? 1 : -1).slice(0, 60).forEach((w, i) => of(w.job).forEach(t => { if (!t.loose && !t.off && !t.r) n[t.k] = (n[t.k] || 0) + 1 / (4 + i); })); const T = ix().T; return Object.keys(n).sort((a, b) => n[b] - n[a]).slice(0, 6).map(k => T.find(t => t.k === k)); };
  const inside = (s, who) => {
    const I = ix(), X = WT.parse(I, s), on = k => X.some(t => t.k === k), R = recent(who), top = X.concat(R).filter((t, i, A) => A.findIndex(x => x.k === t.k) === i), M = I.T.filter(t => !t.g);
    return `<div class="chips wrap">${(top.length ? top : M.filter(t => !t.off && !t.r)).map(t => btn(t, on(t.k))).join("")}</div>${M.filter(m => !m.off || on(m.k) || I.T.some(t => t.g === m.k && on(t.k))).map(m => { const S = I.T.filter(t => t.g === m.k && (!t.off || on(t.k))), n = [m].concat(S).filter(t => on(t.k)).length; const own = m.k === WT.ROOM; return `<details class="jg" data-jg="${esc(m.k)}"${own && S.some(t => t.own || on(t.k)) ? " open" : ""}><summary>${dot(m)}${esc(m.n)}<small>${n ? n + " gewählt" : ""}</small></summary><div class="chips wrap">${(own && !on(m.k) ? [] : [m]).concat(S).map(t => btn(t, on(t.k))).join("")}</div><div class="add"><input type="text" maxlength="40" autocomplete="off" enterkeyhint="done" placeholder="${own ? "Neuer Raum, z. B. 204" : "Eigener Tag"}" aria-label="${own ? "Neuer Raum" : "Eigener Tag bei " + esc(m.n)}"><button type="button" class="btn" data-jn="${esc(m.k)}">Dazu</button></div></details>`; }).join("")}<p class="mute" role="status">${X.length ? "Gewählt: " + esc(WT.join(X)) : "Noch nichts gewählt"}</p>`;
  };
  const field = (s, t, who) => `<div class="f jf" data-who="${esc(who || S.me)}"><span>${t || "Was hast du gemacht?"}</span><small>Du kannst mehrere antippen.</small><input type="hidden" name="job" value="${esc(s)}"><div class="jb1">${inside(s, who || S.me)}</div></div>`;
  function paint(box) { const op = new Set([...box.querySelectorAll("details[open]")].map(d => d.dataset.jg)); box.querySelector(".jb1").innerHTML = inside(box.querySelector("[name=job]").value, box.dataset.who); box.querySelectorAll("details").forEach(d => { d.open = op.has(d.dataset.jg); }); }
  const set = (el, s) => { el.value = s || ""; paint(el.closest(".jf")); };
  function toggle(box, k) {
    const el = box.querySelector("[name=job]"), I = ix(), X = WT.parse(I, el.value), i = X.findIndex(t => t.k === k), t = I.T.find(x => x.k === k); if (i < 0 && !t) return; const Y = i < 0 ? X.concat(t) : X.filter((_, j) => j !== i); el.value = WT.join(Y);
    // Nur die Knöpfe nachziehen, damit beim Tippen nichts springt
    box.querySelectorAll("[data-jt]").forEach(b => { b.setAttribute("aria-pressed", Y.some(z => z.k === b.dataset.jt)); }); box.querySelectorAll("details").forEach(d => { const n = d.querySelectorAll('[aria-pressed="true"]').length; d.querySelector("summary small").textContent = n ? n + " gewählt" : ""; }); box.querySelector("[role=status]").textContent = Y.length ? "Gewählt: " + WT.join(Y) : "Noch nichts gewählt"; el.dispatchEvent(new Event("change", { bubbles: true }));
  }
  /** Eigenen Tag anlegen; gibt es ihn schon, wird er nur ausgewählt */
  function make(name, g) { let n = WT.clean(name); if (!n) return null; const I = ix(); let old = WT.hit(I, n); if (old && g === WT.ROOM && !old.r) { n = WT.clean("Raum " + n); old = WT.hit(I, n); } if (old) { if (old.off) save1(old, { off: false }); return old.k; } const id = uid(); put("cfg", { wt: 1, n, g: g || "", h: WT.nextHue(I.T, g || "") }, id); C = null; return id; }
  function grab(box, b) { const i = b.closest(".add").querySelector("input"), k = make(i.value, b.dataset.jn); if (!k) return i.focus(); i.value = ""; const el = box.querySelector("[name=job]"); if (!of(el.value).some(t => t.k === k)) el.value = WT.join(of(el.value).concat(ix().T.find(t => t.k === k))); paint(box); }
  document.addEventListener("click", e => { const box = e.target.closest && e.target.closest(".jf"); if (!box) return; const b = e.target.closest("button"); if (!b) return; if (b.dataset.jt) toggle(box, b.dataset.jt); if (b.dataset.jn) grab(box, b); });
  document.addEventListener("keydown", e => { const i = e.target; if (e.key === "Enter" && i.matches && i.matches(".jf .add input")) { e.preventDefault(); grab(i.closest(".jf"), i.parentElement.querySelector("button")); } });
  // Wer einen eigenen Tag tippt und gleich speichert, soll ihn nicht verlieren
  document.addEventListener("submit", e => { e.target.querySelectorAll(".jf .add input").forEach(i => { if (i.value.trim()) grab(i.closest(".jf"), i.parentElement.querySelector("button")); }); }, true);

  // ---- Auswertung im Monat
  const part = W => {
    const D = W.filter(w => !isOpen(w)), R = WT.sums(ix(), D, L.workMin), top = Math.max(1, ...R.G.concat(R.R).map(g => g.min)), row = (x, sub) => { const k = sub && x.t.loose ? x.t.k : x.t.k, on = V.wt === k; return `<button class="ct${sub ? " sub" : ""}${on ? " on" : ""}" data-wt="${esc(k)}" aria-pressed="${on}"><b>${dot(x.t)}${esc(x.t.n)}</b><span>${x.min ? L.hm(x.min) : x.n === 1 ? "ein Tag" : x.n + " Tage"}</span><span class="track"><i class="sg jb" style="${look(x.t)};width:${x.min / top * 100}%"></i></span></button>`; };
    return R.G.length || R.R.length ? `<details id="wd2"${V.wd2 === false ? "" : " open"}><summary>Womit verbracht?</summary>${R.G.map(g => row(g) + g.S.map(s => row(s, true)).join("")).join("")}${R.R.length ? `<h3 class="jrh">In welchen Räumen?</h3>${R.R.map(x => row(x)).join("")}` : ""}${R.none ? `<p class="mute">${L.hm(R.none)} ohne Tätigkeit.</p>` : ""}${R.multi ? '<p class="mute">Ein Eintrag mit mehreren Tags zählt bei jedem davon ganz.</p>' : ""}<div class="row"><button class="btn small" id="wd3">Tags und Farben ändern</button></div></details>` : "";
  };
  /** Gehört der Eintrag zum angetippten Tag oder Bereich? */
  const match = (w, k) => of(w.job).some(t => t.k === k || t.g === k || k === "~" && t.loose), title = k => k === "~" ? "Noch nicht zugeordnet" : (ix().T.find(t => t.k === k) || { n: "" }).n || (all("work").flatMap(w => of(w.job)).find(t => t.k === k) || { n: "Auswahl" }).n;
  const bind = v => { v.querySelectorAll("[data-wt]").forEach(b => { b.onclick = () => { const y = scrollY; V.wt = V.wt === b.dataset.wt ? "" : b.dataset.wt; render(); scrollTo(0, y); }; }); if ($("wd2")) $("wd2").ontoggle = () => { V.wd2 = $("wd2").open; }; if ($("wd3")) $("wd3").onclick = () => go("mehr", "taetig"); if ($("wtx")) $("wtx").onclick = () => { const y = scrollY; V.wt = ""; render(); scrollTo(0, y); }; };

  // ---- Einstellen
  function save1(t, ch) { const o = t.id && S.items[t.id] ? Object.assign({}, S.items[t.id].data) : Object.assign({ wt: 1 }, t.own ? {} : { b: t.k }); put("cfg", Object.assign(o, ch), t.id || uid()); C = null; }
  function tagSheet(t, g0) {
    const M = ix().T.filter(x => !x.g && (!t || x.k !== t.k)), isMain = t && !t.g, h0 = t ? t.h : WT.nextHue(ix().T, g0 || ""), use = t && t.own ? all("work").filter(w => of(w.job).some(x => x.k === t.k)).length : 0;
    form(t ? "Tag ändern" : "Neuer Tag", `<label class="f">Name<input type="text" name="n" required maxlength="40" autocomplete="off" value="${esc(t ? t.n : "")}"></label>${t && (!t.own || isMain) ? "" : `<label class="f">Gehört zu<select name="g">${opts(M.map(m => [m.k, m.n]).concat(t ? [] : [["", "Nichts, es ist ein eigener Hauptbereich"]]), t ? t.g : g0 == null ? "unterricht" : g0)}</select></label>`}<fieldset class="f"><legend>Farbe</legend><div class="chips wrap">${TG.HUES.map(x => { const c = TG.tone(x[0], isMain ? "d" : "k"); return `<label class="chip hue"><input type="radio" name="h" value="${x[0]}"${x[0] === h0 ? " checked" : ""}><i class="jd" style="--c:${c.c}"></i>${x[1]}</label>`; }).join("")}</div></fieldset>${t ? `<label class="c"><input type="checkbox" name="on"${t.off ? "" : " checked"}> <span>Zur Auswahl anbieten<small>Ohne Haken bleibt der Tag an alten Einträgen stehen.</small></span></label>` : ""}`,
      d => {
        const n = WT.clean(d.n), old = n && WT.hit(ix(), n); if (!n) return false; if (old && (!t || old.k !== t.k) && WT.fold(old.n) === WT.fold(n)) { toast("„" + old.n + "“ gibt es schon"); return false; }
        if (t) save1(t, Object.assign({ n, h: +d.h, off: !d.on }, d.g ? { g: d.g } : {}, n !== t.n ? { old: [...new Set(((S.items[t.id] || { data: {} }).data.old || []).concat(t.n))].slice(-20) } : {})); else put("cfg", { wt: 1, n, g: d.g, h: +d.h }, uid()); C = null;
      }, t && t.own && !use && !ix().T.some(x => x.g === t.k) ? () => del(t.id) : null);
  }
  /** Frühere Texte, die nicht schon genau so heißen wie Tags: [{ t, n, X, a }] */
  function olds() { const by = {}; all("work").forEach(w => { const s = String(w.job || "").trim(), k = WT.fold(s); if (!s) return; const X = of(s), a = ix().wa.get(k); if (!a && (s === WT.join(X) && !X.some(t => t.loose))) return; const o = by[k] = by[k] || { k, t: s, n: 0, X, a }; o.n++; }); return Object.values(by).sort((a, b) => b.X.some(t => t.loose) - a.X.some(t => t.loose) || b.n - a.n); }
  const mapSheet = o => form("Frühere Angabe zuordnen", `<p>„${esc(o.t)}“ steht an ${o.n === 1 ? "einem Eintrag" : o.n + " Einträgen"}. Der Text selbst bleibt dort stehen, auch für die Steuer.</p>${field(o.X.some(t => !t.loose) ? WT.join(o.X.filter(t => !t.loose)) : "", "Welche Tags passen?")}`,
    d => { const X = of(d.job); if (!X.length) { toast("Tippe mindestens einen Tag an"); return false; } put("cfg", { wa: 1, k: o.k, t: o.t.slice(0, 300), to: X.map(t => t.n) }, o.a ? o.a.id : uid()); C = null; }, o.a ? () => { del(o.a.id); C = null; render(); } : null);
  PAGES.taetig = { t: "Tätigkeiten und Farben", s: () => { const n = olds().filter(o => o.X.some(t => t.loose)).length; return n ? n === 1 ? "Eine frühere Angabe ist noch nicht zugeordnet" : n + " frühere Angaben sind noch nicht zugeordnet" : "Tags für Arbeitszeiten"; }, r: v => {
    const T = ix().T, O = olds(), row = t => `<li${t.off ? ' class="done"' : ""}><button class="body" data-ed="${esc(t.k)}">${dot(t)}${esc(t.n)}${t.off ? "<small>wird nicht mehr angeboten</small>" : ""}</button></li>`;
    v.innerHTML = `<p>Bei jeder Arbeitszeit kannst du beliebig viele davon antippen. Tippe hier auf einen Tag, um Namen oder Farbe zu ändern.</p><div class="row"><button class="btn main" id="jn1">Neuer Tag</button></div>${T.filter(t => !t.g).map(m => `<div class="jgr"><ul class="list">${row(m)}${T.filter(t => t.g === m.k).map(t => row(t)).join("")}</ul><button class="btn small" data-ne="${esc(m.k)}">${m.r ? "Raum hinzufügen" : `Tag bei „${esc(m.n)}“ hinzufügen`}</button></div>`).join("")}
      ${O.length ? `<h2>Frühere Angaben</h2><p class="mute">So liest die App, was an älteren Einträgen steht. Die Einträge selbst bleiben unverändert. Tippe auf eine Zeile, wenn etwas anderes gemeint war.</p><ul class="list">${O.map((o, i) => `<li><button class="body" data-om="${i}">${esc(o.t)}<small>${o.n === 1 ? "ein Eintrag" : o.n + " Einträge"}${o.a ? ", von Hand zugeordnet" : ""}</small>${chips(o.t)}</button></li>`).join("")}</ul>` : ""}`;
    $("jn1").onclick = () => tagSheet(null); v.querySelectorAll("[data-ne]").forEach(b => { b.onclick = () => tagSheet(null, b.dataset.ne); }); v.querySelectorAll("[data-ed]").forEach(b => { b.onclick = () => tagSheet(ix().T.find(t => t.k === b.dataset.ed)); }); v.querySelectorAll("[data-om]").forEach(b => { b.onclick = () => mapSheet(O[+b.dataset.om]); });
  } };
  return { of, chips, names, field, set, part, match, title, bind };
})();
}
