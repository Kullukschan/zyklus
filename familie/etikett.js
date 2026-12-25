"use strict";
/* Etiketten mit QR-Code für Pflanzen und Inventar. Im Code steht nur eine kurze Kennung wie FAM-7K3PQ2, kein Name und keine Adresse; zuordnen kann sie nur diese App.
   Die Seite entsteht als PDF mit festen Maßen, damit ein Browser nichts verkleinert. */
const ET = (() => {
  const AB = "23456789ABCDEFGHJKMNPQRSTUVWXYZ", RE = /^FAM-([2-9A-HJKMNP-Z]{6})$/;
  /** Immer gleiche Kennung zu einem Eintrag, es muss also nichts gespeichert werden */
  const mix = h => { h = Math.imul(h ^ h >>> 16, 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); return (h ^ h >>> 16) >>> 0; };
  function tag(id) { let a = 0x811c9dc5, b = 0x9747b28c; for (const c of String(id)) { const n = c.charCodeAt(0); a = Math.imul(a ^ n, 16777619); b = Math.imul(b ^ n, 0x5bd1e995); b ^= b >>> 15; } let n = mix(a) * 1048576 + (mix(b) >>> 12), s = ""; for (let i = 0; i < 6; i++) { s += AB[n % 31]; n = Math.floor(n / 31); } return "FAM-" + s; }
  const read = t => { const m = RE.exec(String(t || "").trim().toUpperCase()); return m ? "FAM-" + m[1] : ""; };
  // Name | Breite | Höhe | Spalten | Zeilen | Abstand quer | Beispiel. Die Bögen sind auf A4 zentriert.
  const FORM = [["klein", "25,4 × 10 mm", 25.4, 10, 7, 27, 2.5, "L4731"], ["schmal", "35,6 × 16,9 mm", 35.6, 16.9, 5, 16, 2.5, "L4732"], ["mittel", "38,1 × 21,2 mm", 38.1, 21.2, 5, 13, 2.5, "L7651"], ["gross", "45,7 × 21,2 mm", 45.7, 21.2, 4, 12, 2.5, "L4736"], ["breit", "63,5 × 29,6 mm", 63.5, 29.6, 3, 9, 2.5, "L4737"], ["adresse", "63,5 × 38,1 mm", 63.5, 38.1, 3, 7, 2.5, "L7160"], ["ohne", "70 × 36 mm ohne Rand", 70, 36, 3, 8, 0, "3490"]].map(a => ({ k: a[0], n: a[1], w: a[2], h: a[3], nx: a[4], ny: a[5], gx: a[6], ex: a[7] }));
  const rnd = x => String(Math.round(x * 1000) / 1000);
  /** Kästchen des Codes; bei zehn Zeichen reicht die kleinste Größe (21 Kästchen) */
  function cells(text) { const make = typeof qrcode === "function" ? qrcode : require("../qrcode.js"), q = make(1, "Q"); q.addData(text, "Alphanumeric"); q.make(); const n = q.getModuleCount(), R = []; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) { const a = c; while (c + 1 < n && q.isDark(r, c + 1)) c++; R.push([a, r, c - a + 1]); } return { n, R }; }
  /** Text auf Zeilen verteilen; Zuviel wird mit … gekürzt. wide(text, größe, fett) liefert Millimeter */
  function wrap(t, w, size, max, bold, wide) {
    const W = t.trim().split(/\s+/), out = []; let l = ""; const cut = s => { if (wide(s, size, bold) <= w) return s; while (s && wide(s + "…", size, bold) > w) s = s.slice(0, -1); return s + "…"; };
    W.forEach(x => { const y = l ? l + " " + x : x; if (!l || wide(y, size, bold) <= w) l = y; else { out.push(l); l = x; } }); if (l) out.push(l); if (out.length > max) out.splice(max - 1, out.length, out.slice(max - 1).join(" ")); return out.map(cut);
  }
  /** Ein Etikett als Zeichenbefehle in mm: { q: [x, y, Seitenlänge], T: [{ x, y, s, b, t }] }, y zählt von oben */
  function layout(it, w, h, wide) {
    const tall = h > w * .8, m = Math.min(2, Math.max(.8, Math.min(w, h) * .08)), side = tall ? Math.min(w - 2 * m, h * .62) : Math.min(h - 2 * m, 24, w * .5), pt = .3528, T = []; const qx = tall ? (w - side) / 2 : m + side * .05, qy = tall ? m : (h - side) / 2;
    const x = tall ? m : qx + side + Math.max(1.2, side * .12), tw = (tall ? w - m : w - m * 1.2) - x, y0 = tall ? qy + side + 1 : m, th = h - m - y0, small = th < 11, s0 = small ? 6.5 : th < 18 ? 8 : th < 26 ? 9.5 : 11, long = Math.max(...it.n.trim().split(/\s+/).map(x => wide(x, s0, true))), s1 = Math.max(5, Math.min(s0, Math.floor(s0 * tw / long * 10) / 10)), s2 = small ? 5 : Math.max(6, s0 - 2.5);
    const L1 = wrap(it.n, tw, s1, small ? 2 : 3, true, wide), sub = small ? [] : (it.sub || []).filter(Boolean).map(t => wrap(t, tw, s2, 1, false, wide)[0]), lh1 = s1 * pt * 1.15, lh2 = s2 * pt * 1.25; let H = L1.length * lh1 + sub.length * lh2 + lh2; while (H > th && sub.length) { sub.pop(); H -= lh2; } while (H > th + .4 && L1.length > 1) { L1.pop(); H -= lh1; }
    let y = tall ? y0 : Math.max(m, (h - H) / 2); L1.forEach(t => { T.push({ x, y: y + s1 * pt * .85, s: s1, b: 1, t }); y += lh1; }); sub.forEach(t => { T.push({ x, y: y + s2 * pt * .95, s: s2, t }); y += lh2; }); T.push({ x, y: y + s2 * pt * .95, s: s2, t: it.tag }); return { q: [qx, qy, side], T };
  }
  const lat = s => String(s).replace(/…/g, "\x85").replace(/[„“”]/g, '"').replace(/[‚‘’]/g, "'").replace(/[–—]/g, "-").normalize("NFC").replace(/[^\x20-\x7e\x85\xa0-\xff]/g, c => { const d = c.normalize("NFD")[0]; return /[\x20-\x7e]/.test(d) ? d : "?"; });
  /** items: [{ n, sub: [], tag }], f: Bogen oder { w, h } für einzelne Etiketten; o: { start, dx, dy, frame } → PDF als Zeichenkette mit einem Byte je Zeichen */
  function pdf(items, f, o, wide) {
    const single = !f.nx, PW = single ? f.w : 210, PH = single ? f.h : 297, mm = v => rnd(v * 72 / 25.4), per = single ? 1 : f.nx * f.ny, x0 = single ? 0 : (210 - f.nx * f.w - (f.nx - 1) * f.gx) / 2, y0 = single ? 0 : (297 - f.ny * f.h) / 2, pages = [], esc1 = t => lat(t).replace(/[\\()]/g, "\\$&"); let at = single ? 0 : Math.max(0, Math.min(per - 1, (o.start || 1) - 1));
    items.forEach(it => {
      const pg = Math.floor(at / per), i = at % per, X = x0 + (single ? 0 : i % f.nx * (f.w + f.gx)) + (o.dx || 0), Y = y0 + (single ? 0 : Math.floor(i / f.nx) * f.h) + (o.dy || 0), l = layout(it, f.w, f.h, wide), c = cells(it.tag), s = l.q[2] / c.n; at++; let S = "";
      if (o.frame) S += "0.3 w 0.7 G " + [X, PH - Y - f.h, f.w, f.h].map(mm).join(" ") + " re S\n"; S += "0 g\n" + c.R.map(r => [X + l.q[0] + r[0] * s, PH - Y - l.q[1] - (r[1] + 1) * s, r[2] * s, s].map(mm).join(" ") + " re").join("\n") + " f\n";
      l.T.forEach(t => { S += `BT /F${t.b ? 2 : 1} ${t.s} Tf ${mm(X + t.x)} ${mm(PH - Y - t.y)} Td (${esc1(t.t)}) Tj ET\n`; }); pages[pg] = (pages[pg] || "") + S;
    });
    const obj = ["<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /PrintScaling /None >> >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"], kids = [];
    for (const p of pages) { obj.push(`<< /Length ${p.length} >>\nstream\n${p}endstream`); obj.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${mm(PW)} ${mm(PH)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${obj.length} 0 R >>`); kids.push(obj.length + " 0 R"); } obj[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`;
    let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n"; const pos = obj.map((b, i) => { const p = out.length; out += `${i + 1} 0 obj\n${b}\nendobj\n`; return p; }), xr = out.length; return out + `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${pos.map(p => String(p).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${obj.length + 1} /Root 1 0 R >>\nstartxref\n${xr}\n%%EOF\n`;
  }
  const api = { tag, read, FORM, cells, layout, pdf, lat }; if (typeof module === "object" && module.exports) module.exports = api; return api;
})();

if (typeof document !== "undefined") {
window.ETIKETT = (() => {
  const KEY = "familie-etikett", things = () => plants().map(p => ({ id: p.id, g: "pl", n: p.n, sub: [p.lat || (PF.spOf(p) || {}).lat, p.place] })).concat(all("inv").sort((a, b) => a.n.localeCompare(b.n, "de")).map(x => ({ id: x.id, g: x.kind || "Sonstiges", n: x.n, sub: [x.by, x.place] })));
  let cx = null; const wide = (t, s, b) => { cx = cx || document.createElement("canvas").getContext("2d"); cx.font = (b ? "bold " : "") + "100px Helvetica, Arimo, Arial, 'Liberation Sans', sans-serif"; return cx.measureText(t).width / 100 * s * .3528 * 1.05; };
  /** Gescanntes Etikett: genau diesen Eintrag öffnen */
  function open(text) { const t = ET.read(text); if (!t) return false; const x = things().find(z => ET.tag(z.id) === t); if (!x) { toast("Zu diesem Etikett gibt es hier keinen Eintrag. Vielleicht wurde er gelöscht oder noch nicht abgeglichen.", 6000); return true; } closeSheet(); if (x.g === "pl") { go("mehr", "pflanzen"); PFLANZEN.view(x.id); } else { go("mehr", "inventar"); invSheet(get(x.id)); } if (navigator.vibrate) navigator.vibrate(60); return true; }

  function print(ids, group) {
    const T = things(); if (!T.length) return toast("Leg zuerst eine Pflanze oder Sache an"); let set = {}; try { set = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* Vorgaben */ }
    const G = [...new Set(T.map(t => t.g))], name = g => g === "pl" ? "Pflanzen" : g, on = new Set(ids || []), F = [["", "Bogen A4"]]; let g0 = ids && ids.length ? (T.find(t => t.id === ids[0]) || {}).g : group && G.includes(group) ? group : G[0]; if (!ids) T.filter(t => t.g === g0).forEach(t => on.add(t.id));
    sheet(`<h2>Etiketten drucken</h2><label class="f">Größe<select id="e1">${ET.FORM.map(f => `<option value="${f.k}">Bogen A4: ${f.n}, ${f.nx * f.ny} Stück</option>`).join("")}<option value="einzel">Einzelne Etiketten, eigene Größe</option></select><small id="e2"></small></label><div class="two" id="e3"><label class="f">Breite in mm<input type="text" inputmode="decimal" id="e4" value="${esc(set.w || "40")}"></label><label class="f">Höhe in mm<input type="text" inputmode="decimal" id="e5" value="${esc(set.h || "20")}"></label></div>
      <div id="ev" aria-label="Vorschau"></div>
      <label class="f">Wofür?<select id="e6">${opts(G.map(g => [g, name(g) + " (" + T.filter(t => t.g === g).length + ")"]), g0)}</select></label><div class="row"><button class="btn small" id="e7">Alle</button><button class="btn small" id="e8">Keine</button></div><div id="e9" class="pick"></div>
      <div id="ea"><label class="f">Beim wievielten Etikett beginnen?<input type="number" inputmode="numeric" id="eb" min="1" value="1"><small>So kannst du einen angebrochenen Bogen weiter benutzen. Gezählt wird zeilenweise.</small></label></div>
      <details><summary>Feineinstellung</summary><p class="mute">Druckt dein Drucker versetzt, gleiche es hier aus.</p><div class="two"><label class="f">Nach rechts in mm<input type="text" inputmode="decimal" id="ec" value="${esc(set.dx || "0")}"></label><label class="f">Nach unten in mm<input type="text" inputmode="decimal" id="ed" value="${esc(set.dy || "0")}"></label></div><label class="c"><input type="checkbox" id="ee"> Rahmen mitdrucken, zum Ausprobieren auf normalem Papier</label></details>
      <p class="mute">Wähle beim Drucken „Tatsächliche Größe“ oder 100 %. In Nässe hält Laserdruck auf Folienetiketten am besten.</p><div class="row"><button class="btn" data-x>Abbrechen</button><button class="btn main" id="ef"></button></div>`, () => {
      const num = (i, d) => { const n = L.num($(i).value); return n == null || isNaN(n) ? d : n; }, signed = i => { const t = $(i).value.trim().replace("−", "-").replace(",", "."), n = Number(t || 0); return Number.isFinite(n) && Math.abs(n) <= 20 ? n : 0; }, form1 = () => $("e1").value === "einzel" ? { w: Math.max(10, Math.min(150, num("e4", 40))), h: Math.max(8, Math.min(150, num("e5", 20))) } : ET.FORM.find(f => f.k === $("e1").value);
      const list = () => T.filter(t => on.has(t.id)).map(t => ({ n: t.n, sub: t.sub, tag: ET.tag(t.id) })), svgOf = (it, f) => { const l = ET.layout(it, f.w, f.h, wide), c = ET.cells(it.tag), s = l.q[2] / c.n; return `<svg viewBox="0 0 ${f.w} ${f.h}" style="width:${Math.min(300, f.w * 5)}px" role="img" aria-label="Etikett ${esc(it.n)}"><rect width="${f.w}" height="${f.h}" fill="#fff"/><path shape-rendering="crispEdges" d="${c.R.map(r => `M${l.q[0] + r[0] * s} ${l.q[1] + r[1] * s}h${r[2] * s}v${s}h${-r[2] * s}z`).join("")}"/>${l.T.map(t => `<text x="${t.x}" y="${t.y}" font-size="${t.s * .3528}" font-weight="${t.b ? 700 : 400}" font-family="Helvetica, Arimo, Arial, sans-serif">${esc(t.t)}</text>`).join("")}</svg>`; };
      const up = () => { const f = form1(), X = list(), one = !f.nx, l = ET.layout(X[0] || { n: "Beispiel", sub: [], tag: "FAM-222222" }, f.w, f.h, wide), dot = l.q[2] / 21; $("e3").classList.toggle("hidden", !one); $("ea").classList.toggle("hidden", one); $("e2").textContent = one ? "Für Etikettendrucker. Jede Seite ist genau ein Etikett." : "Passt zum Beispiel zu Avery Zweckform " + f.ex + ". Vergleiche die Maße auf der Packung."; if (!one) $("eb").max = f.nx * f.ny;
        $("ev").innerHTML = svgOf(X[0] || { n: "Beispiel", sub: [], tag: "FAM-222222" }, f) + (dot < .33 ? '<p class="late">Der Code wird sehr klein und lässt sich vielleicht nicht scannen. Nimm ein höheres Etikett.</p>' : ""); $("ef").textContent = X.length === 1 ? "1 Etikett drucken" : X.length + " Etiketten drucken"; $("ef").disabled = !X.length; };
      const rows = () => { $("e9").innerHTML = T.filter(t => t.g === $("e6").value).map(t => `<label class="c"><input type="checkbox" data-t="${esc(t.id)}"${on.has(t.id) ? " checked" : ""}> <span>${esc(t.n)}<small>${esc(ET.tag(t.id))}</small></span></label>`).join(""); };
      $("e1").value = set.f && $("e1").querySelector(`[value="${set.f}"]`) ? set.f : "mittel"; ["e1", "e4", "e5"].forEach(i => { $(i).oninput = up; }); $("e6").onchange = rows; $("e9").onchange = e => { const i = e.target.dataset.t; if (e.target.checked) on.add(i); else on.delete(i); up(); };
      const each = v => { T.filter(t => t.g === $("e6").value).forEach(t => v ? on.add(t.id) : on.delete(t.id)); rows(); up(); }; $("e7").onclick = () => each(true); $("e8").onclick = () => each(false); rows(); up();
      $("ef").onclick = () => { const f = form1(), o = { start: Math.max(1, Math.round(num("eb", 1))), dx: signed("ec"), dy: signed("ed"), frame: $("ee").checked }; try { localStorage.setItem(KEY, JSON.stringify({ f: $("e1").value, w: $("e4").value, h: $("e5").value, dx: $("ec").value, dy: $("ed").value })); } catch (e) { /* Speicher voll */ } out(ET.pdf(list(), f, o, wide), f); };
    });
  }
  function out(p, f) {
    const name = "Etiketten_" + today(); if (NATIVE && NATIVE.print) return NATIVE.print(btoa(p), name, f.nx ? 210 : f.w, f.nx ? 297 : f.h); if (NATIVE && NATIVE.os !== "ios") return toast("Drucken geht erst mit der neuen Version der App", 5000);
    const b = new Blob([Uint8Array.from(p, c => c.charCodeAt(0))], { type: "application/pdf" }), file = new File([b], name + ".pdf", { type: "application/pdf" });
    if (matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file] }).catch(() => { }); const a = document.createElement("a"), u = URL.createObjectURL(b); a.href = u; a.download = name + ".pdf"; a.click(); setTimeout(() => URL.revokeObjectURL(u), 20000); toast("PDF gespeichert. Öffne es und drucke es in tatsächlicher Größe.", 6000);
  }
  return { print, open, things };
})();
}
