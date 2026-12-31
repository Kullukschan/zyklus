/* Familie – Zyklus, Schlaf und Schritte. Alles bleibt auf diesem Handy, bis die Person selbst etwas freigibt.
   Freigaben werden mit dem Familienschlüssel verschlüsselt; Google sieht nur unlesbare Zeichen. */
"use strict";
window.HEALTH = (function () {
  const KEY = "familie-gesund-v1", M = window.ZM, W = L.WD, IOS = !!NATIVE && NATIVE.os === "ios";
  const EMPTYH = { cyc: null, steps: {}, share: { cyc: "none", sleep: false, steps: false }, alarm: { time: "06:30", on: true, win: 30, snore: true }, stats: {} };
  let G = JSON.parse(JSON.stringify(EMPTYH)), OPEN = {}, sel = new Set(), cv = null;
  try { const x = JSON.parse(localStorage.getItem(KEY)); if (x) G = Object.assign(G, x); } catch (e) { /* leer beginnen */ }
  const keep = () => { if (DEMO) return true; if (window.OWN) OWN.touch(); try { localStorage.setItem(KEY, JSON.stringify(G)); return true; } catch (e) { toast("Der Speicher ist voll"); return false; } };
  // Sport und Strecken kamen später dazu: Wer vorher für die ganze Familie freigegeben hat, soll sie nicht ungefragt mit freigeben
  if (!G.shv) { G.shv = 1; const c = G.share.save; if (c && c.who === "all") c.off = [...new Set((c.off || []).concat("sport", "wege"))]; }
  const KIND = { per: "Periode", perp: "Periode (erwartet)", fol: "Follikelphase", fer: "Fruchtbare Tage", ovu: "Eisprung", lut: "Lutealphase", pms: "Tage vor der Periode" };

  // ---------------------------------------------------------------- Verschlüsselte Freigaben
  const ckey = () => crypto.subtle.importKey("raw", b64d(S.conn.key), "AES-GCM", false, ["encrypt", "decrypt"]);
  const seal = o => sealB(new TextEncoder().encode(JSON.stringify(o)));
  async function sealB(B) { const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await ckey(), B)), a = new Uint8Array(12 + c.length); a.set(iv); a.set(c, 12); let s = ""; a.forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
  async function unsealB(t) { const a = b64d(t); return crypto.subtle.decrypt({ name: "AES-GCM", iv: a.slice(0, 12) }, await ckey(), a.slice(12)); }
  const unseal = async t => JSON.parse(new TextDecoder().decode(await unsealB(t)));
  /** Freigabe schreiben oder zurückziehen, nur wenn sich der Inhalt geändert hat */
  async function publish(kind, data) {
    if (DEMO || !S.conn || !S.me) return;
    const id = "share-" + kind + "-" + S.me, h = JSON.stringify(data); G.pub = G.pub || {};
    if (!data) { if (G.pub[kind]) { if (S.items[id]) quiet(() => del(id)); delete G.pub[kind]; keep(); } return; } // nur zurückziehen, was dieses Gerät selbst freigegeben hat
    if (G.pub[kind] === h && S.items[id]) return;
    const enc = await seal(data); G.pub[kind] = h; keep(); quiet(() => put("share", { who: S.me, kind, enc }, id));
  }
  /** Freigaben der anderen entschlüsseln */
  async function open() {
    if (DEMO || !S.conn) return; let neu = false; const ids = {};
    for (const s of all("share")) { if (s.who === S.me || s.kind === "save" || s.kind === "own" || s.kind === "alb") continue; ids[s.id] = 1; if (OPEN[s.id] && OPEN[s.id].enc === s.enc) continue; try { OPEN[s.id] = { enc: s.enc, who: s.who, kind: s.kind, d: await unseal(s.enc) }; neu = true; } catch (e) { OPEN[s.id] = { enc: s.enc }; } }
    Object.keys(OPEN).forEach(k => { if (!ids[k]) { delete OPEN[k]; neu = true; } });
    if (neu) quiet(render);
  }
  const shared = kind => Object.values(OPEN).filter(o => o.kind === kind && o.d && person(o.who));
  function publishAll() {
    const c = G.cyc, lv = G.share.cyc;
    publish("cyc", !c || lv === "none" ? null : lv === "hint" ? { v: 1, hard: ownHard() } : { v: 1, s: c.setup, p: M.ranges(c.pd.filter(d => d > M.today() - 450)), l: c.lh, o: c.hard });
    const n = TB.perDay(nights()).slice(-7).map(x => ({ d: x.day, a: x.asleep, q: x.q == null ? 0 : x.q }));
    publish("sleep", G.share.sleep && n.length ? { v: 1, n } : null);
    const t = today(), st = {}; for (let i = 0; i < 7; i++) { const k = L.addDays(t, -i); if (G.steps[k] != null) st[k] = G.steps[k]; }
    publish("steps", G.share.steps && Object.keys(st).length ? { v: 1, s: st } : null); publishSave();
  }
  // ---------------------------------------------------------------- Freigabe für die Sicherung am Computer
  /* Alle Angaben dieses Geräts, nach Jahren geteilt, gepackt, verschlüsselt und in Stücke zerlegt, weil eine Zelle der Tabelle höchstens 45.000 Zeichen fasst.
     G.share.save: { who: "" nicht freigegeben, "me" nur für Geräte derselben Person, "all" für alle, off: [abgewählte Teile] } */
  const PARTS = [["schlaf", "Schlaf"], ["tage", "Tagesprotokoll und Schritte"], ["sport", "Sport und Körperdaten"], ["wege", "Sportstrecken mit genauem Standort"], ["frei", "Rauchfrei"], ["wach", "Reaktionstest"], ["jub", "Private Jubiläen"], ["zyklus", "Zyklus"], ["orte", "Arbeitsorte mit genauem Standort"]], MAXL = 40000;
  const mySave = () => all("share").filter(s => s.kind === "save" && s.dev === G.dev && G.dev), hex = async s => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].slice(0, 12).map(b => b.toString(16).padStart(2, "0")).join("");
  const zip = async (B, S1) => new Uint8Array(await new Response(new Blob([B]).stream().pipeThrough(S1)).arrayBuffer());
  /** Angaben nach Jahr, „x“ für alles ohne Datum. Schritte von heute fehlen, sonst würde bei jedem Öffnen neu übertragen. */
  function bundle(off) {
    const has = k => !(off || []).includes(k), Y = {}, y = d => { const k = String(d).slice(0, 4); return Y[k] = Y[k] || {}; }, set = (o, k, i, v) => { (o[k] = o[k] || {})[i] = v; }, t = today();
    if (has("schlaf")) Object.keys(G.stats).filter(i => G.stats[i].s).sort().forEach(i => { const s = G.stats[i].s, o = y(s.day); set(o, "stats", i, G.stats[i]); if ((G.nt || {})[i]) set(o, "nt", i, G.nt[i]); Object.keys(G.clips || {}).filter(c => c.startsWith(i + "/")).forEach(c => set(o, "clips", c, G.clips[c])); const n = NACHT.catsOf(Object.assign({ id: i }, s)).map(NACHT.catName); if (n.length) set(o, "k", i, n); });
    if (has("tage")) { Object.keys(G.days || {}).sort().forEach(d => set(y(d), "days", d, G.days[d])); Object.keys(G.steps).sort().filter(d => d < t).forEach(d => set(y(d), "steps", d, G.steps[d])); }
    if (has("sport")) Object.keys(G.sp || {}).sort().forEach(i => { const s = G.sp[i]; set(y(L.keyOf(new Date(s.a))), "sp", i, has("wege") || !s.tr ? s : Object.assign({}, s, { tr: undefined })); });
    if (has("wach")) (G.rt || []).forEach(x => { const o = y(L.keyOf(new Date(x.at))); (o.rt = o.rt || []).push(x); });
    const x = {}; if ((has("schlaf") || has("tage")) && (G.own || []).length) x.own = G.own; if (has("frei") && G.sf) x.sf = G.sf; if (has("jub") && (G.jub || []).length) x.jub = G.jub; if (has("zyklus") && G.cyc) x.cyc = G.cyc; if (has("orte") && !DEMO && places().length) x.pl = places(); if (has("sport") && G.body && (G.body.h || Object.keys(G.body.w).length)) x.body = G.body; if (Object.keys(x).length) Y.x = x;
    return Y;
  }
  let sending = null; const publishSave = () => sending = (sending || Promise.resolve()).then(sendSave).catch(() => { });
  async function sendSave() {
    if (DEMO || !S.conn || !S.me) return; const c = G.share.save || {}, me = S.me, old = mySave(); if (!c.who) { if (old.length) putMany(old.map(s => ({ id: s.id, del: true }))); if (G.psv) { delete G.psv; keep(); } return; }
    if (!G.dev) G.dev = uid().slice(0, 10); const Y = bundle(c.off), P = G.psv = G.psv || {}, out = [], ids = new Set();
    for (const y of Object.keys(Y)) {
      const j = JSON.stringify(Y[y]), h = await hex(me + c.who + j), id = i => "share-save-" + G.dev + "-" + y + "-" + i, was = P[y];
      if (was && was.h === h && Array.from({ length: was.n }, (_, i) => id(i)).every(k => S.items[k])) { for (let i = 0; i < was.n; i++) ids.add(id(i)); continue; }
      let B = new TextEncoder().encode(j), z = 0; if (window.CompressionStream) { B = await zip(B, new CompressionStream("gzip")); z = 1; } const e = await sealB(B), n = Math.ceil(e.length / MAXL), at = Date.now(); if (S.me !== me || (G.share.save || {}).who !== c.who) return;
      for (let i = 0; i < n; i++) { ids.add(id(i)); out.push({ id: id(i), type: "share", data: { who: me, kind: "save", dev: G.dev, y, i, n, h, z, at, all: c.who === "all" ? 1 : 0, enc: e.slice(i * MAXL, (i + 1) * MAXL) } }); } P[y] = { h, n };
    }
    Object.keys(P).forEach(y => { if (!Y[y]) delete P[y]; }); mySave().forEach(s => { if (!ids.has(s.id)) out.push({ id: s.id, del: true }); }); if (out.length) { keep(); putMany(out); }
  }
  const mix = (a, b) => {
    ["stats", "nt", "clips", "k", "sp"].forEach(k => { a[k] = Object.assign(a[k] || {}, b[k]); }); a.days = a.days || {}; Object.keys(b.days || {}).forEach(d => { const o = a.days[d], n = b.days[d]; a.days[d] = o ? Object.assign({}, o, n, { f: Object.assign({}, o.f, n.f) }) : n; }); a.steps = a.steps || {}; Object.keys(b.steps || {}).forEach(d => { a.steps[d] = Math.max(a.steps[d] || 0, b.steps[d]); });
    [["rt", "at"], ["jub", "id"], ["own", "id"], ["pl", "id"]].forEach(([k, i]) => { a[k] = (a[k] || []).concat((b[k] || []).filter(x => !(a[k] || []).some(y => y[i] === x[i]))); }); a.rt.sort((p, q) => p.at - q.at);
    if (b.body) a.body = Object.assign({}, b.body, a.body, { w: Object.assign({}, b.body.w, (a.body || {}).w) });
    if (b.sf && (!a.sf || !!a.sf.off && !b.sf.off || !!a.sf.off === !!b.sf.off && b.sf.since > a.sf.since)) a.sf = b.sf; if (b.cyc && (!a.cyc || b.cyc.pd.length > a.cyc.pd.length)) a.cyc = b.cyc; return a;
  };
  /** Für die Sicherung: { person: { d: Daten, bad: unvollständig angekommen } }. Dabei sind die Angaben dieses Geräts und alles, was für es freigegeben ist. */
  async function forBackup() {
    const out = {}, get1 = w => out[w] = out[w] || { d: mix({}, {}), bad: false }, by = {}; if (S.me) Object.values(bundle()).forEach(b => mix(get1(S.me).d, b));
    if (S.conn) { all("share").filter(s => s.kind === "save" && person(s.who) && s.dev !== G.dev && (s.who === S.me || s.all)).forEach(s => { const k = s.who + "|" + s.dev + "|" + s.y; (by[k] = by[k] || []).push(s); });
      for (const X of Object.values(by)) { const o = get1(X[0].who), n = X[0].n; X.sort((a, b) => a.i - b.i); try { if (X.length !== n || X.some((s, i) => s.i !== i || s.h !== X[0].h)) throw 0; let B = await unsealB(X.map(s => s.enc).join("")); if (X[0].z) B = await zip(B, new DecompressionStream("gzip")); mix(o.d, JSON.parse(new TextDecoder().decode(B))); } catch (e) { o.bad = true; } } }
    return out;
  }
  /** Wer hat etwas freigegeben? [{ who, all, at, dev, mine: von diesem Gerät }] */
  const releases = () => { const by = {}; all("share").filter(s => s.kind === "save" && person(s.who)).forEach(s => { const k = s.who + s.dev, o = by[k] = by[k] || { who: s.who, dev: s.dev, all: !!s.all, at: 0, mine: s.dev === G.dev }; o.at = Math.max(o.at, s.at || 0); }); return Object.values(by).sort((a, b) => b.at - a.at); };
  const dropRelease = dev => putMany(all("share").filter(s => s.kind === "save" && s.dev === dev && s.who === S.me).map(s => ({ id: s.id, del: true })));
  const hasOwn = () => Object.keys(bundle()).length > 0;
  let shT; const later = () => { clearTimeout(shT); shT = setTimeout(publishAll, 1200); if (window.OWN) OWN.soon(); };

  // ---------------------------------------------------------------- Zyklus
  const result = c => c ? M.compute({ setup: c.setup, pd: c.pd, lh: c.lh }, M.today()) : null;
  const ownHard = () => { const r = result(G.cyc); return r ? L.hardRanges(r.map, M.today(), G.cyc.hard) : []; };
  function hard() {
    const t = today(), out = ownHard().map(h => Object.assign({ pid: S.me }, h));
    shared("cyc").forEach(o => { const d = o.d, R = d.hard || L.hardRanges(result({ setup: d.s, pd: M.expand(d.p), lh: d.l }).map, M.today(), d.o || {}); R.filter(h => h.to >= t).forEach(h => out.push({ pid: o.who, from: h.from, to: h.to })); });
    if (DEMO) out.push({ pid: "p2", from: L.addDays(t, 5), to: L.addDays(t, 9) });
    return out;
  }
  function month(R, y, m, edit) {
    const f = M.first(y, m), a = f - M.parts(f).wd, t = M.today(); let h = "";
    for (let i = 0; i < 42; i++) { const d = a + i, p = M.parts(d), e = R.map[d]; if (i === 35 && p.m !== m) break; h += `<button ${edit ? `data-d="${d}"` : "tabindex=-1"} class="${e ? "k-" + e.k : ""}${p.m !== m ? " out" : ""}${d === t ? " now" : ""}${sel.has(d) ? " sel" : ""}" aria-label="${esc(L.wdm(M.toISO(d)))}${e ? ", " + KIND[e.k] : ""}">${p.d}</button>`; }
    return `<div class="mnav"><button data-mv="-1" aria-label="Vorheriger Monat">‹</button><b>${MON[m]} ${y}</b><button data-mv="1" aria-label="Nächster Monat">›</button></div><div class="cyc">${W.map(x => `<span class="mute" style="text-align:center">${x}</span>`).join("")}${h}</div>`;
  }
  const legend = R => `<div class="key">${(R.natural ? ["per", "perp", "fol", "fer", "ovu", "lut", "pms"] : ["per", "perp"]).map(k => `<span><i class="k-${k}"></i>${KIND[k]}</span>`).join("")}</div>`;
  const line = R => { const e = R.map[M.today()]; return `<p><b>${esc(e ? KIND[e.k] : "Keine Schätzung")}</b>${R.cycleDay ? ", Zyklustag " + R.cycleDay : ""}${R.nextStart != null ? (R.overdue ? `<br>Die Periode ist ${R.overdue} ${R.overdue === 1 ? "Tag" : "Tage"} später als geschätzt.` : `<br>Nächste Periode etwa ${esc(L.wdm(M.toISO(R.nextStart)))}, plus/minus ${R.spread} ${R.spread === 1 ? "Tag" : "Tage"}`) : ""}</p>`; };
  PAGES.zyklus = { t: "Zyklus", s: () => G.cyc ? "Nur für dich, Freigabe nach Wunsch" : shared("cyc").length ? "Für dich freigegeben" : "Privat, Freigabe nach Wunsch", r: v => {
    const p = M.parts(M.today()); cv = cv || { y: p.y, m: p.m };
    const sh = shared("cyc").filter(o => o.d.s), hs = shared("cyc").filter(o => o.d.hard);
    let h = "";
    sh.forEach(o => { const R = result({ setup: o.d.s, pd: M.expand(o.d.p), lh: o.d.l }); h += `<h2>${esc(pname(o.who))}</h2>${line(R)}${month(R, cv.y, cv.m, false)}${legend(R)}`; });
    hs.forEach(o => { const r = o.d.hard.filter(x => x.to >= today()).slice(0, 3); h += `<h2>${esc(pname(o.who))}</h2><p>Anstrengendere Tage (geschätzt): ${r.map(x => esc(L.span(x.from, x.to))).join("; ") || "keine in Sicht"}</p>`; });
    if (G.cyc) {
      const R = result(G.cyc);
      h += `${sh.length || hs.length ? "<h2>Mein Zyklus</h2>" : ""}${line(R)}${month(R, cv.y, cv.m, true)}${sel.size ? `<div class="row"><button class="btn main" id="zp">Periode</button><button class="btn" id="zn">Keine Periode</button><button class="btn" id="zl">Eisprungtest positiv</button></div>` : '<p class="mute">Tippe Tage an, um sie einzutragen.</p>'}${legend(R)}
        <h2>Wer darf was sehen?</h2><p class="mute">Das entscheidest nur du. Du kannst es jederzeit ändern.</p>${[["none", "Niemand", "Nur du bekommst Hinweise auf diesem Handy."], ["hint", "Nur Hinweise", "Die anderen sehen Zeiträume als „anstrengendere Tage“, ohne Phasen."], ["phase", "Alles", "Die anderen sehen deine Monatsansicht mit allen Phasen."]].map(x => `<label class="c"><input type="radio" name="zs" value="${x[0]}"${G.share.cyc === x[0] ? " checked" : ""}> <span>${x[1]}<small class="mute">${x[2]}</small></span></label>`).join("")}
        <h2>Welche Tage sind für dich anstrengend?</h2><label class="c"><input type="checkbox" id="hp"${G.cyc.hard.pms ? " checked" : ""}> Die Tage vor der Periode</label><label class="c"><input type="checkbox" id="hb"${G.cyc.hard.per ? " checked" : ""}> Die ersten zwei Tage der Periode</label>
        <div class="row"><button class="btn" id="za">Angaben ändern</button><button class="btn" id="zx">Sicherung kopieren</button><button class="btn bad" id="zd">Zyklusdaten löschen</button></div>`;
    } else h += `<h2>Eigenen Zyklus eintragen</h2><p>Die Daten bleiben auf diesem Handy. Ob andere etwas davon sehen, entscheidest du danach selbst.</p><div class="row"><button class="btn main" id="za">Eintragen</button><label class="btn">Sicherung der Zyklus-App laden<input type="file" id="zi" accept="application/json,.json" class="hidden"></label></div>`;
    v.innerHTML = h + '<p class="mute">Alle Phasen sind Schätzungen. Sie ersetzen keine ärztliche Beratung und sind <b>keine Verhütungsmethode</b>.</p>';
    v.querySelectorAll("[data-mv]").forEach(b => { b.onclick = () => { cv.m += +b.dataset.mv; if (cv.m < 0) { cv.m = 11; cv.y--; } if (cv.m > 11) { cv.m = 0; cv.y++; } render(); }; });
    v.querySelectorAll("[data-d]").forEach(b => { b.onclick = () => { const d = +b.dataset.d; if (d > M.today()) return toast("Tage in der Zukunft werden geschätzt"); if (sel.has(d)) sel.delete(d); else sel.add(d); render(); }; });
    const edit = fn => () => { fn(new Set(G.cyc.pd), new Set(G.cyc.lh)); sel.clear(); keep(); later(); render(); }, arr = s => [...s].sort((a, b) => a - b);
    if ($("zp")) { $("zp").onclick = edit(pd => { sel.forEach(d => pd.add(d)); G.cyc.pd = arr(pd); }); $("zn").onclick = edit(pd => { sel.forEach(d => pd.delete(d)); G.cyc.pd = arr(pd); }); $("zl").onclick = edit((pd, lh) => { sel.forEach(d => lh.has(d) ? lh.delete(d) : lh.add(d)); G.cyc.lh = arr(lh); }); }
    $("za").onclick = setup;
    v.querySelectorAll("[name=zs]").forEach(r => { r.onchange = () => { G.share.cyc = r.value; keep(); later(); toast(r.value === "none" ? "Freigabe zurückgezogen" : S.conn ? "Freigabe gespeichert" : "Wird geteilt, sobald die App verbunden ist"); }; });
    if ($("hp")) { $("hp").onchange = e => { G.cyc.hard.pms = e.target.checked; keep(); later(); }; $("hb").onchange = e => { G.cyc.hard.per = e.target.checked; keep(); later(); };
      $("zx").onclick = () => copy(JSON.stringify({ app: "zyklus", v: 1, exported: new Date().toISOString(), setup: G.cyc.setup, periodDays: G.cyc.pd.map(M.toISO), ovulationTests: G.cyc.lh.map(M.toISO) }), "Sicherung kopiert. Bewahre sie an einem privaten Ort auf.");
      $("zd").onclick = () => { if (!confirm("Alle Zyklusdaten auf diesem Handy löschen und die Freigabe zurückziehen?")) return; G.cyc = null; G.share.cyc = "none"; keep(); later(); render(); }; }
    if ($("zi")) $("zi").onchange = async e => { try { const d = JSON.parse(await e.target.files[0].text()); if (d.app !== "zyklus" || !d.setup || !Array.isArray(d.periodDays)) throw 0; G.cyc = { setup: d.setup, pd: d.periodDays.map(M.fromISO), lh: (d.ovulationTests || []).map(M.fromISO), hard: { pms: true, per: true } }; keep(); later(); render(); toast("Sicherung geladen"); } catch (x) { toast("Das ist keine Sicherung der Zyklus-App"); } };
  } };
  function setup() {
    const c = G.cyc, s = c ? c.setup : { periodLen: 5, cycleLen: 28, regularity: "regular", contra: "none", age: "20_35", special: {} }, sp = s.special || {}, ck = (n, t, on) => `<label class="c"><input type="checkbox" name="${n}"${on ? " checked" : ""}> ${t}</label>`;
    form("Angaben zum Zyklus", `${c ? "" : `<label class="f">Beginn der letzten Periode<input type="date" name="ls" required max="${today()}"></label>`}<div class="two"><label class="f">Tage Periode<input type="number" name="pl" min="1" max="12" required value="${s.periodLen}"></label><label class="f">Tage Zyklus<input type="number" name="cl" min="18" max="60" required value="${s.cycleLen}"></label></div>
      <label class="f">Wie regelmäßig?<select name="re">${opts([["regular", "Schwankt höchstens 1 bis 2 Tage"], ["slight", "Schwankt etwa 3 bis 7 Tage"], ["irregular", "Schwankt mehr als eine Woche"]], s.regularity)}</select></label>
      <label class="f">Verhütung<select name="co">${opts([["none", "Keine"], ["barrier", "Ohne Hormone (z. B. Kondom)"], ["nfp", "Natürliche Methode"], ["copper_iud", "Kupferspirale"], ["combined", "Pille, Ring oder Pflaster"], ["minipill", "Minipille"], ["hormonal_iud", "Hormonspirale"], ["implant", "Hormonstäbchen"], ["injection", "Dreimonatsspritze"]], s.contra)}</select></label>
      <label class="f">Alter<select name="ag">${opts([["u20", "unter 20"], ["20_35", "20 bis 35"], ["36_45", "36 bis 45"], ["o45", "über 45"]], s.age)}</select></label>${ck("pp", "Hormone in den letzten 3 Monaten abgesetzt", sp.postpill)}${ck("bf", "Ich stille", sp.breastfeeding)}${ck("pc", "PCOS wurde festgestellt", sp.pcos)}`,
      d => {
        const st = Object.assign({}, s, { periodLen: +d.pl, cycleLen: +d.cl, cycleKnown: true, regularity: d.re, contra: d.co, age: d.ag, special: { postpill: !!d.pp, breastfeeding: !!d.bf, pcos: !!d.pc } });
        if (c) c.setup = st; else { const a = M.fromISO(d.ls), pd = []; for (let i = 0; i < st.periodLen && a + i <= M.today(); i++) pd.push(a + i); G.cyc = { setup: st, pd, lh: [], hard: { pms: true, per: true } }; }
        keep(); later(); closeSheet(); render();
      });
  }

  // ---------------------------------------------------------------- Schlaf
  const J = (f, d) => { try { const x = JSON.parse(f()); return x == null ? d : x; } catch (e) { return d; } };
  let demoN = null, listed = [];
  function readNights() {
    if (!NATIVE) return;
    listed = J(() => NATIVE.nights(), []); let ch = false;
    listed.forEach(n => { const c = G.stats[n.id]; if (!n.done || (c && c.n === n.n)) return; const st = L.sleepStats(J(() => NATIVE.night(n.id), [])); G.stats[n.id] = { n: n.n, s: st && Object.assign({ day: L.keyOf(new Date(st.to)) }, st) }; ch = true; });
    if (ch) { keep(); later(); }
  }
  /** Alle Schlafabschnitte, gemessen und nachgetragen */
  const nights = () => (demoN || []).concat(Object.keys(G.stats).filter(k => G.stats[k].s).map(k => Object.assign({ id: k }, G.stats[k].s))).map(n => Object.assign(n, { day: TB.dayOf(n.on, n.off) })).sort((a, b) => a.on - b.on);
  function addSleep(id, on, off) { id = id || String(Date.now()) + String(Math.floor(Math.random() * 900) + 100); G.stats[id] = { n: 0, s: { man: 1, day: TB.dayOf(on, off), on, off, asleep: Math.round((off - on) / 6e4) } }; keep(); later(); }
  function hyp(s) {
    const n = s.st.length, y = { w: 12, l: 52, d: 92 }, col = { w: "var(--acc)", l: "var(--link)", d: "var(--deep)" }; let r = "", i = 0;
    while (i < n) { let j = i; while (j < n && s.st[j] === s.st[i]) j++; const a = i / n * 640, w = Math.max(1.5, (j - i) / n * 640), k = s.st[i]; r += `<rect x="${a.toFixed(1)}" y="${y[k] - 9}" width="${w.toFixed(1)}" height="18" rx="3" fill="${k === "d" ? "#4a62b8" : col[k]}"/>`; i = j; }
    return `<svg class="hyp" viewBox="0 0 640 110" preserveAspectRatio="none" role="img" aria-label="Verlauf der Nacht">${r}</svg><div class="key" style="justify-content:space-between"><span>${time(s.from)}</span><span><i style="background:var(--acc)"></i>wach</span><span><i style="background:var(--link)"></i>leicht</span><span><i style="background:#4a62b8"></i>tief</span><span>${time(s.to)}</span></div>`;
  }
  /** Kennzahlen einer aus Sleep Cycle übernommenen Nacht. Einen Verlauf gibt es dafür nicht. */
  const oldHtml = s => { const X = [[s.q == null ? null : s.q + " von 100", "Schlafwert laut Sleep Cycle"], [s.latency == null ? null : s.latency + " Min.", "bis eingeschlafen"], [s.light == null ? null : s.light + " Min.", "leichter Schlaf"], [s.deep == null ? null : s.deep + " Min.", "tiefer Schlaf"], [s.dream ? s.dream + " Min." : null, "Traumschlaf"], [s.awake == null ? null : s.awake + " Min.", "wach"], [s.snore == null ? null : s.snore + " Min.", "geschnarcht"], [s.cough == null ? null : String(s.cough).replace(".", ",") + "-mal", "Husten pro Stunde"], [s.breath == null ? null : String(s.breath).replace(".", ",") + "-mal", "auffällige Atmung pro Stunde"], [time(s.on), "eingeschlafen"], [time(s.off), "aufgewacht"]]; return `<div class="big">${Math.floor(s.asleep / 60)}<small> Std. </small>${s.asleep % 60}<small> Min. ${s.est ? "im Bett" : "geschlafen"}</small></div><div class="nums">${X.filter(x => x[0] != null).map(x => `<div><b>${x[0]}</b><small>${x[1]}</small></div>`).join("")}</div><p class="mute">Übernommen aus Sleep Cycle, geschätzt mit dem Mikrofon. Zur medizinischen Beurteilung taugt das nicht.</p>`; };
  const nightHtml = s => s.src ? oldHtml(s) : `<div class="big">${Math.floor(s.asleep / 60)}<small> Std. </small>${s.asleep % 60}<small> Min. geschlafen</small></div>${s.gap > 5 ? `<p class="late">Die Messung war ${s.gap} Minuten unterbrochen. Prüf unten die Einstellungen für die Nacht.</p>` : ""}${hyp(s)}<div class="nums"><div><b>${s.q} von 100</b><small>Schlafwert</small></div><div><b>${s.latency} Min.</b><small>bis eingeschlafen</small></div><div><b>${s.wakes}-mal</b><small>kurz wach</small></div><div><b>${s.snore} Min.</b><small>geschnarcht</small></div><div><b>${time(s.on)}</b><small>eingeschlafen</small></div><div><b>${time(s.off)}</b><small>aufgewacht</small></div></div>`;
  const week = (arr, val, txt) => { const max = Math.max(1, ...arr.map(val)); return `<div class="bars">${arr.map(x => `<div class="${x.now ? "now" : ""}">${txt(x)}<i style="height:${Math.round(val(x) / max * 100)}px"></i>${x.l}</div>`).join("")}</div>`; };
  PAGES.schlaf = { t: "Schlaf und Wecker", s: () => { const n = TB.perDay(nights()), l = n[n.length - 1]; return l ? "Zuletzt " + L.hm(l.asleep) : NATIVE ? "Wecker, Schlafdauer, Schnarchen" : "Messen geht nur in der installierten App"; }, r: v => {
    readNights(); const N = TB.perDay(nights()), last = N[N.length - 1], lp = last && (last.parts.filter(x => !x.man || x.src).sort((a, b) => b.asleep - a.asleep)[0]), st = NATIVE ? J(() => NATIVE.sleepState(), {}) : {}, A = G.alarm, sh = shared("sleep");
    let h = "";
    if (NATIVE && st.running) h += `<section class="hint top1"><h3>Die Messung läuft seit ${time(st.since)}</h3><p>${st.wake ? "Der Wecker klingelt spätestens um " + time(st.wake) + "." : "Ohne Wecker."} Leg das Handy neben das Kopfkissen und steck es ans Ladegerät.</p><div class="row"><button class="btn main" id="sx">Aufgewacht, Messung beenden</button></div></section>`;
    else if (NATIVE) h += `<h2>Wecker</h2><form id="sf"><label><span class="hidden">Weckzeit</span><input class="clock" type="time" name="time" required value="${A.time}" aria-label="Weckzeit"></label><label class="c"><input type="checkbox" name="on"${A.on ? " checked" : ""}> Wecken</label><label class="f">In leichter Schlafphase wecken<select name="win">${opts([[0, "Nein, genau zur Weckzeit"], [15, "bis zu 15 Minuten früher"], [30, "bis zu 30 Minuten früher"], [45, "bis zu 45 Minuten früher"]], A.win)}</select></label><label class="c"><input type="checkbox" name="snore"${A.snore ? " checked" : ""}> <span>Schnarchen aufnehmen<small class="mute">Kurze Ausschnitte, bleiben nur auf diesem Handy</small></span></label>${NATIVE.deleteClip ? `<label class="c"><input type="checkbox" name="other"${A.other ? " checked" : ""}> <span>Auch andere Geräusche aufnehmen<small class="mute">Zum Beispiel Fernseher, Husten oder Lärm von draußen. Darauf können auch Gespräche sein, sag also Bescheid, wenn jemand mit im Zimmer schläft.</small></span></label>` : ""}
      <button class="btn main wide">Schlafen gehen</button></form><div class="row"><button class="btn" id="sa">Nur Wecker stellen</button>${IOS ? "" : '<button class="btn" id="sc">Zusätzlich in der Uhr-App stellen</button>'}</div>${st.wake ? `<p>Gestellt: ${esc(rel(L.keyOf(new Date(st.wake))))} um ${time(st.wake)}. <button class="btn small bad" id="so">Ausschalten</button></p>` : ""}`;
    else if (!DEMO) h += `<p>Schlaf messen und wecken kann nur die installierte App. Eine Web-App darf nachts weder das Mikrofon noch die Bewegungssensoren benutzen.</p>`;
    if (last) { const many = last.parts.flatMap(TB.segs).length > 1; h += `<h2>${last.day === today() ? "Letzte Nacht" : esc((lp ? "Nacht auf " : "Schlaf am ") + L.wdm(last.day))}</h2>${many ? `<p><b>Zusammen ${L.hm(last.asleep)}</b></p>${NACHT.partList(last)}` : ""}${lp ? nightHtml(lp) : many ? "" : NACHT.partList(last)}<div class="row">${lp ? '<button class="btn main" id="sl">Phasen und Einordnen</button>' : ""}<button class="btn" id="sd1">Heute eintragen</button></div>`; }
    h += NACHT.times() + `<div class="row"><button class="btn small" id="sad">Schlaf nachtragen</button><button class="btn small" id="ssc">Aus Sleep Cycle importieren</button></div>`;
    h += `<div class="menu"><button id="sg1">${badge("rueck")}<span>Rückblick<small>Woche, Monat, Quartal, Halbjahr und Jahr vergleichen</small></span></button><button id="swa">${badge("wach")}<span>Reaktionstest<small>Wie wach bist du nach dem Aufwachen?</small></span></button></div>`;
    if (N.length > 1) h += `<h2>Letzte Nächte</h2>${week(N.slice(-7).map(x => ({ l: W[L.wday(x.day)], a: x.asleep, now: x === last })), x => x.a, x => Math.floor(x.a / 60) + ":" + String(x.a % 60).padStart(2, "0"))}${N.length ? `<ul class="list">${N.slice().reverse().slice(0, 14).map(x => `<li><button class="body" data-n="${x.day}">${esc(L.wdm(x.day))}<small>${L.hm(x.asleep)}${x.parts.length > 1 ? " in " + x.parts.length + " Abschnitten" : ""}, ${esc([x.q == null ? "nachgetragen" : "Schlafwert " + x.q].concat([...new Set(x.parts.flatMap(NACHT.catsOf))].map(NACHT.catName)).join(", "))}</small></button></li>`).join("")}</ul>` : ""}${NACHT.space()}`;
    sh.forEach(o => { const a = o.d.n[o.d.n.length - 1]; h += `<h2>${esc(pname(o.who))}</h2><p>${esc(L.wdm(a.d))}: ${L.hm(a.a)}, Schlafwert ${esc(a.q)}</p>`; });
    if (NATIVE) { const X = J(() => NATIVE.setup(), {}); const row = (k, ok, t, s) => `<li><button class="body" data-fix="${k}">${t}<small class="${ok ? "" : ok === false ? "late" : "mute"}">${ok ? "Erledigt" : s}</small></button></li>`;
      if (IOS) h += `<h2>Damit es nachts zuverlässig läuft</h2><ul class="list">${row("alarm", X.alarm, "Wecker erlauben", "Fehlt noch, tippen")}${row("mic", X.mic, "Mikrofon erlauben", "Fehlt noch, tippen")}</ul><p class="mute">Sperr abends nur den Bildschirm. Wischst du die App in der App-Übersicht weg, endet die Messung. Der Wecker klingelt trotzdem. Stell in den ersten Nächten zusätzlich einen Wecker in der Uhr-App.</p><div class="row"><button class="btn" id="st">Probewecker in 10 Sekunden</button></div>`;
      else h += `<h2>Damit es nachts zuverlässig läuft</h2><p class="mute">Xiaomi beendet Apps im Hintergrund gern. Geh diese Punkte einmal durch.</p><ul class="list">${row("notif", X.notif, "Benachrichtigungen erlauben", "Fehlt noch, tippen")}${row("mic", X.mic, "Mikrofon erlauben", "Fehlt noch, tippen")}${row("full", X.full, "Wecker auf dem Sperrbildschirm zeigen", "Fehlt noch, tippen")}${row("battery", X.battery, "Akku: keine Einschränkungen", "Fehlt noch, tippen")}${row("auto", null, "Autostart einschalten", "Tippen und bei „Familie“ einschalten")}</ul><div class="row"><button class="btn" id="st">Probewecker in 10 Sekunden</button></div>`; }
    h += `<h2>Freigabe</h2><label class="c"><input type="checkbox" id="ss"${G.share.sleep ? " checked" : ""}> <span>Schlafdauer und Schlafwert mit der Familie teilen<small class="mute">Tonaufnahmen werden dabei nicht übertragen</small></span></label><p class="mute">Die Dauer ist brauchbar geschätzt, die Phasen nur grob. Ein Handy misst Bewegung und Geräusche, keine Hirnströme. Zur medizinischen Beurteilung taugt das nicht.</p>`;
    v.innerHTML = h;
    $("ss").onchange = e => { G.share.sleep = e.target.checked; keep(); later(); };
    v.querySelectorAll("[data-fix]").forEach(b => { b.onclick = () => NATIVE.fix(b.dataset.fix); }); v.querySelectorAll("[data-n]").forEach(b => { b.onclick = () => { const d = TB.perDay(nights()).find(x => x.day === b.dataset.n); if (d.parts.length === 1) NACHT.night(d.id); else sheet(`<h2>Nacht auf ${esc(L.wdm(d.day))}</h2><p>Tippe einen Abschnitt an.</p>${NACHT.partList(d)}<div class="row"><button class="btn main" data-x>Fertig</button></div>`, NACHT.bindParts); }; }); NACHT.bindParts(v); NACHT.bindTimes(v); $("sad").onclick = () => NACHT.addSleep(today()); $("ssc").onclick = () => DEMO ? toast("Mit Beispieldaten geht das nicht") : SLIMP.open(); $("swa").onclick = () => go("mehr", "wach");
    if ($("sl")) $("sl").onclick = () => NACHT.night(lp.id); if ($("sr1")) $("sr1").onclick = NACHT.tidy; $("sg1").onclick = () => go("mehr", "rueck"); if ($("sd1")) $("sd1").onclick = () => NACHT.day(today()); if ($("st")) $("st").onclick = () => { NATIVE.testAlarm(); toast("Sperr jetzt den Bildschirm. In 10 Sekunden klingelt es.", 6000); };
    if ($("sx")) $("sx").onclick = () => { NATIVE.sleepStop(); if (st.wake && confirm("Den Wecker um " + time(st.wake) + " auch ausschalten?")) NATIVE.alarm(0, 0); setTimeout(render, 700); }; if ($("so")) $("so").onclick = () => { NATIVE.alarm(0, 0); render(); };
    if ($("sf")) {
      const f = $("sf"), read = () => { const d = fd(f); G.alarm = { time: d.time, on: !!d.on, win: +d.win, snore: !!d.snore, other: !!d.other }; keep(); const w = new Date(d.time ? today() + "T" + d.time : NaN); if (w <= new Date()) w.setDate(w.getDate() + 1); return w; };
      f.onsubmit = e => { e.preventDefault(); const w = read(); NATIVE.sleepStart(JSON.stringify({ wake: G.alarm.on ? w.getTime() : 0, win: G.alarm.win, snore: G.alarm.snore, other: G.alarm.other })); };
      $("sa").onclick = () => { const w = read(); if (isNaN(w)) return toast("Bitte eine Uhrzeit wählen"); if (NATIVE.alarm(w.getTime(), 0)) toast("Der Wecker klingelt um " + time(w)); else toast("Der Wecker konnte nicht gestellt werden", 5000); render(); };
      if ($("sc")) $("sc").onclick = () => { const w = new Date(read().getTime() + 3e5); if (!isNaN(w)) NATIVE.clockAlarm(w.getHours(), w.getMinutes()); };
    }
  } };
  // ---------------------------------------------------------------- Schritte
  const stepWeek = () => { const t = today(), r = []; for (let i = 6; i >= 0; i--) { const k = L.addDays(t, -i); r.push({ k, l: W[L.wday(k)], n: G.steps[k] || 0, now: i === 0 }); } return r; };
  PAGES.schritte = { t: "Schritte", s: () => G.steps[today()] != null ? G.steps[today()].toLocaleString("de-DE") + " heute" : IOS ? "Aus Apple Health oder vom Schrittzähler" : NATIVE ? "Aus Health Connect oder vom Schrittzähler" : "Zählen geht nur in der installierten App", r: v => {
    const w = stepWeek(), have = w.some(x => x.n), src = G.stepSrc, sh = shared("steps");
    v.innerHTML = `${have ? `<div class="big" style="margin-top:16px">${(G.steps[today()] || 0).toLocaleString("de-DE")}<small> Schritte heute</small></div>${week(w, x => x.n, x => x.n ? (x.n / 1000).toFixed(1).replace(".", ",") + "k" : "")}<p class="mute">${w.slice(0, 6).some(x => x.n) ? `Im Schnitt ${Math.round(w.slice(0, 6).reduce((a, x) => a + x.n, 0) / Math.max(1, w.slice(0, 6).filter(x => x.n).length)).toLocaleString("de-DE")} an den Tagen davor.` : ""}${src ? " Quelle: " + (src === "hk" ? "Apple Health" : src === "hc" ? "Health Connect" : "Schrittzähler des Handys") + "." : ""}</p>` : ""}
      ${perDev()}${NATIVE ? `<div class="row"><button class="btn${have ? "" : " main"}" id="sr">${have ? "Zugriff prüfen" : "Schritte zählen"}</button></div><p class="mute">${IOS ? "Die Schritte kommen aus Apple Health. Dort zählen iPhone und Apple Watch zusammen, ohne doppelt zu zählen. Ist dort nichts vorhanden, zählt der Sensor im iPhone." : "Google Fit nimmt keine neuen Apps mehr an. Die Schritte kommen deshalb aus Health Connect, der Gesundheitsablage von Android. Auch andere Apps können dort hineinschreiben. Ist dort nichts vorhanden, zählt der Sensor im Handy. Frühere Schritte aus Google Fit holst du unter „Sport“ aus einer Datei."}</p>` : DEMO ? "" : "<p>Eine Web-App darf keine Schritte lesen. In der installierten App geht es.</p>"}
      ${sh.map(o => `<h2>${esc(pname(o.who))}</h2><p>${Object.keys(o.d.s).sort().reverse().slice(0, 3).map(k => esc(L.wdm(k)) + ": " + (+o.d.s[k]).toLocaleString("de-DE")).join("<br>")}</p>`).join("")}
      <h2>Freigabe</h2><label class="c"><input type="checkbox" id="ts"${G.share.steps ? " checked" : ""}> Schritte mit der Familie teilen</label>`;
    if ($("sg")) $("sg").onclick = () => go("mehr", "geraete"); if ($("sr")) $("sr").onclick = () => NATIVE.stepsRequest(); $("ts").onchange = e => { G.share.steps = e.target.checked; keep(); later(); };
  } };

  // ---------------------------------------------------------------- Heute, Rückmeldungen vom Handy
  function todayCard() {
    const n = TB.perDay(nights()), l = n[n.length - 1], t = today(), s = G.steps[t], a = [];
    if (l && l.day === t) a.push(`<button class="btn" data-go="schlaf">${L.hm(l.asleep)} Schlaf</button>`); if (s != null) a.push(`<button class="btn" data-go="schritte">${s.toLocaleString("de-DE")} Schritte</button>`);
    if (!DEMO && SPORT.active()) a.unshift('<button class="btn main" data-go="sport">Sport läuft</button>'); const sp = SPORT.did(t); if (sp) a.push(`<button class="btn" data-go="sport">${esc(sp)}</button>`);
    if (NATIVE && new Date().getHours() >= 20) a.push('<button class="btn main" data-go="schlaf">Schlafen gehen</button>');
    a.push('<button class="btn" data-day>Tag eintragen</button>'); const Q = NACHT.ask(); return NATIVE || DEMO || a.length > 1 || Q || Object.keys(G.days || {}).length ? `${sec("schritte", "Du")}<div class="row" style="margin-top:0">${a.join("")}</div>${Q}` : "";
  }
  /** So heißt dieses Gerät bei den Schritten */
  const devName = () => { const u = navigator.userAgent; return IOS ? /iPad/.test(u) ? "iPad" : "iPhone" : /Mobile/.test(u) ? "Handy" : "Tablet"; };
  let gotSteps = null;
  /** Bei geschlossener App: Schritte und Nächte lesen, bevor abgeglichen wird. Antwortet das Handy nicht, geht es nach vier Sekunden weiter. */
  function bg() { if (DEMO || !NATIVE) return Promise.resolve(); try { readNights(); FAHR.share(); } catch (e) { /* ohne Nächte weiter */ } return new Promise(ok => { const t = setTimeout(() => { gotSteps = null; ok(); }, 4000); gotSteps = () => { clearTimeout(t); gotSteps = null; ok(); }; try { NATIVE.steps(3); } catch (e) { gotSteps(); } }); }
  /** Was jedes Gerät heute gezählt hat */
  function perDev() { const t = today(), X = Object.keys(G.sd || {}).filter(g => G.sd[g][t]).map(g => ({ me: g === G.dev, n: G.sd[g][t].n, c: Math.round(G.sd[g][t].s.reduce((a, x) => a + x[2], 0)) })); const all1 = X.reduce((a, x) => a + x.c, 0), n = G.steps[t] || 0, num = x => x.toLocaleString("de-DE"); return X.length > 1 ? `<p>${X.sort((a, b) => b.me - a.me).map(x => `${esc(x.n)}${x.me ? " (dieses Gerät)" : ""}: ${num(x.c)}`).join("<br>")}${all1 - n > 20 ? `<br><small class="mute">Etwa ${num(all1 - n)} haben beide zur selben Zeit gezählt, sie zählen nur einmal.</small>` : ""}</p>` : !OWN.on() && !DEMO ? '<p class="mute">Trägst du mal das Handy und mal das Tablet? Unter „Meine Geräte“ verbindest du beide, dann ergänzen sich die Schritte.</p><div class="row"><button class="btn small" id="sg">Meine Geräte</button></div>' : ""; }
  window.__onNative = (what, d) => {
    if (what === "speech") return SPEAK.native(d); if (what === "voice") return VOICE.native(d || {});
    if (what === "steps" && d) { if (d.src) G.stepSrc = d.src; if (!G.dev) G.dev = uid().slice(0, 10); const x = new Date(); OWNM.count(G, d, devName(), today(), x.getHours() * 60 + x.getMinutes()); keep(); later(); if (gotSteps) gotSteps(); if (d.msg) toast(d.msg, 5000); quiet(render); }
    if (what === "fern") { FERN.native(d || {}); return; }
    if (what === "hc") { SPORT.hc(d || {}); return; }
    if (what === "clips") { BACKUP.clipsDone(d); return; }
    if (what === "geo" || what === "file") { if (d && d.msg) toast(d.msg, 6000); if (what === "geo") ZEIT.tick(); quiet(render); }
    if (what === "plant") PFLANZEN.native(d || {});
    if (what === "scan" || what === "lookup") SCAN.native(what, d || {});
    if (what === "sleep") { if (d && d.msg) toast(d.msg, 5000); quiet(render); }
  };
  function resume() { if (DEMO) return; readNights(); if (NATIVE) NATIVE.steps(30); SPORT.resume(); open(); later(); }
  function demo() {
    G = JSON.parse(JSON.stringify(EMPTYH)); const t = today(); [6120, 8430, 11020, 4890, 9230, 7340, 5210].forEach((n, i) => { G.steps[L.addDays(t, i - 6)] = n; });
    G.days = {}; G.nt = {}; demoN = []; for (let d = 7; d < 45; d++) G.steps[L.addDays(t, -d)] = 4200 + (d * 2137) % 7600;
    for (let d = 1; d < 40; d++) if (d % 6) G.days[L.addDays(t, -d)] = { f: { alk: d % 5 === 0 ? 1 : 0, sport: d % 3 === 0 ? 1 : 0, sozial: d % 4 === 1 ? 1 : 0, rauch: 0 } };
    for (let d = 44; d >= 0; d--) { const E = [], a = new Date(L.addDays(t, -d - 1) + "T22:50").getTime() + d * 5e5, n = 830 + (d * 37) % 90 - (d % 5 === 4 ? 70 : 0); for (let i = 0; i < n; i++) { const c = (i % 190) / 190, wake = (d === 2 && i > 420 && i < 500) || i < 22 || i > n - 8 || i === 402 || i === 403 || i === 404; E.push([a + i * 3e4, wake ? 9 : c > 0.62 ? ((i * 7 + d) % 5 === 0 ? 2.2 : 0.3) : ((i * 13) % 41 === 0 ? 0.6 : 0), 30, i % 300 > 250 ? 1 : 0]); } const s = L.sleepStats(E); if (s) demoN.push(Object.assign({ id: "n" + d, day: L.keyOf(new Date(s.to)) }, s)); }
    demoN.push({ id: "m1", man: 1, on: new Date(L.addDays(t, -1) + "T14:10").getTime(), off: new Date(L.addDays(t, -1) + "T14:55").getTime(), asleep: 45 });
    G.sf = { since: Date.now() - 9.3 * 864e5, cost: 700, n: 20, won: 6, runs: [], slips: [], notes: [{ d: L.addDays(t, -6), t: "Gerüche fallen mir viel stärker auf" }] }; G.jub = [];
    G.body = { w: {}, h: 172 }; G.body.w[L.addDays(t, -30)] = 72; G.sp = {}; [[1, "rad", 17, 64, 21400, 180, 9.8], [3, "lauf", 18, 33, 5200, 35, 3.6], [6, "wander", 11, 145, 9800, 260, 2.1], [9, "rad", 16, 48, 14900, 90, 9.1], [12, "schwimm", 19, 40, 1000], [16, "rad", 15, 82, 27300, 310, 11.2], [24, "lauf", 18, 30, 4700, 20, 3.4]].forEach(x => { const a = new Date(L.addDays(t, -x[0]) + "T" + x[2] + ":05").getTime(), s = { k: x[1], a, b: a + x[3] * 63e3, mv: x[3] * 60, km: x[4] }; if (x[5]) { const n = 120, tr = []; for (let i = 0; i <= n; i++) { const w = i / n * 6.283; tr.push([a + i / n * x[3] * 6e4, 50 + .03 * Math.sin(w) + .006 * Math.sin(3 * w), 10 + .05 * Math.cos(w) + .007 * Math.cos(4 * w), x[5] * .3 * (1 - Math.cos(w)) + x[5] * .08 * Math.sin(4 * w), x[4] * i / n]); } Object.assign(s, { gps: 1, up: x[5], dn: x[5], ba: 1, mx: x[6], tr: SP.pack(tr) }); } G.sp[a] = s; });
    G.rt = [520, 498, 540, 470, 455, 480, 462, 430, 447, 418, 436, 425].map((ms, i) => ({ at: new Date(L.addDays(t, i - 13) + "T07:20").getTime(), up: 25 + i, ms: ms + 260, v: 2, fast: ms + 90, hit: 8, wrong: 0, miss: 0, fa: i % 4 ? 0 : 1, right: i % 4 ? 10 : 9, early: 0 }));
  }
  // nach jedem Abgleich neue Freigaben entschlüsseln
  let lastRev = -1;
  setInterval(() => { if (S.rev !== lastRev) { lastRev = S.rev; open(); } }, 1500);
  /** Das Handy gehört jetzt einer anderen Person: alte Freigaben zurückziehen, unter der neuen neu schreiben */
  function moved(old) { if (DEMO) return; Object.keys(G.pub || {}).forEach(k => { const id = "share-" + k + "-" + old; if (S.items[id]) del(id); }); G.pub = {}; const X = mySave(); if (X.length) putMany(X.map(s => ({ id: s.id, del: true }))); G.psv = {}; keep(); later(); }
  /** Nacht samt allem, was dazu eingetragen ist, löschen */
  function dropNight(id) { if (NATIVE && !DEMO) NATIVE.deleteNight(id); delete G.stats[id]; if (G.nt) delete G.nt[id]; Object.keys(G.clips || {}).forEach(k => { if (k.startsWith(id + "/")) delete G.clips[k]; }); if (demoN) demoN = demoN.filter(n => n.id !== id); listed = listed.filter(n => n.id !== id); keep(); later(); }
  /** Zyklus aus einer Sicherungsdatei. Eigene Angaben bleiben, wenn schon welche da sind. */
  function restoreCyc(d) { if (!d.setup || !Array.isArray(d.periodDays)) return false; if (G.cyc) { toast("Zyklusangaben sind hier schon da. Es wurde nichts geändert.", 5000); return true; } G.cyc = { setup: d.setup, pd: d.periodDays.map(M.fromISO), lh: (d.ovulationTests || []).map(M.fromISO), hard: { pms: true, per: true } }; keep(); later(); render(); toast("Zyklus zurückgeholt"); return true; }
  return { restoreCyc, devName, PARTS, forBackup, releases, dropRelease, hasOwn, publishSave, moved, hard, nights, addSleep, todayCard, nightHtml, dropNight, bg, data: () => G, keep, later, listed: () => listed, read: readNights, bindToday: v => { v.querySelectorAll("[data-go]").forEach(b => { b.onclick = () => go("mehr", b.dataset.go); }); v.querySelectorAll("[data-day]").forEach(b => { b.onclick = () => NACHT.day(new Date().getHours() < 12 ? L.addDays(today(), -1) : today()); }); NACHT.bindAsk(v); }, resume, demo, leaveDemo: () => { demoN = null; G = JSON.parse(JSON.stringify(EMPTYH)); try { const x = JSON.parse(localStorage.getItem(KEY)); if (x) G = Object.assign(G, x); } catch (e) { /* leer */ } } };
})();
