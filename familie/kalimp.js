"use strict";
/* Termine aus einem früheren Kalender übernehmen: Kalenderdateien (.ics) und die täglichen Mails von Cozi (.eml).
   KIMP liest nur und kennt weder Seite noch Speicher. Ein Termin ist { t, d1, d2, t1, t2, loc, desc, names: [], rule, hint, open }, Zeiten in Ortszeit. */
const KIMP = (() => {
  const L = typeof require === "function" && typeof module === "object" ? require("./logic.js") : FL;
  const p2 = n => String(n).padStart(2, "0"), tidy = (s, n) => String(s || "").replace(/[\x00-\x08\x0b-\x1f]/g, "").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim().slice(0, n);
  const WDN = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"], HEAL = /(^|[^a-zäöüß])(zyklus|periode|menstruation|eisprung|ovulation|pms)([^a-zäöüß]|$)/i;
  /** Sieht nach einer Gesundheitsangabe aus, die nicht ungefragt in einen gemeinsamen Kalender gehört */
  const health = e => HEAL.test(e.names.join(" ")) || HEAL.test(e.t);
  const key = e => [e.d1, e.t1 || "", e.d2, e.t2 || "", L.fold(e.t).replace(/\s+/g, " ").trim()].join("|");
  const hash = s => { let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { a = Math.imul(a, 33) ^ s.charCodeAt(i); b = Math.imul(b, 31) + s.charCodeAt(i) | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

  // ---------------------------------------------------------------- Zeitzonen
  const fmts = {}, fmt = tz => { if (!(tz in fmts)) try { fmts[tz] = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }); } catch (e) { fmts[tz] = null; } return fmts[tz]; };
  const wall = (ms, tz) => { const p = {}; fmt(tz).formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; }); return { d: p.year + "-" + p.month + "-" + p.day, t: p.hour + ":" + p.minute }; };
  const utc = (d, t) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8), +t.slice(0, 2), +t.slice(3));
  /** Uhrzeit aus einer Zeitzone in eine andere. Unbekannte Zonen gelten als Ortszeit. */
  function shift(d, t, from, to) {
    if (!t || !from || from === to || !fmt(to) || from !== "UTC" && !fmt(from)) return { d, t }; let ms = utc(d, t);
    if (from !== "UTC") for (let i = 0; i < 2; i++) { const w = wall(ms, from); ms += utc(d, t) - utc(w.d, w.t); }
    return wall(ms, to);
  }

  // ---------------------------------------------------------------- Wiederholungen
  const dim = k => +L.addDays(L.addDays(k.slice(0, 8) + "01", 31).slice(0, 8) + "01", -1).slice(8), addM = (k, n) => { const m = +k.slice(0, 4) * 12 + +k.slice(5, 7) - 1 + n; return Math.floor(m / 12) + "-" + p2(m % 12 + 1) + "-01"; };
  /** Alle Tage einer Regel von start an, höchstens bis end. Gibt null zurück, wenn die Regel etwas enthält, das hier nicht vorkommt. */
  function days(R, start, end, max) {
    const step = Math.max(1, +R.INTERVAL || 1), out = [], by = (R.BYDAY || "").split(",").filter(Boolean).map(x => /^([+-]?\d+)?(MO|TU|WE|TH|FR|SA|SU)$/.exec(x)), md = (R.BYMONTHDAY || "").split(",").filter(Boolean).map(Number), mo = (R.BYMONTH || "").split(",").filter(Boolean).map(Number);
    if (by.some(x => !x) || R.BYSETPOS || R.BYWEEKNO || R.BYYEARDAY || R.BYHOUR || !["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(R.FREQ)) return null;
    const inMonth = first => { const n = dim(first), S = new Set(), y = first.slice(0, 8); if (by.length) by.forEach(x => { const w = WDN.indexOf(x[2]), H = []; for (let i = 1; i <= n; i++) if (L.wday(y + p2(i)) === w) H.push(i); if (!x[1]) H.forEach(i => S.add(i)); else { const i = +x[1] > 0 ? H[+x[1] - 1] : H[H.length + +x[1]]; if (i) S.add(i); } }); else (md.length ? md : [+start.slice(8)]).forEach(d => { const i = d < 0 ? n + 1 + d : d; if (i >= 1 && i <= n) S.add(i); }); return [...S].sort((a, b) => a - b).map(i => y + p2(i)); };
    const put = k => { if (k >= start && k <= end && out.length < max) out.push(k); };
    if (R.FREQ === "DAILY") for (let k = start; k <= end && out.length < max; k = L.addDays(k, step)) { if ((!mo.length || mo.includes(+k.slice(5, 7))) && (!by.length || by.some(x => x[2] === WDN[L.wday(k)]))) put(k); }
    if (R.FREQ === "WEEKLY") { const W = (by.length ? by.map(x => WDN.indexOf(x[2])) : [L.wday(start)]).sort((a, b) => a - b); for (let m = L.monday(start); m <= end && out.length < max; m = L.addDays(m, 7 * step)) W.forEach(w => put(L.addDays(m, w))); }
    if (R.FREQ === "MONTHLY") for (let m = start.slice(0, 8) + "01"; m <= end && out.length < max; m = addM(m, step)) if (!mo.length || mo.includes(+m.slice(5, 7))) inMonth(m).forEach(put);
    if (R.FREQ === "YEARLY") for (let m = start.slice(0, 5) + "01-01"; m <= end && out.length < max; m = addM(m, 12 * step)) (mo.length ? mo.slice().sort((a, b) => a - b) : [+start.slice(5, 7)]).forEach(i => inMonth(addM(m, i - 1)).forEach(put));
    return out;
  }
  /** Regel, wie sie der Google-Teil annimmt, oder "" */
  const native = R => { const n = +R.INTERVAL || 1; return n < 100 ? R.FREQ + (n > 1 ? ";INTERVAL=" + n : "") : ""; };

  // ---------------------------------------------------------------- .ics
  const unesc = s => s.replace(/\\([\\;,nN])/g, (_, c) => c === "n" || c === "N" ? "\n" : c);
  const line = l => { let q = false, i = 0; for (; i < l.length; i++) { if (l[i] === '"') q = !q; else if (l[i] === ":" && !q) break; } const H = l.slice(0, i).split(";"), P = {}; H.slice(1).forEach(x => { const j = x.indexOf("="); P[x.slice(0, j).toUpperCase()] = x.slice(j + 1).replace(/^"|"$/g, ""); }); return { k: H[0].toUpperCase(), P, v: l.slice(i + 1) }; };
  const stamp = (v, P, tz) => { const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)\d*(Z)?)?/.exec(v); if (!m) return null; const d = m[1] + "-" + m[2] + "-" + m[3]; if (!L.isDay(d)) return null; return m[4] ? { d, t: m[4] + ":" + m[5], z: m[6] ? "UTC" : (P || {}).TZID || "" } : { d, t: "", z: "" }; };
  const dur = s => { const m = /^\+?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/.exec(s || ""); return m ? ((+m[1] || 0) * 7 + (+m[2] || 0)) * 1440 + (+m[3] || 0) * 60 + (+m[4] || 0) : null; };
  const plus = (d, t, min) => { const x = new Date(utc(d, t || "00:00") + min * 6e4).toISOString(); return { d: x.slice(0, 10), t: x.slice(11, 16) }; };
  /** o: { tz: Zeitzone des Geräts, today, file } */
  function ics(src, o) {
    const T = src.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n"), out = [], bad = [], V = []; let e = null, deep = 0, cal = "", cozi = false;
    T.forEach(l => {
      if (/^BEGIN:VEVENT\s*$/i.test(l)) { e = { ex: [], rd: [] }; deep = 0; return; } if (/^END:VEVENT\s*$/i.test(l)) { if (e) V.push(e); e = null; return; }
      if (!e) { if (/^X-WR-CALNAME/i.test(l)) cal = tidy(unesc(line(l).v), 60); if (/^PRODID/i.test(l) && /cozi/i.test(l)) cozi = true; return; }
      if (/^BEGIN:/i.test(l)) { deep++; return; } if (/^END:/i.test(l)) { deep--; return; } if (deep || !l) return;
      const x = line(l); if (x.k === "EXDATE" || x.k === "RDATE") x.v.split(",").forEach(v => { const s = stamp(v, x.P); if (s) e[x.k === "EXDATE" ? "ex" : "rd"].push(s); }); else if (!e[x.k]) e[x.k] = x;
    });
    const moved = {}; V.forEach(v => { if (v["RECURRENCE-ID"] && v.UID) { const s = stamp(v["RECURRENCE-ID"].v, v["RECURRENCE-ID"].P); if (s) (moved[v.UID.v] = moved[v.UID.v] || []).push(s); } });
    V.forEach(v => {
      const s = v.DTSTART && stamp(v.DTSTART.v, v.DTSTART.P); let t = tidy(v.SUMMARY ? unesc(v.SUMMARY.v) : "", 300).replace(/\n/g, " "), names = [];
      if (v.STATUS && /CANCELLED/i.test(v.STATUS.v)) return; if (!s) return bad.push({ t: t || "(ohne Titel)", why: "Das Datum fehlt" });
      // Cozi stellt die Personen vor den Titel: „Kim/Robin: Zahnarzt“
      const m = cozi && /^([^:]{1,60}):\s+(\S.*)$/.exec(t); if (m) { names = m[1].split("/").map(x => x.trim()).filter(Boolean); t = m[2]; } if (!names.length) names = [cal || o.file || "Kalenderdatei"];
      let len; const e0 = v.DTEND && stamp(v.DTEND.v, v.DTEND.P); if (e0) { const z = s.t && e0.z !== s.z ? shift(e0.d, e0.t, e0.z || o.tz, s.z || o.tz) : e0; len = Math.round((utc(z.d, z.t || "00:00") - utc(s.d, s.t || "00:00")) / 6e4); } else len = v.DURATION ? dur(v.DURATION.v) : null;
      let hint = ""; if (len == null || len < 0) { len = s.t ? 60 : 1440; if (s.t) hint = "Ende fehlte, eine Stunde angenommen"; } if (!s.t) len = Math.max(1440, len);
      const base = { t: t || "(ohne Titel)", loc: tidy(v.LOCATION ? unesc(v.LOCATION.v) : "", 300).replace(/\n/g, ", "), desc: tidy(v.DESCRIPTION ? unesc(v.DESCRIPTION.v) : "", 3500), names };
      const make = (d, more) => { let a = { d, t: s.t }, b = plus(d, s.t, len); if (s.t) { b = shift(b.d, b.t, s.z, o.tz); a = shift(d, s.t, s.z, o.tz); } else b.d = L.addDays(b.d, -1); out.push(Object.assign({}, base, { names: names.slice(), hint, d1: a.d, t1: a.t || "", d2: b.d, t2: s.t ? b.t : "" }, more)); };
      if (!v.RRULE) { make(s.d); v.rd.forEach(r => make(r.d)); return; }
      const R = {}; v.RRULE.v.toUpperCase().split(";").forEach(x => { const [a, b] = x.split("="); R[a] = b; });
      // Widerspricht der genannte Wochentag dem ersten Termin, gilt der erste Termin
      if (R.FREQ === "WEEKLY" && /^(MO|TU|WE|TH|FR|SA|SU)$/.test(R.BYDAY || "") && R.BYDAY !== WDN[L.wday(s.d)]) { hint = "In der Datei steht als Regel " + L.WDL[WDN.indexOf(R.BYDAY)] + ", der erste Termin ist aber am " + L.WDL[L.wday(s.d)] + ". Übernommen wird " + L.WDL[L.wday(s.d)] + "."; R.BYDAY = WDN[L.wday(s.d)]; }
      const u = R.UNTIL && stamp(R.UNTIL), ul = u && (u.t && s.t ? shift(u.d, u.t, u.z || s.z, s.z || o.tz).d : u.d), count = +R.COUNT || 0, far = L.addDays(o.today, 366), skip = new Set(v.ex.concat(moved[(v.UID || {}).v] || []).map(x => x.t && s.t ? shift(x.d, x.t, x.z || o.tz, s.z || o.tz).d : x.d));
      const all = days(R, s.d, ul || (count ? "2200-01-01" : far > s.d ? far : L.addDays(s.d, 366)), count || 3000); if (!all) { make(s.d, { hint: "Diese Wiederholung kenne ich nicht, nur der erste Termin wird übernommen" }); return; }
      const lastEx = [...skip].sort().pop() || "";
      if (!ul && !count && (native(R) && (R.FREQ === "WEEKLY" || !R.BYDAY && !/,|-/.test(R.BYMONTHDAY || "") && !/,/.test(R.BYMONTH || "")) && !(R.FREQ === "DAILY" && R.BYMONTH))) {
        // Ohne Ende: bis zur letzten Ausnahme einzeln, danach als echte Serie, bei mehreren Wochentagen eine je Tag
        const K = lastEx ? days(R, s.d, L.addDays(lastEx, 800 * (+R.INTERVAL || 1)), 5000) : all, rest = K.filter(k => k > lastEx), done = new Set(); K.filter(k => k <= lastEx && !skip.has(k)).forEach(k => make(k));
        rest.some(k => { const w = R.FREQ === "WEEKLY" ? L.wday(k) : 0; if (done.has(w)) return R.FREQ !== "WEEKLY" || done.size >= (R.BYDAY || "x").split(",").length; done.add(w); make(k, { rule: native(R) }); return false; }); return;
      }
      if (!ul && !count) hint = (hint ? hint + " " : "") + "Die Wiederholung hat kein Ende, übernommen wird bis " + L.dm(far) + far.slice(0, 4); all.filter(k => !skip.has(k)).forEach(k => make(k));
    });
    return { ev: out, bad };
  }

  // ---------------------------------------------------------------- .eml
  const bytes = s => Uint8Array.from(s, c => c.charCodeAt(0) & 255), dec = (b, cs) => { try { return new TextDecoder(cs || "utf-8").decode(b); } catch (e) { return new TextDecoder("utf-8").decode(b); } };
  const qp = s => s.replace(/[ \t]+$/gm, "").replace(/=\n/g, "").replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  const word = s => s.replace(/(=\?[^?]+\?[bq]\?[^?]*\?=)\s+(?==\?)/gi, "$1").replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (_, cs, k, v) => { try { return dec(bytes(k.toLowerCase() === "b" ? atob(v) : qp(v.replace(/_/g, " "))), cs); } catch (e) { return v; } });
  /** Nachricht zerlegen. s: Bytes als Zeichen → { head, parts: [{ type, name, text }] } */
  function mime(s, depth) {
    s = s.replace(/\r\n?/g, "\n"); const i = s.search(/\n\n/), H = {}, B = i < 0 ? "" : s.slice(i + 2); (i < 0 ? s : s.slice(0, i)).replace(/\n[ \t]+/g, " ").split("\n").forEach(l => { const j = l.indexOf(":"); if (j > 0 && !H[l.slice(0, j).toLowerCase()]) H[l.slice(0, j).toLowerCase()] = l.slice(j + 1).trim(); });
    const ct = H["content-type"] || "text/plain", par = k => (new RegExp(k + '\\*?=\\s*(?:"([^"]*)"|([^;\\s]+))', "i").exec(ct) || []).slice(1).find(Boolean), type = ct.split(";")[0].trim().toLowerCase(), b = par("boundary"), parts = [];
    if (/^multipart\//.test(type) && b && (depth || 0) < 6) { ("\n" + B).split("\n--" + b).slice(1).forEach(x => { if (!x.startsWith("--")) parts.push(...mime(x.replace(/^[ \t]*\n/, ""), (depth || 0) + 1).parts); }); return { head: H, parts }; }
    if (type === "message/rfc822" && (depth || 0) < 6) return { head: H, parts: mime(B, (depth || 0) + 1).parts, inner: mime(B, (depth || 0) + 1).head };
    const enc = (H["content-transfer-encoding"] || "").toLowerCase(); let raw = B; if (enc === "quoted-printable") raw = qp(B); else if (enc === "base64") try { raw = atob(B.replace(/[^A-Za-z0-9+/=]/g, "")); } catch (e) { raw = ""; }
    return { head: H, parts: [{ type, name: word(par("name") || ""), text: /^text\/|calendar/.test(type) ? dec(bytes(raw), par("charset")).replace(/\r\n?/g, "\n") : "" }] };
  }
  const EN = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"], clock = s => { const m = /^(\d{1,2})(?::(\d\d))?\s*([ap])\.?m\.?$/i.exec(s.replace(/[\u00a0\u202f]/g, " ").trim()); return m ? p2(+m[1] % 12 + (/p/i.test(m[3]) ? 12 : 0)) + ":" + (m[2] || "00") : /^\d\d?:\d\d$/.test(s.trim()) ? s.trim().padStart(5, "0") : ""; };
  const ent = s => s.replace(/<[^>]*>/g, "").replace(/&(#x?[0-9a-f]+|\w+);/gi, (a, x) => x[0] === "#" ? String.fromCodePoint(/^#x/i.test(x) ? parseInt(x.slice(2), 16) : +x.slice(1)) : { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", apos: "'" }[x.toLowerCase()] || a).replace(/\s+/g, " ").trim();
  /** Die tägliche Übersicht von Cozi. Im Text steht je Termin Zeit und Titel, dann der Ort, in der letzten Zeile die Personen. */
  function agenda(M, o) {
    const sub = word(M.head.subject || ""), at = Date.parse(M.head.date || ""), w = EN.findIndex(x => new RegExp("\\b" + x + "\\b", "i").test(sub)); if (isNaN(at) || w < 0) return null;
    let day = shift(new Date(at).toISOString().slice(0, 10), new Date(at).toISOString().slice(11, 16), "UTC", o.tz).d; const near = [0, 1, -1, 2, -2, 3, -3].find(i => L.wday(L.addDays(day, i)) === w); day = L.addDays(day, near);
    const txt = (M.parts.find(p => p.type === "text/plain") || {}).text, html = (M.parts.find(p => p.type === "text/html") || {}).text || ""; if (!txt) return null;
    // Namen mit Leerzeichen lassen sich nur in der HTML-Fassung unterscheiden
    const known = new Set([...html.matchAll(/<span[^>]*class="[^"]*appointment_attendee[^"]*"[^>]*>([\s\S]*?)<\/span>/g)].map(x => ent(x[1])).filter(Boolean)), split = l => { const out = []; let r = l.trim(); while (r) { const k = [...known].filter(n => r === n || r.startsWith(n + " ")).sort((a, b) => b.length - a.length)[0] || (known.size ? "" : r.split(" ")[0]); if (!k) return null; out.push(k); r = r.slice(k.length).trim(); } return out; };
    const ev = []; txt.split(/^-{10,}\s*$/m).forEach(b => {
      const l = b.split("\n").map(x => x.replace(/\s+$/, "")).filter(x => x.trim()); if (!l.length) return; const m = /^\s*(all day|[^:]*?(?:\d{1,2}(?::\d\d)?\s*[ap]m)?\s*[–-]\s*(?:\d{1,2}(?::\d\d)?\s*[ap]m)?|\d{1,2}(?::\d\d)?\s*[ap]m)\s+:\s+(.+)$/i.exec(l[0]); if (!m) return;
      const z = m[1].split(/[–-]/), ad = /^all day$/i.test(m[1].trim()), a = ad ? "" : clock(z[0]), e = ad ? "" : clock(z[1] || ""); if (!ad && !a && !e) return;
      const who = l.length > 1 ? split(l[l.length - 1]) : [], x = { t: tidy(m[2], 300), loc: tidy(l.slice(1, who && l.length > 1 ? -1 : undefined).map(s => s.trim()).join(", "), 300), desc: "", names: who && who.length ? who : ["Ohne Namen"], hint: "", d1: day, d2: day, t1: a || e, t2: e || a };
      if (!ad && !a) x.open = "a"; else if (!ad && !e) x.open = "b"; else if (e && e < a) x.d2 = L.addDays(day, 1); ev.push(x);
    }); return ev.length ? { ev, bad: [] } : null;
  }

  // ---------------------------------------------------------------- Zusammenführen
  /** Mehrere Dateien: Doppelte zählen einmal, mehrtägige Termine aus den Tagesmails werden verbunden. */
  function join(R) {
    let ev = R.flatMap(r => r.ev); const st = x => L.fold(x.t) + "|" + L.fold(x.loc);
    ev.filter(x => x.open === "b").forEach(a => { const z = ev.filter(b => b.open === "a" && st(b) === st(a) && b.d1 > a.d1 && L.diff(a.d1, b.d1) <= 60).sort((p, q) => p.d1 < q.d1 ? -1 : 1)[0]; if (!z) return; const mid = ev.filter(b => !b.t1 && !b.open && st(b) === st(a) && b.d1 > a.d1 && b.d1 < z.d1); ev = ev.filter(b => b !== z && !mid.includes(b)); a.d2 = z.d1; a.t2 = z.t2; delete a.open; });
    // Nur ein Ende, aber in einer anderen Datei steht derselbe Termin vollständig
    ev = ev.filter(x => !x.open || !ev.some(b => !b.open && L.fold(b.t) === L.fold(x.t) && b.d1 <= x.d1 && b.d2 >= x.d1 && b.t1));
    const by = {}; ev.forEach(x => { const k = key(x) + (x.open || "") , y = by[k]; if (!y) { by[k] = x; return; } if (!(y.names.length && y.names[0] !== "Ohne Namen")) y.names = x.names; else x.names.forEach(n => { if (n !== "Ohne Namen" && !y.names.includes(n)) y.names.push(n); }); y.loc = y.loc || x.loc; y.desc = y.desc || x.desc; y.rule = y.rule || x.rule; });
    return { ev: Object.values(by).sort((a, b) => a.d1 + (a.t1 || "") < b.d1 + (b.t1 || "") ? -1 : 1), bad: R.flatMap(r => r.bad) };
  }
  /** buf: Inhalt der Datei. Wirft einen verständlichen Fehler, wenn nichts zu erkennen ist. */
  function read(buf, o) {
    const B = new Uint8Array(buf), start = dec(B.slice(0, 400)); if (/BEGIN:VCALENDAR/i.test(start)) return ics(dec(B), o);
    let s = ""; for (let i = 0; i < B.length; i += 8192) s += String.fromCharCode.apply(null, B.subarray(i, i + 8192)); const M = mime(s), c = M.parts.filter(p => /calendar/.test(p.type) || /\.ics$/i.test(p.name)).map(p => p.text).find(t => /BEGIN:VCALENDAR/i.test(t));
    if (c) return ics(c, o); const r = agenda(M.inner && !/agenda/i.test(M.head.subject || "") ? { head: M.inner, parts: M.parts } : M, o); if (r) return r;
    throw new Error("Darin finde ich keine Termine. Es gehen Kalenderdateien (.ics) und die Tagesübersichten von Cozi (.eml).");
  }
  const api = { read, ics, mime, agenda, join, key, hash, days, health, shift }; if (typeof module === "object" && module.exports) module.exports = api; return api;
})();

/* Oberfläche: Dateien lesen, Namen zuordnen, Vorschau, eintragen, rückgängig machen. Jeder Import steht als „cfg“ mit ki:1 in der Liste, damit beide Handys Doppeltes erkennen und ihn zurücknehmen können. */
if (typeof window !== "undefined") window.KAL = (() => {
  const NKEY = "familie-kalnamen", start = e => [e.d1, e.t1 || "", L.fold(e.t).replace(/\s+/g, " ").trim()].join("|"), runs = () => { const by = {}; all("cfg").filter(x => x.ki).forEach(x => { const o = by[x.b] = by[x.b] || { b: x.b, at: x.at, n: 0, ids: [], ev: [] }; o.n += x.ev.length; o.ids.push(x.id); x.ev.forEach(e => o.ev.push({ id: e[0], cal: x.cals[e[1]], h: e[2] })); }); return Object.values(by).sort((a, b) => b.at - a.at); };
  const names0 = () => { try { return JSON.parse(localStorage.getItem(NKEY)) || {}; } catch (e) { return {}; } }, tzone = () => Intl.DateTimeFormat().resolvedOptions().timeZone, full = d => L.dm(d) + d.slice(0, 4), is = f => /\.(ics|eml|ical|ifb)$/i.test(f.name) || /calendar|rfc822/.test(f.type);
  /** Dateien lesen und zur Vorschau gehen */
  async function files(F, err) {
    const R = [], bad = []; for (const f of F) { if (f.size > 3e7) { bad.push({ t: f.name, why: "Die Datei ist zu groß" }); continue; } try { R.push(KIMP.read(await f.arrayBuffer(), { tz: tzone(), today: today(), file: f.name.replace(/\.\w+$/, "") })); } catch (e) { bad.push({ t: f.name, why: e.message || "Die Datei ließ sich nicht lesen" }); } }
    const J = KIMP.join(R); J.bad.push(...bad); if (!J.ev.length) return err(bad.length ? bad[0].why : "In der Datei stehen keine Termine.");
    if (!DEMO && !S.cals.some(c => c.rw)) return err("Verbinde die App zuerst unter „Mehr“, „Google und zweites Handy“ mit eurem Kalender. Dann lassen sich die Termine eintragen.");
    err("Vorhandene Termine werden verglichen …"); let live = S.events, miss = false; const a = J.ev[0].d1, z = J.ev.reduce((m, e) => e.d2 > m ? e.d2 : m, a), lo = L.addDays(today(), -3650), hi = L.addDays(today(), 750), from = a < lo ? lo : a > hi ? hi : a, to = z < today() ? today() : z > hi ? hi : z;
    if (S.conn && !DEMO) try { live = (await call({ a: "sync", since: S.rev, tz: tzone(), ops: [], cal: { from, to, cals: S.cals.filter(c => c.rw || calIds().includes(c.id)).map(c => c.id).slice(0, 25) } })).events || (miss = true, live); } catch (e) { miss = true; }
    if (!$("i1")) return; show(J, live.concat(S.events), { miss, from, to });
  }
  function show(J, live, inf) {
    const have = new Set(live.map(e => start({ t: e.t, d1: L.evFrom(e), t1: e.ad ? "" : time(e.s) }))), old = new Set(runs().flatMap(r => r.ev.map(e => e.h))), E = J.ev, t = today(), rule = r => Object.fromEntries(("FREQ=" + r).split(";").map(x => x.split("=")));
    E.forEach((e, i) => { e.i = i; e.heal = KIMP.health(e); const R1 = e.rule ? KIMP.days(rule(e.rule), e.d1, inf.to, 3000) : [e.d1]; e.dup = old.has(KIMP.hash(KIMP.key(e))) || R1.some(d => have.has(start(Object.assign({}, e, { d1: d })))); e.on = !e.dup && !e.heal && !e.open; });
    const cnt = {}; E.forEach(e => e.names.forEach(n => { cnt[n] = (cnt[n] || 0) + 1; })); const N = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]), mem = names0(), P = persons(), rw = DEMO ? S.cals : S.cals.filter(c => c.rw), HE = n => KIMP.health({ names: [n], t: "" });
    const guess = n => { if (HE(n)) return "-"; if (mem[n] != null && (/^[-+]?$/.test(mem[n]) || person(mem[n]))) return mem[n]; if (/^(all|alle|everyone|family|familie|gemeinsam)$/i.test(n)) return ""; const p = P.find(p => L.fold(p.name) === L.fold(n)); return p ? p.id : "?"; }, map = Object.fromEntries(N.map(n => [n, guess(n)])), calOf = {};
    const calFor = w => { const on = calIds(), c = rw.filter(c => on.includes(c.id)); return ((c.find(x => calWho(x.id) === w) || c.find(x => x.primary) || c[0] || rw.find(x => x.primary) || rw[0]) || {}).id; };
    const whoOf = e => { const W = [...new Set(e.names.map(n => map[n]).filter(w => w !== "+"))]; if (W.includes("-") && W.every(w => w === "-")) return "-"; const X = W.filter(w => w !== "-"); return !X.length ? "" : X.length === 1 ? X[0] : X.includes("?") ? "?" : ""; };
    const when = e => (e.t1 ? e.open ? "bis " + e.t2 : e.t1 + (e.t2 !== e.t1 ? " bis " + (e.d2 !== e.d1 ? full(e.d2) + " " : "") + e.t2 : "") : e.d2 !== e.d1 ? "ganztägig bis " + full(e.d2) : "ganztägig"), RT = r => ({ DAILY: "täglich", WEEKLY: "wöchentlich", MONTHLY: "monatlich", YEARLY: "jährlich" })[r.split(";")[0]] + (/INTERVAL=(\d+)/.test(r) ? ", jedes " + /INTERVAL=(\d+)/.exec(r)[1] + ". Mal" : "") + ", ohne Ende";
    const row = e => `<li data-e="${e.i}"><label class="c"><input type="checkbox" data-i="${e.i}"${e.on ? " checked" : ""}${e.open ? " disabled" : ""}> <span>${esc(L.wdm(e.d1))}, ${esc(e.t)}<small>${esc([when(e), e.rule ? RT(e.rule) : "", e.loc, e.names.join(", ")].filter(Boolean).join(" · "))}</small>${e.dup ? "<small><b>Schon vorhanden</b></small>" : ""}${e.heal ? '<small class="late">Gesundheitsangabe, nicht ausgewählt</small>' : ""}${e.hint ? `<small class="late">${esc(e.hint)}</small>` : ""}</span></label>${e.open ? `<p class="mute">Die Mail nennt nur das ${e.open === "a" ? "Ende" : "den Beginn"}. ${e.open === "a" ? "Wann beginnt der Termin?" : "Wann endet er?"}</p><input type="datetime-local" data-o="${e.i}" aria-label="${e.open === "a" ? "Beginn" : "Ende"}">` : ""}</li>`;
    const M = [...new Set(E.map(e => e.d1.slice(0, 7)))], list = m => E.filter(e => e.d1.slice(0, 7) === m);
    sheet(`<h2>${E.length === 1 ? "Ein Termin" : E.length + " Termine"} gefunden</h2><p>Vom ${full(E[0].d1)} bis ${full(E[E.length - 1].d1)}. Eingetragen wird erst, wenn du unten bestätigst.</p>${inf.miss ? '<p class="late">Der Kalender ließ sich gerade nicht vollständig vergleichen. Doppelte Termine erkenne ich nur in den nächsten Monaten.</p>' : ""}
      <h3>Wer ist wer?</h3><p class="mute">So heißen die Personen und Stichwörter in der Datei. Stehen bei einem Termin mehrere Personen, gilt er als gemeinsam.</p>${N.map((n, i) => `<label class="mapc"><span>${esc(n)}<small>${cnt[n]}-mal${HE(n) ? ", Gesundheit" : ""}</small></span><select data-n="${i}">${opts((map[n] === "?" ? [["?", "wählen"]] : []).concat(P.map(p => [p.id, p.name]), [["", "Gemeinsam"], ["+", "Nur ein Stichwort"], ["-", "Weglassen"]]), map[n])}</select></label>`).join("")}
      <h3>In welchen Kalender?</h3><div id="kc"></div>
      <h3>Termine</h3><div class="chips" role="group"><button type="button" class="chip" data-q="1">Alle neuen</button><button type="button" class="chip" data-q="2">Nur ab heute</button><button type="button" class="chip" data-q="0">Keine</button></div>
      ${M.map(m => `<details${M.length < 3 ? " open" : ""}><summary><span>${esc(mName(m))}<small data-m="${m}"></small></span></summary><ul class="list">${list(m).map(row).join("")}</ul></details>`).join("")}
      ${J.bad.length ? `<details open><summary class="late">Nicht gelesen (${J.bad.length})</summary><ul class="list">${J.bad.slice(0, 40).map(b => `<li><span class="body">${esc(b.t)}<small>${esc(b.why)}</small></span></li>`).join("")}</ul></details>` : ""}
      <label class="c"><input type="checkbox" id="kn" checked> <span>Namen aus der Datei in die Notiz schreiben<small>So bleibt zum Beispiel erkennbar, zu welcher Schule ein Termin gehört.</small></span></label>
      <p id="ks" role="status"></p><div class="row"><button class="btn" data-x>Abbrechen</button><button class="btn main" id="kg">Eintragen</button></div>`, s => {
      sheetGuard = true; const pick = () => E.filter(e => e.on && whoOf(e) !== "-");
      const up = () => {
        const X = pick(), W = [...new Set(X.map(whoOf))].filter(w => w !== "?").sort((a, b) => !a - !b); W.forEach(w => { if (!calOf[w]) calOf[w] = calFor(w); });
        $("kc").innerHTML = W.length ? W.map(w => `<label class="mapc"><span>${esc(pname(w) || "Gemeinsam")}<small>${X.filter(e => whoOf(e) === w).length} Termine</small></span><select data-w="${esc(w)}">${opts(rw.map(c => [c.id, c.name + (DEMO || calIds().includes(c.id) ? "" : " (in der App ausgeblendet)")]), calOf[w])}</select></label>`).join("") : '<p class="mute">Noch nichts ausgewählt.</p>'; $("kc").querySelectorAll("[data-w]").forEach(x => { x.onchange = () => { calOf[x.dataset.w] = x.value; }; });
        s.querySelectorAll("[data-m]").forEach(x => { const a = list(x.dataset.m); x.textContent = a.filter(e => X.includes(e)).length + " von " + a.length + " ausgewählt"; }); s.querySelectorAll("li[data-e]").forEach(l => { l.style.opacity = whoOf(E[+l.dataset.e]) === "-" ? .5 : ""; });
        const d = E.filter(e => e.dup).length, o = E.filter(e => e.open && !e.on).length, h = E.filter(e => e.heal && !e.on).length; $("ks").textContent = [d ? (d === 1 ? "Ein Termin ist" : d + " Termine sind") + " schon vorhanden." : "", h ? (h === 1 ? "Eine Gesundheitsangabe ist" : h + " Gesundheitsangaben sind") + " abgewählt." : "", o ? "Bei " + (o === 1 ? "einem Termin" : o + " Terminen") + " fehlt eine Zeit." : ""].join(" ").trim(); $("kg").textContent = X.length === 1 ? "Eintragen" : X.length + " eintragen"; $("kg").disabled = !X.length;
      }, boxes = () => s.querySelectorAll("[data-i]").forEach(b => { b.checked = E[+b.dataset.i].on; });
      s.querySelectorAll("[data-i]").forEach(b => { b.onchange = () => { const e = E[+b.dataset.i]; if (b.checked && e.heal && !confirm("Diese Angabe können dann alle sehen, die den Kalender sehen. Trotzdem übernehmen?")) { b.checked = false; return; } e.on = b.checked; if (e.on && whoOf(e) === "-") { const n = e.names.find(n => map[n] === "-"); toast("„" + n + "“ steht oben auf „Weglassen“. Ändere das zuerst.", 5000); } up(); }; });
      s.querySelectorAll("[data-n]").forEach(x => { x.onchange = () => { const n = N[+x.dataset.n]; map[n] = x.value; if (!HE(n)) { mem[n] = x.value; try { localStorage.setItem(NKEY, JSON.stringify(mem)); } catch (e) { /* Speicher voll */ } } up(); }; });
      s.querySelectorAll("[data-q]").forEach(b => { b.onclick = () => { E.forEach(e => { e.on = b.dataset.q !== "0" && !e.dup && !e.heal && !e.open && (b.dataset.q === "1" || e.d2 >= t || !!e.rule); }); boxes(); up(); }; });
      s.querySelectorAll("[data-o]").forEach(x => { const e = E[+x.dataset.o], d0 = e.d1, t0 = e.t1; x.onchange = () => { const v = x.value, b = s.querySelector('[data-i="' + e.i + '"]'), ok = v && (e.open === "a" ? v < d0 + "T" + t0 : v > d0 + "T" + t0); if (v && !ok) toast(e.open === "a" ? "Der Beginn muss vor dem Ende liegen" : "Das Ende muss nach dem Beginn liegen"); if (e.open === "a") { e.d1 = ok ? v.slice(0, 10) : d0; e.t1 = ok ? v.slice(11, 16) : t0; } else { e.d2 = ok ? v.slice(0, 10) : d0; e.t2 = ok ? v.slice(11, 16) : t0; } e.on = b.checked = !!ok; b.disabled = !ok; up(); }; }); up();
      $("kg").onclick = () => { const X = pick(); if (X.some(e => whoOf(e) === "?")) { s.querySelector('[data-n="' + N.findIndex(n => map[n] === "?" && X.some(e => e.names.includes(n))) + '"]').scrollIntoView({ block: "center" }); return toast("Bitte ordne zuerst alle Namen zu", 4000); } const note = $("kn").checked; closeSheet(); write(X.map(e => ({ e, who: whoOf(e), cal: calOf[whoOf(e)] })), note); };
    });
  }
  function write(X, note) {
    const b = String(Date.now()), cals = [...new Set(X.map(x => x.cal))], rec = [], ops = [], put1 = [];
    X.forEach(({ e, who, cal }) => { const id = uid(), ev = { t: e.t, d1: e.d1, d2: e.d2, loc: e.loc, desc: [e.desc, note && e.names.some(n => n !== "Ohne Namen") ? "Aus dem alten Kalender: " + e.names.join(", ") : ""].filter(Boolean).join("\n\n") }; if (e.t1) { ev.t1 = e.t1; ev.t2 = e.t2; } if (e.rule) ev.rrule = e.rule; ops.push({ op: "evPut", id, cal, isNew: true, ev }); rec.push([id, cals.indexOf(cal), KIMP.hash(KIMP.key(e))]); if (who !== calWho(cal)) put1.push({ id: evItem(id), type: "cfg", data: { ev: 1, k: id, cal, m: [], who } }); });
    for (let i = 0; i < rec.length; i += 600) put1.push({ id: "ki" + b + "-" + i / 600, type: "cfg", data: { ki: 1, b, at: +b, cals, ev: rec.slice(i, i + 600) } }); ops.forEach(applyEv); S.out.push(...ops); putMany(put1);
    toast((X.length === 1 ? "Ein Termin wird" : X.length + " Termine werden") + " eingetragen." + (X.length > 40 ? " Lass die App offen, bis alles übertragen ist." : ""), 6000);
  }
  function undo(b) {
    const r = runs().find(x => x.b === b); if (!r || !confirm((r.n === 1 ? "Den Termin" : "Alle " + r.n + " Termine") + " aus diesem Import wieder löschen, auch später geänderte?")) return; closeSheet(); const ids = new Set(r.ev.map(e => e.id)); S.events = S.events.filter(e => !ids.has(e.id) && !ids.has(e.rec));
    const wait = new Set(S.out.filter(o => o.op === "evPut" && o.isNew && !o.sent && ids.has(o.id)).map(o => o.id)); S.out = S.out.filter(o => !(o.op === "evPut" && !o.sent && ids.has(o.id))).concat(r.ev.filter(e => !wait.has(e.id)).map(e => ({ op: "evDel", id: e.id, cal: e.cal }))); putMany(r.ids.concat(r.ev.map(e => evItem(e.id)).filter(i => S.items[i])).map(id => ({ id, del: true }))); toast("Import entfernt");
  }
  const past = () => runs().slice(0, 3).map(r => `<li><span class="body">Kalender, ${esc(L.wdm(L.keyOf(new Date(r.at))))}, ${esc(time(r.at))}<small>${r.n === 1 ? "ein Termin" : r.n + " Termine"}</small></span><button class="btn small" data-kb="${esc(r.b)}">Rückgängig</button></li>`).join("");
  return { is, files, past, undo, runs };
})();
