/* Barcode zu Produkt: Nummern prüfen, passende Suchadressen bilden und die Antworten lesen. Ohne Oberfläche, damit es sich testen lässt. */
(function (root) {
  "use strict";
  const L = root.FL || require("./logic.js");
  const T = (s, n) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, n || 80);
  const sumOk = s => { let a = 0; for (let i = s.length - 2, w = 3; i >= 0; i--, w = 4 - w) a += +s[i] * w; return (10 - a % 10) % 10 === +s[s.length - 1]; };
  const withSum = s => { for (let i = 0; i < 10; i++) if (sumOk(s + i)) return s + i; };
  /** UPC-E (8 Ziffern) in die lange Form bringen */
  function upcE(s) { const d = s.slice(1, 7), l = d[5], m = l < "3" ? d.slice(0, 2) + l + "0000" + d.slice(2, 5) : l === "3" ? d.slice(0, 3) + "00000" + d.slice(3, 5) : l === "4" ? d.slice(0, 4) + "00000" + d[4] : d.slice(0, 5) + "0000" + l; return "0" + s[0] + m + s[7]; }

  /** Gescannte oder getippte Nummer einordnen. kind: "buch", "ware", "laden" (nur im Laden gültig), "text", "code"; bad: Prüfziffer falsch */
  function read(raw, format) {
    const t = T(raw, 200), f = String(format || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); if (!t) return null;
    if (f === "TEXT") return { kind: "text", code: "", text: t };
    let s = t.replace(/[\s-]/g, "");
    if (/^\d{9}[\dXx]$/.test(s) && (!f || f.startsWith("ISBN"))) { // alte ISBN mit 10 Stellen
      const a = s.toUpperCase().split("").reduce((n, c, i) => n + (c === "X" ? 10 : +c) * (10 - i), 0); return a % 11 ? { kind: "buch", code: s.toUpperCase(), bad: true } : { kind: "buch", code: withSum("978" + s.slice(0, 9)) };
    }
    if (!f && /^\d{1,7}$/.test(s)) return { kind: "text", code: "", text: t }; // Buchtitel wie „1984“
    const known = !f || /^(EAN|UPC|ISBN|GTIN|ITF14)/.test(f);
    if (!known || !/^\d+$/.test(s)) return f || /^https?:/i.test(t) || /\d{4}/.test(s) ? { kind: "code", code: t } : { kind: "text", code: "", text: t };
    if (f === "UPCE" && s.length === 8) s = upcE(s);
    if (s.length === 14 && s[0] === "0") s = s.slice(1); if (s.length === 12) s = "0" + s;
    if (s.length !== 13 && s.length !== 8) return { kind: "ware", code: s, bad: true };
    if (!sumOk(s)) return { kind: "ware", code: s, bad: true };
    if (/^97[89]/.test(s) && s.length === 13 && !/^9790/.test(s)) return { kind: "buch", code: s };
    if (s.length === 13 && /^(2|02|04)/.test(s)) return { kind: "laden", code: s }; // Waage und Theke: Nummer enthält Preis oder Gewicht
    return { kind: "ware", code: s };
  }

  const OFF = ["product_name", "product_name_de", "generic_name_de", "brands", "quantity", "product_quantity", "product_quantity_unit", "nutriments", "packaging", "categories_tags", "product_type"].join(",");
  /** Adressen in der Reihenfolge, in der gesucht wird. Übertragen wird nur die Nummer. */
  function urls(c) {
    if (!c || c.bad) return [];
    if (c.kind === "buch") return [["dnb", "https://services.dnb.de/sru/dnb?version=1.1&operation=searchRetrieve&maximumRecords=1&recordSchema=oai_dc&query=isbn%3D" + c.code], ["ol", "https://openlibrary.org/api/books?format=json&jscmd=data&bibkeys=ISBN:" + c.code]];
    if (c.kind === "ware") return [["off", "https://world.openfoodfacts.org/api/v2/product/" + c.code + ".json?product_type=all&fields=" + OFF]];
    return [];
  }
  const SRC = { off: "Open Food Facts", dnb: "Deutsche Nationalbibliothek", ol: "Open Library" };

  /** "400 g", "4 x 125 g", "0,75 l" → Gramm oder ml */
  function size(s) {
    const m = String(s || "").toLowerCase().match(/(?:(\d+)\s*[x×*]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|g|gr|ml|cl|dl|l|liter|litre)\b/); if (!m) return null;
    const n = parseFloat(m[2].replace(",", ".")) * (m[1] ? +m[1] : 1) * ({ kg: 1000, cl: 10, dl: 100, l: 1000, liter: 1000, litre: 1000 }[m[3]] || 1); return n > 0 && n < 1e5 ? L.r2(n) : null;
  }
  function off(j) {
    const p = j && j.product; if (!p || j.status === 0) return null;
    const brand = T(String(p.brands || "").split(",")[0], 40), n = T(p.product_name_de || p.product_name || p.generic_name_de); if (!n && !brand) return null;
    const N = p.nutriments || {}, kj = +N["energy-kj_100g"], k0 = N["energy-kcal_100g"] != null && N["energy-kcal_100g"] !== "" ? +N["energy-kcal_100g"] : kj / 4.184, k = isFinite(k0) && k0 >= 0 && k0 <= 900 ? Math.round(k0) : null;
    const q = +p.product_quantity, g = q > 0 && q < 1e5 ? L.r2(q * (/^(kg|l)$/i.test(p.product_quantity_unit || "") ? 1000 : 1)) : size(p.quantity), pk = String(p.packaging || "").toLowerCase(), cat = (p.categories_tags || []).join(" ");
    const u = /dose|\bcan\b|\btin\b|conserve/.test(pk) || /canned/.test(cat) ? "Dose" : /flasche|bottle|bouteille/.test(pk) ? "Flasche" : /glas|\bjar\b|bocal/.test(pk) ? "Glas" : "Packung", food = !p.product_type || p.product_type === "food";
    const z = { n: n || brand, by: n && L.fold(n).includes(L.fold(brand)) ? "" : n ? brand : "", size: T(p.quantity, 30), g, k: food ? k : null, u, food };
    if (food) z.place = /frozen/.test(cat) ? "Gefrierfach" : u === "Dose" ? "Vorrat" : null;
    return z;
  }
  const unxml = s => s.replace(/<[^>]*>/g, "").replace(/&#(x?)([0-9a-f]+);/gi, (_, h, d) => { const c = parseInt(d, h ? 16 : 10); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ""; }).replace(/&(lt|gt|quot|apos);/g, (_, e) => ({ lt: "<", gt: ">", quot: '"', apos: "'" })[e]).replace(/&amp;/g, "&").replace(/[\u0080-\u009f]/g, "").normalize("NFC");
  function dnb(x) {
    x = String(x || ""); const f = k => [...x.matchAll(new RegExp("<dc:" + k + "\\b[^>]*>([\\s\\S]*?)</dc:" + k + ">", "g"))].map(m => T(unxml(m[1]), 300)); const t = f("title")[0]; if (!t) return null;
    const a = t.split(" / "), who = (f("creator")[0] || a[1] || "").split(" ; ")[0].replace(/\s*\[[^\]]*\]|\s*\((Verfasser|Autor)[^)]*\)/g, ""), nm = who.match(/^([^,]+), ([^,]+)$/);
    return { n: T(a[0].replace(/\s*\[[^\]]*\]/g, "").replace(/ : /g, ": ").replace(/[\s;:,]+$/, ""), 120), by: T(nm ? nm[2] + " " + nm[1] : who, 80), year: ((f("date")[0] || "").match(/\d{4}/) || [""])[0], book: true };
  }
  function ol(j) {
    const b = j && Object.values(j)[0]; if (!b || !b.title) return null;
    return { n: T(b.title + (b.subtitle ? ": " + b.subtitle : ""), 120), by: T((b.authors || []).map(a => a.name).join(", "), 80), year: (String(b.publish_date || "").match(/\d{4}/) || [""])[0], book: true };
  }
  function parse(src, body) { if (src === "dnb") return dnb(body); let j; try { j = JSON.parse(body); } catch (e) { return null; } return src === "ol" ? ol(j) : off(j); }

  /** Vorschlag für die Speisekammer; al: gemerkte Korrektur zu dieser Nummer */
  function stock(p, al) {
    const x = al || p || {}, it = L.stockItem({ n: x.n || "", q: 1, u: x.u || (x.g ? "Packung" : ""), g: x.g || null, k: x.k, place: x.place, d: x.d });
    if (!al && p && /^(Dose|Glas)$/.test(it.u) && !p.place) it.place = "Vorrat"; return it;
  }
  const KINDS = ["Bücher", "Filme und Musik", "Spiele", "Elektronik", "Werkzeug", "Küche", "Möbel", "Kleidung", "Sport", "Sonstiges"];
  const api = { read, urls, parse, size, stock, SRC, KINDS };
  if (typeof module === "object" && module.exports) module.exports = api; else root.PR = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
