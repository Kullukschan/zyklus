"use strict";
/* Digitale Kassenbons: viele auf einmal als PDF, Bild oder Text lesen, vorhandenen Ausgaben zuordnen und erst nach Bestätigung speichern.
   Alles läuft auf dem Gerät. Gespeichert werden nur Geschäft, Datum, Summe und Posten, nie die Datei selbst. */
const BONT = (() => {
  const B = typeof window === "undefined" ? require("./beleg.js") : window.BELEG;
  /** Textstücke einer PDF-Seite [{ s, x, y, w }] zu Zeilen; große Lücken trennen Spalten, damit Name und Preis nicht zusammenkleben */
  function lines(I) {
    const R = []; I.filter(i => i.s.trim()).forEach(i => { let r = R.find(z => Math.abs(z.y - i.y) < 3); if (!r) R.push(r = { y: i.y, a: [] }); r.a.push(i); });
    return R.sort((a, b) => b.y - a.y).map(r => { let t = "", e = null; r.a.sort((a, b) => a.x - b.x).forEach(i => { if (e != null) { const g = i.x - e; t += g > 12 ? "   " : g > .8 && !/\s$/.test(t) && !/^\s/.test(i.s) ? " " : ""; } t += i.s; e = i.x + i.w; }); return t.trim(); }).join("\n");
  }
  /** HTML einer Mail oder gespeicherten Seite als Zeilen, ohne sie anzuzeigen */
  const plain = h => String(h).replace(/<(script|style|head)\b[\s\S]*?<\/\1>/gi, "").replace(/<\/(td|th|span)>/gi, "  ").replace(/<(br|\/p|\/div|\/tr|\/li|\/h\d|\/pre)\b[^>]*>/gi, "\n").replace(/<[^>]*>/g, "").replace(/&nbsp;|&#160;/gi, " ").replace(/&euro;/gi, "€").replace(/&auml;/g, "ä").replace(/&ouml;/g, "ö").replace(/&uuml;/g, "ü").replace(/&Auml;/g, "Ä").replace(/&Ouml;/g, "Ö").replace(/&Uuml;/g, "Ü").replace(/&szlig;/g, "ß").replace(/&#(\d+);/g, (m, n) => +n < 65536 ? String.fromCharCode(+n) : " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  /** Seiten eines PDF → Bons. Hat mehr als eine Seite eine eigene Summe, ist jede Seite ein Bon. */
  function split(pages, today) { const P = pages.map(t => B.parse(t, today)), own = P.filter(r => r.total && r.date); return pages.length > 1 && own.length > 1 && own.length === P.filter(r => r.items.length || r.total).length ? own : [B.parse(pages.join("\n"), today)]; }
  // ---- Lange Bons aus mehreren Bildschirmfotos
  const F = s => String(s).toLowerCase().replace(/[^a-zäöüß0-9,]+/g, "");
  const same = (a, b) => { if (a === b) return true; const n = Math.max(a.length, b.length), max = Math.floor(n * .2); if (!max || Math.abs(a.length - b.length) > max) return false; let p = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = q; } return p[b.length] <= max; };
  /** Überlappt das Ende des oberen Bildes den Anfang des unteren, beide als ein Text, sonst null. Am Rand dürfen ein paar Zeilen der App-Leisten stehen, dazwischen einzelne verlesene. */
  function lap(a, b) {
    const Z = s => s.split("\n").filter(l => F(l).length > 2), A = Z(a), B2 = Z(b), X = A.map(F), Y = B2.map(F), eq = (i, j) => i < X.length && j < Y.length && same(X[i], Y[j]); let top = null;
    for (let i0 = 1; i0 < X.length; i0++) for (let j0 = 0; j0 < Math.min(7, Y.length, i0); j0++) {
      if (!eq(i0, j0)) continue; let i = i0, j = j0, n = 1, own = 0; const item = l => /\d[,.]\d\d/.test(l) && /[a-zäöü]{3}/i.test(l); if (item(A[i])) own++;
      for (;;) { const s = [[1, 1], [2, 2], [1, 2], [2, 1]].find(([p, q]) => eq(i + p, j + q)); if (!s) break; i += s[0]; j += s[1]; n++; if (item(A[i])) own++; }
      if (X.length - 1 - i > 5 || own < 1 || (n < 3 && own < 2)) continue; if (!top || n > top.n) top = { i, j, n };
    }
    return top && A.slice(0, top.i + 1).concat(B2.slice(top.j + 1)).join("\n");
  }
  const HEAD = /\b(lidl|rewe|edeka|aldi|penny|netto|kaufland|rossmann|dm|müller|filiale|markt)\b/i;
  /** Name oder Anschrift am Anfang: ein eigener Bon */
  const head = t => { const z = t.split("\n").filter(x => F(x).length > 2).slice(0, 12), e = z.findIndex(x => /summe|zahlen|total|mwst|brutto/i.test(x)), l = (e < 0 ? z : z.slice(0, e)).join("\n"); return HEAD.test(l) || /(?<!\d)\d{5}\s+[A-ZÄÖÜ][a-zäöü]|str(\.|a(ß|ss)e)|rechnung/i.test(l); };
  /** Bilder in ihrer Reihenfolge → [[Text, …], …], je Bon eine Gruppe. Zusammen gehört, was sich überlappt, oder ein Anfang ohne Summe und ein Ende ohne eigenen Kopf. */
  function group(texts, today) {
    const G = []; texts.forEach(t => { const g = G[G.length - 1]; if (g) { const all1 = whole(g); if (lap(all1, t)) { g.push(t); return; } const a = B.parse(all1, today), b = B.parse(t, today); if (a.items.length && b.total && (!a.total || a.total === b.total && !b.store && (!b.date || b.date === a.date)) && !head(t)) { g.push(t); return; } } G.push([t]); }); return G;
  }
  /** Teile eines Bons zu einem Text */
  const whole = g => g.reduce((a, t) => lap(a, t) || a + "\n" + t);
  /** Jedem Bon höchstens eine Ausgabe vorschlagen und keine zweimal. list: [{ total, date, store, items }] */
  function assign(list, money) {
    const used = new Set(); return list.map(r => { const M = r.total && r.date ? B.match(money, r.total, r.date, r.store) : [], hit = M.find(x => x.sure && !used.has(x.m.id)); if (hit) used.add(hit.m.id); const it = r.items.filter(x => x.n || x.c != null).map(x => ({ n: x.n || "ohne Namen", c: x.c == null ? null : x.c })), full = !!hit && it.length > 0 && B.join(hit.m.pos, it).length === (hit.m.pos || []).length; return { r, M, id: hit ? hit.m.id : "", full, items: it }; });
  }
  return { lines, plain, split, assign, lap, group, whole };
})();
if (typeof module === "object" && module.exports) module.exports = BONT;

if (typeof document !== "undefined") {
window.BONS = (() => {
  let lib = null, run = 0;
  async function open(file) {
    if (!lib) { try { lib = await import(new URL("pdf/pdf.min.js", document.baseURI).href); } catch (e) { throw new Error("Das Lesen von PDF-Dateien konnte nicht geladen werden. Beim ersten Mal braucht es Internet."); } lib.GlobalWorkerOptions.workerSrc = new URL("pdf/pdf.worker.min.js", document.baseURI).href; }
    const task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, enableXfa: false, verbosity: 0 }); let doc;
    try { doc = await task.promise; } catch (e) { throw new Error(e && e.name === "PasswordException" ? "Die PDF-Datei ist mit einem Kennwort geschützt." : "Diese PDF-Datei lässt sich nicht öffnen."); }
    return { task, doc };
  }
  /** Textstücke jeder Seite mit Ort und Schriftgröße, für Seiten mit mehreren Spalten */
  async function items(file) {
    const { task, doc } = await open(file); try { const out = []; for (let i = 1; i <= Math.min(doc.numPages, 60); i++) { const c = await (await doc.getPage(i)).getTextContent(); out.push(c.items.filter(x => x.str && x.str.trim()).map(x => ({ s: x.str, x: x.transform[4], y: x.transform[5], w: x.width, h: x.height, eol: x.hasEOL }))); } return out; } finally { task.destroy(); }
  }
  async function pdf(file, tick) {
    const { task, doc } = await open(file);
    try {
      const out = []; for (let i = 1; i <= Math.min(doc.numPages, 60); i++) {
        const p = await doc.getPage(i), c = await p.getTextContent(); let t = BONT.lines(c.items.filter(x => x.str != null).map(x => ({ s: x.str, x: x.transform[4], y: x.transform[5], w: x.width })));
        if ((t.match(/[a-z\d]/gi) || []).length < 25) { // eingescannt: Seite als Bild lesen
          const v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: Math.min(4, 1400 / v0.width, 5000 / v0.height) }), cv = document.createElement("canvas"); cv.width = Math.ceil(v.width); cv.height = Math.ceil(v.height); await p.render({ canvas: cv, canvasContext: cv.getContext("2d"), viewport: v }).promise; const bl = await new Promise(ok => cv.toBlob(ok, "image/png")); cv.width = 1; t = await OCR.read([bl], tick);
        }
        out.push(t);
      } return out;
    } finally { task.destroy(); }
  }
  const isPic = f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|gif|bmp)$/i.test(f.name || "");
  /** Bon aus einem oder mehreren Bildern */
  const fromParts = g => Object.assign(BELEG.parse(BONT.whole(g), today()), { parts: g });
  /** Eine Datei → Liste gelesener Bons, bei Bildern nur der Text */
  async function one(f, tick) {
    if (f.size > 3e7) throw new Error("Die Datei ist zu groß."); const h = new Uint8Array(await f.slice(0, 5).arrayBuffer()), n = f.name || "", t = today();
    if (String.fromCharCode(...h) === "%PDF-") return BONT.split(await pdf(f, tick), t);
    if (isPic(f)) return { text: await OCR.read([f], tick, { inv: true }) };
    if (/\.(txt|html?|eml|csv|md|json)$/i.test(n) || /^(text\/|message\/|application\/json)/.test(f.type)) {
      const buf = new Uint8Array(await f.arrayBuffer()); if (/\.eml$/i.test(n) || f.type === "message/rfc822") { const P = KIMP.mime(Array.from({ length: Math.ceil(buf.length / 8192) }, (_, i) => String.fromCharCode(...buf.subarray(i * 8192, i * 8192 + 8192))).join("").replace(/\r\n?/g, "\n")).parts, x = P.find(p => p.type === "text/plain" && p.text.trim()) || P.find(p => p.type === "text/html"); return [BELEG.parse(x ? x.type === "text/html" ? BONT.plain(x.text) : x.text : "", t)]; }
      let s; try { s = new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch (e) { s = new TextDecoder("windows-1252").decode(buf); } if (/"(laden|posten)"\s*:/.test(s)) return BELEG.answers(s, t); return [BELEG.parse(/<(html|body|div|table)\b/i.test(s) ? BONT.plain(s) : s, t)];
    } throw new Error("Dieses Format kann ich nicht lesen. Es gehen PDF, Bilder, Text und gespeicherte Mails.");
  }
  async function files(F) {
    F = [...F].slice(0, 100); if (!F.length) return; const me = ++run, R = [], bad = [], T = []; F = F.filter(f => !isPic(f)).concat(F.filter(isPic).sort((a, b) => String(a.name).localeCompare(String(b.name), "de", { numeric: true }))); // Bildschirmfotos tragen die Uhrzeit im Namen
    sheet(`<h2>Bons werden gelesen</h2><p id="bn1" role="status"></p><progress id="bn2" max="${F.length}" value="0"></progress><p class="mute">Bilder brauchen je nach Gerät einige Sekunden, PDF-Dateien gehen schneller. Alles bleibt auf diesem Gerät.</p><div class="row"><button class="btn" data-x>Abbrechen</button></div>`);
    const bar = $("bn2"), live = () => me === run && bar.isConnected;
    for (let i = 0; i < F.length; i++) {
      if (!live()) { if (me === run) OCR.stop(); return; } $("bn1").textContent = `${i + 1} von ${F.length}: ${F[i].name || "Bon"}`; bar.value = i;
      try { const L1 = await one(F[i], p => { if (live()) bar.value = i + p; }); if (L1.text != null) { if ((L1.text.match(/\d[,.]\s?\d\d/g) || []).length) T.push(L1.text); else bad.push([F[i].name, "Darin habe ich keine Beträge erkannt."]); continue; } const ok = L1.filter(r => r.total || r.items.length); if (ok.length) R.push(...ok.map(r => Object.assign(r, { file: F[i].name || "" }))); else bad.push([F[i].name, "Darin habe ich keine Beträge erkannt."]); } catch (e) { bad.push([F[i].name, e.message || "Das Lesen hat nicht geklappt."]); }
    }
    if (me === run) OCR.stop(); if (live()) review(R.concat(BONT.group(T, today()).map(fromParts)), bad);
  }
  /** Zuordnung prüfen */
  function review(R, bad) {
    R.forEach(r => { if (!r.total) { const s = r.items.reduce((a, x) => a + (x.c || 0), 0) - (r.rab || 0); if (s > 0) { r.total = s; r.guess = true; } } }); const A = BONT.assign(R, all("money")), seen = new Set();
    A.forEach(a => { const k = [a.r.store, a.r.date, a.r.total, a.items.length].join("|"); a.twice = seen.has(k); seen.add(k); a.v = a.full || a.twice ? "-" : a.id || "+"; });
    const gap = a => { const s = a.items.reduce((n, x) => n + (x.c || 0), 0); return a.items.length && a.r.total && s - (a.r.rab || 0) !== a.r.total ? s - (a.r.rab || 0) : 0; };
    const pick1 = a => opts([["+", "Neue Ausgabe eintragen"], ["-", "Nicht übernehmen"]].concat(a.M.map(x => [x.m.id, `Zu: ${x.m.t || x.m.cat}, ${L.dm(x.m.d)}${x.m.d.slice(0, 4)}, ${E(x.m.c)}`])), a.v);
    const why = a => a.full ? "Diese Posten stehen schon bei der passenden Ausgabe." : a.twice ? "Derselbe Bon ist hier schon einmal dabei." : a.id ? "Gleicher Betrag und passender Tag." : a.M.length ? "Es gibt ähnliche Ausgaben. Schau in die Auswahl, damit nichts doppelt zählt." : "";
    sheet(`<h2>${A.length === 1 ? "Ein Bon gelesen" : A.length + " Bons gelesen"}</h2>${A.length ? `<p class="mute">Prüf, wohin jeder Bon gehört. Bei einer vorhandenen Ausgabe kommen nur die Posten dazu, der Betrag zählt nicht doppelt.</p>` : ""}<form id="bnf">${A.filter(a => !a.r.store).length > 1 ? '<label class="f">Geschäft für alle, bei denen es fehlt<input type="text" id="bns" maxlength="40" autocomplete="off" placeholder="z. B. Lidl"></label>' : ""}${A.map((a, i) => `<section class="md bn" data-i="${i}"><h3>Bon ${i + 1}<small>${(a.r.parts || []).length > 1 ? "aus " + a.r.parts.length + " Bildern, " : ""}${a.items.length === 1 ? "ein Posten" : a.items.length + " Posten"}</small></h3><label class="f">Geschäft<input type="text" data-f="s" maxlength="40" autocomplete="off" value="${esc(a.r.store || "")}">${a.r.store ? "" : '<small class="late">Nicht erkannt</small>'}</label>${gap(a) ? `<p class="late">Die Posten ergeben ${E(gap(a))}, die Summe ist ${E(a.r.total)}. Vielleicht fehlt ein Bild oder ein Preis ist falsch gelesen.</p>` : ""}<div class="two"><label class="f">Datum<input type="date" data-f="d" max="${today()}" value="${esc(a.r.date || "")}">${a.r.date ? "" : '<small class="late">Nicht erkannt</small>'}</label><label class="f">Summe in Euro<input type="text" inputmode="decimal" data-f="c" value="${amount(a.r.total)}">${a.r.total && !a.r.guess ? "" : `<small class="late">${a.r.total ? "Aus den Posten gerechnet" : "Nicht erkannt"}</small>`}</label></div><label class="f">Wohin<select data-f="v">${pick1(a)}</select><small data-why>${why(a)}</small></label><label class="f${a.v === "+" ? "" : " hidden"}" data-kat>Kategorie<select data-f="k">${opts(catList(), a.cat || BELEG.what(a.items, a.r.store, all("money"), a.r.cat) || "Sonstiges")}</select></label>${a.items.length ? `<details><summary>Posten ansehen</summary><ul class="list">${a.items.map(x => `<li><span class="body">${esc(x.n)}</span><b class="amt">${x.c == null ? "" : E(x.c)}</b></li>`).join("")}${a.r.rab ? `<li><span class="body">Rabatte zusammen</span><b class="amt">${E(-a.r.rab)}</b></li>` : ""}</ul></details>` : '<p class="late">Einzelne Posten konnte ich nicht lesen.</p>'}<div class="row">${i && a.r.parts && A[i - 1].r.parts ? '<button type="button" class="btn small" data-mit>Gehört zum Bon darüber</button>' : ""}${(a.r.parts || []).length > 1 ? '<button type="button" class="btn small" data-ab>Bilder trennen</button>' : ""}</div></section>`).join("")}
      ${bad.length ? `<details open><summary class="late">Nicht gelesen (${bad.length})</summary><ul class="list">${bad.map(b => `<li><span class="body">${esc(b[0] || "Datei")}<small>${esc(b[1])}</small></span></li>`).join("")}</ul></details>` : ""}${A.length ? `<label class="f">Neue Ausgaben gehören<select name="who">${whoOpts(defWho())}</select></label>` : ""}<div class="row stick"><button type="button" class="btn" data-x>Verwerfen</button>${A.length ? '<button class="btn main" id="bng"></button>' : ""}</div></form>`, s => {
      if (!A.length) return; sheetGuard = true; const up = () => { const n = A.filter(a => a.v !== "-").length; $("bng").textContent = n === 1 ? "Einen übernehmen" : n + " übernehmen"; $("bng").disabled = !n; }; up();
      s.querySelectorAll("[data-mit]").forEach(b => { b.onclick = () => { const i = +b.closest("[data-i]").dataset.i, X = A.map(a => a.r); X.splice(i - 1, 2, fromParts(X[i - 1].parts.concat(X[i].parts))); review(X, bad); }; });
      s.querySelectorAll("[data-ab]").forEach(b => { b.onclick = () => { const i = +b.closest("[data-i]").dataset.i, X = A.map(a => a.r); X.splice(i, 1, ...X[i].parts.map(t => fromParts([t]))); review(X, bad); }; });
      $("bnf").onchange = e => { const b = e.target.closest("[data-i]"), a = b && A[b.dataset.i], k = e.target.dataset.f; if (e.target.id === "bns") { A.forEach((x, i) => { if (x.r.store && !x.bulk) return; x.bulk = true; x.r.store = e.target.value.trim(); s.querySelector(`[data-i="${i}"] [data-f=s]`).value = x.r.store; }); return; } if (!a) return; if (k === "k") { a.cat = e.target.value; return; } if (k === "s") { a.r.store = e.target.value.trim(); a.bulk = false; } if (k === "v") { a.v = e.target.value; b.querySelector("[data-why]").textContent = a.v !== "+" && a.v !== "-" && A.some(z => z !== a && z.v === a.v) ? "Diese Ausgabe hast du schon für einen anderen Bon gewählt." : ""; } else { if (k === "s") { /* nur der Name */ } else if (k === "d") a.r.date = e.target.value || null; else a.r.total = L.cents(e.target.value); a.M = a.r.total && a.r.date ? BELEG.match(all("money"), a.r.total, a.r.date, a.r.store) : []; if (a.v !== "+" && a.v !== "-" && !a.M.some(x => x.m.id === a.v)) a.v = "+"; const v = b.querySelector("[data-f=v]"); v.innerHTML = pick1(a); if (k === "s" && !a.cat) b.querySelector("[data-f=k]").value = BELEG.what(a.items, a.r.store, all("money"), a.r.cat) || "Sonstiges"; } b.querySelector("[data-kat]").classList.toggle("hidden", a.v !== "+"); up(); };
      $("bnf").onsubmit = e => {
        e.preventDefault(); const T = A.filter(a => a.v !== "-"), lack = T.find(a => a.v === "+" && (!a.r.total || !a.r.date)); if (lack) { s.querySelector(`[data-i="${A.indexOf(lack)}"]`).scrollIntoView({ block: "center" }); return toast("Hier fehlt noch das Datum oder die Summe", 4000); }
        const who = $("bnf").elements.who.value || null, back = [], N = {}, b = String(Date.now()), from = r => SRC(r.way || "datei", r.file); let nw = 0;
        T.forEach(a => { if (a.v === "+") { const id = uid(), st = a.r.store, t = st || "Kassenbon", tx = L.taxGuess(t, all("money")); nw++; N[id] = { type: "money", data: Object.assign({ d: a.r.date, c: a.r.total, t, cat: a.cat || BELEG.what(a.items, st, all("money"), a.r.cat) || "Sonstiges", in: false, who, pos: a.items, bl: "ja", bon: 1, imp: b }, a.cat ? { cs: 1 } : {}, a.r.rab ? { rab: a.r.rab } : {}, tx ? { tx, txp: 100, bl: "ja" } : {}, { src: from(a.r) }) }; back.push({ id, del: true }); }
          else { const o = N[a.v] ? N[a.v].data : get(a.v); if (!o) return; const d = Object.assign({}, o); delete d.id; if (!N[a.v]) back.push({ id: a.v, type: "money", data: Object.assign({}, d) }); N[a.v] = { type: "money", data: Object.assign(d, { rab: BELEG.moreRab(d, a.items, a.r.rab), pos: BELEG.join(d.pos, a.items), bl: "ja", sp: from(a.r) }) }; } });
        const list = Object.keys(N).map(id => Object.assign({ id }, N[id])); closeSheet(); putMany(list); const old = list.length - nw;
        sheet(`<h2>Übernommen</h2><p>${[old ? (old === 1 ? "Eine vorhandene Ausgabe hat" : old + " vorhandene Ausgaben haben") + " jetzt Posten" : "", nw ? (nw === 1 ? "eine neue Ausgabe ist" : nw + " neue Ausgaben sind") + " eingetragen" : ""].filter(Boolean).join(", ").replace(/^./, c => c.toUpperCase())}. Für die Steuer markierst du sie, indem du die Ausgabe antippst.</p><div class="row"><button class="btn" id="bnu">Rückgängig</button><button class="btn main" data-x>Fertig</button></div>`, () => { $("bnu").onclick = () => { closeSheet(); putMany(back.filter(x => x.del || S.items[x.id])); toast("Zurückgenommen"); }; });
      };
    });
  }
  /** Vom Handy geteilte Dateien abholen, etwa „Teilen“ aus einer anderen App */
  let taking = false; async function shared() {
    if (taking || !NATIVE || !NATIVE.sharedList) return; let l = []; try { l = JSON.parse(NATIVE.sharedList()); } catch (e) { return; } if (!l.length) return; taking = true;
    const F = []; for (const x of l) try { const r = await fetch("/native/shared/" + x.i); if (r.ok) F.push(new File([await r.blob()], x.n || "Bon", { type: x.t || "" })); } catch (e) { /* Datei fehlt */ } NATIVE.sharedClear(); taking = false; const T = F.filter(f => !/\.(?:pdf|jpe?g|png|webp|heic)$/i.test(f.name) && (/^(?:text\/|application\/(?:json|octet-stream))/.test(f.type) || /\.(?:json|txt)$/i.test(f.name))); if (T.length && T.length === F.length) return planFiles(T); if (F.length) files(F); else toast("Die geteilte Datei ließ sich nicht lesen", 4000);
  }
  PAGES.bons = { t: "Kassenbons", s: () => { const n = all("money").filter(m => (m.pos || []).length).length; return n ? "Bei " + (n === 1 ? "einer Ausgabe" : n + " Ausgaben") + " stehen Posten" : "Digital oder auf Papier, auch viele auf einmal"; }, r: v => {
    v.innerHTML = `<h2>Viele Bons auf einmal</h2><p>Wähle Fotos von Papierbons, Bildschirmfotos, PDF-Dateien, Text oder gespeicherte Mails. Bis zu 100 auf einmal. Die App sucht zu jedem Bon die passende Ausgabe.</p><div class="row"><label class="btn main">Dateien wählen<input type="file" id="bf1" multiple accept="application/pdf,image/*,text/plain,text/html,.pdf,.txt,.html,.htm,.eml,.md,.json"></label></div>
      ${NATIVE && NATIVE.sharedList ? "<p>Oder in der anderen App auf <b>Teilen</b> tippen und <b>Familie</b> wählen.</p>" : ""}<h2>Aus Lidl Plus</h2><p>Öffne in Lidl Plus den Kassenbon und mach ein Bildschirmfoto. Ist er länger als der Bildschirm, mach mehrere und lass jedes Mal zwei oder drei Zeilen vom vorigen stehen. Die App setzt sie zusammen. Kann dein Handy lange Bildschirmfotos, reicht eines. Danach wählst du alle Bilder zusammen aus.</p><details><summary>Text einfügen</summary><label class="f">Text vom Bon oder Antwort von Claude, auch mit mehreren Bons<textarea id="bf2" rows="6"></textarea></label><div class="row"><button class="btn" id="bf3">Lesen</button></div></details>
      <h2>Einen Papierbon aufnehmen</h2><div class="row"><button class="btn main" id="bf4">Filmen oder fotografieren</button><button class="btn" id="bf5">Aufgehobene Bons</button></div>
      <h2>Bei einer einzelnen Ausgabe</h2><p>Tippe unter <b>Geld und Budget</b> oder <b>Steuer</b> auf die Ausgabe und dann auf <b>Posten</b>. Dort trägst du Posten von Hand nach oder scannst den Bon dazu.</p><p class="mute">Gelesen wird auf diesem Gerät. Gespeichert werden Geschäft, Datum, Summe und Posten, nicht die Datei. Heb sie für das Finanzamt selbst auf.</p>`;
    $("bf1").onchange = e => { files(e.target.files); }; $("bf3").onclick = () => { const t = $("bf2").value; if (!t.trim()) return toast("Füge zuerst den Text ein"); let R; try { R = /"(laden|posten)"\s*:/.test(t) ? BELEG.answers(t, today()) : [BELEG.parse(t, today())]; } catch (e) { return toast(e.message, 5000); } review(R.filter(r => r.total || r.items.length).map(r => Object.assign(r, { way: "text" })), []); }; $("bf4").onclick = () => receiptScan(); $("bf5").onclick = () => go("mehr", "aufheben"); shared();
  } };
  return { files, review, shared, items, pdf };
})();
}
