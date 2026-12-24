"use strict";
/* Barcodes scannen (Scanner-App ScanBridge, Kamera im Browser, Foto oder getippt), Produkt online suchen und das allgemeine Inventar. Prüfen und Lesen der Antworten steht in produkt.js. */
const invKinds = () => [...new Set(PR.KINDS.concat(all("inv").map(x => x.kind).filter(Boolean)))].sort((a, b) => (a === "Sonstiges") - (b === "Sonstiges") || (PR.KINDS.includes(b) - PR.KINDS.includes(a)) || (PR.KINDS.includes(a) ? 0 : a.localeCompare(b, "de")));
const invKind = (label, v) => `<label class="f">${label}<select id="ik" name="kind">${opts(invKinds().map(k => [k, k]).concat([["+", "Neue Art …"]]), v)}</select></label><label class="f hidden" id="iw">Name der neuen Art<input type="text" id="in2" name="kind2" maxlength="40" autocomplete="off" placeholder="z. B. Schallplatten"></label>`;
const bindInvKind = () => { $("ik").addEventListener("change", () => { const n = $("ik").value === "+"; $("iw").classList.toggle("hidden", !n); if (n) $("in2").focus(); }); };
const invKindOf = () => $("ik").value === "+" ? $("in2").value.trim() : $("ik").value;
const invPlaces = () => `<datalist id="ipl">${[...new Set(all("inv").map(x => x.place).filter(Boolean))].sort().map(p => `<option value="${esc(p)}">`).join("")}</datalist>`;

const SCAN = (() => {
  const KEY = "familie-scan", wait = {}, sent = []; let st = null, cam = null, queue = Promise.resolve(), num = 0;
  const online = () => localStorage.getItem(KEY) !== "aus", live = s => st === s && !!$("scn"), inv = () => st.mode === "inv";
  const canPhone = () => !!(NATIVE && NATIVE.scanOpen), hasApp = () => canPhone() && NATIVE.scanReady(), own = () => !!(NATIVE && NATIVE.scan); // own: eingebauter Scanner der iPhone-App

  // ---------------------------------------------------------------- Produkt online suchen
  /** Antwort holen: in der Android-App über das Handy selbst, sonst direkt aus dem Browser. Mit geht nur die Nummer. */
  function ask(url) {
    if (NATIVE && NATIVE.lookup) return new Promise((ok, no) => { const id = "l" + (++num), t = setTimeout(() => { delete wait[id]; no(new Error("Zeit")); }, 45000); wait[id] = d => { clearTimeout(t); d.err ? no(new Error("Netz")) : ok(d); }; NATIVE.lookup(id, url); });
    const c = new AbortController(), t = setTimeout(() => c.abort(), 15000);
    return fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: c.signal }).then(async r => ({ status: r.status, body: await r.text() })).finally(() => clearTimeout(t));
  }
  async function find(c, alive) {
    let fail = false;
    for (const [src, url] of PR.urls(c)) {
      // Open Food Facts erlaubt 15 Abfragen je Minute
      if (src === "off") { while (sent.length && Date.now() - sent[0] > 61000) sent.shift(); if (sent.length > 13) await new Promise(r => setTimeout(r, 61000 - (Date.now() - sent[0]))); if (!alive()) return null; sent.push(Date.now()); }
      try { const r = await ask(url); if (r.status === 404) continue; if (r.status !== 200) { fail = true; continue; } const p = PR.parse(src, r.body); if (p) return Object.assign(p, { src: PR.SRC[src] }); } catch (e) { fail = true; }
    }
    if (fail) throw new Error("Netz"); return null;
  }

  // ---------------------------------------------------------------- Zeilen
  const stockRow = x => `<div class="b2"><input type="text" inputmode="decimal" data-f="q" value="${nq(x.q)}" aria-label="Menge"><select data-f="u" aria-label="Einheit">${unitOpts(x.u)}</select><select data-f="place" aria-label="Ort">${opts(L.PLACES.map(p => [p, p]), x.place)}</select></div><label class="bx">Haltbar bis<input type="date" data-f="exp" value="${esc(x.exp)}"></label>`;
  const invRow = x => `<div class="b2 inv"><input type="text" inputmode="numeric" data-f="q" value="${nq(x.q)}" aria-label="Anzahl"><input type="text" data-f="by" value="${esc(x.by)}" maxlength="80" aria-label="Autor oder Marke" placeholder="Autor oder Marke" autocomplete="off"></div>`;
  const html = (x, i) => `<div class="bon${x.take ? "" : " off"}" data-i="${i}"><input type="checkbox" data-f="take"${x.take ? " checked" : ""} aria-label="${esc(x.n || x.code || "Zeile")} übernehmen"><input type="text" data-f="n" value="${esc(x.n)}" maxlength="120" aria-label="Name" placeholder="${x.state === "such" ? "Suche …" : "Was ist das?"}" autocomplete="off">${inv() ? invRow(x) : stockRow(x)}<small class="${x.warn ? "late" : "mute"}" role="status">${esc(x.info || "")}${x.code ? `${x.info ? " " : ""}Nummer ${esc(x.code.slice(0, 40))}` : ""}</small></div>`;
  function paint(i) {
    if (!$("sl2")) return; const r = $("sl2").querySelector(`[data-i="${i}"]`), t = document.createElement("div"); t.innerHTML = html(st.rows[i], i);
    if (r) { const f = r.contains(document.activeElement) && document.activeElement.dataset.f, p = f && document.activeElement.selectionStart; r.replaceWith(t.firstChild); if (f) { const e = $("sl2").querySelector(`[data-i="${i}"] [data-f="${f}"]`); e.focus(); if (p != null) try { e.setSelectionRange(p, p); } catch (_) { /* Auswahlfeld */ } } } else $("sl2").prepend(t.firstChild);
    bar();
  }
  function bar() {
    const n = st.rows.filter(x => x.take).length; sheetGuard = st.rows.length > 0; $("sg").classList.toggle("hidden", !st.rows.length); $("ss").textContent = n === 1 ? "1 Eintrag speichern" : n + " Einträge speichern"; $("ss").disabled = !n;
    $("sa2").classList.toggle("hidden", !st.rows.some(x => x.state === "fehler"));
  }
  /** nur übernehmen, was noch niemand von Hand geändert hat */
  const fill = (x, o) => { Object.keys(o).forEach(k => { if (!x.own[k] && o[k] != null) x[k] = o[k]; }); };
  function add(raw, format) {
    const c = PR.read(raw, format); if (!c) return false;
    const old = c.code && st.rows.findIndex(x => x.code === c.code); if (c.code && old >= 0) { const x = st.rows[old]; x.q = L.r2((L.num(x.q) || 0) + 1); x.own.q = 1; x.take = true; paint(old); return true; }
    const x = { c, code: c.code, n: c.text || "", q: 1, u: "Packung", place: "Vorrat", take: true, own: {}, info: "", by: "" }, i = st.rows.push(x) - 1, known = c.code && !c.bad;
    if (c.kind === "text" && !inv()) fill(x, PR.stock({ n: c.text }));
    if (inv() && known) { const o = all("inv").find(y => y.code === c.code); if (o) { Object.assign(x, { n: o.n, by: o.by, dup: o.id, take: false, info: `Schon im Inventar, Anzahl ${nq(o.q)}. Mit Haken kommt eins dazu.` }); paint(i); return true; } }
    const al = known && all("alias").find(a => a.raw === "ean:" + c.code);
    if (al) { x.k = al.k; x.g = al.g; x.d = al.d; fill(x, inv() ? { n: al.n } : PR.stock(null, al)); x.info = "Kennt die App schon."; paint(i); return true; }
    if (c.bad) { x.warn = true; x.info = "Die Nummer stimmt nicht ganz. Scanne noch einmal oder trag den Namen ein."; } else if (c.kind === "laden") x.info = "Diese Nummer gilt nur im Laden, zum Beispiel an der Theke. Bitte den Namen eintragen."; else if (c.kind === "code") x.info = "Dazu gibt es keine Produktsuche. Bitte den Namen eintragen.";
    else if (c.kind !== "text") look(x, i); paint(i); return true;
  }
  function look(x, i) {
    if (!online()) { x.info = "Ohne Online-Suche. Bitte den Namen eintragen."; return; }
    const s = st; x.state = "such"; x.warn = false; x.info = "Wird gesucht …";
    queue = queue.then(() => live(s) ? find(x.c, () => live(s)) : null).then(p => {
      if (!live(s)) return; x.state = "";
      if (!p) { x.warn = !x.n; x.info = "Nicht gefunden. Bitte den Namen eintragen, die App merkt ihn sich."; return paint(i); }
      if (inv()) fill(x, { n: p.n, by: p.by }); else { const z = PR.stock(p); x.k = z.k; x.g = z.g; x.d = z.d; fill(x, { n: z.n, u: z.u, place: z.place }); }
      x.year = p.year; x.info = `Gefunden bei ${p.src}${[inv() ? "" : p.by, p.size, p.year].filter(Boolean).length ? ": " + [inv() ? "" : p.by, p.size, p.year].filter(Boolean).join(", ") : ""}.`; paint(i);
    }).catch(() => { if (!live(s)) return; x.state = "fehler"; x.warn = true; x.info = "Die Suche ist gerade nicht erreichbar."; paint(i); });
  }

  // ---------------------------------------------------------------- Fenster
  function open(mode, kind) {
    stop(); st = { mode, rows: [], from: 0, got: {} }; const app = hasApp(), web = own() || !canPhone() && navigator.mediaDevices && navigator.mediaDevices.getUserMedia;
    sheet(`<div id="scn"><h2>${mode === "inv" ? "Inventar aufnehmen" : "Barcode scannen"}</h2>${mode === "inv" ? invKind("Was nimmst du auf?", kind || localStorage.getItem(KEY + "-art") || "Bücher") + `<label class="f">Wo steht es?<input type="text" id="ip" list="ipl" maxlength="60" autocomplete="off" placeholder="z. B. Regal im Flur"></label>${invPlaces()}` : ""}
      ${app ? '<p>Tippe auf „Scanner öffnen“, scanne eins nach dem anderen und geh dann mit „Zurück“ wieder hierher.</p>' : canPhone() ? '<p>Mit der Scanner-App <b>ScanBridge</b> scannst du mehrere Sachen am Stück. Sie ist auf diesem Handy nicht installiert. Ohne sie kannst du den Barcode fotografieren.</p>' : web ? "<p>Halte die Kamera über den Barcode. Du kannst mehrere Sachen nacheinander scannen.</p>" : "<p>Fotografiere den Barcode oder tippe die Nummer ein.</p>"}
      <div id="cv"></div><div class="row">${app ? '<button class="btn main" id="so">Scanner öffnen</button><button class="btn" id="sh">Letzte Scans holen</button>' : ""}${web ? '<button class="btn main" id="sk">Kamera starten</button>' : ""}${app ? "" : `<label class="btn${web ? "" : " main"}">Foto vom Barcode<input type="file" id="sf2" accept="image/*" capture="environment"></label>`}</div>
      <form id="sn"><label class="f">Nummer oder Name eintippen<input type="text" id="si" maxlength="120" autocomplete="off" placeholder="z. B. 4001234567890"></label><div class="row"><button class="btn">Hinzufügen</button></div></form>
      <div id="sl2"></div><div class="row"><button type="button" class="btn hidden" id="sa2">Noch einmal suchen</button></div>
      <label class="c"><input type="checkbox" id="sw"${online() ? " checked" : ""}> <span>Produkte online suchen<small>Dabei geht nur die Nummer an Open Food Facts, bei Büchern an die Deutsche Nationalbibliothek und Open Library.</small></span></label>
      <div class="row"><button type="button" class="btn" data-x>Schließen</button><span id="sg" class="hidden grow"><button type="button" class="btn main" id="ss"></button></span></div></div>`, () => {
      if (mode === "inv") { bindInvKind(); $("ik").addEventListener("change", () => { if ($("ik").value !== "+") localStorage.setItem(KEY + "-art", $("ik").value); }); }
      if (app) { $("so").onclick = () => { st.from = Date.now(); if (!NATIVE.scanOpen()) toast("ScanBridge ließ sich nicht öffnen", 5000); }; $("sh").onclick = () => { st.from = Date.now() - 36e5; st.ask = true; NATIVE.scanFetch(); }; }
      if (web) $("sk").onclick = own() ? () => { st.from = 0; NATIVE.scan(); } : camera; if ($("sf2")) $("sf2").onchange = e => photo(e.target);
      $("sw").onchange = () => localStorage.setItem(KEY, $("sw").checked ? "an" : "aus");
      $("sn").onsubmit = e => { e.preventDefault(); if (add($("si").value)) $("si").value = ""; $("si").focus(); };
      $("sa2").onclick = () => st.rows.forEach((x, i) => { if (x.state === "fehler") { look(x, i); paint(i); } });
      $("sl2").oninput = e => { const b = e.target.closest("[data-i]"), x = b && st.rows[b.dataset.i], k = e.target.dataset.f; if (!x) return; x.own[k] = 1; if (k === "take") { x.take = e.target.checked; b.classList.toggle("off", !x.take); bar(); return; } x[k] = e.target.value;
        if (k === "n" && !inv() && !x.own.place) { const f = L.food(x.n); if (f && x.u !== "Dose") { x.place = f.place; b.querySelector("[data-f=place]").value = f.place; } } };
      $("ss").onclick = store;
    });
  }
  function store() {
    const T = st.rows.filter(x => x.take), un = T.find(x => !String(x.n).trim()), bad = T.find(x => !(L.num(x.q) > 0));
    if (un) { const i = st.rows.indexOf(un); $("sl2").querySelector(`[data-i="${i}"] [data-f=n]`).focus(); return toast("Bei einer Zeile fehlt der Name. Trag ihn ein oder entferne den Haken.", 5000); } if (bad) return toast("Bei " + bad.n + " fehlt die Menge", 4000);
    const day = today();
    if (inv()) {
      const kind = invKindOf(), place = $("ip").value.trim(); if (!kind) { $("in2").focus(); return toast("Wie heißt die neue Art?"); } localStorage.setItem(KEY + "-art", kind); closeSheet();
      T.forEach(x => { const q = L.num(x.q), o = x.dup && get(x.dup); if (o) put("inv", Object.assign(o, { q: L.r2(o.q + q) })); else put("inv", { n: String(x.n).trim().slice(0, 120), by: String(x.by || "").trim(), kind, place, q, code: x.code || "", year: x.year || "", d: day }, uid()); });
      V.ik = kind; go("mehr", "inventar"); toast(T.length === 1 ? "Ins Inventar aufgenommen" : T.length + " Sachen ins Inventar aufgenommen");
    } else {
      closeSheet(); const S1 = all("stock"), al = all("alias");
      T.forEach(x => {
        const n = String(x.n).trim(), z = L.stockItem({ n, q: L.num(x.q), u: x.u, g: L.isWeight(x.u) ? null : x.g, k: x.k, place: x.place, exp: x.exp || null, d: x.d, day }); addStock(z, S1);
        if (x.code && !x.c.bad) { const a = al.find(y => y.raw === "ean:" + x.code), v = { raw: "ean:" + x.code, n, place: z.place, d: z.d, k: z.k, g: z.g, u: x.u }; if (!a || ["n", "place", "k", "g", "u"].some(k => (a[k] == null ? "" : a[k]) !== (v[k] == null ? "" : v[k]))) put("alias", v, a ? a.id : uid()); }
      });
      V.tab = "essen"; V.food = "stock"; render(); toast(T.length === 1 ? "Liegt in der Speisekammer" : T.length + " Sachen in der Speisekammer");
    }
  }

  // ---------------------------------------------------------------- ScanBridge
  const resume = () => { if (st && st.from && $("scn") && hasApp()) NATIVE.scanFetch(); };
  function native(what, d) {
    if (what === "lookup") { const f = wait[d.id]; delete wait[d.id]; if (f) f(d); return; }
    if (!st || !$("scn")) return; if (d.code != null) { if (d.code) add(d.code, d.format); return; } const hand = st.ask; st.ask = false;
    if (d.err) return toast("ScanBridge antwortet nicht. Öffne den Scanner noch einmal und geh dann zurück.", 6000);
    let n = 0; (d.scans || []).forEach(s => { const k = s.id + "|" + s.time; if (s.time < st.from || st.got[k]) return; st.got[k] = 1; if (add(s.code, s.format)) n++; });
    if (n) toast(n === 1 ? "1 Scan übernommen" : n + " Scans übernommen"); else if (hand) toast("In der letzten Stunde wurde nichts Neues gescannt", 4000);
  }

  // ---------------------------------------------------------------- Kamera im Browser (iPhone) und Foto
  let lib = null;
  const load = () => lib = lib || new Promise((ok, no) => { const s = document.createElement("script"); s.src = "scan/zxing.js"; s.onload = () => { ZXingWASM.prepareZXingModule({ overrides: { locateFile: p => new URL("scan/" + p, location.href).href } }); ok(); }; s.onerror = () => { lib = null; s.remove(); no(new Error("Der Barcode-Leser konnte nicht geladen werden. Beim ersten Mal braucht er Internet.")); }; document.head.append(s); });
  const decode = (im, n) => ZXingWASM.readBarcodes(im, { formats: ["EAN13", "EAN8", "UPCA", "UPCE", "ISBN"], tryHarder: true, maxNumberOfSymbols: n }).then(r => r.filter(x => x.isValid !== false && x.text));
  function stop() { if (cam) { cam.stop = true; cam.s.getTracks().forEach(t => t.stop()); cam = null; } }
  async function camera() {
    if (cam) { stop(); $("cv").innerHTML = ""; $("sk").textContent = "Kamera starten"; return; }
    $("sk").disabled = true; const mine = st;
    try {
      await load(); const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (!live(mine)) { s.getTracks().forEach(t => t.stop()); return; }
      const me = cam = { s }; $("cv").innerHTML = '<div class="cam"><video playsinline muted autoplay></video><i></i></div>'; $("sk").textContent = "Kamera beenden"; $("sk").disabled = false;
      const v = $("cv").querySelector("video"), c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true }), last = {}; v.srcObject = s; v.play().catch(() => { });
      while (!me.stop) {
        if (!v.isConnected || document.visibilityState !== "visible") { stop(); if ($("sk") && live(mine)) { $("cv").innerHTML = ""; $("sk").textContent = "Kamera starten"; } break; }
        if (v.videoWidth) {
          const w = Math.min(960, v.videoWidth); c.width = w; c.height = Math.round(v.videoHeight * w / v.videoWidth); x.drawImage(v, 0, 0, c.width, c.height);
          const R = await decode(x.getImageData(0, 0, c.width, c.height), 1), now = Date.now(); if (me.stop || !live(mine)) continue;
          R.forEach(r => { const k = r.text, was = last[k]; last[k] = now; if (was && now - was < 2500) return; const p = PR.read(k, r.format); if (!p || p.bad) return; add(k, r.format); if (navigator.vibrate) navigator.vibrate(60); $("cv").firstChild.classList.add("ok"); setTimeout(() => { const b = $("cv") && $("cv").firstChild; if (b) b.classList.remove("ok"); }, 500); });
        }
        await new Promise(r => setTimeout(r, 120));
      }
    } catch (e) {
      stop(); if (!live(mine)) return; $("cv").innerHTML = ""; $("sk").disabled = false; $("sk").textContent = "Kamera starten";
      toast(e.name === "NotAllowedError" ? "Die Kamera ist nicht erlaubt. Erlaube sie in den Einstellungen oder mach ein Foto vom Barcode." : e.name === "NotFoundError" ? "Hier gibt es keine Kamera. Tippe die Nummer ein." : e.message || "Die Kamera ließ sich nicht starten.", 6000);
    }
  }
  async function photo(inp) {
    const f = inp.files[0], mine = st; if (!f) return; $("cv").innerHTML = '<p role="status">Das Foto wird gelesen …</p>';
    try {
      await load(); const b = await createImageBitmap(f), c = document.createElement("canvas"), x = c.getContext("2d", { willReadFrequently: true }); let R = [];
      for (const m of [1600, 900, 2600]) { const k = Math.min(1, m / Math.max(b.width, b.height)); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); x.drawImage(b, 0, 0, c.width, c.height); R = await decode(x.getImageData(0, 0, c.width, c.height), 10); if (R.length || k === 1) break; }
      if (!live(mine)) return; R.forEach(r => add(r.text, r.format)); $("cv").innerHTML = R.length ? "" : '<p class="late" role="status">Auf dem Foto war kein Barcode lesbar. Geh näher heran, achte auf Licht, oder tippe die Nummer ein.</p>';
    } catch (e) { if (live(mine)) $("cv").innerHTML = `<p class="late" role="status">${esc(e.message || "Das Foto ließ sich nicht lesen.")}</p>`; }
    inp.value = "";
  }
  return { open, resume, native };
})();

// ------------------------------------------------------------------ Inventar
PAGES.inventar = { t: "Inventar", s: () => { const n = all("inv").length; return n ? n + (n === 1 ? " Sache" : " Sachen") : "Bücher, Spiele, Werkzeug und mehr erfassen"; }, r: v => {
  const I = all("inv"), K = invKinds().filter(k => I.some(x => x.kind === k)), k = K.includes(V.ik) ? V.ik : "", X = I.filter(x => !k || x.kind === k), sum = X.reduce((a, x) => a + (x.c || 0) * (x.q || 1), 0);
  const li = x => `<li data-find="${esc(L.fold([x.n, x.by, x.place, x.note, x.code].filter(Boolean).join(" ")))}"><button class="body" data-in="${esc(x.id)}">${esc(x.n)}<small>${esc([x.by, x.place].filter(Boolean).join(" · "))}</small></button>${x.q !== 1 ? `<b class="amt">${nq(x.q)}</b>` : ""}</li>`;
  v.innerHTML = `<div class="row"><button class="btn main" id="ia">Scannen</button><button class="btn" id="ih">Von Hand</button></div>${S.conn && !knows("inv") ? '<p class="late">Das Inventar bleibt vorerst nur auf diesem Handy. Füge den neuen Google-Teil (Code.gs) ein, dann sehen es alle.</p>' : ""}
    ${I.length ? `<div class="two"><label class="f">Art<select id="if">${opts([["", "Alles"]].concat(K.map(x => [x, x + " (" + I.filter(y => y.kind === x).length + ")"])), k)}</select></label><label class="f">Suchen<input type="text" id="iq" autocomplete="off" placeholder="Name, Autor, Ort" value="${esc(V.iq)}"></label></div>` : '<p class="empty">Noch nichts erfasst. Wähle eine Art, zum Beispiel Bücher, und scanne die Barcodes nacheinander.</p>'}
    ${K.filter(x => !k || x === k).map(g => `<section class="plc"><h2>${esc(g)}</h2><ul class="list">${X.filter(x => x.kind === g).sort((a, b) => a.n.localeCompare(b.n, "de")).map(li).join("")}</ul></section>`).join("")}
    ${I.length ? `${sum ? `<p>Eingetragener Wert: <b>${L.euro(sum)}</b></p>` : ""}<div class="row"><button class="btn" id="ie">Als Tabelle speichern</button></div>` : ""}`;
  $("ia").onclick = () => SCAN.open("inv", k); $("ih").onclick = () => invSheet(null, k); v.querySelectorAll("[data-in]").forEach(b => { b.onclick = () => invSheet(get(b.dataset.in)); });
  if (!I.length) return; const find = () => { const q = L.fold($("iq").value); v.querySelectorAll("[data-find]").forEach(x => x.classList.toggle("hidden", !!q && !x.dataset.find.includes(q))); v.querySelectorAll(".plc").forEach(s => s.classList.toggle("hidden", !s.querySelector("li:not(.hidden)"))); };
  $("if").onchange = () => { V.ik = $("if").value; render(); }; $("iq").oninput = () => { V.iq = $("iq").value; find(); }; find();
  $("ie").onclick = () => saveFile("Inventar_" + today() + ".csv", L.csv([["Art", "Name", "Autor oder Marke", "Jahr", "Anzahl", "Ort", "Wert je Stück Euro", "Barcode", "Aufgenommen", "Notiz"]].concat(X.slice().sort((a, b) => a.kind.localeCompare(b.kind, "de") || a.n.localeCompare(b.n, "de")).map(x => [x.kind, x.n, x.by, x.year, x.q, x.place, x.c ? x.c / 100 : "", x.code, x.d ? x.d.split("-").reverse().join(".") : "", x.note]))));
} };
function invSheet(x0, kind) {
  const x = x0 || { n: "", q: 1, kind: kind || "Bücher" };
  form(x0 ? "Inventar ändern" : "Ins Inventar aufnehmen", `<label class="f">Was<input type="text" name="n" required maxlength="120" autocomplete="off" value="${esc(x.n)}"></label>${invKind("Art", x.kind)}<div class="two"><label class="f">Autor oder Marke<input type="text" name="by" maxlength="80" autocomplete="off" value="${esc(x.by)}"></label><label class="f">Anzahl<input type="text" inputmode="decimal" name="q" required value="${nq(x.q)}"></label></div>
    <div class="two"><label class="f">Wo<input type="text" name="place" list="ipl" maxlength="60" autocomplete="off" value="${esc(x.place)}"></label>${amountField("c", x.c, "Wert je Stück in Euro", true)}</div>${invPlaces()}<label class="f">Notiz<input type="text" name="note" maxlength="300" autocomplete="off" value="${esc(x.note)}" placeholder="z. B. verliehen an …"></label>${x.code ? `<p class="mute">Nummer ${esc(x.code)}</p>` : ""}`,
    d => { const q = L.num(d.q), k = invKindOf(), c = d.c.trim() ? readAmount(d.c, true) : 0; if (!(q > 0)) { toast("Bitte eine Anzahl eintragen"); return false; } if (!k) { toast("Wie heißt die neue Art?"); return false; } if (c == null) return false;
      put("inv", Object.assign({}, x, { n: d.n.trim(), by: d.by.trim(), kind: k, q: L.r2(q), place: d.place.trim(), c: c || null, note: d.note.trim(), d: x.d || today() }), x0 ? x0.id : uid()); }, x0 ? () => del(x0.id) : null);
  bindInvKind();
}
