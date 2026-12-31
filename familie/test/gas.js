/* Nachgebaute Google-Dienste für Tests: Code.gs läuft in Node, erreichbar wie die echte Web-App (POST, Umleitung 302, GET). */
"use strict";
const fs = require("fs"), vm = require("vm"), http = require("http"), path = require("path"), crypto = require("crypto");
const signed = B => [...B].map(x => x > 127 ? x - 256 : x); // Bytes wie in Apps Script: -128 bis 127
/** Nachgebautes Tuya: prüft die Unterschrift und kennt die Geräte in t.list */
function tuyaServer(t, u, o) {
  const x = new URL(u), h = o.headers, no = (code, msg) => ({ success: false, code, msg, t: Date.now() }), ok = result => ({ success: true, result, t: Date.now() }); t.calls.push(o.method + " " + x.origin + x.pathname);
  const body = o.payload || "", q = [...x.searchParams].sort((a, b) => a[0] < b[0] ? -1 : 1).map(a => a.join("=")).join("&"), plain = [o.method.toUpperCase(), crypto.createHash("sha256").update(body).digest("hex"), "", x.pathname + (q ? "?" + q : "")].join("\n");
  if (h.client_id !== t.id || h.sign !== crypto.createHmac("sha256", t.secret).update(h.client_id + (h.access_token || "") + h.t + plain).digest("hex").toUpperCase()) return no(1004, "sign invalid");
  if (t.fail) return t.fail; if (x.pathname === "/v1.0/token") { t.tok = "marke" + t.calls.length; return ok({ access_token: t.tok, expire_time: 7200, refresh_token: "r", uid: "u" }); }
  if (h.access_token !== t.tok) return no(1010, "token invalid");
  if (x.pathname === "/v1.0/iot-01/associated-users/devices") { const n = +x.searchParams.get("size"), a = +(x.searchParams.get("last_row_key") || "s=0").slice(2); return ok({ devices: t.list.slice(a, a + n), has_more: a + n < t.list.length, last_row_key: "s=" + (a + n), total: t.list.length }); }
  const m = /^\/v1\.0\/iot-03\/devices\/(\w+)\/commands$/.exec(x.pathname), d = m && t.list.find(y => y.id === m[1]); if (!d) return no(1106, "permission deny"); if (!d.online) return no(2001, "device is offline");
  JSON.parse(body).commands.forEach(c => { if (!t.stuck) d.status.find(s => s.code === c.code).value = c.value; }); return ok(true);
}
/** Nachgebautes Microsoft: Anmeldung mit Code und der App-Ordner in OneDrive. m.files: { Pfad: Buffer }, Ordner müssen vor dem Schreiben da sein */
function msServer(m, u, o) {
  const x = new URL(u), q = typeof o.payload === "object" && !Buffer.isBuffer(o.payload) && !Array.isArray(o.payload) ? o.payload : {}, R = (c, j) => ({ c, j }); m.calls.push(o.method + " " + x.host + decodeURIComponent(x.pathname)); m.n = (m.n || 0) + 1;
  if (m.down) throw new Error("Address unavailable");
  if (x.host === "dl.example") { if (o.headers) return R(401, {}); return { c: 200, buf: m.files[decodeURIComponent(x.pathname.slice(1))] }; }
  if (x.host === "login.microsoftonline.com") {
    if (!x.pathname.startsWith("/consumers/")) return R(400, { error: "wrong_tenant" }); if (x.pathname.endsWith("openid-configuration")) return R(200, {});
    if (q.client_id !== m.id) return R(400, { error: "unauthorized_client", error_description: "AADSTS700016: unbekannt\nTrace" });
    if (x.pathname.endsWith("/devicecode")) return /offline_access/.test(q.scope) && !/Files.ReadWrite( |$)/.test(q.scope) ? R(200, { device_code: "dc1", user_code: "ABCD1234", verification_uri: "https://www.microsoft.com/link", expires_in: 900, interval: 5 }) : R(400, { error: "scope" });
    if (/device_code$/.test(q.grant_type)) return m.signed ? R(200, { access_token: m.tok = "at" + m.n, refresh_token: m.ref = "rt" + m.n, expires_in: 3600 }) : R(400, { error: "authorization_pending" });
    return q.refresh_token === m.ref || q.refresh_token === m.ref0 ? (m.ref0 = m.ref, R(200, { access_token: m.tok = "at" + m.n, refresh_token: m.ref = "rt" + m.n, expires_in: 3600 })) : R(400, { error: "invalid_grant" });
  }
  if (o.headers.Authorization !== "Bearer " + m.tok) return R(401, {}); if (m.full && o.method === "put") return R(507, { error: { code: "quotaLimitReached" } });
  const t = /^\/v1\.0\/me\/drive\/special\/approot(?::\/(.*?))?(?::)?(\/children|\/content)?$/.exec(decodeURIComponent(x.pathname)); if (!t) return R(400, {}); const p = t[1] || "", par = p.includes("/") ? p.replace(/\/[^/]*$/, "") : "";
  if (o.method === "put") { if (par && !m.dirs.has(par)) return R(404, {}); m.files[p] = Buffer.from(o.payload); return R(201, { name: p, size: m.cut ? 1 : m.files[p].length }); }
  if (o.method === "post") { const n = (p ? p + "/" : "") + JSON.parse(o.payload).name; if (p && !m.dirs.has(p)) return R(404, {}); if (m.dirs.has(n)) return R(409, {}); m.dirs.add(n); return R(201, {}); }
  if (t[2] === "/children") { if (p && !m.dirs.has(p)) return R(404, {}); const kid = k => k.startsWith(p ? p + "/" : "") && !k.slice(p ? p.length + 1 : 0).includes("/"), nm = k => k.slice(p ? p.length + 1 : 0), A = Object.keys(m.files).filter(kid).map(k => ({ name: nm(k), size: m.files[k].length, lastModifiedDateTime: new Date().toISOString() })).concat([...m.dirs].filter(kid).map(k => ({ name: nm(k), folder: {} }))), s = +(x.searchParams.get("$skip") || 0); return R(200, Object.assign({ value: A.slice(s, s + 2) }, s + 2 < A.length ? { "@odata.nextLink": x.origin + x.pathname + "?$skip=" + (s + 2) } : {})); }
  return m.files[p] ? R(200, { name: p, size: m.files[p].length, "@microsoft.graph.downloadUrl": "https://dl.example/" + encodeURIComponent(p) }) : R(404, {});
}
module.exports = function (opts) {
  opts = opts || {};
  const ms = { calls: [], files: {}, dirs: new Set(), id: "11111111-2222-3333-4444-555555555555" }, cache = {}, tuya = { calls: [], list: [], fail: null, down: false }, props = {}, sheets = {}, log = [], mails = [], triggers = [];
  const cal = { "ich@example.org": {}, "arbeit@example.org": {}, "nur-lesen@example.org": {} };
  class Range { constructor(s, r, c, n, m) { Object.assign(this, { s, r, c, n, m }); }
    setNumberFormat() { return this; }
    getValues() { return Array.from({ length: this.n }, (_, i) => Array.from({ length: this.m }, (_, j) => (this.s.d[this.r - 1 + i] || [])[this.c - 1 + j] || "")); }
    setValues(v) { if (v.length !== this.n || v.some(x => x.length !== this.m)) throw new Error("Größe passt nicht"); if (this.r + this.n - 1 > this.s.max) throw new Error("außerhalb"); v.forEach((x, i) => { this.s.d[this.r - 1 + i] = x.map(y => { if (typeof y !== "string") throw new Error("kein Text"); if (y.length > 50000) throw new Error("zu lang"); return y; }); }); return this; } }
  const mkSheet = () => ({ d: [], max: 1000, setName() { }, setFrozenRows() { }, getLastRow() { return this.d.length; }, getMaxRows() { return this.max; }, insertRowsAfter(a, n) { this.max += n; }, deleteRow(r) { this.d.splice(r - 1, 1); },
    getRange(r, c, n, m) { return typeof r === "string" ? new Range(this, 1, 1, 1, 1) : new Range(this, r, c, n, m); } });
  const api = (n) => { const e = new Error(n); throw e; };
  const cl = (e) => JSON.parse(JSON.stringify(e));
  const tz = d => new Date(d);
  const norm = w => { if (w.date) return { date: w.date }; return { dateTime: new Date(w.dateTime).toISOString(), timeZone: w.timeZone }; };
  const Calendar = {
    CalendarList: { list: () => ({ items: [{ id: "ich@example.org", summary: "Ich", accessRole: "owner", primary: true, backgroundColor: "#123456" }, { id: "arbeit@example.org", summary: "Arbeit", accessRole: "writer" }, { id: "nur-lesen@example.org", summary: "Feiertage", accessRole: "reader" }] }) },
    Calendars: { get: () => ({ id: "ich@example.org" }) },
    Events: {
      list(c, o) { const C = cal[c] || api("Not Found"); const out = [];
        Object.values(C).forEach(e => { const mk = (e2) => { const s = tz(e2.start.dateTime || e2.start.date + "T00:00:00"), n = tz(e2.end.dateTime || e2.end.date + "T00:00:00"); if (n > new Date(o.timeMin) && s < new Date(o.timeMax)) out.push(cl(e2)); };
          if (e.recurrence) { for (let i = 0; i < 6; i++) { const x = cl(e); delete x.recurrence; x.id = e.id + "_" + i; x.recurringEventId = e.id; const sh = v => v.date ? { date: new Date(new Date(v.date).getTime() + i * 7 * 864e5).toISOString().slice(0, 10) } : { dateTime: new Date(new Date(v.dateTime).getTime() + i * 7 * 864e5).toISOString() }; x.start = sh(e.start); x.end = sh(e.end); if (!(e.ex || []).includes(x.id)) mk(x); } } else mk(e); });
        return { items: out }; },
      insert(r, c) { c = c === "primary" ? "ich@example.org" : c; if (c.startsWith("nur")) api("API call to calendar.events.insert failed with error: Forbidden"); const C = cal[c] || api("Not Found"); if (C[r.id]) api("The requested identifier already exists."); if (!/^[a-v0-9]{5,1024}$/.test(r.id)) api("Invalid id"); C[r.id] = Object.assign(cl(r), { start: norm(r.start), end: norm(r.end), status: "confirmed" }); return C[r.id]; },
      get(c, id) { const b = id.split("_")[0]; const e = (cal[c] || {})[b] || api("Not Found"); return id === b ? cl(e) : Object.assign(cl(e), { id, recurringEventId: b }); },
      patch(r, c, id) { const b = id.split("_")[0], e = (cal[c] || {})[b] || api("Not Found"); if (id !== b) { e.ex = (e.ex || []).concat(id); const n = Object.assign(cl(e), r, { id: id.replace("_", "x"), start: norm(r.start), end: norm(r.end) }); delete n.recurrence; delete n.ex; cal[c][n.id] = n; } else Object.assign(e, r, r.start ? { start: norm(r.start), end: norm(r.end) } : {}); },
      move(c, id, d) { cal[d][id] = cal[c][id]; delete cal[c][id]; },
      remove(c, id) { const b = id.split("_")[0], e = (cal[c] || {})[b] || api("Resource has been deleted"); if (id !== b) e.ex = (e.ex || []).concat(id); else delete cal[c][b]; }
    }
  };
  const ctx = {
    console, Calendar: opts.noCalendar ? undefined : Calendar, Logger: { log: x => log.push(x) }, Session: { getScriptTimeZone: () => process.env.TZ || "Europe/Berlin" },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => k in props ? props[k] : null, setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: k => { delete props[k]; } }) },
    SpreadsheetApp: { create: () => { const id = "s" + Object.keys(sheets).length, s = mkSheet(); sheets[id] = s; return { getId: () => id, getSheets: () => [s], getSheetByName: () => s }; }, openById: id => sheets[id] ? { getSheetByName: () => sheets[id] } : api("weg"), flush() { } },
    LockService: { getScriptLock: () => ({ waitLock() { }, tryLock: () => true, releaseLock() { } }) },
    ScriptApp: { getProjectTriggers: () => triggers.slice(), deleteTrigger: t => triggers.splice(triggers.indexOf(t), 1), newTrigger: f => ({ timeBased: () => ({ everyDays: () => ({ atHour: () => ({ create: () => triggers.push({ getHandlerFunction: () => f }) }) }) }) }) },
    Utilities: { base64Decode: t => signed(Buffer.from(t, "base64")), base64Encode: B => Buffer.from(B).toString("base64"), newBlob: t => ({ getBytes: () => signed(Buffer.from(t, "utf8")) }), Charset: { UTF_8: "u8" }, DigestAlgorithm: { SHA_256: "s" }, computeDigest: (a, t) => signed(crypto.createHash("sha256").update(t, "utf8").digest()), computeHmacSha256Signature: (t, k) => signed(crypto.createHmac("sha256", k).update(t, "utf8").digest()), getUuid: () => crypto.randomUUID(), formatDate: (d, z, f) => { const p = n => String(n).padStart(2, "0"); return f === "HH:mm" ? p(d.getHours()) + ":" + p(d.getMinutes()) : d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()); } },
    CacheService: { getScriptCache: () => ({ get: k => k in cache ? cache[k] : null, put: (k, v, s) => { if (!(s > 0 && s <= 21600) || v.length > 1e5) throw new Error("Cache"); cache[k] = v; }, removeAll: K => K.forEach(k => { delete cache[k]; }) }) },
    UrlFetchApp: { fetch: (u, o) => { if (/microsoft|dl\.example/.test(new URL(u).host)) { const r = msServer(ms, u, o); return { getContentText: () => r.buf ? r.buf.toString() : JSON.stringify(r.j), getContent: () => signed(r.buf), getResponseCode: () => r.c }; } if (tuya.down) throw new Error("Address unavailable"); const r = tuyaServer(tuya, u, o); return { getContentText: () => typeof r === "string" ? r : JSON.stringify(r), getResponseCode: () => 200 }; } },
    MailApp: { sendEmail: m => mails.push(m) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: t => ({ t, setMimeType() { return this; } }) }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../server/Code.gs"), "utf8"), ctx);
  const post = (body, q) => ctx.doPost({ parameter: q || {}, postData: { contents: typeof body === "string" ? body : JSON.stringify(body) } }).t;
  /** wie Google: POST /macros/... antwortet mit 302 auf eine zweite Adresse, die per GET den Inhalt liefert */
  const serve = port => new Promise(res => { const store = {}; let n = 0; const down = { on: false };
    const srv = http.createServer((rq, rs) => { const u = new URL(rq.url, "http://x"); const cors = { "access-control-allow-origin": "*" };
      if (down.on) { rs.destroy(); return; }
      if (u.pathname.startsWith("/echo/")) { rs.writeHead(200, Object.assign({ "content-type": "application/json; charset=utf-8" }, cors)); return rs.end(store[u.pathname.slice(6)] || ""); }
      if (rq.method === "OPTIONS") { rs.writeHead(405); return rs.end(); }
      if (rq.method === "GET") { rs.writeHead(200, { "content-type": "text/plain" }); return rs.end("läuft"); }
      let b = ""; rq.setEncoding("utf8"); rq.on("data", d => b += d); rq.on("end", () => { const id = String(++n); store[id] = post(b, Object.fromEntries(u.searchParams)); rs.writeHead(302, Object.assign({ location: `http://localhost:${srv.address().port}/echo/${id}` }, cors)); rs.end(); }); });
    srv.listen(port || 0, () => res({ port: srv.address().port, close: () => srv.close(), down })); });
  return { ms, tuya, cache, ctx, props, sheets, log, mails, triggers, cal, post, call: (b, q) => JSON.parse(post(b, q)), serve };
};
