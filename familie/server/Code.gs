/* Familie – Google-Teil. Läuft als Google Apps Script im eigenen Google-Konto:
   - liest und schreibt den Google Kalender,
   - speichert die gemeinsamen Listen in einer eigenen Google-Tabelle,
   - schickt auf Wunsch morgens eine Übersicht per E-Mail,
   - bietet Claude einen Zugang (MCP),
   - schaltet auf Wunsch Lampen und Steckdosen über Tuya.
   Diese Datei wird aus backend.gs und logic.js zusammengesetzt (server/build.sh). */

var TYPES = ['person', 'cfg', 'shop', 'todo', 'chore', 'meal', 'recipe', 'friend', 'share', 'money', 'bill', 'budget', 'goal', 'stock', 'use', 'dish', 'alias', 'work', 'inv'];

/** Einmal von Hand starten (▶). Zeigt danach im Protokoll den Familiencode. Kann gefahrlos wiederholt werden. */
function einrichten() {
  var P = PropertiesService.getScriptProperties();
  if (typeof Calendar === 'undefined') throw new Error('Bitte zuerst links bei „Dienste“ auf + klicken und „Google Calendar API“ hinzufügen.');
  Calendar.CalendarList.list({ maxResults: 1 });
  if (!P.getProperty('token')) P.setProperty('token', zufall_());
  if (!P.getProperty('claude')) P.setProperty('claude', zufall_());
  if (!P.getProperty('rev')) P.setProperty('rev', '1');
  tabelle_();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'morgens') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('morgens').timeBased().everyDays(1).atHour(6).create();
  Logger.log('Alles bereit. Dein Familiencode (nur in die App eintragen, niemandem schicken):\n\n' + P.getProperty('token') + '\n');
}

/** Nur starten, wenn ein Handy verloren ging: Alle Geräte und Claude müssen danach neu verbunden werden. */
function neuerFamiliencode() {
  var P = PropertiesService.getScriptProperties();
  P.setProperty('token', zufall_()); P.setProperty('claude', zufall_());
  Logger.log('Neuer Familiencode:\n\n' + P.getProperty('token'));
}

function zufall_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 48); }

function tabelle_() {
  var P = PropertiesService.getScriptProperties(), id = P.getProperty('sheet'), ss = null;
  if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { throw new Error('Die Tabelle „Familie – Daten“ ist nicht erreichbar. Liegt sie im Papierkorb?'); } }
  if (!ss) {
    ss = SpreadsheetApp.create('Familie – Daten (nicht von Hand ändern)');
    var s = ss.getSheets()[0]; s.setName('Daten');
    s.getRange('A:E').setNumberFormat('@');
    s.getRange(1, 1, 1, 5).setValues([['id', 'art', 'stand', 'zeit', 'inhalt']]); s.setFrozenRows(1);
    P.setProperty('sheet', ss.getId());
  }
  return ss.getSheetByName('Daten');
}

function rows_(sh) {
  var n = sh.getLastRow(); if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, 5).getValues().map(function (r, i) { return { row: i + 2, id: String(r[0]), type: String(r[1]), rev: +r[2] || 0, at: +r[3] || 0, json: String(r[4]) }; });
}

function gleich_(a, b) {
  a = String(a || ''); b = String(b || ''); if (!b || a.length !== b.length) return false;
  var d = 0; for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0;
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function doGet() { return ContentService.createTextOutput('Der Google-Teil der Familien-App läuft. Bitte die App benutzen.'); }

function doPost(e) {
  var P = PropertiesService.getScriptProperties(), body;
  try { body = JSON.parse(e.postData.contents); } catch (x) { return json_({ ok: false, code: 'format', msg: 'Anfrage nicht lesbar' }); }
  if (e.parameter && e.parameter.claude) {
    if (!gleich_(e.parameter.claude, P.getProperty('claude'))) return json_({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Kein Zugriff' } });
    return mcp_(body);
  }
  if (!gleich_(body.t, P.getProperty('token'))) return json_({ ok: false, code: 'token', msg: 'Der Familiencode stimmt nicht.' });
  try {
    if (body.a === 'sync') return json_(sync_(body));
    if (body.a === 'hist') return json_({ ok: true, hist: hist_(cals_(body.cals)) });
    if (body.a === 'tuya') return json_(tuya_(body));
    if (body.a === 'claude') return json_({ ok: true, claude: P.getProperty('claude') });
    return json_({ ok: false, code: 'format', msg: 'Unbekannte Anfrage' });
  } catch (x) { return json_({ ok: false, code: 'server', msg: String(x && x.message || x) }); }
}

// ------------------------------------------------------------------ Listen
/** ops: [{id, type, data}|{id, del:true}] speichern. Muss unter Sperre laufen. Liefert den neuen Stand. */
function write_(ops) {
  if (!ops.length) return;
  var P = PropertiesService.getScriptProperties(), lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sh = tabelle_(), by = {}, rev = +P.getProperty('rev') || 1, add = [], now = String(Date.now());
    rows_(sh).forEach(function (r) { by[r.id] = r; });
    ops.forEach(function (o) {
      rev++;
      var old = by[o.id], v = [o.id, o.del ? (old ? old.type : '') : o.type, String(rev), now, o.del ? '' : JSON.stringify(o.data)];
      if (old && old.row) sh.getRange(old.row, 1, 1, 5).setValues([v]);
      else if (old) add[old.add] = v;
      else if (!o.del) { by[o.id] = { add: add.length, type: o.type }; add.push(v); }
    });
    if (add.length) {
      var at = sh.getLastRow() + 1;
      if (at + add.length > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), add.length + 200);
      sh.getRange(at, 1, add.length, 5).setNumberFormat('@').setValues(add);
    }
    SpreadsheetApp.flush();
    P.setProperty('rev', String(rev));
  } finally { lock.releaseLock(); }
}

function check_(o) {
  if (!o || !/^[A-Za-z0-9_-]{1,64}$/.test(o.id)) return 'Ungültiger Eintrag';
  if (o.del) return null;
  if (TYPES.indexOf(o.type) < 0 || !o.data || typeof o.data !== 'object') return 'Ungültiger Eintrag';
  if (JSON.stringify(o.data).length > 45000) return 'Der Eintrag ist zu lang';
  return null;
}

function sync_(b) {
  var P = PropertiesService.getScriptProperties(), errors = [], ops = [];
  var zone = /^[A-Za-z_]+\/[A-Za-z_\/+-]+$/.test(b.tz || '') ? b.tz : null;
  (b.ops || []).slice(0, 400).forEach(function (o) {
    try {
      if (o.op === 'evPut') { evPut_(o, zone); }
      else if (o.op === 'evDel') { evDel_(o); }
      else if (o.op === 'evRem') { evRem_(o); }
      else { var m = check_(o); if (m) errors.push({ id: String(o && o.id), msg: m }); else ops.push(o); }
    } catch (x) { errors.push({ id: String(o.id), ev: true, msg: calMsg_(x) }); }
  });
  write_(ops);
  var rev = +P.getProperty('rev') || 1, since = +b.since || 0, min = +P.getProperty('minRev') || 0;
  var full = !since || since < min, out = { ok: true, rev: rev, full: full, errors: errors, types: TYPES, rem: 1, items: [], tz: Session.getScriptTimeZone() };
  if (full || since < rev) {
    // erst Tabelle, dann Stand: ein paralleler Schreibvorgang wird so höchstens doppelt geliefert, nie ausgelassen
    out.items = rows_(tabelle_()).filter(function (r) { return r.rev <= rev && (full ? r.json : r.rev > since); })
      .map(function (r) { return r.json ? { id: r.id, type: r.type, data: JSON.parse(r.json) } : { id: r.id, del: true }; });
  }
  if (b.cal) {
    try {
      out.cals = calList_();
      out.events = events_(cals_(b.cal.cals), b.cal.from, b.cal.to);
    } catch (x) { out.calError = calMsg_(x); }
  }
  return out;
}

// ------------------------------------------------------------------ Kalender
function calMsg_(x) {
  if (typeof Calendar === 'undefined') return 'Im Google-Teil fehlt der Dienst „Google Calendar API“ (links bei „Dienste“ auf +).';
  var m = String(x && x.message || x);
  if (/forbidden|writer access|403/i.test(m)) return 'In diesem Kalender darfst du nichts ändern.';
  if (/not found|404/i.test(m)) return 'Der Termin oder Kalender wurde nicht gefunden.';
  return 'Google Kalender meldet: ' + m;
}
function calList_() {
  var out = [], tok;
  do {
    var r = Calendar.CalendarList.list({ maxResults: 250, pageToken: tok });
    (r.items || []).forEach(function (c) { out.push({ id: c.id, name: c.summaryOverride || c.summary, color: c.backgroundColor, rw: c.accessRole === 'owner' || c.accessRole === 'writer', primary: !!c.primary }); });
    tok = r.nextPageToken;
  } while (tok);
  return out;
}
/** gewünschte Kalender; ohne Auswahl der Hauptkalender */
function cals_(ids) {
  if (!Array.isArray(ids)) { var c = cfg_(); ids = c.cals ? Object.keys(c.cals).filter(function (k) { return c.cals[k].on; }) : []; }
  return ids.length ? ids.slice(0, 25).map(String) : [Calendar.Calendars.get('primary').id];
}
function cfg_() {
  var r = rows_(tabelle_()).filter(function (x) { return x.id === 'cfg' && x.json; })[0];
  return r ? JSON.parse(r.json) : {};
}
function list_(cal, from, to, map) {
  var out = [], tok;
  do {
    var r = Calendar.Events.list(cal, { timeMin: new Date(from + 'T00:00:00').toISOString(), timeMax: new Date(to + 'T23:59:59').toISOString(), singleEvents: true, maxResults: 2500, pageToken: tok });
    (r.items || []).forEach(function (e) {
      if (e.status === 'cancelled' || e.eventType === 'workingLocation' || !e.start) return;
      out.push(map(e));
    });
    tok = r.nextPageToken;
  } while (tok);
  return out;
}
function events_(cals, from, to) {
  if (!FL.isDay(from) || !FL.isDay(to)) throw new Error('Zeitraum fehlt');
  var out = [], last = null, ok = 0;
  cals.forEach(function (c) {
    try {
      list_(c, from, to, function (e) {
        var ad = !!e.start.date;
        return { id: e.id, cal: c, t: e.summary || '(ohne Titel)', s: ad ? e.start.date : e.start.dateTime, e: ad ? e.end.date : e.end.dateTime, ad: ad,
          loc: e.location || undefined, desc: e.description ? String(e.description).slice(0, 2000) : undefined, rec: e.recurringEventId || undefined, bg: e.eventType === 'birthday' || undefined };
      }).forEach(function (x) { out.push(x); });
      ok++;
    } catch (x) { last = x; }
  });
  if (!ok && last) throw last;
  return out;
}
/** To-dos, die die App als Termin einträgt. Morgenmail und Claude kennen sie schon als To-do. */
var TODO_ = /^famtd/;
/** nur Titel und Tag der letzten 13 Monate, um Treffen mit Freunden zu finden */
function hist_(cals) {
  var t = FL.keyOf(new Date()), out = [];
  cals.forEach(function (c) {
    try {
      list_(c, FL.addDays(t, -400), FL.addDays(t, -30), function (e) { var k = e.start.date || FL.keyOf(new Date(e.start.dateTime)); 
        var x = { t: e.summary || '', s: k, e: k, ad: true, cal: c };
        // übliche Uhrzeit, Dauer und Ort für Vorschläge beim Eintragen
        if (e.start.dateTime && e.end && e.end.dateTime) { x.at = e.start.dateTime.slice(11, 16); x.min = Math.round((new Date(e.end.dateTime) - new Date(e.start.dateTime)) / 6e4); }
        if (e.location) x.loc = String(e.location).slice(0, 200);
        if (e.recurringEventId) x.rec = 1;
        if (TODO_.test(e.id)) x.skip = 1;
        return x; })
        .filter(function (x) { return !x.skip; })
        .forEach(function (x) { out.push(x); });
    } catch (x) { /* nicht mehr freigegebener Kalender */ }
  });
  return out;
}
function when_(day, time, tz) { return time ? { dateTime: day + 'T' + time + ':00', timeZone: tz, date: null } : { date: day, dateTime: null, timeZone: null }; }
function clean_(w, isNew) { if (isNew) Object.keys(w).forEach(function (k) { if (w[k] === null) delete w[k]; }); return w; }

/** o: {id, cal, isNew, all, toCal, ev:{t, loc, desc, d1, t1, d2, t2, rrule}}; ohne t1 ganztägig, d2 = letzter Tag */
function evPut_(o, tz) {
  tz = tz || Session.getScriptTimeZone();
  var v = o.ev || {}, time = /^\d\d:\d\d$/;
  if (!FL.isDay(v.d1) || !FL.isDay(v.d2) || v.d2 < v.d1) throw new Error('Datum fehlt oder das Ende liegt vor dem Anfang');
  if (v.t1 && (!time.test(v.t1) || !time.test(v.t2) || (v.d1 === v.d2 && v.t2 < v.t1))) throw new Error('Uhrzeit fehlt oder das Ende liegt vor dem Anfang');
  var r = { summary: String(v.t || '').slice(0, 300), location: String(v.loc || '').slice(0, 300), description: String(v.desc || '').slice(0, 4000) };
  if (TODO_.test(o.id)) r.transparency = 'transparent'; // gilt nicht als belegte Zeit
  if (o.isNew) {
    if (!/^[a-v0-9]{8,64}$/.test(o.id)) throw new Error('Ungültige Terminkennung');
    r.id = o.id; r.start = clean_(when_(v.d1, v.t1, tz), true); r.end = clean_(when_(v.t1 ? v.d2 : FL.addDays(v.d2, 1), v.t2, tz), true);
    if (v.rrule && /^(DAILY|WEEKLY|MONTHLY|YEARLY)(;INTERVAL=\d{1,2})?(;UNTIL=\d{8})?$/.test(v.rrule)) r.recurrence = ['RRULE:FREQ=' + v.rrule];
    try { Calendar.Events.insert(r, o.cal); }
    catch (x) { if (!/already exists|409|duplicate/i.test(String(x && x.message || x))) throw x; } // Wiederholung nach Verbindungsabbruch
    return;
  }
  var id = o.id;
  if (o.all) {
    // ganze Serie: Titel, Ort, Notiz und Uhrzeit ändern, die Tage der Serie bleiben
    var one = Calendar.Events.get(o.cal, id); id = one.recurringEventId || id;
    var m = Calendar.Events.get(o.cal, id), d0 = m.start.date || Utilities.formatDate(new Date(m.start.dateTime), tz, 'yyyy-MM-dd');
    var len = FL.diff(v.d1, v.d2); v = { d1: d0, d2: FL.addDays(d0, len), t1: v.t1, t2: v.t2 };
  }
  r.start = when_(v.d1, v.t1, tz); r.end = when_(v.t1 ? v.d2 : FL.addDays(v.d2, 1), v.t2, tz);
  Calendar.Events.patch(r, o.cal, id);
  if (o.toCal && o.toCal !== o.cal) Calendar.Events.move(o.cal, id, o.toCal);
}
/** Erinnerungen eines Termins oder einer Serie. o.m: Minuten vorher, [] für keine, null für die Voreinstellung von Google */
function evRem_(o) {
  var m = Array.isArray(o.m) ? o.m.map(Number).filter(function (n) { return n >= 0 && n <= 40320; }).slice(0, 5) : null;
  try { Calendar.Events.patch({ reminders: m ? { useDefault: false, overrides: m.map(function (n) { return { method: 'popup', minutes: n }; }) } : { useDefault: true } }, o.cal, o.id); }
  catch (x) { if (!/deleted|gone|410|not found|404/i.test(String(x && x.message || x))) throw x; }
}
function evDel_(o) {
  var id = o.id;
  try {
    if (o.all) { var e = Calendar.Events.get(o.cal, id); id = e.recurringEventId || id; }
    Calendar.Events.remove(o.cal, id);
  } catch (x) { if (!/deleted|gone|410|not found|404/i.test(String(x && x.message || x))) throw x; }
}

// ------------------------------------------------------------------ Morgenmail
function all_() {
  var by = {}; TYPES.forEach(function (t) { by[t] = []; });
  rows_(tabelle_()).forEach(function (r) { if (r.json && by[r.type]) { var d = JSON.parse(r.json); d.id = r.id; by[r.type].push(d); } });
  return by;
}
function ctx_(by, me) {
  var t = FL.keyOf(new Date()), cfg = by.cfg.filter(function (c) { return c.id === 'cfg'; })[0] || {}, cals = cals_(null);
  return { today: t, events: events_(cals, FL.addDays(t, -30), FL.addDays(t, 45)).filter(function (e) { return !TODO_.test(e.id); }), hist: hist_(cals), cfg: cfg, persons: by.person, todos: by.todo, chores: by.chore, meals: by.meal, friends: by.friend, stock: by.stock, dishes: by.dish, hard: [], me: me };
}
function morgens() {
  var by = all_(), who = by.person.filter(function (p) { return p.mailOn && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(p.mail || ''); });
  aufraeumen_();
  if (!who.length) return;
  var c = ctx_(by, null), hm = function (d) { return Utilities.formatDate(new Date(d), Session.getScriptTimeZone(), 'HH:mm'); };
  who.forEach(function (p) {
    c.me = p.id;
    var L = ['Guten Morgen ' + p.name + ',', '', 'Heute, ' + FL.wdm(c.today)], ev = FL.dayEvents(c.events, c.today);
    ev.forEach(function (e) { L.push('• ' + (e.ad ? 'ganztägig' : hm(e.s) + '–' + hm(e.e)) + '  ' + e.t + (e.loc ? ' (' + e.loc + ')' : '')); });
    if (!ev.length) L.push('• keine Termine');
    var me = by.meal.filter(function (m) { return m.date === c.today; });
    if (me.length) { L.push('', 'Essen'); FL.orderDay(me).forEach(function (m) { if (!m.cook) L.push('• ' + FL.field(m) + ': ' + m.title); else if (FL.potUsed(m, by.meal)) L.push('• Heute kochen: ' + (m.rt || m.title)); }); }
    var td = by.todo.filter(function (x) { return !x.done && x.due && x.due <= c.today && (!x.who || x.who === p.id); });
    if (td.length) { L.push('', 'To-dos'); td.forEach(function (x) { L.push('• ' + x.title); }); }
    var ch = by.chore.filter(function (x) { var d = FL.choreDue(x), w = FL.choreWho(x); return d && d <= c.today && (!w || w === p.id); });
    if (ch.length) { L.push('', 'Haushalt'); ch.forEach(function (x) { L.push('• ' + x.title); }); }
    var h = FL.hints(c).filter(function (x) { return x.k !== 'todo' && x.k !== 'chore'; }).slice(0, 4);
    if (h.length) { L.push('', 'Hinweise'); h.forEach(function (x) { L.push('• ' + x.title + '. ' + x.text + (x.slots ? ' ' + x.slots.map(function (s) { return FL.wdm(s.day) + ' ' + s.from; }).join(' oder ') : '')); }); }
    MailApp.sendEmail({ to: p.mail, subject: 'Euer Tag: ' + FL.wdm(c.today), body: L.join('\n') + '\n', name: 'Familie' });
  });
}
/** Erledigtes nach 45 Tagen löschen; Löschvermerke nach 60 Tagen ganz entfernen (ältere Geräte laden dann alles neu) */
function aufraeumen_() {
  var P = PropertiesService.getScriptProperties(), lock = LockService.getScriptLock(), old = Date.now() - 60 * 864e5, done = Date.now() - 45 * 864e5;
  write_(rows_(tabelle_()).filter(function (r) { return r.json && r.at < done && (r.type === 'shop' || r.type === 'todo') && JSON.parse(r.json).done; }).map(function (r) { return { id: r.id, del: true }; }));
  if (!lock.tryLock(20000)) return;
  try {
    var sh = tabelle_(), min = +P.getProperty('minRev') || 0, n = 0;
    rows_(sh).reverse().forEach(function (r) { if (!r.json && r.at < old && n < 200) { sh.deleteRow(r.row); min = Math.max(min, r.rev); n++; } });
    if (n) P.setProperty('minRev', String(min));
  } finally { lock.releaseLock(); }
}

// ------------------------------------------------------------------ Lampen und Steckdosen über Tuya
/* Access ID und Access Secret liegen nur in den Skripteigenschaften TUYA_ID und TUYA_SECRET. Die App bekommt sie nie, ebenso wenig die Geräteschlüssel, die Tuya mitschickt.
   Geschaltet werden nur Lampen und Steckdosen, nur an und aus. Schlösser, Tore, Kameras und Alarmanlagen lehnt dieser Teil ab. Claude hat hier keinen Zugang. */
var TUYA_HOST_ = { 'eu': 'https://openapi.tuyaeu.com', 'eu-w': 'https://openapi-weaz.tuyaeu.com', 'us': 'https://openapi.tuyaus.com', 'us-e': 'https://openapi-ueaz.tuyaus.com', 'in': 'https://openapi.tuyain.com' };
var TUYA_LAMP_ = /^(dj|dd|dc|xdd|fwd|tyndj|gyd|dsd|tgq|tgkg|tdq|fsd)$/, TUYA_DOSE_ = /^(cz|pc|kg|wkcz)$/;
var TUYA_CODE_ = { lampe: /^(switch|switch_led|led_switch|light|switch_led_[1-4]|switch_[1-4])$/, dose: /^(switch|switch_[1-8]|switch_usb[1-6])$/ };

/** Von Hand starten (▶), nachdem TUYA_ID und TUYA_SECRET eingetragen sind. Zeigt im Protokoll, welche Geräte die App schalten kann. */
function tuyaPruefen() {
  CacheService.getScriptCache().removeAll(['tuyaTok', 'tuyaDev']);
  try {
    var r = tuyaListe_();
    if (!r.set) throw new Error('Unter Projekteinstellungen, Skripteigenschaften fehlt TUYA_ID oder TUYA_SECRET.');
    Logger.log(r.dev.length ? 'Tuya ist verbunden. Schaltbar sind:\n\n' + r.dev.map(function (d) { return '• ' + d.n + (d.on ? '' : ' (gerade nicht erreichbar)'); }).join('\n') + (r.other ? '\n\nNicht dabei, weil weder Lampe noch Steckdose: ' + r.other : '')
      : 'Tuya antwortet, meldet aber keine Lampe oder Steckdose. Ist dein App-Konto im Tuya-Projekt unter „Devices“ verknüpft, und stimmt das Rechenzentrum?');
  } catch (x) { Logger.log('Es klappt noch nicht: ' + String(x && x.message || x)); }
}

function tuya_(b) {
  if (b.f === 'list') return tuyaListe_();
  if (b.f === 'put') return tuyaSchalten_(String(b.id || ''), String(b.c || ''), b.v);
  return { ok: false, code: 'format', msg: 'Unbekannte Anfrage' };
}
/** SHA-256 eines leeren Texts */
var LEER_ = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
function hex_(B) { return B.map(function (x) { return ('0' + (x & 255).toString(16)).slice(-2); }).join(''); }
function tuyaRuf_(method, path, q, body, tok) {
  var P = PropertiesService.getScriptProperties(), id = String(P.getProperty('TUYA_ID') || '').trim(), sec = String(P.getProperty('TUYA_SECRET') || '').trim(), host = TUYA_HOST_[String(P.getProperty('TUYA_REGION') || 'eu').trim().toLowerCase()];
  if (!host) throw new Error('TUYA_REGION muss eu, eu-w, us, us-e oder in sein.');
  // Unterschrift nach Tuyas Vorgabe: Parameter alphabetisch, noch nicht für die Adresse umgeschrieben
  var k = Object.keys(q || {}).sort(), text = body ? JSON.stringify(body) : '', t = String(Date.now()), U = Utilities.Charset.UTF_8;
  var plain = path + (k.length ? '?' + k.map(function (x) { return x + '=' + q[x]; }).join('&') : ''), url = path + (k.length ? '?' + k.map(function (x) { return x + '=' + encodeURIComponent(q[x]); }).join('&') : '');
  var sign = id + (tok || '') + t + method + '\n' + (text ? hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, U)) : LEER_) + '\n\n' + plain;
  var h = { client_id: id, sign: hex_(Utilities.computeHmacSha256Signature(sign, sec, U)).toUpperCase(), t: t, sign_method: 'HMAC-SHA256' }; if (tok) h.access_token = tok;
  var o = { method: method.toLowerCase(), headers: h, muteHttpExceptions: true, followRedirects: false }; if (body) { o.contentType = 'application/json'; o.payload = text; }
  var r, j; try { r = UrlFetchApp.fetch(host + url, o); } catch (x) { if (/permission|authoriz|berechtig|autoris/i.test(String(x && x.message || x))) throw new Error('Google fehlt noch die Erlaubnis. Starte im Google-Teil einmal tuyaPruefen.'); throw new Error('Tuya ist gerade nicht erreichbar.'); }
  try { j = JSON.parse(r.getContentText()); } catch (x) { throw new Error('Tuya antwortet unverständlich (' + r.getResponseCode() + ').'); }
  return j;
}
function tuyaMsg_(j) {
  var c = +j.code, m = String(j.msg || '');
  if (c === 1004 || c === 1005 || c === 2009) return 'Tuya lehnt die Zugangsdaten ab. Prüf TUYA_ID und TUYA_SECRET.';
  if (c === 2001) return 'Das Gerät ist gerade nicht erreichbar. Hat es Strom und WLAN?';
  if (c === 2007) return 'Tuya lässt Anfragen aus dieser Region nicht zu (Fehler 2007).';
  if (/expired/i.test(m) && c !== 1010) return 'Der kostenlose Tuya-Zugang ist abgelaufen. Verlängere ihn auf iot.tuya.com unter Cloud, My Services, IoT Core.';
  if (c === 28841004 || /quota/i.test(m)) return 'Das kostenlose Kontingent bei Tuya ist aufgebraucht. Tuya meldet: ' + m.slice(0, 150);
  if (c === 28841105) return 'Im Tuya-Projekt fehlt der Dienst „IoT Core“, oder er ist abgelaufen.';
  if (c === 1106) return 'Tuya erlaubt das für dieses Gerät nicht. Ist dein App-Konto im Tuya-Projekt verknüpft?';
  return 'Tuya meldet: ' + (m || 'Fehler').slice(0, 200) + ' (' + (j.code || '?') + ')';
}
/** Mit Zugangsmarke rufen. Sie gilt rund zwei Stunden und wird gemerkt, weil das kostenlose Kontingent begrenzt ist. */
function tuyaApi_(method, path, q, body) {
  var C = CacheService.getScriptCache(), id = String(PropertiesService.getScriptProperties().getProperty('TUYA_ID')).trim(), j;
  for (var n = 0; n < 2; n++) {
    var c = n ? null : JSON.parse(C.get('tuyaTok') || 'null'), tok = c && c.id === id ? c.tok : null;
    if (!tok) {
      j = tuyaRuf_('GET', '/v1.0/token', { grant_type: '1' }); if (!j.success) throw new Error(tuyaMsg_(j));
      tok = j.result.access_token; var s = Math.min(21600, (+j.result.expire_time || 0) - 120); if (s > 0) C.put('tuyaTok', JSON.stringify({ id: id, tok: tok }), s);
    }
    j = tuyaRuf_(method, path, q, body, tok);
    if (j.success) return j.result;
    if (+j.code !== 1010 && +j.code !== 1011) break; // nur bei abgelaufener Marke noch einmal
  }
  throw new Error(tuyaMsg_(j));
}
/** Schaltbare Geräte: { id, n: Name, k: lampe|dose, on: erreichbar, sw: [{ c: Schalter, v: an }] }. Sonst verlässt nichts von Tuya diesen Teil. */
function tuyaListe_() {
  var P = PropertiesService.getScriptProperties(); if (!P.getProperty('TUYA_ID') || !P.getProperty('TUYA_SECRET')) return { ok: true, set: false, dev: [], other: 0 };
  var all = [], q = { size: '50' }, r;
  for (var i = 0; i < 4; i++) { r = tuyaApi_('GET', '/v1.0/iot-01/associated-users/devices', q); all = all.concat(r.devices || []); if (!r.has_more || !r.last_row_key) break; q = { size: '50', last_row_key: r.last_row_key }; }
  var other = 0, dev = [], may = {};
  all.forEach(function (d) {
    var kind = TUYA_LAMP_.test(d.category) ? 'lampe' : TUYA_DOSE_.test(d.category) ? 'dose' : null;
    var sw = !kind ? [] : (d.status || []).filter(function (s) { return typeof s.value === 'boolean' && TUYA_CODE_[kind].test(s.code); }).map(function (s) { return { c: s.code, v: s.value }; });
    if (!sw.length) { other++; return; }
    may[d.id] = sw.map(function (s) { return s.c; }); dev.push({ id: String(d.id), n: String(d.name || 'Ohne Namen').slice(0, 80), k: kind, on: !!d.online, sw: sw });
  });
  dev.sort(function (a, b) { return a.n < b.n ? -1 : a.n > b.n ? 1 : a.id < b.id ? -1 : 1; });
  CacheService.getScriptCache().put('tuyaDev', JSON.stringify(may), 21600);
  return { ok: true, set: true, dev: dev, other: other };
}
function tuyaSchalten_(id, c, v) {
  if (!/^[A-Za-z0-9]{8,40}$/.test(id) || typeof v !== 'boolean') return { ok: false, code: 'format', msg: 'Ungültiger Schaltbefehl' };
  var ok = function (m) { return !!m && Object.prototype.hasOwnProperty.call(m, id) && m[id].indexOf(c) >= 0; }, may = JSON.parse(CacheService.getScriptCache().get('tuyaDev') || 'null');
  if (!ok(may)) { if (!tuyaListe_().set) throw new Error('Tuya ist noch nicht eingerichtet.'); may = JSON.parse(CacheService.getScriptCache().get('tuyaDev') || 'null'); }
  if (!ok(may)) return { ok: false, code: 'tuya', msg: 'Dieses Gerät lässt sich hier nicht schalten.' };
  if (tuyaApi_('POST', '/v1.0/iot-03/devices/' + id + '/commands', null, { commands: [{ code: c, value: v }] }) === false) throw new Error('Tuya hat den Befehl nicht angenommen.');
  return { ok: true };
}

// ------------------------------------------------------------------ Zugang für Claude (MCP über HTTP)
var S_ = { type: 'string' }, ING_ = { type: 'object', properties: { name: S_, menge: { type: 'number' }, einheit: S_, abteilung: { type: 'string', enum: FL_DEPTS_() }, hinweis: { type: 'string', description: 'Worauf beim Kauf zu achten ist, zum Beispiel kein Roggen' } }, required: ['name'] },
  DISH_ = { titel: S_, kcal: { type: 'number', description: 'pro Person' }, portionen: { type: 'number' }, rezept: { type: 'string', description: 'Titel eines Rezepts aus rezepte oder aus der App, dann zutaten weglassen' }, zutaten: { type: 'array', items: ING_ }, zubereitung: { type: 'array', items: S_ } };
function FL_DEPTS_() { return ['Obst & Gemüse', 'Kräuter', 'Kühlregal', 'Fleisch & Wurst', 'Tiefkühl', 'Trockenes & Konserven', 'Backen', 'Öl, Essig & Gewürze', 'Getränke', 'Drogerie & Haushalt', 'Sonstiges']; }
var TOOLS_ = [
  { name: 'uebersicht', description: 'Zeigt Termine, Essensplan, Speisekammer, Einkaufsliste, offene To-dos, Haushaltsaufgaben, Freunde und Verwandte (zuletzt gesehen oder gesprochen) und Hinweise der Familie. Zuerst aufrufen, bevor du etwas planst.', inputSchema: { type: 'object', properties: { tage: { type: 'integer', minimum: 1, maximum: 60, description: 'Tage ab heute, Standard 14' } } }, annotations: { readOnlyHint: true } },
  { name: 'essen_planen', description: 'Trägt Mahlzeiten in den Essensplan ein, auf Wunsch mit Rezepten, Kochtagen, Einkauf und Vorrat in einem Aufruf. Der Name der Mahlzeit ist frei, mehrere Einträge im selben Feld sind erlaubt. Ein Plan mit derselben id ersetzt seine frühere Fassung. Von Hand Eingetragenes bleibt stehen, außer vorhandene_ersetzen ist gesetzt. Mengen gelten für alle zusammen, die Speisekammer zieht die App selbst ab.', inputSchema: { type: 'object', properties: {
    id: { type: 'string', description: 'Kennung des Plans, bei Änderungen gleich lassen' }, personen: { type: 'number' },
    mahlzeiten: { type: 'array', items: { type: 'object', properties: Object.assign({ datum: { type: 'string', description: 'JJJJ-MM-TT' }, mahlzeit: { type: 'string', description: 'Frühstück, Mittag, Obst, Süßes, Snack, Abend oder ein eigener Name' }, variante: { type: 'string', description: 'Name dieser Fassung, wenn es alternativen gibt' }, alternativen: { type: 'array', items: { type: 'object', properties: Object.assign({ name: S_ }, DISH_), required: ['name'] } }, hinweis: S_ }, DISH_), required: ['datum', 'mahlzeit'] } },
    rezepte: { type: 'array', items: { type: 'object', properties: { titel: S_, portionen: { type: 'number' }, minuten: { type: 'number' }, kcal: { type: 'number', description: 'pro Portion' }, tags: { type: 'array', items: S_ }, quelle: S_, notiz: S_, zutaten: { type: 'array', items: ING_ }, schritte: { type: 'array', items: { type: 'object', properties: { abschnitt: S_, text: S_ }, required: ['text'] } } }, required: ['titel', 'zutaten'] } },
    kochen: { type: 'array', description: 'Nur wenn einmal für mehrere Mahlzeiten gekocht wird', items: { type: 'object', properties: { datum: { type: 'string', description: 'JJJJ-MM-TT' }, rezept: S_, portionen: { type: 'number' }, hinweis: S_ }, required: ['datum', 'rezept'] } },
    einkauf: { type: 'array', items: ING_, description: 'Gesamtbedarf, ohne die Speisekammer abzuziehen' }, vorrat: { type: 'array', items: ING_, description: 'Was vermutlich zu Hause ist' },
    zutaten_auf_einkaufsliste: { type: 'boolean' }, vorhandene_ersetzen: { type: 'boolean', description: 'Ersetzt auch von Hand Eingetragenes zur selben Zeit. Nur, wenn die Familie das möchte' } }, required: ['mahlzeiten'] }, annotations: { destructiveHint: true } },
  { name: 'einkauf_hinzufuegen', description: 'Setzt Sachen auf die Einkaufsliste. Gleiche Sachen mit gleicher Einheit werden zusammengezählt.', inputSchema: { type: 'object', properties: { sachen: { type: 'array', items: ING_ } }, required: ['sachen'] }, annotations: { destructiveHint: false } },
  { name: 'todo_hinzufuegen', description: 'Legt ein To-do an.', inputSchema: { type: 'object', properties: { titel: S_, faellig: { type: 'string', description: 'JJJJ-MM-TT' }, person: S_ }, required: ['titel'] }, annotations: { destructiveHint: false } },
  { name: 'abhaken', description: 'Hakt einen Eintrag der Einkaufsliste oder ein To-do ab. Die Kennung steht in der Übersicht.', inputSchema: { type: 'object', properties: { id: S_ }, required: ['id'] }, annotations: { destructiveHint: false } },
  { name: 'termin_anlegen', description: 'Legt einen Termin im Google Kalender an. Ohne Uhrzeit ist er ganztägig.', inputSchema: { type: 'object', properties: { titel: S_, datum: { type: 'string', description: 'JJJJ-MM-TT' }, von: { type: 'string', description: 'HH:MM' }, bis: { type: 'string', description: 'HH:MM' }, ort: S_, notiz: S_, kalender: { type: 'string', description: 'Name des Kalenders, sonst der Hauptkalender' } }, required: ['titel', 'datum'] }, annotations: { destructiveHint: false } }
];
function mcp_(b) {
  if (Array.isArray(b)) { var rs = b.map(mcpOne_).filter(Boolean); return rs.length ? json_(rs) : ContentService.createTextOutput(''); }
  var r = mcpOne_(b); return r ? json_(r) : ContentService.createTextOutput('');
}
function mcpOne_(m) {
  if (!m || m.id === undefined || m.id === null) return null; // Benachrichtigung
  var ok = function (x) { return { jsonrpc: '2.0', id: m.id, result: x }; };
  if (m.method === 'initialize') {
    var v = m.params && m.params.protocolVersion;
    return ok({ protocolVersion: /^202[4-9]-\d\d-\d\d$/.test(v) ? v : '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'Familie', version: '1.0.0' },
      instructions: 'Kalender, Essensplan, Einkaufsliste, To-dos und Haushalt einer Familie. Antworte auf Deutsch.' });
  }
  if (m.method === 'ping') return ok({});
  if (m.method === 'tools/list') return ok({ tools: TOOLS_ });
  if (m.method === 'tools/call') {
    try { return ok({ content: [{ type: 'text', text: tool_(m.params && m.params.name, m.params && m.params.arguments || {}) }] }); }
    catch (x) { return ok({ content: [{ type: 'text', text: 'Das hat nicht geklappt: ' + String(x && x.message || x) }], isError: true }); }
  }
  return { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Unbekannte Methode' } };
}
function neu_() { return Utilities.getUuid().replace(/-/g, ''); }
function person_(by, name) { var p = by.person.filter(function (x) { return FL.norm(x.name) === FL.norm(name); })[0]; return p ? p.id : null; }
function shopAdd_(by, list) {
  var ops = FL.mergeShop(by.shop, list).map(function (x) { return { id: x.id || neu_(), type: 'shop', data: x.data }; });
  return ops;
}
function tool_(name, a) {
  var by = all_(), t = FL.keyOf(new Date()), nm = function (id) { var p = by.person.filter(function (x) { return x.id === id; })[0]; return p ? p.name : null; };
  if (name === 'uebersicht') {
    var n = Math.max(1, Math.min(60, a.tage || 14)), c = ctx_(by, null), to = FL.addDays(t, n), names = {};
    calList_().forEach(function (k) { names[k.id] = k.name; });
    return JSON.stringify({ heute: t, wochentag: FL.WDL[FL.wday(t)], familie: by.person.map(function (p) { return p.name; }),
      termine: c.events.filter(function (e) { return FL.evTo(e) >= t && FL.evFrom(e) <= to; }).map(function (e) { return { titel: e.t, von: e.s, bis: e.e, ganztaegig: e.ad || undefined, ort: e.loc, kalender: names[e.cal], beruflich: FL.isWork(e, c.cfg) || undefined }; }),
      essen: by.meal.filter(function (m) { return m.date >= FL.addDays(t, -7) && m.date <= to; }).map(function (m) { return m.cook ? { datum: m.date, kochen: m.rt || m.title } : { datum: m.date, mahlzeit: FL.field(m), titel: m.title, kcal: m.kcal || undefined, varianten: m.vars ? m.vars.map(function (v) { return v.n; }) : undefined }; }),
      einkaufsliste: by.shop.filter(function (x) { return !x.done; }).map(function (x) { return { id: x.id, name: x.n, menge: FL.fmtQ(x.q, x.u) || undefined, hinweis: x.note || undefined, abteilung: x.d }; }),
      todos: by.todo.filter(function (x) { return !x.done; }).map(function (x) { return { id: x.id, titel: x.title, faellig: x.due || undefined, person: nm(x.who) || undefined }; }),
      haushalt: by.chore.map(function (x) { return { aufgabe: x.title, faellig: FL.choreDue(x), dran: nm(FL.choreWho(x)) || undefined }; }),
      freunde: by.friend.map(function (f) { var s = FL.seen(f, c.hist.concat(c.events), t); var k = FL.contact(f, c.hist.concat(c.events), t); return { name: f.name, familie: f.kind === 'fam' || undefined, zuletzt_gesprochen: k.last || undefined, wunschabstand_gespraech_tage: +f.talk || undefined, zuletzt: s.last, naechstes_treffen: s.next || undefined, wunschabstand_tage: +f.every || undefined }; }),
      speisekammer: FL.stockLines(by.stock),
      hinweise: FL.hints(c).map(function (h) { return h.title + '. ' + h.text + (h.slots ? ' ' + h.slots.map(function (s) { return s.day + ' ' + s.from; }).join(', ') : ''); }) });
  }
  if (name === 'essen_planen') {
    var src = {}; ['id', 'titel', 'personen', 'mahlzeiten', 'rezepte', 'kochen', 'einkauf', 'vorrat'].forEach(function (k) { if (a[k] != null) src[k] = a[k]; });
    var p = FL.parsePlan(src), shop = a.zutaten_auf_einkaufsliste != null ? !!a.zutaten_auf_einkaufsliste : !!(a.einkauf && a.einkauf.length);
    var r = FL.planImport({ today: t, now: Date.now(), meals: by.meal, recipes: by.recipe, shop: by.shop, stock: by.stock, persons: by.person.length || null }, p, { all: !!a.vorhandene_ersetzen, list: shop }, neu_);
    write_(r.ops); var stay = r.clash.filter(function (c) { return !c.on; });
    return r.meals.filter(function (m) { return !m.cook; }).length + ' Mahlzeiten eingetragen' + (r.recipes.some(function (x) { return x.take; }) ? ', dazu Rezepte' : '') + (shop ? ', ' + r.list.length + ' Sachen stehen auf der Einkaufsliste, die Speisekammer ist abgezogen' : '') + '.'
      + (shop && r.ask.length ? ' Bitte fragen, ob das noch da ist: ' + r.ask.map(function (x) { return x.n; }).join(', ') + '.' : '')
      + (stay.length ? ' Zur selben Zeit von Hand eingetragen und stehen geblieben: ' + stay.map(function (c) { return c.o.date + ' ' + FL.field(c.o) + ': ' + c.o.title; }).join('; ') + '. Ersetzen nur auf Wunsch mit vorhandene_ersetzen.' : '')
      + (r.warn.length ? ' ' + r.warn.join(' ') : '') + (p.bad.length ? ' Nicht lesbar: ' + p.bad.join(', ') + '.' : '');
  }
  if (name === 'einkauf_hinzufuegen') { var o2 = shopAdd_(by, (a.sachen || []).slice(0, 200).map(FL.ing)); write_(o2); return o2.length + ' Einträge auf der Einkaufsliste ergänzt.'; }
  if (name === 'todo_hinzufuegen') {
    var ti = FL.str(a.titel, 200); if (!ti) throw new Error('Titel fehlt');
    write_([{ id: neu_(), type: 'todo', data: { title: ti, due: a.faellig && FL.isDay(a.faellig) ? a.faellig : null, who: a.person ? person_(by, a.person) : null, done: false } }]); return 'To-do angelegt: ' + ti;
  }
  if (name === 'abhaken') {
    var x = by.shop.concat(by.todo).filter(function (y) { return y.id === a.id; })[0]; if (!x) throw new Error('Eintrag nicht gefunden');
    var ty = x.title ? 'todo' : 'shop', d = JSON.parse(JSON.stringify(x)); delete d.id; d.done = true; d.doneAt = Date.now();
    write_([{ id: x.id, type: ty, data: d }]); return 'Abgehakt: ' + (x.title || x.n);
  }
  if (name === 'termin_anlegen') {
    var cal = 'primary';
    if (a.kalender) { var hit = calList_().filter(function (k) { return k.rw && FL.norm(k.name) === FL.norm(a.kalender); })[0]; if (!hit) throw new Error('Kalender „' + a.kalender + '“ nicht gefunden oder nur lesbar'); cal = hit.id; }
    var bis = a.bis, d2 = a.datum;
    if (a.von && !bis) { var h = +a.von.slice(0, 2) + 1; bis = ('0' + h % 24).slice(-2) + a.von.slice(2); if (h > 23) d2 = FL.addDays(a.datum, 1); }
    evPut_({ id: neu_(), cal: cal, isNew: true, ev: { t: a.titel, d1: a.datum, d2: d2, t1: a.von, t2: bis, loc: a.ort, desc: a.notiz } });
    return 'Termin angelegt: ' + a.titel + ', ' + FL.wdm(a.datum) + (a.von ? ' ' + a.von : '');
  }
  throw new Error('Unbekanntes Werkzeug');
}

// ================= logic.js (gemeinsam mit der App) =================
/* Familie – Regeln für Hinweise, Wochenlast, Freunde, Essensplan und Schlafauswertung.
   Ohne Oberfläche: läuft im Browser, in Node (Tests) und in Google Apps Script (Morgenmail, Claude-Zugang).
   Tage sind Texte wie "2026-12-23" in Ortszeit. */
(function (root) {
  "use strict";
  const DAY = 864e5;
  const p2 = n => String(n).padStart(2, "0");
  const keyOf = d => d.getFullYear() + "-" + p2(d.getMonth() + 1) + "-" + p2(d.getDate());
  const utc = k => { const a = k.split("-").map(Number); return Date.UTC(a[0], a[1] - 1, a[2]); };
  const addDays = (k, n) => new Date(utc(k) + n * DAY).toISOString().slice(0, 10);
  const diff = (a, b) => Math.round((utc(b) - utc(a)) / DAY);          // Tage von a bis b
  const wday = k => (new Date(utc(k)).getUTCDay() + 6) % 7;            // 0 = Montag
  const monday = k => addDays(k, -wday(k));
  const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(utc(s)) && new Date(utc(s)).toISOString().slice(0, 10) === s;
  const WD = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
  const WDL = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
  const dm = k => { const a = k.split("-"); return +a[2] + "." + +a[1] + "."; };
  const wdm = k => WD[wday(k)] + ", " + dm(k);
  const span = (a, b) => a === b ? wdm(a) : wdm(a) + " bis " + wdm(b);

  const DEPTS = ["Obst & Gemüse", "Kräuter", "Kühlregal", "Fleisch & Wurst", "Tiefkühl", "Trockenes & Konserven",
    "Backen", "Öl, Essig & Gewürze", "Getränke", "Drogerie & Haushalt", "Sonstiges"];
  const SLOTS = ["Frühstück", "Mittag", "Snack", "Abend"];
  const WORK_WORDS = "konferenz, elternabend, elternsprechtag, korrektur, klassenarbeit, prüfung, dienstberatung, fortbildung, besprechung, meeting, dienstreise";

  // ---------------------------------------------------------------- Termine
  /** Termin: {id, cal, t, s, e, ad, loc, desc, rec}; ganztägig: s/e als Tag, e = Tag nach dem Ende (wie bei Google) */
  function evFrom(ev) { return ev.ad ? ev.s : keyOf(new Date(ev.s)); }
  function evTo(ev) {
    if (ev.ad) return ev.e > ev.s ? addDays(ev.e, -1) : ev.s;
    const s = new Date(ev.s), e = new Date(ev.e);
    return keyOf(e > s ? new Date(e - 1) : s);
  }
  const onDay = (ev, k) => evFrom(ev) <= k && evTo(ev) >= k;
  function dayEvents(events, k) {
    return events.filter(e => onDay(e, k)).sort((a, b) => (b.ad ? 1 : 0) - (a.ad ? 1 : 0) || new Date(a.s) - new Date(b.s) || (a.t < b.t ? -1 : 1));
  }
  const hours = ev => ev.ad ? 0 : Math.max(0, (new Date(ev.e) - new Date(ev.s)) / 36e5);

  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  /** kommt eines der Wörter als ganzes Wort (bzw. Wortanfang bei loose) vor? */
  function hasWord(text, words, loose) {
    const t = String(text || "").toLowerCase();
    return words.some(w => w && new RegExp("(^|[^\\p{L}\\p{N}])" + reEsc(w) + (loose ? "" : "($|[^\\p{L}\\p{N}])"), "u").test(t));
  }
  const words = s => String(s || "").toLowerCase().split(/[,;\n]/).map(x => x.trim()).filter(Boolean);

  function isWork(ev, cfg) {
    const c = cfg && cfg.cals && cfg.cals[ev.cal];
    if (c && c.work) return true;
    return hasWord(ev.t, words(cfg && cfg.workWords != null ? cfg.workWords : WORK_WORDS), true);
  }
  /** Wochenlast ab Montag: Zahl und Stunden beruflicher Termine, Abendtermine */
  function week(events, cfg, mon) {
    const sun = addDays(mon, 6), w = events.filter(e => evFrom(e) <= sun && evTo(e) >= mon && isWork(e, cfg));
    const h = w.reduce((a, e) => a + hours(e), 0);
    const eve = w.filter(e => !e.ad && (new Date(e.e).getHours() >= 19 || evTo(e) > evFrom(e))).length;
    const limit = Math.max(1, +(cfg && cfg.loadLimit) || 5);
    return { mon, sun, count: w.length, hours: Math.round(h * 10) / 10, evenings: eve, full: w.length >= limit || eve >= 3, list: w };
  }

  // ---------------------------------------------------------------- Freunde
  function friendWords(f) { return words(f.words).concat(words(f.name)); }
  /** Treffen aus Terminen (Name im Titel) und dem von Hand gesetzten Datum */
  function seen(f, events, today) {
    const ws = friendWords(f), set = {};
    events.forEach(e => { if (evFrom(e) <= today && hasWord(e.t, ws)) set[evFrom(e)] = 1; });
    if (f.last && f.last <= today) set[f.last] = 1;
    const days = Object.keys(set).sort();
    const gaps = days.slice(1).map((d, i) => diff(days[i], d)).filter(g => g > 1).slice(-6);
    const next = events.filter(e => evFrom(e) > today && hasWord(e.t, ws)).map(evFrom).sort()[0] || null;
    const last = days[days.length - 1] || null;
    return { last, since: last ? diff(last, today) : null, next, times: days.length,
      avg: gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length) : null };
  }

  /** Letzter Kontakt: ein Gespräch oder ein Treffen, je nachdem, was später war */
  function contact(f, events, today) {
    const s = seen(f, events, today), c = f.tlast && f.tlast <= today ? f.tlast : null, last = !s.last || (c && c > s.last) ? c : s.last, talk = +f.talk || 0, since = last ? diff(last, today) : null;
    return { last, since, met: !!last && last === s.last && last !== c, talk, due: !!talk && since != null && since >= talk, seen: s };
  }
  /** Viel gearbeitet in den letzten 7 Tagen? Minuten aus den Arbeitszeiten, sonst volle Woche im Kalender */
  function busyWeek(ctx) {
    const t = ctx.today, from = addDays(t, -6), min = (ctx.work || []).filter(w => (!ctx.me || w.who === ctx.me) && w.d >= from && w.d <= t && (w.b || w.min != null)).reduce((a, w) => a + workMin(w), 0);
    return { min, full: min >= 2400 || week(ctx.events || [], ctx.cfg, monday(t)).full };
  }

  /** freie Abende und Wochenend-Nachmittage der nächsten Wochen, gute zuerst */
  function freeSlots(ctx, n) {
    const out = [], today = ctx.today, weeks = {};
    for (let i = 2; i <= 30; i++) {
      const k = addDays(today, i), wd = wday(k), we = wd >= 5;
      const slots = we ? [["14:00", "17:00"], ["18:30", "21:30"]] : [["18:30", "21:00"]];
      const evs = dayEvents(ctx.events, k);
      if (evs.some(e => e.ad && !isBackground(e))) continue;
      const m = monday(k); weeks[m] = weeks[m] || week(ctx.events, ctx.cfg, m);
      const hard = (ctx.hard || []).some(h => h.from <= k && h.to >= k);
      const tomorrowWork = dayEvents(ctx.events, addDays(k, 1)).some(e => !e.ad && isWork(e, ctx.cfg) && new Date(e.s).getHours() < 9);
      slots.forEach(s => {
        const a = new Date(k + "T" + s[0]).getTime() - 36e5, b = new Date(k + "T" + s[1]).getTime() + 18e5;
        if (evs.some(e => !e.ad && new Date(e.s).getTime() < b && new Date(e.e).getTime() > a)) return;
        const score = i * 0.35 + (we ? 0 : wd === 4 ? 1 : 6) + (weeks[m].full ? 6 : 0) + (hard ? 14 : 0) + (tomorrowWork ? 3 : 0) + evs.length;
        out.push({ day: k, from: s[0], to: s[1], score, hard, full: weeks[m].full });
      });
    }
    out.sort((a, b) => a.score - b.score);
    const days = {}, r = [];
    out.forEach(s => { if (r.length < (n || 3) && !days[s.day]) { days[s.day] = 1; r.push(s); } });
    return r;
  }
  /** Ganztägiges, das keinen Tag blockiert */
  function isBackground(e) { return hasWord(e.t, ["geburtstag", "ferien", "feiertag", "müll", "abfall", "tonne", "kw", "namenstag"], true) || /geburtstag|ferien|tonne|müll/i.test(e.t) || !!e.bg; }

  // ---------------------------------------------------------------- Felder zum Ziehen auf einen Tag
  // [Schlüssel, Aufschrift, Titel, Wörter zum Wiedererkennen, Minuten, Uhrzeit werktags, Uhrzeit am Wochenende]
  const CHIPS = [
    ["shop", "Einkaufen", "Einkaufen", "einkaufen,einkauf,wocheneinkauf,supermarkt", 60, "17:00", "10:00"],
    ["friend", "Freunde", "", "", 150, "18:30", "15:00"], ["meal", "Essen"], ["todo", "To-do"],
    ["doc", "Arzt", "Arzttermin", "arzt,arzttermin,zahnarzt,kinderarzt,hausarzt,frauenarzt,augenarzt,hautarzt,ärztin,zahnärztin,kinderärztin,physio,physiotherapie,praxis", 60, "09:00", "10:00"],
    ["work", "Arbeit", "", "", 60, "09:00", "09:00"], ["sport", "Sport", "Sport", "sport,training,yoga,fitness,laufen,schwimmen,joggen,fußball,turnen,gym", 60, "18:00", "10:00"],
    ["bday", "Geburtstag", "Geburtstag "]];
  const hm2 = m => String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"), mins = s => +s.slice(0, 2) * 60 + +s.slice(3, 5);
  const isoHm = d => { const x = new Date(d); return hm2(x.getHours() * 60 + x.getMinutes()); };
  /** frühere Termine einheitlich: {d, t, at, min, loc, cal, rec}; hist und events überlappen sich, daher ohne Doppelte */
  function past(ctx) {
    const seen = {}, out = [];
    (ctx.events || []).map(e => ({ d: evFrom(e), t: e.t, at: e.ad ? null : isoHm(e.s), min: e.ad ? 0 : Math.round((new Date(e.e) - new Date(e.s)) / 6e4), loc: e.loc, cal: e.cal, rec: e.rec, bg: e.bg }))
      .concat((ctx.hist || []).map(e => ({ d: evFrom(e), t: e.t, at: e.at || null, min: e.min || 0, loc: e.loc, cal: e.cal, rec: e.rec })))
      .forEach(x => { const k = x.d + "|" + x.cal + "|" + norm(x.t) + "|" + x.at; if (x.t && !seen[k]) { seen[k] = 1; out.push(x); } });
    return out.sort((a, b) => a.d < b.d ? 1 : -1);
  }
  /** häufigster Wert; bei Gleichstand der neueste */
  function top(a) { const n = {}; let r; a.filter(x => x != null && x !== "").forEach(x => { n[x] = (n[x] || 0) + 1; }); a.forEach(x => { if (n[x] && (r === undefined || n[x] > n[r])) r = x; }); return r; }
  const chipOf = key => { const c = CHIPS.find(x => x[0] === key); return c ? { key: c[0], label: c[1], title: c[2], words: words(c[3]), min: c[4] || 60, wd: c[5], we: c[6] } : { key, label: key.slice(2), title: key.slice(2), own: true, min: 60, wd: "17:00", we: "10:00" }; };
  /** feste Felder, eigene Felder und bis zu drei Titel, die im Kalender oft einzeln eingetragen werden */
  function chips(ctx) {
    const cfg = ctx.cfg || {}, hide = cfg.chipsOff || [], own = (cfg.chipsOwn || []).map(x => "t:" + x), fix = CHIPS.map(c => c[0]), n = {}, fw = (ctx.friends || []).flatMap(friendWords), known = CHIPS.flatMap(c => words(c[3]));
    past(ctx).forEach(x => { if (x.rec || isBackground(x) || x.t.length > 24 || hasWord(x.t, known) || hasWord(x.t, fw) || own.some(o => norm(o.slice(2)) === norm(x.t))) return; const k = norm(x.t); (n[k] = n[k] || { t: x.t, d: {} }).d[x.d] = 1; });
    const often = Object.keys(n).map(k => ({ t: n[k].t, c: Object.keys(n[k].d).length })).filter(x => x.c >= 3).sort((a, b) => b.c - a.c).slice(0, 3).map(x => "t:" + x.t);
    return fix.concat(own, often).filter(k => !hide.includes(k)).map(chipOf);
  }
  /** Vorschlag für einen Termin: übliche Uhrzeit, Dauer, Ort und Kalender, auf eine freie Zeit gelegt. now nur zum Testen. */
  function suggest(ctx, chip, day, now) {
    const cfg = ctx.cfg || {}, t = ctx.today, we = wday(day) >= 5, P = past(ctx), why = [], r = { t: chip.title, d1: day, d2: day };
    let S;
    if (chip.key === "friend") {
      const h = P.map(x => ({ t: x.t, s: x.d, e: x.d, ad: true })), F = (ctx.friends || []).map(f => { const s = seen(f, h, t); return { f, s, r: s.next || +f.every === 0 ? -1 : s.since == null ? 0.9 : s.since / (+f.every || 42) }; }).sort((a, b) => b.r - a.r);
      r.names = F.map(x => "Treffen mit " + x.f.name);
      if (F.length && F[0].r >= 0) { r.t = r.names[0]; why.push(F[0].s.since == null ? "Mit " + F[0].f.name + " ist noch kein Treffen eingetragen." : F[0].f.name + " habt ihr seit " + ago(F[0].s.since) + " nicht gesehen."); }
      else r.t = F.length ? "" : "Treffen mit ";
      S = P.filter(x => hasWord(x.t, (ctx.friends || []).flatMap(friendWords)));
    } else if (chip.key === "work") S = P.filter(x => isWork(x, cfg));
    else S = P.filter(x => chip.own ? norm(x.t) === norm(chip.title) : hasWord(x.t, chip.words));
    if (!r.names) r.names = [...new Set(S.map(x => x.t))].slice(0, 12);
    if (chip.key === "bday") { r.t1 = ""; r.t2 = ""; r.r = "YEARLY"; r.names = []; return Object.assign(r, { why: "Ganztägig und jedes Jahr wieder." }); }
    const T = S.filter(x => x.at), same = T.filter(x => wday(x.d) === wday(day)), kind = T.filter(x => (wday(x.d) >= 5) === we);
    const use = same.length >= 2 ? same : kind.length ? kind : [], at = top(use.map(x => x.at)), len = top(T.map(x => x.min).filter(x => x > 0 && x <= 720)) || chip.min;
    if (S.length >= 2 && chip.key !== "friend" && chip.key !== "work") { const m = top(S.map(x => x.t)); if (chip.key === "shop" || chip.own) r.t = m; }
    if (at && use.length >= 2) why.push("Sonst macht ihr das " + (use === same ? WDL[wday(day)].toLowerCase() + "s" : we ? "am Wochenende" : "unter der Woche") + " meist um " + at + " Uhr.");
    const nm = norm(r.t), L1 = S.filter(x => x.loc && (chip.key === "shop" || norm(x.t) === nm)); r.loc = top(L1.map(x => x.loc)) || ""; r.cal = top(S.map(x => x.cal)) || "";
    // freie Zeit suchen: eigene und gemeinsame Termine zählen
    const cw = c => ((cfg.cals || {})[c] || {}).who, busy = dayEvents(ctx.events || [], day).filter(e => !e.ad && (!ctx.me || !cw(e.cal) || cw(e.cal) === ctx.me)).map(e => [evFrom(e) < day ? 0 : mins(isoHm(e.s)), evTo(e) > day ? 1440 : mins(isoHm(e.e)), e.t]);
    const want = mins(at || (we ? chip.we : chip.wd)), N = now || new Date(), first = day === keyOf(N) ? Math.ceil((N.getHours() * 60 + N.getMinutes() + 1) / 30) * 30 : 0;
    const free = m => m >= first && m + len <= 1439 && !busy.some(b => b[0] < m + len && b[1] > m); let m = want;
    if (!free(want)) {
      let f = null; for (let d = 30; d <= 780 && f == null; d += 30) f = [want + d, want - d].find(x => x >= 480 && x + len <= 1320 && free(x));
      const b = busy.find(x => x[0] < want + len && x[1] > want);
      if (f != null) { m = f; why.push(b ? "Um " + hm2(want) + " Uhr steht schon „" + b[2] + "“ an, deshalb " + hm2(f) + " Uhr." : "Die nächste freie Zeit ist " + hm2(f) + " Uhr."); }
      else { m = Math.min(Math.max(want, first), 1439 - 30); why.push(b ? "Achtung, zu dieser Zeit steht schon „" + b[2] + "“ an." : "Heute ist es dafür schon spät."); }
    }
    r.t1 = hm2(m); r.t2 = hm2(Math.min(1439, m + len));
    if (chip.key === "shop") { const o = (ctx.shop || []).filter(x => !x.done).length; if (o) why.push(o === 1 ? "Auf der Liste steht eine Sache." : "Auf der Liste stehen " + o + " Sachen."); if (wday(day) === 6) why.push("Sonntags haben die meisten Läden zu."); }
    if ((ctx.hard || []).some(h => h.pid === ctx.me && h.from <= day && h.to >= day)) why.push("An dem Tag könnte es dir nicht so gut gehen (geschätzt).");
    r.why = why.join(" "); return r;
  }
  /** Gericht, das es öfter gab und lange nicht mehr */
  function suggestMeal(ctx, day) {
    const M = (ctx.meals || []).filter(m => !m.cook), used = M.filter(m => m.date === day).map(m => m.slot), slot = ["Abend", "Mittag", "Frühstück", "Snack"].find(s => !used.includes(s)) || "Abend", D = {};
    M.filter(m => m.slot === slot).forEach(m => { const k = norm(m.title), g = Math.abs(diff(m.date, day)), o = D[k] = D[k] || { m, n: 0, near: 1e9, last: "" }; o.n++; o.near = Math.min(o.near, g); if (m.date > o.last) { o.last = m.date; o.m = m; } });
    const c = Object.keys(D).map(k => D[k]).filter(o => o.near >= 10).sort((a, b) => b.n - a.n || b.near - a.near)[0];
    return { slot, meal: c ? c.m : null, why: c ? "Vorschlag: " + c.m.title + " gab es zuletzt vor " + ago(Math.max(1, diff(c.last, day))) + "." : "" };
  }

  // ---------------------------------------------------------------- Speisekammer
  const PLACES = ["Kühlschrank", "Gefrierfach", "Vorrat"];
  /* Richtwerte: [Wörter, kcal je 100 g oder ml, g je Stück, g je Packung, Ort, Abteilung]. Das längste passende Wort gewinnt. */
  const FOOD = [
    ["milch,h-milch,vollmilch,frischmilch,weidemilch,landmilch,alpenmilch", 57, 0, 1000, 0, 2], ["hafermilch,haferdrink,mandeldrink,sojadrink", 42, 0, 1000, 2, 8], ["buttermilch", 37, 0, 500, 0, 2], ["joghurt,jogurt,joghurt natur", 64, 0, 500, 0, 2], ["fruchtjoghurt", 95, 0, 150, 0, 2], ["skyr", 63, 0, 450, 0, 2], ["quark,magerquark", 70, 0, 500, 0, 2],
    ["butter", 740, 0, 250, 0, 2], ["margarine", 700, 0, 500, 0, 2], ["sahne,schlagsahne", 300, 0, 200, 0, 2], ["schmand,creme fraiche", 270, 0, 200, 0, 2], ["frischkäse", 250, 0, 200, 0, 2], ["käse,gouda,emmentaler,edamer,cheddar,bergkäse,reibekäse", 360, 0, 200, 0, 2], ["mozzarella", 250, 0, 125, 0, 2], ["feta,hirtenkäse", 260, 0, 200, 0, 2], ["parmesan,grana padano", 400, 0, 200, 0, 2], ["camembert,brie", 300, 0, 200, 0, 2],
    ["eier,ei", 140, 60, 0, 0, 2], ["tofu", 130, 0, 200, 0, 2], ["pudding", 110, 0, 200, 0, 2], ["hummus", 280, 0, 200, 0, 2],
    ["hackfleisch,hack", 240, 0, 500, 0, 3], ["rinderhack", 220, 0, 500, 0, 3], ["hähnchen,hähnchenbrust,hühnerbrust,pute,putenbrust,geflügel", 110, 0, 400, 0, 3], ["schnitzel,schwein", 130, 0, 400, 0, 3], ["steak,rind,gulasch", 150, 0, 400, 0, 3], ["wurst,salami", 380, 0, 100, 0, 3], ["bratwurst,wiener,würstchen", 280, 80, 0, 0, 3], ["schinken", 120, 0, 150, 0, 3], ["speck,bacon", 350, 0, 150, 0, 3], ["lachs", 200, 0, 250, 0, 3], ["räucherlachs", 180, 0, 200, 0, 3], ["fisch,forelle,kabeljau,seelachs", 90, 0, 300, 0, 3], ["thunfisch", 115, 0, 150, 2, 5],
    ["apfel,äpfel", 54, 160, 0, 2, 0], ["banane,bananen", 90, 120, 0, 2, 0], ["birne,birnen", 57, 170, 0, 2, 0], ["orange,orangen,apfelsine", 47, 180, 0, 2, 0], ["mandarine,mandarinen,clementine,clementinen", 50, 70, 0, 2, 0], ["zitrone,zitronen,limette,limetten", 35, 80, 0, 2, 0], ["kiwi", 60, 80, 0, 2, 0], ["trauben,weintrauben", 70, 0, 500, 0, 0], ["erdbeeren,erdbeere", 33, 0, 500, 0, 0], ["heidelbeeren,himbeeren,beeren,brombeeren", 45, 0, 200, 0, 0], ["mango", 60, 300, 0, 2, 0], ["ananas", 55, 1000, 0, 2, 0], ["melone,wassermelone", 35, 0, 1500, 0, 0], ["avocado", 160, 170, 0, 2, 0], ["pfirsich,nektarine,pflaume", 45, 110, 0, 2, 0],
    ["tomate,tomaten,rispentomaten,strauchtomaten,cherrytomaten", 18, 90, 0, 2, 0], ["gurke,salatgurke", 12, 400, 0, 0, 0], ["paprika", 30, 160, 0, 0, 0], ["salat,eisbergsalat,kopfsalat,feldsalat,rucola", 14, 300, 0, 0, 0], ["kartoffel,kartoffeln", 73, 90, 0, 2, 0], ["süßkartoffel,süßkartoffeln", 86, 250, 0, 2, 0], ["zwiebel,zwiebeln", 40, 90, 0, 2, 0], ["knoblauch", 140, 40, 0, 2, 0], ["möhre,möhren,karotte,karotten", 36, 80, 0, 0, 0], ["brokkoli,broccoli", 34, 500, 0, 0, 0], ["blumenkohl", 25, 900, 0, 0, 0], ["zucchini", 19, 220, 0, 0, 0], ["aubergine", 24, 300, 0, 0, 0], ["lauch,porree", 30, 200, 0, 0, 0], ["spinat", 23, 0, 450, 0, 0], ["champignon,champignons,pilze", 22, 0, 250, 0, 0], ["kürbis,hokkaido", 45, 1000, 0, 2, 0], ["kohl,weißkohl,rotkohl,wirsing", 27, 1000, 0, 0, 0], ["ingwer", 80, 80, 0, 2, 0], ["sellerie", 20, 500, 0, 0, 0], ["radieschen", 15, 0, 150, 0, 0],
    ["basilikum,petersilie,schnittlauch,dill,koriander,minze", 35, 25, 0, 0, 1],
    ["nudeln,spaghetti,penne,fusilli,pasta,makkaroni,tagliatelle", 355, 0, 500, 2, 5], ["tortellini,gnocchi", 200, 0, 500, 0, 2], ["reis,basmatireis,risottoreis", 350, 0, 1000, 2, 5], ["couscous,bulgur", 350, 0, 500, 2, 5], ["linsen,rote linsen", 330, 0, 500, 2, 5], ["kidneybohnen,bohnen,kichererbsen", 105, 0, 250, 2, 5], ["mais", 85, 0, 285, 2, 5], ["erbsen", 75, 0, 450, 1, 4], ["haferflocken", 370, 0, 500, 2, 5], ["müsli", 370, 0, 500, 2, 5], ["cornflakes", 375, 0, 375, 2, 5],
    ["passierte tomaten,tomaten passiert,gehackte tomaten,dosentomaten,tomaten gehackt", 24, 0, 400, 2, 5], ["tomatenmark", 85, 0, 200, 2, 5], ["pesto", 450, 0, 190, 2, 5], ["kokosmilch", 180, 0, 400, 2, 5], ["suppe,eintopf", 50, 0, 400, 2, 5], ["ketchup", 105, 0, 500, 0, 7], ["senf", 90, 0, 200, 0, 7], ["mayonnaise,mayo", 690, 0, 250, 0, 7],
    ["brot,vollkornbrot,mischbrot", 230, 0, 750, 2, 6], ["toast,toastbrot", 260, 0, 500, 2, 6], ["brötchen,semmel,semmeln", 270, 60, 0, 2, 6], ["baguette", 260, 250, 0, 2, 6], ["wrap,wraps,tortilla", 300, 60, 0, 2, 6], ["knäckebrot", 350, 0, 250, 2, 6], ["mehl,weizenmehl,dinkelmehl", 345, 0, 1000, 2, 6], ["zucker", 400, 0, 1000, 2, 6], ["hefe", 100, 42, 0, 0, 6], ["marmelade,konfitüre,erdbeerkonfitüre", 250, 0, 450, 2, 6], ["honig", 310, 0, 500, 2, 6], ["nutella,nuss-nougat", 540, 0, 450, 2, 6], ["erdnussbutter,erdnussmus", 610, 0, 350, 2, 6],
    ["öl,olivenöl,rapsöl,sonnenblumenöl", 880, 0, 750, 2, 7], ["essig,balsamico", 60, 0, 500, 2, 7], ["salz", 0, 0, 500, 2, 7], ["pfeffer,curry,zimt,gewürz", 280, 0, 40, 2, 7],
    ["schokolade,schoko", 540, 0, 100, 2, 6], ["chips", 530, 0, 175, 2, 5], ["kekse,butterkeks", 460, 0, 200, 2, 6], ["gummibärchen,fruchtgummi", 340, 0, 200, 2, 6], ["nüsse,mandeln,walnüsse,cashew,haselnüsse", 620, 0, 200, 2, 6], ["erdnüsse", 600, 0, 200, 2, 6],
    ["pizza", 240, 0, 350, 1, 4], ["pommes", 150, 0, 750, 1, 4], ["fischstäbchen", 200, 0, 450, 1, 4], ["eis,eiscreme,speiseeis", 200, 0, 900, 1, 4],
    ["wasser,mineralwasser,sprudel", 0, 0, 1500, 2, 8], ["saft,apfelsaft,orangensaft", 45, 0, 1000, 2, 8], ["cola,limo,limonade,fanta,sprite", 42, 0, 1000, 2, 8], ["bier", 42, 0, 500, 2, 8], ["wein,rotwein,weißwein,sekt", 80, 0, 750, 2, 8], ["kaffee", 0, 0, 500, 2, 8], ["tee", 0, 0, 40, 2, 8], ["kakao", 370, 0, 400, 2, 8]];
  const NONFOOD = /spuelm|spülm|waschm|weichsp|kuechenr|küchenr|toilettenp|klopap|taschent|muellb|müllb|zahnp|zahnb|shampoo|duschg|seife|reinig|batterie|zeitschrift|zeitung|blumen|windel|serviett|alufol|frischhalt|backpapier|deo\b|katzenf|hundef|tragetasche|tuete|tüte|kerze|gl(?:ü|ue)hb|lampe|handt(?:u|ü)ch|schwamm|putzt|(?:zahn|hand|sonnen|wund|gesichts)creme|feuchtt|damenb|tampon|rasier|make-?up|wimpern|nagellack|parf(?:u|ü)m|stift|schulheft|kleber\b|klebest|klebeb|geschirr|besteck|satinhaube|nagelb(?:u|ü)rste|haarspray|backpapier|pappbecher|pappteller|socken|strumpf|shirt|unterw(?:ä|ae)sche|(?:\b|grill|brat|guss)pfanne\b|geschenkp|gru(?:ß|ss)kart|katzenst|spielzeug/i;
  /** Umlaute, Groß- und Kleinschreibung und Zeichen angleichen */
  const fold = s => String(s == null ? "" : s).toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, " ").trim();
  const FOODK = FOOD.flatMap(f => f[0].split(",").map(w => ({ w, k: fold(w), f }))).sort((a, b) => b.k.length - a.k.length);
  function food(n) {
    const x = " " + fold(n) + " "; let h = FOODK.find(e => x.includes(" " + e.k + " "));
    if (!h) h = FOODK.find(e => e.k.length >= 5 && x.includes(e.k)) || FOODK.find(e => e.k.length === 4 && new RegExp(e.k + "\\b").test(x)); // Butterkäse, Vollkornnudeln
    if (!h) return null; const f = h.f, tk = /\b(tk|tiefkuehl|gefroren|frozen)/.test(x);
    return { word: h.w, k: f[1], piece: f[2], pack: f[3], place: PLACES[tk ? 1 : f[4]], d: tk ? "Tiefkühl" : DEPTS[f[5]] };
  }
  const GRAM = { g: 1, kg: 1000, ml: 1, l: 1000, dl: 100, cl: 10, el: 15, tl: 5 }, r2 = x => Math.round(x * 100) / 100;
  const isWeight = u => GRAM[norm(u)] !== undefined;
  /** Menge in Gramm oder Milliliter; g = Inhalt je Stück oder Packung */
  const grams = (q, u, g) => q == null ? null : isWeight(u) ? q * GRAM[norm(u)] : g ? q * g : null;
  const kcalOf = (x, q) => { const g = grams(q, x.u, x.g); return g == null || x.k == null ? null : Math.round(g * x.k / 100); };
  /** Vorratseintrag mit Richtwerten ergänzen */
  function stockItem(z) {
    const f = food(z.n), u = str(z.u, 20), q = num(z.q), piece = !isWeight(u), F = f || {};
    return { n: str(z.n, 80), q: q == null ? 1 : r2(q), u: u || (F.piece ? "Stück" : "Packung"), g: piece ? z.g || (/^(st|stk|stück)$/i.test(u || (F.piece ? "Stück" : "")) ? F.piece || F.pack : F.pack || F.piece) || null : null, k: z.k != null ? z.k : f ? F.k : null, place: PLACES.includes(z.place) ? z.place : F.place || "Vorrat", d: z.d && z.d !== "Sonstiges" ? z.d : F.d || "Sonstiges", exp: z.exp || null, c: z.c || null, day: z.day || null };
  }
  const nice = s => s.replace(/[.:](?=\s)/g, "").replace(/[A-ZÄÖÜ]{2,}/g, w => w[0] + w.slice(1).toLowerCase());
  function cleanName(s) {
    let n = s.replace(/^[^A-Za-zÄÖÜäöüß]+/, "").replace(/\b(ja!?|g&g|gut\s*&\s*günstig|k-classic|k-bio|milbona|rewe beste wahl|rewe bio|edeka bio|edeka|milsani|gem\.?)(?=\s)\s*/gi, " ").replace(/[|{}\[\]_~©®«»“”"'`]+/g, " ").replace(/\s+/g, " ").replace(/[\s.,:;=\-–*]+$/, "").trim();
    n = nice(n); const f = food(n); // SPUELMITTEL, Haehnchenbrust: Umlaute aus bekannten Wörtern zurückholen
    if (f && /ä|ö|ü|ß/.test(f.word)) n = n.split(" ").map(w => fold(w) === fold(f.word) ? f.word[0].toUpperCase() + f.word.slice(1) : w).join(" ");
    return n.replace(/^Tk\b/, "TK").replace(/ueck/g, "ück").replace(/uess/g, "üss").replace(/([Ss]p)uel/g, "$1ül").replace(/([Kk])uech/g, "$1üch").replace(/konfituere/i, "konfitüre").replace(/([Hh])aehn/g, "$1ähn").replace(/([Bb]r)oet/g, "$1öt").replace(/kaese/g, "käse").replace(/Kaese/g, "Käse").replace(/([Mm])ue(s|h)/g, "$1ü$2").replace(/([Gg]em)ue/g, "$1ü").slice(0, 80);
  }
  /** ein einzelner falsch gelesener Buchstabe in einem bekannten Wort: Mackfleisch → Hackfleisch */
  function near(n) {
    const off = (a, b) => { let i = 0, j = a.length, k = b.length; while (i < j && i < k && a[i] === b[i]) i++; while (j > i && k > i && a[j - 1] === b[k - 1]) { j--; k--; } return Math.max(j - i, k - i); };
    return n.split(" ").map(w => { const x = fold(w); if (x.length < 6) return w; const h = FOODK.find(e => e.k.length >= 6 && Math.abs(e.k.length - x.length) < 2 && off(x, e.k) === 1); return h ? h.w[0].toUpperCase() + h.w.slice(1) : w; }).join(" ");
  }
  const STORES = ["Rewe", "Edeka", "Lidl", "Aldi", "Penny", "Netto", "Kaufland", "Norma", "dm", "Rossmann", "Denns", "Alnatura", "tegut", "Globus", "Marktkauf"];
  const SKIP = /pfand|leergut|rabatt|preisvorteil|coupon|gutschein|payback|bonus|nachlass|treue|ersparnis|\buid\b|\bust\b|\btel\b|filiale|bediener|kasse|markt\s*:|oeffnungs|öffnungs|str\.|strasse|straße|^\W*\S{0,3}\W*\d{5}\s/i;
  const ENDS = /^\W*(?:\S{1,3}\s+){0,2}(summe|su[mn]me|zu\s*zahlen|zuzahlen|gesamt|total|betrag|endsumme|zwischensumme)\b/i;
  /** Text eines Kassenbons in Produkte zerlegen. alias: gelernte Korrekturen [{raw, n, …}]. Unsicheres wird mit chk markiert. */
  function parseReceipt(txt, alias) {
    const out = [], L0 = String(txt || "").split(/\r?\n/), r = { store: "", date: null, total: null, items: out }, A = alias || [];
    const s = L0.slice(0, 12).join(" ") + " " + L0.slice(-8).join(" "); r.store = STORES.find(x => new RegExp("(^|[^a-zäöü])" + x + "([^a-zäöü]|$)", "i").test(s)) || "";
    const dm2 = String(txt || "").match(/\b([0-3]?\d)\.([01]?\d)\.(20\d\d|\d\d)\b/); if (dm2) { const k = (dm2[3].length === 2 ? "20" : "") + dm2[3] + "-" + dm2[2].padStart(2, "0") + "-" + dm2[1].padStart(2, "0"); if (isDay(k)) r.date = k; }
    const price = l => { const m = [...l.matchAll(/(-?)\s?(\d{1,3})\s?[,.]\s?(\d{2})(?!\d{2})/g)]; if (!m.length) return null; const x = m[m.length - 1], e = x[2].length === 3 ? x[2].slice(-1) : x[2]; return { c: (x[1] ? -1 : 1) * (+e * 100 + +x[3]), at: x.index, end: x.index + x[0].length }; };
    let done = false;
    for (const l0 of L0) {
      const l = l0.trim(); if (!l) continue;
      if (ENDS.test(l)) { const p = price(l); if (p && r.total == null && !/zwischen/i.test(l)) r.total = p.c; if (!/zwischen/i.test(l)) done = true; continue; }
      if (done) continue;
      const last = out[out.length - 1];
      // Zusatzzeile zur vorigen Ware: "0,618 kg x 2,99 EUR/kg" oder "2 Stk x 1,19"
      const kg = l.match(/(\d{1,2}[,.]\d{3})\s*k[gq]/i); if (kg && !/[a-zäöü]{4,}/i.test(l.slice(0, kg.index))) { if (last) {
        let q = Math.round(num(kg[1]) * 1000); const e = l.slice(kg.index + kg[0].length).match(/(\d{1,3})\s?[,.]\s?(\d{2})/), per = e ? +e[1] * 100 + +e[2] : 0;
        // Gegenprobe mit dem Preis: aus 0,956 wird leicht 9,956
        if (per && last.c && Math.abs(q * per / 1000 - last.c) > 2) { const w = Math.round(last.c / per * 1000); if (w % 1000 === q % 1000 || Math.abs(w % 1000 - q % 1000) < 6) q = w; else last.chk = true; }
        if (per && !last.c) last.c = Math.round(q * per / 1000); last.q = q; last.u = "g"; last.g = null; } continue; }
      const st = l.match(/^\W*(?:\S{1,3}\s+)?(\d{1,2})\s*(?:st(?:k|ck|ück)?\.?\s*)?[x×*]\s*\d{1,3}\s?[,.]\s?\d{2}/i); if (st && !/[a-zäöü]{5,}/i.test(l)) { if (last && !last.multi) { last.q = r2(last.q * +st[1]); last.multi = true; } continue; }
      if (SKIP.test(l)) continue;
      let p = price(l); if (p && p.c <= 0) continue;
      if (!p) { if (!food(l) || !/\S\s{2,}\S|\d/.test(l)) continue; p = { c: null, at: (l.search(/\s{2,}/) + 1 || l.length + 1) - 1 }; } // bekannte Ware, Preis unleserlich
      let n = l.slice(0, p.at), mul = 1; const m2 = n.match(/(\d{1,3}[,.]\d{2})\s*[x×*]{1,2}\s*(\d{1,2})\W*$/i) || n.match(/()\b(\d{1,2})\s*[x×*]\s*(?:\d{1,3}[,.]\d{2})?\W*$/i); const vol = m2 && n.match(/(\d{1,2})\s*[x×]\s*(\d)[,.](\d)1\W*$/i); // "6x1,5l" als "6x1,51" gelesen: dann passt der Preis nicht
      if (m2 && !(vol && p.c != null && Math.abs(vol[1] * (vol[2] + vol[3] + "1") - p.c) > 2)) { mul = +m2[2] || 1; n = n.slice(0, m2.index); }
      n = n.replace(/\s{2,}\W*\S{0,2}\W*$/, "").replace(/^\W*(?:\d{1,3}\S?\W+|\S\s+)(?=\S{3})/, m => /^\W*\d+\s*(er|x)/i.test(m) ? m : "").trim();
      // Inhalt: 500G, 1,5L, 6x1,5l, 10ER; die Erkennung liest G gern als 6
      let q = null, u = ""; const s6 = n.match(/^(.*[a-zäöü.%!].*?)\s(\d{2,3}[05])6\W*$/i); if (s6) n = s6[1] + " " + s6[2] + "g"; n = n.replace(/([x×]\s*\d[,.]\d)1(?=\W|$)/i, "$1l");
      const w = n.match(/(?:(\d{1,2})\s*[x×]\s*)?(\d{1,4}(?:[,.]\d{1,3})?)\s*(kg|g|ml|cl|l|I|1)(?=\W|$)(?!\s*%)/i), er = n.match(/\b(\d{1,2})\s*(?:er|st(?:k|ück|ueck)?)\b/i);
      if (w && !(/^[I1]$/.test(w[3]) && !w[1])) { u = /^[I1]$/.test(w[3]) ? "l" : w[3].toLowerCase(); q = num(w[2]) * (w[1] ? +w[1] : 1); n = n.slice(0, w.index) + n.slice(w.index + w[0].length); } else if (er) { q = +er[1]; u = "Stück"; n = n.replace(er[0], " "); }
      const raw = fold(n), nm0 = cleanName(n), name = food(nm0) ? nm0 : near(nm0); if (raw.replace(/[^a-z]/g, "").length < 3) continue;
      const a = A.find(x => x.raw === raw), it = stockItem({ n: a ? a.n : name, q: (q == null ? 1 : q) * mul, u: u || a && a.u || "", g: a && a.g, k: a ? a.k : null, place: a && a.place, d: a && a.d, c: p.c });
      out.push(Object.assign(it, { raw, src: l.slice(0, 80), multi: mul > 1, take: a ? !a.skip : !NONFOOD.test(n), chk: !a && (!food(name) || name !== nm0 || p.c == null) }));
    }
    out.forEach(x => { delete x.multi; }); return r;
  }
  /** Antwort von Claude zum Bon */
  function parseBon(src, alias) {
    const t = String(src || ""), m = t.match(/```(?:json)?\s*([\s\S]*?)```/), s = m ? m[1] : t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1); let o;
    try { o = JSON.parse(s); } catch (e) { throw new Error("Im Text steckt kein lesbarer Bon. Kopiere bitte die ganze Antwort von Claude."); }
    const P = o && Array.isArray(o.produkte) ? o.produkte.slice(0, 200) : []; if (!P.length) throw new Error("In der Antwort stehen keine Produkte.");
    const A = alias || [], eur = v => typeof v === "number" ? Math.round(v * 100) : cents(v);
    return { store: str(o.laden, 40), date: isDay(o.datum) ? o.datum : null, total: eur(o.summe), items: P.filter(x => x && str(x.name, 1)).map(x => { const raw = fold(x.name), a = A.find(y => y.raw === raw), kc = num(x.kcal_pro_100g); return Object.assign(stockItem({ n: a ? a.n : x.name, q: num(x.menge), u: x.einheit, g: num(x.gramm_je_stueck) || a && a.g, k: a ? a.k : kc != null && kc >= 0 && kc <= 900 ? kc : null, place: a ? a.place : x.ort, c: eur(x.preis) }), { raw, src: str(x.name, 80), take: a ? !a.skip : x.lebensmittel !== false, chk: false }); }) };
  }
  /** passender Vorrat zu einer Zutat: erst gleicher Name, dann enthaltene Wörter; zuerst, was bald abläuft */
  const GENERIC = ["milch", "kaese", "nudeln", "reis", "tomate", "tomaten", "brot", "saft", "wasser", "salat", "oel", "nuesse"]; // "Käse" auf der Liste passt zu Gouda im Vorrat, umgekehrt nicht
  function findStock(stock, n) {
    const x = fold(n), C = ware(n).crit.join(); if (!x) return null; const S = (stock || []).filter(s => s.q > 0 && ware(s.n, s.note).crit.join() === C).sort((a, b) => (a.exp || "9") < (b.exp || "9") ? -1 : 1), stem = w => w.replace(/(en|n|e|s)$/, "");
    return S.find(s => fold(s.n) === x) || S.find(s => fold(s.n).split(" ").map(stem).join(" ") === x.split(" ").map(stem).join(" ")) || S.find(s => { const y = fold(s.n).split(" ").map(stem), z = x.split(" ").map(stem); return z.every(w => w.length > 2 && y.includes(w)) || y.every(w => w.length > 2 && z.includes(w)); }) || (GENERIC.includes(x) && S.find(s => { const f = food(s.n), g = f && FOODK.find(e => e.w === f.word); return g && g.f[0].split(",").some(w => fold(w) === x); })) || null;
  }
  /** Menge einer Zutat in die Einheit des Vorrats umrechnen, höchstens so viel wie da ist */
  function needOf(s, z) { const q = num(z.q); if (q == null) return null; if (norm(z.u) === norm(s.u) || (!isWeight(z.u) && !isWeight(s.u))) return Math.min(s.q, q); const f = food(s.n), g = grams(q, z.u, s.g || f && f.piece); if (g == null) return null; const per = grams(1, s.u, s.g); return per ? Math.min(s.q, r2(g / per)) : null; }
  /** "40", "40 %", "1/3", "½" → Prozent */
  function part(s) {
    s = norm(s).replace("½", "1/2").replace("¼", "1/4").replace("¾", "3/4").replace("⅓", "1/3").replace("⅔", "2/3"); if (!s) return 0;
    const f = s.match(/^(\d{1,2})\s*\/\s*(\d{1,2})$/); const v = f ? +f[2] ? +f[1] / +f[2] * 100 : NaN : /^\d{1,3}([.,]\d+)?\s*%?$/.test(s) ? num(s) : NaN; return v >= 0 && v <= 100 ? Math.round(v * 100) / 100 : null;
  }
  const restOf = d => Math.max(0, Math.round((100 - (d.parts || []).reduce((a, p) => a + p.p, 0) - (d.bad || 0)) * 100) / 100);
  /** Kalorien je Person an einem Tag, dazu was gegessen wurde */
  function eaten(ctx, day) {
    const r = {}; const add = (w, kc, t, p, id) => { const x = r[w] = r[w] || { kcal: 0, open: 0, list: [] }; if (kc == null) x.open++; else x.kcal += kc; x.list.push({ t, kcal: kc, p, id }); };
    (ctx.dishes || []).forEach(d => (d.parts || []).filter(p => p.d === day).forEach(p => add(p.w, d.kcal == null ? null : Math.round(d.kcal * p.p / 100), d.t, p.p, d.id)));
    (ctx.uses || []).filter(u => u.kind === "eat" && u.d === day).forEach(u => (u.who || []).forEach(w => add(w, u.kcal == null ? null : Math.round(u.kcal / u.who.length), u.n, null, u.id)));
    return r;
  }
  const stockLines = S => (S || []).filter(s => s.q > 0).sort((a, b) => (a.exp || "9") < (b.exp || "9") ? -1 : 1).slice(0, 150).map(s => s.n + ": " + fmtQ(s.q, s.u) + (s.exp ? ", haltbar bis " + s.exp : ""));
  function stockHints(ctx) {
    const t = ctx.today, H = [], S = (ctx.stock || []).filter(s => s.q > 0 && s.exp && s.exp <= addDays(t, 2)).sort((a, b) => a.exp < b.exp ? -1 : 1);
    if (S.length) H.push({ k: "stock", pr: S[0].exp <= t ? 5 : 4, title: S.length === 1 ? S[0].n + " bald aufbrauchen" : S.length + " Sachen bald aufbrauchen", text: S.slice(0, 5).map(s => s.n + " (" + (s.exp < t ? "Datum war " + dm(s.exp) : s.exp === t ? "bis heute" : "bis " + dm(s.exp)) + ")").join(", ") + (S.length > 5 ? " …" : "") });
    const R = (ctx.dishes || []).filter(d => restOf(d) >= 5 && diff(d.d, t) >= 2 && diff(d.d, t) <= 14); if (R.length) H.push({ k: "stock", pr: 4, title: "Es ist noch etwas vom Kochen übrig", text: R.slice(0, 3).map(d => d.t + " von " + wdm(d.d)).join("; ") + "." });
    return H;
  }

  // ---------------------------------------------------------------- Zyklus
  /** aus der Tageskarte des Zyklusmodells die Zeiträume, die die Person selbst als anstrengend markiert hat */
  function hardRanges(map, dn, opts, len) {
    const r = []; let run = null, perDay = 0;
    const iso = n => new Date(n * DAY).toISOString().slice(0, 10);
    for (let d = dn - 7; d <= dn + (len || 90); d++) {
      const k = map[d] && map[d].k, per = k === "per" || k === "perp";
      perDay = per ? perDay + 1 : 0;
      const hard = (opts.pms && k === "pms") || (opts.per && per && perDay <= 2);
      if (hard) { if (!run) { run = { from: iso(d), to: iso(d) }; r.push(run); } else run.to = iso(d); } else run = null;
    }
    return r.filter(x => x.to >= iso(dn));
  }

  // ---------------------------------------------------------------- Haushalt
  function choreDue(c) { return c.last ? addDays(c.last, Math.max(1, +c.every || 7)) : (c.start || null); }
  function choreWho(c) {
    const w = c.who || []; if (!w.length) return null;
    const i = w.indexOf(c.lastBy); return w[(i + 1) % w.length];
  }

  // ---------------------------------------------------------------- Hinweise
  /** ctx: {today, events, hist, cfg, persons, todos, chores, meals, friends, hard:[{pid,from,to}], me, sleep} */
  function hints(ctx) {
    const H = [], t = ctx.today, nm = id => { const p = (ctx.persons || []).find(x => x.id === id); return p ? p.name : ""; };
    const cfg = ctx.cfg || {}, evs = ctx.events || [];
    const w0 = week(evs, cfg, monday(t)), w1 = week(evs, cfg, addDays(monday(t), 7));
    const hard = (ctx.hard || []).filter(h => h.to >= t && h.from <= addDays(t, 14)).sort((a, b) => a.from < b.from ? -1 : 1);

    hard.forEach(h => {
      const own = h.pid === ctx.me, who = nm(h.pid) || "deiner Familie";
      const from = h.from < t ? t : h.from;
      const work = evs.filter(e => evFrom(e) <= h.to && evTo(e) >= from && isWork(e, cfg));
      const all = evs.filter(e => evFrom(e) <= h.to && evTo(e) >= from && !(e.ad && isBackground(e)));
      const when = h.from <= t ? "jetzt, etwa bis " + wdm(h.to) : "etwa " + span(h.from, h.to);
      let text = "Geschätzter Zeitraum: " + when.replace(/\.$/, "") + ".";
      if (work.length) text += " Beruflich " + (work.length === 1 ? "steht da ein Termin" : "stehen da " + work.length + " Termine") + " an.";
      if (all.length >= 3) text += " Insgesamt sind es " + all.length + " Termine, vielleicht lässt sich einer verschieben.";
      else text += own ? " Plan dir Zeit für dich ein." : " Ein guter Moment, etwas abzunehmen.";
      H.push({ k: "cycle", pr: (h.from <= t ? 9 : 6) + (work.length ? 1 : 0), day: h.from, title: own ? "Bei dir könnten anstrengendere Tage kommen" : "Bei " + who + " könnten anstrengendere Tage kommen", text });
    });

    [[w0, "Diese Woche"], [w1, "Nächste Woche"]].forEach(x => {
      const w = x[0]; if (!w.full || w.sun < t) return;
      const left = w.list.filter(e => evTo(e) >= t); if (!left.length) return;
      const free = []; for (let i = 0; i < 7; i++) { const k = addDays(w.mon, i); if (k >= t && !dayEvents(evs, k).some(e => !(e.ad && isBackground(e)))) free.push(WDL[wday(k)]); }
      H.push({ k: "work", pr: 7, day: w.mon, title: x[1] + " ist beruflich voll",
        text: w.count + " berufliche Termine" + (w.hours ? ", zusammen " + String(w.hours).replace(".", ",") + " Stunden" : "") + (w.evenings ? ", davon " + w.evenings + " am Abend" : "") + "." +
          (free.length ? " Noch frei: " + free.join(", ") + "." : " Kein Tag ist mehr ganz frei.") + " Einfache Gerichte und wenig Haushalt einplanen hilft." });
    });

    // Überschneidungen am selben Tag im selben Kalender
    const seenPair = {};
    for (let i = 0; i < 14; i++) {
      const L = dayEvents(evs, addDays(t, i)).filter(e => !e.ad);
      for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) {
        if (L[a].cal !== L[b].cal || new Date(L[b].s) >= new Date(L[a].e) || L[a].t === L[b].t) continue;
        const id = L[a].id + "|" + L[b].id; if (seenPair[id]) continue; seenPair[id] = 1;
        H.push({ k: "clash", pr: 8, day: evFrom(L[b]), title: "Zwei Termine überschneiden sich", text: wdm(evFrom(L[b])) + ": „" + L[a].t + "“ und „" + L[b].t + "“." });
      }
    }

    const slots = freeSlots(ctx, 3), hist = (ctx.hist || []).concat(evs);
    const talks = (ctx.friends || []).filter(f => !f.who || !ctx.me || f.who === ctx.me).map(f => ({ f, c: contact(f, hist, t) })).filter(x => x.c.due).sort((a, b) => b.c.since / b.c.talk - a.c.since / a.c.talk).slice(0, 3), busy = talks.length ? busyWeek(ctx) : null;
    talks.forEach((x, i) => { const own = x.f.who && x.f.who === ctx.me, who = nm(x.f.who);
      H.push({ k: "talk", pr: (busy.full ? 6 : 5) + Math.min(0.9, x.c.since / x.c.talk / 10), talk: x.f.id,
        title: x.f.name + " " + (x.c.since === 1 ? "seit gestern" : "seit " + ago(x.c.since)) + " nicht gesprochen",
        text: (own ? "Du wolltest dich" : who ? who + " wollte sich" : "Ihr wolltet euch") + " " + rhythm(x.c.talk) + " melden." + (i === 0 && busy.full ? (busy.min >= 2400 ? " In den letzten 7 Tagen waren es " + Math.round(busy.min / 60) + " Arbeitsstunden, da geht so etwas leicht unter." : " Diese Woche ist beruflich voll, da geht so etwas leicht unter.") : "") }); });
    (ctx.friends || []).filter(f => +f.every !== 0 && !talks.some(x => x.f === f)).map(f => ({ f, s: seen(f, hist, t) })).filter(x => !x.s.next)
      .map(x => { x.every = +x.f.every || 42; x.over = x.s.since == null ? null : x.s.since - x.every; return x; })
      .filter(x => x.over != null && x.over >= 0).sort((a, b) => b.over / b.every - a.over / a.every).slice(0, 3)
      .forEach(x => H.push({ k: "friend", pr: 4 + Math.min(2, x.over / x.every), friend: x.f.id, slots,
        title: x.f.name + " seit " + ago(x.s.since) + " nicht gesehen",
        text: "Ihr wolltet euch etwa alle " + ago(x.every, true) + " sehen." + (slots.length ? " Gute freie Zeiten:" : " In den nächsten Wochen ist gerade kein Abend frei.") }));

    H.push(...moneyHints(ctx), ...stockHints(ctx));
    const late = (ctx.todos || []).filter(x => !x.done && x.due && x.due < t && (!x.who || !ctx.me || x.who === ctx.me));
    if (late.length) H.push({ k: "todo", pr: 5, title: late.length === 1 ? "Ein To-do ist überfällig" : late.length + " To-dos sind überfällig", text: late.slice(0, 3).map(x => x.title).join(", ") + (late.length > 3 ? " …" : "") });

    const old = (ctx.chores || []).filter(c => { const d = choreDue(c); return d && diff(d, t) >= 3; });
    if (old.length) H.push({ k: "chore", pr: 3, title: "Im Haushalt ist etwas liegen geblieben", text: old.slice(0, 4).map(c => c.title + " (" + (nm(choreWho(c)) || "alle") + ")").join(", ") });

    if ((ctx.meals || []).some(m => m.date >= addDays(t, -21))) {
      const miss = [0, 1, 2].map(i => addDays(t, i)).filter(k => !(ctx.meals || []).some(m => m.date === k && m.slot === "Abend" && !m.cook));
      if (miss.length) H.push({ k: "meal", pr: 2, title: "Noch kein Abendessen geplant", text: miss.map(wdm).join(", ") });
    }
    if (ctx.sleep && ctx.sleep.length >= 3) {
      const a = ctx.sleep.slice(-3).reduce((s, n) => s + n.asleep, 0) / 3;
      if (a < 360) H.push({ k: "sleep", pr: 5, title: "Du schläfst gerade wenig", text: "Im Schnitt der letzten drei gemessenen Nächte etwa " + hm(a) + "." });
    }
    return H.sort((a, b) => b.pr - a.pr);
  }
  const rhythm = d => +d === 1 ? "jeden Tag" : "etwa alle " + ago(+d, true);
  function ago(d, plain) {
    if (d < 14) return d + (d === 1 ? " Tag" : plain ? " Tage" : " Tagen");
    if (d < 60) return Math.round(d / 7) + " Wochen";
    return Math.round(d / 30.4) + (plain ? " Monate" : " Monaten");
  }
  const hm = min => Math.floor(Math.round(min) / 60) + " Std. " + p2(Math.round(min) % 60) + " Min.";

  // ---------------------------------------------------------------- Einkauf und Essensplan
  const norm = s => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
  const num = q => { const v = parseFloat(String(q == null ? "" : q).replace(",", ".")); return isFinite(v) ? v : null; };
  const str = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
  const fmtQ = (n, u) => (n == null ? "" : String(Math.round(n * 100) / 100).replace(".", ",")) + (u ? (n == null ? "" : " ") + u : "");
  const dept = d => { const x = norm(d); return DEPTS.find(y => norm(y) === x) || DEPTS.find(y => x && norm(y).indexOf(x) >= 0) || "Sonstiges"; };

  // ---------------------------------------------------------------- Waren vergleichen
  /* Zwei Namen meinen dieselbe Ware, auch wenn einer Zusätze trägt („Biol Apfel rot“ und „Äpfel“). Zusätze wie „glutenfrei“ müssen auf beiden Seiten stehen. */
  const CRIT = [["glutenfrei", /gluten ?frei|ohne gluten|\bgf\b/], ["laktosefrei", /la[ck]tose ?frei|ohne la[ck]tose/], ["vegan", /vegan/], ["zuckerfrei", /zucker ?frei|ohne zucker|ungesuess/], ["alkoholfrei", /alkohol ?frei|ohne alkohol/], ["koffeinfrei", /koffein ?frei|entkoffein/],
    ["nussfrei", /nuss ?frei|ohne nuesse/], ["eifrei", /\bei ?frei|ohne ei\b/], ["milchfrei", /milch ?frei|ohne milch/], ["weizenfrei", /weizen ?frei|ohne weizen/], ["sojafrei", /soja ?frei|ohne soja/]];
  const CRITW = /^(?:gluten|la[ck]tose|zucker|alkohol|koffein|nuss|ei|milch|weizen|soja)?frei(?:e[rsnm]?)?$|^vegan(?:e[rsnm]?)?$|^gf$|^ungesuesst|^entkoffein/;
  const NOISE = /^(?:bio|biol|biologisch\w*|oeko|demeter|bioland|frisch\w*|gross\w*|klein\w*|mittel\w*|reif\w*|lose\w*|deutsch\w*|regional\w*|festkochend\w*|mehligkochend\w*|vorwiegend|kochend\w*|weich\w*|natur|fein\w*|grob\w*|zart\w*|haltbar\w*|type?|klasse|kl|gr|hkl|ca|zum|zur|zu|fuer|in|im|der|die|das|den|dem|aus|von|vom|mit|je|und|oder|scheiben?|stuecke?|geschnitten\w*|glatt\w*|lecker\w*|etwas|nach|belieben|kopf|bund|st|stk|pck|packung|kg|ml|cl|el|tl|ganz\w*|neutral\w*|nativ\w*|extra)$/;
  const COLOR = /^(rot|gruen|gelb|weiss|braun|schwarz|hell|dunkel|dunkl|lila|violett)(?:e[rsnm]?|es)?$/, FROZEN = /^(?:tk|tiefkuehl\w*|tiefgekuehlt\w*|gefroren\w*)$/;
  /** Wörter, die aus einer Ware eine andere machen: Apfel und Apfel-Mus, Tomaten und passierte Tomaten */
  const OTHER = /^(?:passiert|gehackt|getrocknet|gemahlen|gerieben|geraeuchert|eingelegt|geroestet|kandiert|stueckig|dose|konserve|glas|saft|mus|mark|pulver|paste|oel|essig|sirup|chips|kuchen|eis|tee|aroma|extrakt|suppe|sosse|sauce|salat|kompott|konfituere|marmelade|likoer|schorle|creme|staerke|flocken|mehl|brot|broesel|gewuerz|edelsuess|rosenscharf|joghurt|riegel|ketchup|drink|aufstrich|pesto|kondensiert)/;
  const SAMEW = { karott: "mohr", mohrrub: "mohr", apfelsin: "orang", porre: "lauch", semmel: "brotch", rahm: "sahn", clementin: "mandarin", broccoli: "brokkoli", jogurt: "joghurt", blattspinat: "spinat", sprudel: "mineralwass", hirtenka: "feta", haferdrink: "hafermilch", lorbeerblatt: "lorb", paradeis: "tomat", speisestark: "maisstark", eisbergsalat: "eisberg", topf: "quark" };
  const PRE = /^(?:voll|frisch|bio|weide|land|alpen|speise|salat|snack|mini|baby|rispen|strauch|tafel|blatt|weizen|meer|jod|natur|kristall)(?=.{4})/;
  /** Wortstamm ohne Umlaut und Mehrzahl: Apfel und Äpfel, Nuss und Nüsse */
  function stemW(w) {
    const x = fold(w).replace(/ae/g, "a").replace(/oe/g, "o").replace(/ue/g, "u").replace(/ /g, ""); if (/^ei(?:er|ern)?$/.test(x)) return "ei";
    const cut = (s, r) => { const y = s.replace(r, ""); return y.length >= 4 ? y : s; }, y = cut(cut(cut(x, /s+$/), /(?:ern|en|er|n|e)$/), /s+$/); return SAMEW[y] || SAMEW[x] || y;
  }
  const foodE = w => { const f = food(w); return f ? FOODK.find(e => e.w === f.word).f : null; };
  const WARE = new Map();
  /** Name und Hinweis einer Ware zerlegen: { alt: [[Teil, …], …], crit, ex }. alt: „Feta oder Hirtenkäse“, mehrere Teile: „Salz, Pfeffer“ */
  function ware(n, note) {
    n = String(n || ""); const id = n + "|" + (note || ""); if (WARE.has(id)) return WARE.get(id); if (WARE.size > 4000) WARE.clear();
    const X = fold(n + " " + (note || "")).replace(/nicht (?:unbedingt |zwingend )?gluten ?frei/g, ""), crit = CRIT.filter(c => c[1].test(X)).map(c => c[0]), ex = [...X.matchAll(/\b(?:keine?n?|ohne|nicht)\s+([a-z]{3,})/g)].map(m => m[1]).filter(w => !/^(?:gluten|la[ck]tose|zucker|alkohol|unbedingt|zu|mehr|noetig)/.test(w));
    const par = [...n.matchAll(/\(([^)]*)\)/g)].map(m => m[1]).join(" "), one = s => {
      const p = { w: [], col: [], tk: false }; fold(s).split(" ").forEach(w => {
        if (!w || /\d/.test(w) || w.length < 2 || CRITW.test(w) || w === "gluten") return; if (FROZEN.test(w)) { p.tk = true; return; } const c = COLOR.exec(w); if (c) { p.col.push(c[1].slice(0, 4)); return; }
        if (!NOISE.test(w)) p.w.push({ f: w, s: stemW(w) });
      }); return p;
    };
    const alt = n.replace(/\([^)]*\)/g, " ").split(/\s+(?:oder|bzw\.?)\s+|\s*\/\s*(?=[A-Za-zÄÖÜäöü])/).filter(s => !/-\s*$/.test(s)).map(s => {
      const P = []; s.split(/,\s+|\s+und\s+|\s+&\s+/).forEach((t, i) => { t = t.trim(); if (!t) return; if (i && P.length && /^[a-zäöü]/.test(t)) { const o = one(t), l = P[P.length - 1]; l.w.push(...o.w.filter(w => OTHER.test(w.f))); l.col.push(...o.col); l.tk = l.tk || o.tk; } else P.push(one(t)); });
      fold(par).split(" ").filter(w => OTHER.test(w)).forEach(w => { if (P.length) P[P.length - 1].w.push({ f: w, s: stemW(w), par: 1 }); }); return P.filter(p => p.w.length);
    }).filter(P => P.length);
    const r = { alt, crit, ex, x: X }; WARE.set(id, r); return r;
  }
  /** Schlüssel einer Ware: gleich für „Zwiebel“ und „Zwiebeln“, verschieden für Brot mit und ohne Gluten */
  function wkey(z) {
    const a = ware(z.n, z.note), p = a.alt.map(P => P.map(x => x.w.map(w => w.s).sort().join("+") + (x.col.length ? "/" + x.col.slice().sort().join("+") : "") + (x.tk ? "/tk" : "")).join(",")).join("|");
    return (p || fold(z.n) || norm(z.n)) + (a.crit.length ? "!" + a.crit.join("!") : "") + (a.ex.length ? "-" + a.ex.slice().sort().join("-") : "");
  }
  /** Passt b (Vorrat) für a (Bedarf)? 2 sicher, 1 unklar, 0 nein */
  function fitP(a, b, loose) {
    if (loose) { const off = p => p.w.some(x => x.par) ? Object.assign({}, p, { w: p.w.filter(x => !x.par) }) : p; a = off(a); b = off(b); }
    const eq = (x, y) => x.s === y.s || x.s.replace(PRE, "") === y.s.replace(PRE, ""), miss = a.w.filter(x => !b.w.some(y => eq(x, y))), more = b.w.filter(y => !a.w.some(x => eq(x, y))); let r = 2;
    if (a.col.length && b.col.length && !a.col.some(c => b.col.includes(c))) return 0;
    if (miss.length === a.w.length) {
      if (a.w.length !== 1) return 0; const x = a.w[0], g = GENERIC.some(k => stemW(k) === x.s);
      const hit = b.w.map(y => { const e = foodE(y.f); if (g && e && e[0].split(",").some(w => stemW(w) === x.s)) return e[0].split(",").some(w => fold(w) === y.f) ? 2 : 1; return y.s !== x.s && (Math.min(x.s.length, y.s.length) >= 4 || x.s === "ol" || y.s === "ol") && (y.s.endsWith(x.s) || x.s.endsWith(y.s)) && foodE(x.f) === e ? 1 : 0; }), m = Math.max(0, ...hit);
      if (!m || b.w.some((y, i) => !hit[i] && OTHER.test(y.f))) return 0; r = m;
    } else {
      const core = foodE(a.w.find(x => !miss.includes(x)).f), foreign = w => !(core && core[5] === 7 && /^gemahlen/.test(w.f)) && OTHER.test(w.f) || (e => e && e !== core)(foodE(w.f)); if (miss.some(foreign) || more.some(foreign)) return 0; if (miss.length) r = 1;
    }
    if (a.col.length && !b.col.length) r = 1; if (a.tk !== b.tk) r = Math.min(r, 1); return r;
  }
  const GRAIN = /^(?:roggen|dinkel|weizen|gerste|gruenkern|emmer|einkorn)/;
  /** Vergleich ganzer Namen mit Hinweisen. loose: Der Plan meint mit „Brot“ im Rezept das glutenfreie Brot aus seiner eigenen Einkaufsliste */
  function fitW(a, b, loose) {
    if (loose ? a.crit.some(c => !b.crit.includes(c)) : a.crit.length !== b.crit.length || a.crit.some(c => !b.crit.includes(c))) return 0;
    let r = 0; a.alt.forEach(P => b.alt.forEach(Q => { r = Math.max(r, P.length === 1 && Q.length === 1 ? fitP(P[0], Q[0], loose) : P.length === Q.length || loose && P.length < Q.length ? Math.min(...P.map(p => Math.max(...Q.map(q => fitP(p, q, loose))))) : 0); }));
    if (r && !loose && a.ex.length) { const open = a.ex.filter(w => !(GRAIN.test(w) && b.crit.includes("glutenfrei")) && !b.ex.includes(w)); if (open.some(w => b.x.includes(w.replace(/(?:en|e|n)$/, "")))) return 0; if (open.length) r = 1; } return r;
  }
  // ---- Einheiten
  const UNITW = [["Stück", "", "st", "stk", "stck", "stueck", "stuecke", "x"], ["Packung", "pck", "pckg", "pkg", "pkt", "pack", "packung", "packungen", "paket", "pakete", "paeckchen"], ["Dose", "dose", "dosen"], ["Glas", "glas", "glaeser"], ["Flasche", "flasche", "flaschen", "fl"], ["Becher", "becher"], ["Bund", "bund", "bunde"], ["Scheibe", "scheibe", "scheiben"], ["Zehe", "zehe", "zehen"], ["Kopf", "kopf", "koepfe", "kleiner kopf", "grosser kopf"], ["Laib", "laib", "laibe"], ["Prise", "prise", "prisen"], ["Beutel", "beutel"], ["Tüte", "tuete", "tueten"], ["Netz", "netz", "netze"], ["Stange", "stange", "stangen"], ["Knolle", "knolle", "knollen"], ["Tafel", "tafel", "tafeln"], ["Portion", "portion", "portionen"]];
  const SPOON = /^(?:el|tl)$/;
  /** Name der Einheit, "g" für alles, was sich wiegen oder messen lässt */
  const unitN = u => { const x = norm(u); if (SPOON.test(x)) return x; if (GRAM[x] !== undefined) return "g"; const f = fold(u), h = UNITW.find(w => w.indexOf(f, 1) > 0); return h ? h[0] : f; };
  const TINY = /vanillezucker|vanillinzucker|backpulver|puddingpulver|natron|gelatine|sahnesteif|trockenhefe/;
  /** Menge in Gramm oder Milliliter: { g, est }; est heißt geschätzt. null, wenn es sich nicht sagen lässt */
  function gramsOf(q, u, n, own) {
    if (q == null) return null; const x = norm(u); if (GRAM[x] !== undefined) return { g: q * GRAM[x], est: SPOON.test(x) };
    const c = /(\d+(?:[.,]\d+)?)\s*(kg|g|ml|cl|dl|l)\b/i.exec(u || ""); if (c) return { g: q * num(c[1]) * GRAM[c[2].toLowerCase()], est: /ca\.?|etwa/i.test(u) };
    const t = unitN(u), f = food(n) || {}, tiny = TINY.test(fold(n)); let w = own || 0;
    if (!w && !tiny) w = t === "Stück" || t === "Kopf" || t === "Stange" || t === "Knolle" ? f.piece : t === "Scheibe" ? /toast|kaese|gouda/.test(fold(n)) ? 25 : f.d === DEPTS[6] ? 50 : 0 : t === "Zehe" ? 4 : t === "Bund" ? f.piece || f.pack : t === "Laib" ? f.pack || 750 : ["Packung", "Dose", "Glas", "Flasche", "Becher", "Beutel", "Tüte", "Netz", "Tafel"].includes(t) ? f.pack : 0;
    return w ? { g: q * w, est: true } : null;
  }
  /** Wie viele Einheiten von b sind eine Einheit von a? { r, est } oder null */
  function ratio(a, b) {
    const x = unitN(a.u), y = unitN(b.u); if (x === "g" && y === "g") return { r: GRAM[norm(a.u)] / GRAM[norm(b.u)], est: false }; if (SPOON.test(x) && SPOON.test(y)) return { r: GRAM[x] / GRAM[y], est: false };
    if (x === y && norm(a.u).replace(/\D/g, "") === norm(b.u).replace(/\D/g, "")) return { r: 1, est: false };
    const g = gramsOf(1, a.u, a.n, a.g), h = gramsOf(1, b.u, b.n, b.g); return g && h && h.g ? { r: g.g / h.g, est: g.est || h.est } : null;
  }
  const measured = u => unitN(u) === "g" || SPOON.test(unitN(u));
  /** Berechnete Menge so, wie man sie kauft: Stück und Packungen ganz, geschätzte Gewichte glatt */
  const buyQ = (q, u, ca) => { if (q == null) return null; if (!measured(u)) return Math.ceil(q - 0.02); if (SPOON.test(unitN(u))) return Math.ceil(q * 2 - 0.02) / 2; const g = GRAM[norm(u)]; return ca && q * g >= 50 ? r2(Math.ceil(q * g / 10 - 0.02) * 10 / g) : r2(q); };
  /** Zutaten zusammenzählen: gleiche Ware nur einmal, mit Schlüssel k */
  function addUp(I) {
    const out = []; (I || []).forEach(z => {
      if (!z || !z.n) return; const k0 = wkey(z), q = num(z.q), E = out.filter(e => e.k0 === k0); let r = null;
      const e = E.find(e => e.q == null || q == null || (r = ratio(z, e))); if (!e) { out.push(Object.assign({}, z, { k0, k: E.length ? k0 + "#" + unitN(z.u) : k0, q })); return; }
      if (!z.hv) delete e.hv; if (z.note && !e.note) e.note = z.note; if (q == null) return; if (e.q == null) { e.q = q; e.u = z.u; return; }
      if (r.est && unitN(z.u) === "g") { const b = ratio(e, z); e.q = r2(e.q * b.r + q); e.u = z.u; e.ca = 1; } else { e.q = r2(e.q + q * r.r); if (r.est) e.ca = 1; }
    }); return out;
  }

  // ---------------------------------------------------------------- Mahlzeiten: Felder, Reihenfolge, Varianten
  /* slot bleibt eines der vier alten Felder, damit Geräte mit einer älteren Version nichts umdeuten. Der eigene Name steht in fn und gilt, solange slot noch so ist wie beim Speichern (fs). */
  const FIELDS = ["Frühstück", "Mittag", "Obst", "Süßes", "Snack", "Abend"];
  function slotOf(name) { const x = fold(name); return !x || /abend|dinner|nachtmahl|nachtessen/.test(x) ? "Abend" : /nachmittag|vormittag|kaffee|vesper/.test(x) ? "Snack" : /frueh|morgen|breakfast/.test(x) ? "Frühstück" : /mittag|lunch|brunch/.test(x) ? "Mittag" : "Snack"; }
  const field = m => m.fn && m.fs === m.slot ? m.fn : m.slot;
  function setField(m, name) { name = str(name, 40); const s = SLOTS.find(x => x === name) || slotOf(name), o = Object.assign({}, m, { slot: s }); delete o.fn; delete o.fs; if (name && name !== s) { o.fn = name; o.fs = s; } return o; }
  const rankOf = m => { const f = fold(field(m)), i = FIELDS.findIndex(x => fold(x) === f); return i >= 0 ? i : /suess|dessert|nachtisch/.test(f) ? 3 : /obst/.test(f) ? 2 : FIELDS.indexOf(m.slot); };
  /** Mahlzeiten eines Tages: die Reihenfolge des Plans bleibt, von Hand Eingetragenes reiht sich ein, Kochhinweise stehen am Ende */
  function orderDay(ms) {
    const C = ms.filter(m => m.cook), E = ms.filter(m => !m.cook), n = {}; E.forEach(m => { if (m.po != null) n[m.pid] = (n[m.pid] || 0) + 1; }); const main = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
    const out = E.filter(m => m.po != null && String(m.pid) === main).sort((a, b) => a.po - b.po), rest = E.filter(m => !out.includes(m)).sort((a, b) => rankOf(a) - rankOf(b) || (a.po || 0) - (b.po || 0));
    rest.forEach(m => { const r = rankOf(m); let i = out.length; while (i && rankOf(out[i - 1]) > r) i--; out.splice(i, 0, m); }); return out.concat(C);
  }
  const VK = ["title", "kcal", "por", "ing", "steps", "rid", "from"];
  /** Auf die Variante i umschalten. Die gewählte steht immer vorn im Eintrag, damit auch ältere Versionen sie zeigen. */
  function pickVar(m, i) {
    if (!m.vars || !m.vars[i] || i === (m.vi || 0)) return m; const a = m.vi || 0, V = m.vars.slice(), o = Object.assign({}, m), old = { n: V[a].n }; VK.forEach(k => { if (m[k] !== undefined) old[k] = m[k]; }); V[a] = old;
    VK.forEach(k => { if (V[i][k] === undefined) delete o[k]; else o[k] = V[i][k]; }); o.vars = V; o.vi = i; return o;
  }
  /** Wird auf Vorrat Gekochtes gerade gebraucht? Nicht, wenn alle Mahlzeiten daraus auf eine andere Variante umgestellt sind. */
  const potUsed = (c, M) => M.some(m => m.from === c.id) || !M.some(m => (m.vars || []).some(v => v.from === c.id));
  const demand = (m, M) => m.cook && !potUsed(m, M) ? [] : addUp(m.ing);

  // ---------------------------------------------------------------- Einkauf: was fehlt wirklich?
  /* Auf der Einkaufsliste steht in fr, für welche Mahlzeit welche Menge gedacht ist: [Mahlzeit, Ware, Menge in der Einheit der Liste, Bedarf]. Was darüber hinausgeht, ist von Hand.
     Die Mahlzeit merkt sich in buy, was für sie schon auf der Liste stand oder gekauft ist: { Ware: [Menge, Einheit] }. Das bleibt auch, wenn Abgehaktes entfernt wird. */
  const sub = (buy, k, b) => { if (!buy || !buy[k]) return buy; const o = Object.assign({}, buy), x = o[k]; if (b == null || x[0] == null || x[0] - b <= 0.01) delete o[k]; else o[k] = [r2(x[0] - b), x[1]]; return o; };
  const plus = (buy, k, b, u) => { const o = Object.assign({}, buy), x = o[k]; o[k] = b == null ? [null, u] : x && x[0] != null && unitN(x[1]) === unitN(u) ? [r2(x[0] * (ratio({ u: x[1] }, { u }) || { r: 1 }).r + b), u] : [b, u]; return o; };
  /** Bedarf der Mahlzeiten ids nach Abzug von Speisekammer und schon Besorgtem. Der Vorrat wird der Reihe nach auf alle kommenden Mahlzeiten verteilt, jede Menge nur einmal. */
  function need(ctx, ids) {
    const t = ctx.today, M = ctx.meals || [], sel = new Set(ids), pool = (ctx.stock || []).filter(s => s.q > 0).map(s => ({ s, w: ware(s.n, s.note), q: s.q })).sort((a, b) => (a.s.exp || "9") < (b.s.exp || "9") ? -1 : 1), out = [];
    M.filter(m => sel.has(m.id) || m.date >= t && !m.ck).map((m, i) => ({ m, i })).sort((a, b) => (a.m.last ? 1 : 0) - (b.m.last ? 1 : 0) || (a.m.date < b.m.date ? -1 : a.m.date > b.m.date ? 1 : rankOf(a.m) - rankOf(b.m) || a.i - b.i)).forEach(({ m }) => demand(m, M).forEach(z => {
      const w = ware(z.n, z.note), day = m.date > t ? m.date : t, P = pool.filter(p => p.q > 0.001 && !(p.s.exp && p.s.exp < day)), unsure = []; let left = z.q, est = false, used = [];
      const multi = w.alt.length === 1 && w.alt[0].length > 1;
      if (multi) { const all = w.alt[0].map(x => P.find(p => p.w.crit.length === w.crit.length && p.w.alt.some(Q => Q.length === 1 && fitP(x, Q[0]) === 2))); if (all.every(Boolean)) { left = 0; used = all.map(p => p.s); } }
      else {
        const F = P.map(p => ({ p, f: fitW(w, p.w) })).filter(x => x.f); F.filter(x => x.f === 1).forEach(x => unsure.push(x.p.s)); const S = F.filter(x => x.f === 2);
        if (z.q == null) { if (S.length) { left = 0; used = [S[0].p.s]; } }
        else S.forEach(({ p }) => { if (left <= 0) return; const r = ratio(z, p.s); if (!r) { unsure.push(p.s); return; } const n = Math.min(left, p.q / r.r); p.q -= n * r.r; left -= n; if (r.est) est = true; used.push(p.s); });
        if (left != null && used.length && left <= z.q * (est ? 0.1 : 0.05)) left = 0;
      }
      if (!sel.has(m.id)) return; const b = (m.buy || {})[z.k]; let got = false;
      if (b && left !== 0) { if (b[0] == null || left == null) { left = 0; got = true; } else { const r = ratio({ n: z.n, u: b[1] }, z); if (r) { const l0 = left; left = Math.max(0, left - b[0] * r.r); if (left <= z.q * 0.02) left = 0; got = l0 > left; } } }
      out.push({ m: m.id, z, left: left == null ? null : left === 0 ? 0 : left, got, est: est || !!z.ca, used, unsure });
    })); return out;
  }
  const deptOf = z => z.d && z.d !== "Sonstiges" ? z.d : (food(z.n) || {}).d || "Sonstiges";
  const share = (e, W) => { const sum = W.reduce((a, w) => a + w, 0); e.parts.forEach((p, i) => { p.q = e.q == null ? null : sum ? e.q * W[i] / sum : e.q / W.length; }); return e; };
  /** Fehlendes zu Zeilen für die Einkaufsliste zusammenfassen */
  function gather(rows) {
    const G = []; rows.forEach(r => {
      const z = r.z, k0 = z.k0; let f = null; const e = G.find(e => e.k0 === k0 && (e.q == null || r.left == null || (f = ratio(z, e))));
      if (!e) { G.push({ k: z.k, k0, n: z.n, q: r.left, u: r.left == null ? z.u : z.u, d: deptOf(z), note: z.note, ca: r.est && r.left !== z.q ? 1 : z.ca, hv: z.hv, unsure: r.unsure.slice(), parts: [{ m: r.m, k: z.k, b: r.left, u: z.u }], W: [r.left || 0] }); return; }
      if (r.left != null) { if (e.q == null) { e.q = r.left; e.u = z.u; e.W = e.W.map(() => 0); e.W.push(r.left); } else { e.q += r.left * f.r; e.W.push(r.left * f.r); if (f.est) e.ca = 1; } if (r.est && r.left !== z.q) e.ca = 1; } else e.W.push(0);
      e.parts.push({ m: r.m, k: z.k, b: r.left, u: z.u }); if (!z.hv) e.hv = undefined; if (z.note && !e.note) e.note = z.note; r.unsure.forEach(s => { if (!e.unsure.includes(s)) e.unsure.push(s); });
    }); return G.map(e => { e.q = buyQ(e.q, e.u, e.ca); return share(e, e.W); });
  }
  /** Anteile von Mahlzeiten von der offenen Liste nehmen. hit(Mahlzeit, Ware) sagt, welche. Abgehaktes und von Hand Eingetragenes bleibt. */
  function release(shop, hit) {
    const cut = [], out = shop.map(x => {
      if (x.done || !x.fr) return x; const off = x.fr.filter(f => hit(f[0], f[1])); if (!off.length) return x; const rest = x.fr.filter(f => !off.includes(f)), o = Object.assign({}, x, { fr: rest, chg: 1 }); off.forEach(f => cut.push(f)); if (!rest.length) delete o.fr;
      if (x.q == null) { if (!rest.length && !x.own) o.zero = 1; return o; }
      const sum = a => a.reduce((s, f) => s + (f[2] || 0), 0), man = x.q - sum(x.fr), hand = man > 0.01 ? man : 0; let q = sum(rest) + man; if (q <= 0.01 || !rest.length && !hand) { o.zero = 1; return o; }
      q = measured(x.u) ? r2(q) : Math.ceil(q - 0.02); const s0 = sum(rest); o.q = q; if (rest.length) o.fr = rest.map(f => [f[0], f[1], s0 ? f[2] * (q - hand) / s0 : f[2], f[3]]); return o;
    }); return { shop: out, cut };
  }
  /** Zutaten in die Einkaufsliste einrechnen: gleiche Sache wird addiert, auch g und kg. Ergebnis: [{id|null, data}]. parts: für welche Mahlzeiten */
  function mergeShop(shop, ings) {
    const out = [], pool = shop.filter(x => !x.done).map(x => ({ id: x.id, data: x, k: wkey(x) }));
    ings.forEach(z => {
      const n = str(z.n, 120); if (!n) return;
      const q = num(z.q), u = str(z.u, 30), k = wkey({ n, note: z.note }), fr = (z.parts || []).map(p => [p.m, p.k, p.q == null ? null : r2(p.q * 100) / 100, p.b == null ? null : p.b]);
      const fresh = () => { const d = { n, q, u, d: deptOf0(z), done: false }; if (z.note) d.note = str(z.note, 300); if (z.ca) d.ca = 1; if (fr.length) d.fr = fr; return d; };
      let f = null; const hit = pool.find(x => x.k === k && (x.data.zero || (x.data.q == null) === (q == null) && (q == null ? norm(x.data.u) === norm(u) : (f = ratio({ n, u }, x.data)) && !f.est)));
      if (hit) {
        if (hit.data.zero) hit.data = fresh();
        else {
          const d = Object.assign({}, hit.data); delete d.id; if (q != null) d.q = r2((num(d.q) || 0) + q * f.r); else if (!fr.length && d.fr) d.own = 1; else if (fr.length && !d.fr) d.own = 1;
          if (fr.length) d.fr = (d.fr || []).concat(fr.map(x => [x[0], x[1], x[2] == null || !f ? x[2] : x[2] * f.r, x[3]])); if (z.ca) d.ca = 1; if (z.note && norm(d.note).indexOf(norm(z.note)) < 0) d.note = str((d.note ? d.note + "; " : "") + z.note, 300); hit.data = d;
        }
        if (out.indexOf(hit) < 0) out.push(hit);
      } else { const x = { id: null, data: fresh(), k }; pool.push(x); out.push(x); }
    });
    return out.map(x => ({ id: x.id, data: x.data }));
  }
  const deptOf0 = z => dept(z.d);
  const bare = x => { const o = Object.assign({}, x); delete o.id; delete o.chg; delete o.zero; return o; };
  /** Freigegebene Liste und neue Zeilen zu Speicherbefehlen machen */
  function shopOps(shop, rows, uid) {
    const A = mergeShop(shop, rows), seen = new Set(A.map(x => x.id).filter(Boolean)), ops = A.map(x => ({ id: x.id || uid(), type: "shop", data: bare(x.data) }));
    shop.forEach(x => { if (seen.has(x.id) || !x.chg) return; ops.push(x.zero ? { id: x.id, del: true } : { id: x.id, type: "shop", data: bare(x) }); }); return ops;
  }
  /** Die Anzeige „Was fehlt zu Hause?“: alle Zutaten mit Vorschlag, ob sie auf die Liste sollen */
  function missing(ctx, ids) {
    const N = need(ctx, ids), open = new Set((ctx.shop || []).filter(x => !x.done).flatMap(x => (x.fr || []).map(f => f[0] + "|" + f[1]))), have = s => "da: " + fmtQ(s.q, s.u) + " " + s.n;
    const A = gather(N.filter(r => r.left !== 0)).map(e => Object.assign(e, { on: !e.hv, why: e.hv ? "nimmt der Plan als vorhanden an" : e.unsure.length ? e.unsure.slice(0, 2).map(have).join(", ") + ", passt das?" : "" }));
    const C = N.filter(r => r.left === 0), why = r => r.got ? open.has(r.m + "|" + r.z.k) ? "steht schon auf der Liste" : "schon besorgt" : r.used.slice(0, 2).map(have).join(", ");
    const B = gather(C.map(r => Object.assign({}, r, { left: r.z.q }))).map(e => Object.assign(e, { on: false, ok: true, why: [...new Set(C.filter(r => r.z.k0 === e.k0).map(why))].join("; ") }));
    return A.concat(B).sort((a, b) => (a.ok ? 1 : 0) - (b.ok ? 1 : 0) || DEPTS.indexOf(a.d) - DEPTS.indexOf(b.d));
  }
  /** Zeilen auf die Liste setzen und bei den Mahlzeiten merken. touch: Mahlzeiten, die ab jetzt mit der Liste verbunden sind */
  function buyRows(ctx, rows, touch, uid) {
    const B = {}; (ctx.meals || []).forEach(m => { if ((touch || []).includes(m.id) && !m.sh) B[m.id] = Object.assign({}, m, { sh: 1 }); });
    rows.forEach(r => r.parts.forEach(p => { const m = B[p.m] || (ctx.meals || []).find(x => x.id === p.m); if (m && !m.ps) B[p.m] = Object.assign({}, m, { sh: 1, buy: plus(m.buy, p.k, p.b, p.u) }); }));
    return Object.keys(B).map(id => ({ id, type: "meal", data: bare(B[id]) })).concat(shopOps(ctx.shop || [], rows, uid));
  }
  /** Ein Eintrag der Liste wird von Hand gelöscht: Die Mahlzeiten wissen dann, dass es wieder fehlt. */
  function unlist(ctx, x) { const B = {}; if (!x.done) (x.fr || []).forEach(f => { const m = B[f[0]] || (ctx.meals || []).find(y => y.id === f[0]); if (m && m.buy) B[f[0]] = Object.assign({}, m, { buy: sub(m.buy, f[1], f[3]) }); }); return Object.keys(B).map(id => ({ id, type: "meal", data: bare(B[id]) })); }
  /** Mahlzeiten ändern (ch: { Kennung: neue Daten oder null }) und die offene Liste anpassen. Ergebnis: { ops, add, off } */
  function changeMeals(ctx, ch, uid) {
    const M0 = ctx.meals || [], M1 = M0.filter(m => !(m.id in ch)).concat(Object.keys(ch).filter(id => ch[id]).map(id => Object.assign({ id }, ch[id]))), gone = [];
    // Gekochtes auf Vorrat, aus dem nichts mehr gegessen wird, geht mit
    M0.filter(c => c.cook && !(c.id in ch) && M0.some(m => m.from === c.id || (m.vars || []).some(v => v.from === c.id)) && !M1.some(m => m.from === c.id || (m.vars || []).some(v => v.from === c.id))).forEach(c => { gone.push(c); M1.splice(M1.findIndex(m => m.id === c.id), 1); });
    const ids = new Set(Object.keys(ch).concat(gone.map(c => c.id))); M0.concat(M1).forEach(m => { if (m.id in ch && m.from) ids.add(m.from); });
    const D = {}; ids.forEach(id => { const f = (M) => { const m = M.find(x => x.id === id), o = {}; if (m) demand(m, M).forEach(z => { o[z.k] = z; }); return o; }, a = f(M0), b = f(M1); D[id] = new Set(Object.keys(a).concat(Object.keys(b)).filter(k => !a[k] || !b[k] || a[k].q !== b[k].q || norm(a[k].u) !== norm(b[k].u))); });
    const R = release(ctx.shop || [], (m, k) => D[m] && (D[m].has(k) || !M1.some(x => x.id === m))); R.cut.forEach(f => { const i = M1.findIndex(m => m.id === f[0]); if (i >= 0) M1[i] = Object.assign({}, M1[i], { buy: sub(M1[i].buy, f[1], f[3]) }); });
    const c1 = Object.assign({}, ctx, { meals: M1, shop: R.shop }), sel = [...ids].filter(id => M1.some(m => m.id === id && m.sh && m.date >= ctx.today && !m.ck));
    const rows = gather(need(c1, sel).filter(r => r.left !== 0 && D[r.m].has(r.z.k) && !r.z.hv)), ops = {}; M1.forEach(m => { if (m.id in ch || M0.find(x => x.id === m.id) !== m) ops[m.id] = { id: m.id, type: "meal", data: bare(m) }; });
    const B = buyRows(c1, rows, [], uid); B.filter(o => o.type === "meal").forEach(o => { ops[o.id] = o; }); Object.keys(ch).filter(id => !ch[id]).concat(gone.map(c => c.id)).forEach(id => { ops[id] = { id, del: true }; });
    return { ops: Object.values(ops).concat(B.filter(o => o.type !== "meal")), add: rows.length, off: new Set(R.cut.map(f => f[1])).size, gone };
  }
  /** Anteile von Mahlzeiten, die es nicht mehr gibt (etwa auf einem Gerät mit älterer Version gelöscht), von der Liste nehmen */
  function sweep(ctx) { const has = new Set((ctx.meals || []).map(m => m.id)); return shopOps(release(ctx.shop || [], m => !/^[pr]:/.test(m) && !has.has(m)).shop, [], () => ""); }

  // ---------------------------------------------------------------- Essensplan einlesen
  /** Menge aus Zahl oder Text: „ca. 200“, „1 ½“, „1/2“, „2–3“ (die größere). rest: was dahinter steht */
  function amt(v) {
    if (typeof v === "number") return { q: isFinite(v) ? v : null, rest: "" }; const s = String(v == null ? "" : v).trim().replace(/^(?:ca\.?|circa|etwa|ungefähr)\s*/i, ""), F = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125 }; let m;
    if ((m = /^(\d+)?\s*([½¼¾⅓⅔⅛])/.exec(s))) return { q: +(m[1] || 0) + F[m[2]], rest: s.slice(m[0].length).trim() }; if ((m = /^(?:(\d+)\s+)?(\d+)\/(\d+)/.exec(s)) && +m[3]) return { q: +(m[1] || 0) + m[2] / m[3], rest: s.slice(m[0].length).trim() };
    if ((m = /^(\d+(?:[.,]\d+)?)\s*(?:-|–|bis)\s*(\d+(?:[.,]\d+)?)/.exec(s))) return { q: Math.max(num(m[1]), num(m[2])), rest: s.slice(m[0].length).trim() };
    if ((m = /^\d{1,3}(?:\.\d{3})+(?![\d.,])/.exec(s)) && /^\s*(?:g|ml|kcal)?\b/i.test(s.slice(m[0].length)) && m[0][0] !== "0") return { q: +m[0].replace(/\./g, ""), rest: s.slice(m[0].length).trim() };
    return (m = /^\d+(?:[.,]\d+)?/.exec(s)) ? { q: num(m[0]), rest: s.slice(m[0].length).trim() } : { q: null, rest: s };
  }
  /** Hinweise zur Ware aus der Klammer holen: „Brot (kein Roggen)“ → Brot, kein Roggen */
  function noteOf(n) { const N = []; n = String(n || "").replace(/\s*\(([^)]*)\)/g, (a, s) => /\b(?:keine?n?|ohne|nicht|nur|bitte|gern|achten|frei von|wichtig)\b/i.test(s) ? (N.push(s.trim()), "") : a).trim(); return { n, note: N.join("; ") }; }
  const LINE = /^((?:ca\.?\s*|etwa\s+)?(?:\d+\s*[½¼¾⅓⅔⅛]|[½¼¾⅓⅔⅛]|\d+\s+\d\/\d|\d+\/\d+|\d+(?:[.,]\d+)?(?:\s*(?:-|–|bis)\s*\d+(?:[.,]\d+)?)?))\s*(?:(kg|g|ml|l|cl|dl|EL|TL|Stück|Stk\.?|St\.|Packung(?:en)?|Pck\.?|Päckchen|Dosen?|Gläser|Glas|Bund|Becher|Flaschen?|Scheiben?|Zehen?|Prisen?|Beutel|Stangen?|Köpfe|Kopf)\s+)?(?=\S*[A-Za-zÄÖÜäöü])(.+)$/i;
  function ing(z) {
    if (z == null) return { n: "", q: null, u: "", d: "Sonstiges" };
    if (typeof z === "string") { const m = LINE.exec(z.trim()); z = m ? { name: m[3], menge: amt(m[1]).q, einheit: m[2] || "" } : { name: z }; }
    const raw = z.menge != null ? z.menge : z.q, a = amt(raw), q = a.q;
    let u = str(z.einheit != null ? z.einheit : z.u, 30);
    if (q == null && raw) u = str(raw, 30);
    else if (!u && typeof raw === "string") u = str(a.rest, 30);
    const N = noteOf(z.name != null ? z.name : z.n), note = str([].concat(z.hinweis != null ? z.hinweis : z.note != null ? z.note : []).concat(N.note || []).filter(Boolean).join("; "), 300), o = { n: str(N.n, 120), q, u, d: dept(z.abteilung != null ? z.abteilung : z.d) };
    if (note) o.note = note; const g = z.gruppe || z.grp; if (g) o.grp = str(g, 60); if (z.hv) o.hv = 1; return o;
  }
  const list = x => Array.isArray(x) ? x : x == null || x === "" ? [] : [x], kcalIn = v => { if (v == null || v === "") return null; const a = amt(v).q; return a > 0 ? Math.round(a) : null; };
  const dayIn = s => { s = String(s || "").trim(); if (isDay(s.slice(0, 10))) return s.slice(0, 10); const m = /(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(s), k = m && m[3] + "-" + p2(m[2]) + "-" + p2(m[1]); return k && isDay(k) ? k : null; };
  const stepsIn = x => list(x).slice(0, 80).map(s => typeof s === "string" ? str(s, 1200) : s && s.text ? str((s.abschnitt ? s.abschnitt + ": " : "") + s.text, 1200) : "").filter(Boolean);
  /** Rezept der Datei. In der App übernimmt das rezepte.js, das auch Fließtext gliedert; hier die einfache Fassung für den Google-Teil */
  function recipeIn(o) {
    const sub1 = z => { const y = ing(z); return { n: y.n, q: y.q, u: y.u }; }, r = { title: str(o.titel || o.title, 160), por: amt(o.portionen).q, min: amt(o.minuten).q, kcal: kcalIn(o.kcal), tags: list(o.tags).map(t => str(t, 30)).filter(Boolean).slice(0, 12), src: /^https?:\/\/[^\s"<>]+$/i.test(o.quelle || "") ? str(o.quelle, 300) : "", note: str(o.notiz, 6000), ing: list(o.zutaten).slice(0, 80).map(ing).filter(z => z.n),
      steps: list(o.schritte != null ? o.schritte : o.zubereitung).slice(0, 80).map(s => { if (typeof s === "string") return { x: str(s, 1200) }; if (!s || !s.text) return null; const y = { x: str(s.text, 1200) }; if (s.abschnitt) y.h = str(s.abschnitt, 60); if (Array.isArray(s.zutaten)) y.z = s.zutaten.map(sub1).filter(z => z.n); return y; }).filter(Boolean) };
    return r.title && (r.ing.length || r.steps.length) ? r : null;
  }
  const PLANKEY = ["mahlzeiten", "rezepte", "kochen", "einkauf", "vorrat"], PLANVER = 2;
  /** Alles, was in einem Text oder einer Datei an Plänen steckt, zu einem Objekt zusammenführen */
  function planObj(src) {
    if (src && typeof src === "object") return Array.isArray(src) ? wrap(src) : src;
    const t = String(src || "").replace(/^\ufeff/, ""), out = [], J = s => { try { const o = JSON.parse(s); if (o && typeof o === "object") { out.push(Array.isArray(o) ? wrap(o) : o); return true; } } catch (e) { /* kein JSON */ } return false; };
    if (!J(t.trim())) { for (const m of t.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)) J(m[1]); if (!out.length) { const a = [t.indexOf("{"), t.indexOf("[")].filter(i => i >= 0), i = t.indexOf("{"); if (a.length && !J(t.slice(i, t.lastIndexOf("}") + 1))) { const b = t.indexOf("["); if (b >= 0) J(t.slice(b, t.lastIndexOf("]") + 1)); } } }
    if (!out.length) throw new Error("Im Text steckt kein lesbarer Essensplan. Kopiere bitte die ganze Antwort von Claude."); if (out.length === 1) return out[0];
    const r = Object.assign({}, out.find(o => o.mahlzeiten) || out[0]); PLANKEY.forEach(k => { const a = out.flatMap(o => list(o[k])); if (a.length) r[k] = a; }); return r;
  }
  const wrap = a => a.some(x => x && (x.datum || x.mahlzeit)) ? { mahlzeiten: a } : a.some(x => x && (x.titel || x.title)) ? { rezepte: a } : { einkauf: a };
  /** Essensplan aus Claude (eingefügter Text mit JSON oder fertiges Objekt) prüfen und in Einträge umwandeln. Version 2 und das alte Format ohne Version. rez: Funktion, die Rezepte liest */
  function parsePlan(src, rez) {
    const o = planObj(src); if (!o || typeof o !== "object") throw new Error("Kein Essensplan gefunden."); const bad = [], meals = [];
    const part1 = (m, t) => { const x = { title: str(m.titel || m.title || m.rezept || t, 160), kcal: kcalIn(m.kcal), por: amt(m.portionen).q || null, ing: list(m.zutaten).slice(0, 120).map(ing).filter(z => z.n), steps: stepsIn(m.zubereitung != null ? m.zubereitung : m.schritte) }; if (m.rezept) x.rez = str(m.rezept, 160); return x; };
    list(o.mahlzeiten).slice(0, 1000).forEach(m => {
      const d = m && dayIn(m.datum); if (!d || !str(m.titel || m.title || m.rezept, 1)) { bad.push(m && (m.titel || m.rezept) || "?"); return; }
      const x = setField(Object.assign({ date: d }, part1(m)), m.mahlzeit); const A = list(m.alternativen).filter(a => a && (a.titel || a.rezept || a.name)); if (m.hinweis) x.note = str(list(m.hinweis).join("; "), 600);
      if (A.length) x.opts = [Object.assign({ n: str(m.variante || x.title, 60) }, part1(m))].concat(A.slice(0, 9).map(a => Object.assign({ n: str(a.name || a.titel || a.rezept, 60) }, part1(a, a.name)))); meals.push(x);
    });
    const R = list(o.rezepte).slice(0, 200).flatMap(r => { const y = r && typeof r === "object" ? (rez || recipeIn)(r) : null; if (!y) bad.push(r && (r.titel || r.title) || "Rezept"); return y || []; });
    const cooks = list(o.kochen).slice(0, 200).map(c => { const d = c && dayIn(c.datum), t = c && str(c.rezept || c.titel, 160); if (!d || !t) { bad.push(t || "Kochtag"); return null; } return Object.assign({ date: d, rez: t, por: amt(c.portionen).q || null, ing: list(c.zutaten).map(ing).filter(z => z.n) }, c.hinweis ? { note: str(c.hinweis, 600) } : {}, c.mahlzeit ? { at: str(c.mahlzeit, 40) } : {}); }).filter(Boolean);
    const shop = list(o.einkauf).slice(0, 500).map(ing).filter(z => z.n), home = list(o.vorrat).slice(0, 300).map(ing).filter(z => z.n);
    if (!meals.length && !shop.length && !R.length && !cooks.length) throw new Error("Im Text stehen keine Mahlzeiten, keine Rezepte und keine Einkäufe.");
    return { meals, shop, bad, recipes: R, cooks, home, id: str(o.id, 80), name: str(o.titel, 120), persons: amt(o.personen).q || null, newer: (+o.version || 0) > PLANVER };
  }
  /** Kurzer, auf allen Geräten gleicher Fingerabdruck */
  function hash(s) { const f = seed => { let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (b >>> 0).toString(16).padStart(8, "0") + (a >>> 0).toString(16).padStart(8, "0"); }; return f(1) + f(2); }
  const recCore = r => JSON.stringify([r.title, r.por || null, r.min || null, r.kcal || null, r.tags || [], r.src || "", r.note || "", (r.ing || []).map(z => [z.n, z.q == null ? null : z.q, z.lo == null ? null : z.lo, z.u || "", z.grp || "", z.note || ""]), (r.steps || []).map(s => typeof s === "string" ? [s] : [s.x, s.h || "", s.z || null])]);
  const plainDish = (r, f) => ({ ing: (r.ing || []).map(z => { const y = { n: z.n, q: z.q == null ? null : r2(z.q * f), u: z.u || "", d: deptOf(z) }; if (z.grp) y.grp = z.grp; if (z.note) y.note = z.note; return y; }), steps: (r.steps || []).map(s => typeof s === "string" ? s : (s.h ? s.h + ": " : "") + s.x) });
  /** Aus einem gelesenen Plan alle Änderungen berechnen, ohne etwas zu speichern.
      ctx: { today, now, meals, recipes, shop, stock, persons, dish }. C: Entscheidungen { rep: { Kennung: ja/nein }, rec: { Titel: ja/nein }, home: { Ware: ja }, all: auch von Hand Eingetragenes ersetzen, list: false = Einkauf nicht anfassen }
      Ergebnis: ops (speichern), dazu meals, recipes, clash, edited, list, ask, home, skip, warn für die Vorschau. */
  function planImport(ctx, P, C, uid) {
    C = C || {}; const rep = C.rep || {}, t = ctx.today, M0 = ctx.meals || [], dish = ctx.dish || plainDish, warn = [], D0 = P.meals.concat(P.cooks).map(m => m.date).sort(), from = D0[0] || t, to = D0[D0.length - 1] || t, pid = P.id ? "id:" + P.id : D0.length ? "zeit:" + from + ":" + to : "liste:" + hash(JSON.stringify(P.shop.map(z => [z.n, z.q, z.u]))).slice(0, 12), slotKey = m => m.date + "|" + fold(field(m));
    // 1. Rezepte: gleiche nicht doppelt, von Hand geänderte nicht ungefragt ersetzen
    const RX = {}, recipes = []; P.recipes.forEach(r => {
      const k = fold(r.title); if (RX[k]) { if (recCore(RX[k].r) !== recCore(r)) warn.push("„" + r.title + "“ steht mehrfach in der Datei, es gilt die erste Fassung."); return; } const old = (ctx.recipes || []).find(x => fold(x.title) === k), h = recCore(r);
      const st = !old ? "neu" : recCore(old) === h ? "gleich" : old.pl && hash(recCore(old)) === old.pl ? "neuer" : "anders", take = st === "neu" || st === "neuer" || st === "anders" && !!(C.rec || {})[k], id = old ? old.id : hash("rezept|" + k).slice(0, 32); RX[k] = { id, r, k, st, take, title: r.title }; recipes.push(RX[k]);
    });
    const recOf = n => { const k = fold(n), a = RX[k]; if (a) return a; const o = (ctx.recipes || []).find(x => fold(x.title) === k); return o ? { id: o.id, r: o } : null; };
    // 2. Kochtage und Mahlzeiten mit ihren Zutaten
    const pots = P.cooks.map((c, i) => { const R = recOf(c.rez), r = R && R.r, f = r && r.por && c.por ? c.por / r.por : 1, d = r ? dish(r, f) : { ing: [], steps: [] }; if (!r && !c.ing.length) warn.push("Zum Kochtag „" + c.rez + "“ fehlt das Rezept."); const x = { cook: 1, date: c.date, slot: "Snack", title: "Kochen: " + (r ? r.title : c.rez), rt: r ? r.title : c.rez, kcal: null, por: c.por || r && r.por || null, ing: d.ing.concat(c.ing), steps: d.steps, po: 900 + i }; if (R) x.rid = R.id; if (c.note) x.note = c.note; if (c.at) x.at = c.at; if (r && r.kcal && !r.ku) x.kp = r.kcal; return { x, k: fold(c.rez) }; });
    const potFor = (k, d) => { const A = pots.filter(p => p.k === k).sort((a, b) => a.x.date < b.x.date ? -1 : 1); return A.filter(p => p.x.date <= d).pop() || A[0] || null; };
    const build = (o, date) => {
      const x = { title: o.title, kcal: o.kcal, por: o.por, ing: o.ing, steps: o.steps }; if (!o.rez) return x; const R = recOf(o.rez), k = fold(o.rez), p = potFor(k, date); if (!R && !p) { warn.push("Das Rezept „" + o.rez + "“ steht weder in der Datei noch in der App."); return x; }
      const r = R && R.r; if (R) x.rid = R.id; if (x.kcal == null && r && r.kcal && !r.ku) x.kcal = r.kcal; const K = new Set((r ? r.ing : []).concat(p ? p.x.ing : []).map(wkey)), own = o.ing.filter(z => !K.has(wkey(z))), rest = o.ing.length - own.length;
      if (p) { x.pot = p; x.ing = own; return x; } if (!r || rest && rest >= K.size / 2) return x; // Zutaten stehen schon vollständig bei der Mahlzeit
      const n = o.por || P.persons || ctx.persons, d = dish(r, r.por && n ? n / r.por : 1); x.ing = d.ing.concat(own); if (!x.steps.length) x.steps = d.steps; return x;
    };
    const dayN = {}, news = P.meals.map(m => { const x = Object.assign({ date: m.date, slot: m.slot }, m.fn ? { fn: m.fn, fs: m.fs } : {}, m.note ? { note: m.note } : {}); const V = m.opts ? m.opts.map(o => Object.assign({ n: o.n }, build(o, m.date))) : null; Object.assign(x, V ? V[0] : build(m, m.date)); delete x.n; if (V) { x.vars = V; x.vi = 0; } x.po = dayN[m.date] = (dayN[m.date] || 0) + 1; return x; });
    // 3. Die frühere Fassung desselben Plans finden und Kennungen behalten
    let old = M0.filter(m => m.pid === pid); if (!P.id && old.length) { const K = new Set(news.map(slotKey)), E = old.filter(m => !m.cook); if (E.filter(m => K.has(slotKey(m))).length * 2 < E.length) old = []; }
    const same = o => news.some(n => slotKey(n) === slotKey(o) && norm(n.title) === norm(o.title)), slots = new Set(news.map(slotKey)); if (!P.id) old = old.concat(M0.filter(m => !old.includes(m) && !m.cook && /^zeit:/.test(m.pid || "") && slots.has(slotKey(m))));
    old = old.concat(M0.filter(m => !old.includes(m) && !m.pid && !m.cook && slots.has(slotKey(m)) && same(m))); const clash = M0.filter(m => !old.includes(m) && !m.cook && slots.has(slotKey(m))).map(o => ({ o, plan: !!o.pid, on: rep[o.id] != null ? rep[o.id] : !!o.pid || !!C.all }));
    const free = old.slice(), pair = (f, L1) => L1.forEach(n => { if (n.was) return; const i = free.findIndex(o => !!o.cook === !!n.cook && f(n, o)); if (i >= 0) n.was = free.splice(i, 1)[0]; }), All = pots.map(p => p.x).concat(news);
    pair((n, o) => n.date === o.date && norm(n.title) === norm(o.title) && fold(field(n)) === fold(field(o)), All); pair((n, o) => !n.cook && slotKey(n) === slotKey(o), All); pair((n, o) => norm(n.title) === norm(o.title), All);
    const edited = old.filter(o => o.hm).map(o => ({ o, on: rep[o.id] !== false })), keep = new Set(edited.filter(e => !e.on).map(e => e.o.id)), ids = new Set(M0.map(m => m.id)), cnt = {};
    All.forEach(n => { if (n.was) n.id = n.was.id; else { const b = pid + "|" + (n.cook ? "k" : "m") + "|" + slotKey(n) + "|" + fold(n.title), c = cnt[b] = (cnt[b] || 0) + 1; n.id = hash(b + "|" + c); if (ids.has(n.id)) n.id = hash(b + "|" + c + "|neu"); } ids.add(n.id); });
    const clear = x => { if (x.pot) { x.from = x.pot.x.id; delete x.pot; } return x; }; news.forEach(n => { clear(n); (n.vars || []).forEach(clear); });
    const put = All.filter(n => !(n.was && keep.has(n.was.id))), dels = free.filter(o => !keep.has(o.id)).concat(clash.filter(c => c.on).map(c => c.o)), lines = P.shop, L2 = lines.map(z => ware(z.n, z.note)), H2 = P.home.map(z => ware(z.n, z.note));
    // 4. Zutaten mit der Einkaufsliste des Plans verbinden: strengere Angaben übernehmen, als vorhanden Angenommenes merken
    const lineFor = z => { const k = wkey(z), w = ware(z.n, z.note); let b = 0, at = -1; lines.forEach((l, i) => { const f = wkey(l) === k ? 4 : Math.max(fitW(w, L2[i], true), L2[i].crit.length ? 0 : fitW(L2[i], w, true)); if (f > b) { b = f; at = i; } }); return at; }, homeHit = z => { const w = ware(z.n, z.note); return H2.some((h, i) => wkey(P.home[i]) === wkey(z) || Math.max(fitW(w, h, true), fitW(h, w, true)) > 0 || h.alt.some(Q => Q.length > 1 && Q.some(q => w.alt.some(A => A.length === 1 && fitP(A[0], q) === 2)))); };
    const spread = z => { const w = ware(z.n, z.note); return w.alt.length === 1 && w.alt[0].length > 1 && w.alt[0].every(x => L2.some(l => l.alt.some(Q => Q.some(q => fitP(x, q, true))))); }, assumed = new Set(), mark = (I, act) => (I || []).map(z => { const i = lineFor(z), y = Object.assign({}, z); if (i >= 0) { const a = ware(z.n, z.note), l = lines[i]; if (L2[i].crit.some(c => !a.crit.includes(c)) || L2[i].ex.some(c => !a.ex.includes(c))) y.note = [z.note, l.note || L2[i].crit.join(", ")].filter(Boolean).join("; "); return y; } if (spread(z)) { y.hv = y.on = 1; return y; } if (homeHit(z) || (act ? lines.length : assumed.has(wkey(z)))) { y.hv = 1; if (act) assumed.add(wkey(z)); } return y; });
    put.forEach(n => { n.ing = mark(n.ing, true); }); put.forEach(n => { if (n.vars) n.vars = n.vars.map((v, i) => Object.assign({}, v, { ing: i ? mark(v.ing, false) : n.ing })); });
    const L0 = C.list !== false || old.concat(dels).some(o => o.sh);
    // 5. Liste: eigene offene Anteile lösen, neu rechnen
    const pp = "p:" + pid, mine = new Set(old.filter(o => !keep.has(o.id)).concat(dels).map(o => o.id)), exact = z => lines.some(l => norm(l.n) === norm(z.n) && num(l.q) === num(z.q) && norm(l.u) === norm(z.u)), R = release((ctx.shop || []).map(x => !x.done && !x.fr && P.meals.length && exact(x) ? Object.assign({}, x, { zero: 1, chg: 1 }) : x), m => mine.has(m) || m === pp), B = {}; let pb = {};
    old.forEach(o => { B[o.id] = o.buy; if (o.pb) pb = Object.assign({}, o.pb, pb); }); (ctx.shop || []).filter(x => x.done && x.fr).forEach(x => x.fr.forEach(f => { if (f[0] === pp && !pb[f[1]]) pb = plus(pb, f[1], f[3], x.u); })); R.cut.forEach(f => { if (f[0] === pp) pb = sub(pb, f[1], f[3]); else if (B[f[0]]) B[f[0]] = sub(B[f[0]], f[1], f[3]); });
    put.forEach(n => { n.pid = pid; if (L0) n.sh = 1; if (n.was) { if (B[n.was.id] && Object.keys(B[n.was.id]).length) n.buy = B[n.was.id]; if (n.was.ck && norm(n.was.title) === norm(n.title)) n.ck = n.was.ck; } delete n.was; });
    const gone = to < t, now0 = n => gone || n.date >= t, act = put.filter(n => now0(n) && !n.ck), past = put.filter(n => !now0(n)), linked = lines.map(() => ({ use: false, past: false, alt: false })); const see = (I, k) => (I || []).forEach(z => { const i = lineFor(z); if (i >= 0) linked[i][k] = true; });
    const pv = put.map(n => Object.assign({}, n)); act.forEach(n => { if (!n.cook || potUsed(n, pv)) see(n.ing, "use"); else see(n.ing, "alt"); }); past.forEach(n => see(n.ing, "past")); put.forEach(n => (n.vars || []).forEach((v, i) => { if (i) see(v.ing, "alt"); }));
    const skip = [], single = lines.filter((l, i) => { const k = linked[i]; if (k.use) return false; if (k.past || k.alt) { skip.push({ n: l.n, why: k.alt ? "alt" : "past" }); return false; } return true; }), extraHome = P.home.filter(h => !put.some(n => [n.ing].concat((n.vars || []).map(v => v.ing)).some(I => (I || []).some(z => wkey(z) === wkey(h) || fitW(ware(h.n, h.note), ware(z.n, z.note), true) > 0 || fitW(ware(z.n, z.note), ware(h.n, h.note), true) > 0))) && lineFor(h) < 0).map(h => Object.assign({}, h, { hv: 1 }));
    const pseudo = { id: pp, ps: 1, last: 1, date: from > t ? from : t, slot: "Snack", ing: single.concat(extraHome), buy: pb }, stay = M0.filter(m => !mine.has(m.id) && !dels.includes(m)), c1 = Object.assign({}, ctx, { meals: stay.concat(put, [pseudo]), shop: R.shop }), N = !L0 ? [] : need(c1, act.map(n => n.id).concat(pp)), rows = []; const home = [];
    const G = lines.map(() => []), loose = []; N.forEach(r => { if (r.left === 0 && !r.got) home.push(r); if (r.m === pp) { loose.push(r); return; } const i = r.z.hv ? -1 : lineFor(r.z); if (i >= 0) G[i].push(r); else loose.push(r); });
    lines.forEach((l, i) => {
      const g = G[i], open = g.filter(r => r.left !== 0); if (!open.length) return; const cv = g.map(r => r.z.q == null ? 0 : (x => x && x.r)(ratio(r.z, l))), okC = l.q != null && cv.every(x => x != null), est = g.some(r => r.est || r.z.q != null && (ratio(r.z, l) || {}).est), sum = f => g.reduce((a, r, j) => a + (f(r) || 0) * (cv[j] || 0), 0); let q = l.q, ca = false;
      if (okC) { let all = sum(r => r.z.q), left = sum(r => r.left); if (linked[i].past) { const o = past.flatMap(n => addUp(n.ing)).filter(z => lineFor(z) === i).reduce((a, z) => a + (z.q || 0) * ((ratio(z, l) || {}).r || 0), 0); if (o && all) q = l.q * all / (all + o); } const used = all - left, base = q >= all * 0.9 ? q : all; if (used > 0.001 || base !== l.q) { q = buyQ(base - used, l.u, est); ca = est; if (!(q > 0)) return; } }
      rows.push(share({ k: wkey(l), n: l.n, q, u: l.u, d: deptOf(l), note: l.note, ca: ca ? 1 : undefined, unsure: [...new Set(open.flatMap(r => r.unsure))], parts: open.map(r => ({ m: r.m, k: r.z.k, b: r.left, u: r.z.u })) }, open.map(r => r.left == null || !okC ? 1 : r.left * (cv[g.indexOf(r)] || 0))));
    });
    gather(loose.filter(r => r.left !== 0 && !r.z.hv)).forEach(e => rows.push(e)); const ask = gather(loose.filter(r => r.left !== 0 && r.z.hv && !r.z.on)); ask.forEach(e => { e.on = !!(C.home || {})[e.k]; if (e.on) rows.push(e); });
    // 6. Alles zusammen: erst Rezepte und Mahlzeiten, dann die Liste
    const c2 = Object.assign({}, c1, { meals: c1.meals }), BO = !L0 ? [] : buyRows(c2, rows, [], uid), bm = {}; BO.forEach(o => { if (o.type === "meal") bm[o.id] = o.data; }); rows.forEach(r => r.parts.forEach(p => { if (p.m === pp) pb = plus(pb, p.k, p.b, p.u); }));
    const mo = put.map(n => ({ id: n.id, type: "meal", data: bare(bm[n.id] || n) })); if (mo.length && Object.keys(pb).length) mo[0].data.pb = pb;
    // Als fehlend angetippt: gilt dann auch nach dem Umschalten einer Variante nicht mehr als vorhanden
    const miss = new Set(ask.filter(e => e.on).flatMap(e => [e.k].concat(e.parts.map(p => p.k)))), real = I => I && I.map(z => { if (!z.hv || !miss.has(wkey(z))) return z; const y = Object.assign({}, z); delete y.hv; return y; }); if (miss.size) mo.forEach(o => { const d = o.data; if (d.ing) d.ing = real(d.ing); if (d.vars) d.vars = d.vars.map(v => v.ing ? Object.assign({}, v, { ing: real(v.ing) }) : v); });
    const ro = recipes.filter(r => r.take).map(r => ({ id: r.id, type: "recipe", data: Object.assign({}, r.r, { at: ctx.now || 0, pl: hash(recCore(r.r)) }) }));
    return { pid, from, to, meals: put, recipes, clash, edited, list: rows, ask, home: [...new Set(home.map(r => r.z.n))], skip, warn: [...new Set(warn)], dels, updated: old.length > 0, ops: ro.concat(mo, dels.map(o => ({ id: o.id, del: true })), BO.filter(o => o.type !== "meal" ) ) };
  }

  // ---------------------------------------------------------------- Geld (Beträge in Cent)
  /** Wofür das Geld ausgegeben wurde. Die Reihenfolge ist auch die der Knöpfe. */
  const CATS = ["Wocheneinkauf", "Lebensmittel", "Drogerie & Kosmetik", "Haushalt & Reinigung", "Imbiss & Restaurant", "Kleidung", "Geschenke", "Möbel & Einrichtung", "Elektronik", "Baumarkt & Garten", "Kinder", "Gesundheit & Apotheke", "Haustiere", "Bücher & Medien", "Hobby & Sport", "Unternehmungen", "Urlaub & Reisen", "Auto & Tanken", "Bus & Bahn", "Arbeit & Schule", "Wohnen", "Versicherungen", "Telefon & Abos", "Spenden", "Sparen", "Sonstiges"];
  /** Stichwörter; der erste Treffer zählt, deshalb steht Genaues vor Allgemeinem. Kurze Wörter müssen ganz dastehen. */
  const CATW = [["Wocheneinkauf", "wocheneinkauf|großeinkauf"], ["Geschenke", "geschenk|gutschein|blumenstrauß"], ["Haustiere", "fressnapf|zooplus|futterhaus|tierarzt|katzen|hunde|tierfutter"], ["Elektronik", "mediamarkt|saturn|euronics|conrad|cyberport|notebooksbilliger|laptop|handyhülle|kopfhörer|ladekabel|elektronik|fernseher|batterie"], ["Baumarkt & Garten", "baumarkt|obi|bauhaus|hornbach|toom|hagebau|hellweg|gartencenter|dehner|blumenerde|werkzeug|schrauben"], ["Möbel & Einrichtung", "ikea|möbel|poco|geschirr|besteck|pfanne|kochtopf|lampe|bettwäsche|xxxlutz|höffner|jysk|segmüller|matratze|teppich|vorhang"],
    ["Drogerie & Kosmetik", "dm|rossmann|müller|budni|drogerie|kosmetik|parfüm|douglas|shampoo|duschgel|zahnpasta|deo|friseur"], ["Haushalt & Reinigung", "haushalt|waschmittel|putzmittel|reiniger|reinigung|spülmittel|toilettenpapier|müllbeutel|woolworth|tedi|action|mäc"], ["Gesundheit & Apotheke", "apotheke|arzt|zahnarzt|brille|optiker|fielmann|apollo|medikament|physiotherapie|rezept"],
    ["Arbeit & Schule", "toner|druckerpapier|staples|mcpaper|bürobedarf|büromaterial|schulmaterial|unterrichtsmaterial|arbeitsmaterial|betzold|fachbuch|fachliteratur|fortbildung|seminar|gewerkschaft"], ["Kinder", "kita|schule|spielzeug|windeln|babysitter|hort|smyths|kinderwagen"], ["Unternehmungen", "kino|museum|zoo|schwimmbad|theater|konzert|freizeitpark|eintritt|ausflug|tierpark|therme|kirmes|eisbahn|bowling|oper|zirkus"],
    ["Bücher & Medien", "thalia|hugendubel|mayersche|osiander|buch|bücher|buchhandlung|zeitung|zeitschrift|comic|schallplatte|videospiel"], ["Hobby & Sport", "sport|verein|fitness|decathlon|bastel|wolle|training"], ["Bus & Bahn", "bahn|bus|ticket|taxi|bvg|vrr|fahrkarte|uber|flixbus|straßenbahn"], ["Auto & Tanken", "tank|tanken|tankstelle|aral|shell|esso|jet|parken|parkhaus|parkschein|werkstatt|autowäsche|reifen|adac"],
    ["Imbiss & Restaurant", "restaurant|café|cafe|eis|eisdiele|pizzeria|imbiss|döner|kantine|mensa|mcdonald|burger|subway|kfc|lieferando|sushi|bistro|starbucks|currywurst|taverna|taverne|trattoria|osteria|ristorante|gasthaus|gasthof|biergarten|steakhaus|ramen|kebab|falafel|pommes|nordsee|vapiano|dakgalbi|tteokbokki|biang|bifteki|gyros|bao"], ["Kleidung", "schuhe|hose|jacke|kleidung|kleid|hundm|cunda|zara|kik|takko|zalando|deichmann|primark|ernstings|pullover|jeans|socken"], ["Wohnen", "miete|strom|gas|heizung|nebenkosten|stadtwerke|grundsteuer|hausgeld"], ["Versicherungen", "versicherung|haftpflicht"],
    ["Telefon & Abos", "handy|internet|netflix|spotify|abo|telefon|rundfunk|telekom|vodafone|o2|disney"], ["Spenden", "spende|unicef"], ["Geschenke", "blumen"], ["Urlaub & Reisen", "hotel|flug|ferienwohnung|hostel|airbnb|camping|reisebüro|urlaub"], ["Lebensmittel", "rewe|edeka|lidl|aldi|penny|netto|kaufland|norma|nahkauf|denns|alnatura|bäcker|metzger|fleischerei|getränke|markt|einkauf"]];
  /** Bereiche aus der Zeit vor Version 1.30 */
  const OLDCAT = { "Drogerie & Haushalt": "Drogerie & Kosmetik", "Auto & Bahn": "Auto & Tanken", "Gesundheit": "Gesundheit & Apotheke", "Essen gehen": "Imbiss & Restaurant", "Freizeit": "Unternehmungen", "Urlaub": "Urlaub & Reisen" }, SPLIT = { "Drogerie & Haushalt": ["Möbel & Einrichtung", "Baumarkt & Garten", "Haushalt & Reinigung"], "Auto & Bahn": ["Bus & Bahn"], "Freizeit": ["Bücher & Medien", "Hobby & Sport"] };
  const catWord = text => { const w = norm(text).replace(/\bh\s?&\s?m\b/g, "hundm").replace(/\bc\s?&\s?a\b/g, "cunda").replace(/media\smarkt/g, "mediamarkt").split(/[^a-zäöüß0-9]+/), g = CATW.find(c => c[1].split("|").some(k => w.some(y => k.length < 5 ? y === k : y.includes(k)))); return g ? g[0] : ""; };
  /** Bereich eines gespeicherten Eintrags; frühere Namen werden übersetzt, geteilte nach dem Text. Ein Budget (ohne Text) bekommt den Hauptbereich. */
  function catNow(x) { const o = OLDCAT[x.cat]; if (!o) return x.cat; const g = x.t && !x.car ? catWord(x.t) : ""; return (SPLIT[x.cat] || []).includes(g) ? g : o; }
  /** Geschäft aus dem Text einer Buchung: „Einkauf Lidl“ und „Lidl: Milch, Brot“ gehören zusammen */
  const shopKey = t => norm(norm(t).replace(/^einkauf\s+(?=\S)/, "").split(":")[0]);
  /** "1.234,56 €", "12,5", "12.50" → Cent, sonst null */
  function cents(s) {
    let x = String(s == null ? "" : s).replace(/[\s€]/g, "");
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(x)) x = x.replace(/\./g, "");
    if (!/^\d{1,8}([.,]\d{1,2})?$/.test(x)) return null;
    return Math.round(parseFloat(x.replace(",", ".")) * 100);
  }
  const euro = (c, short) => { const a = Math.abs(Math.round(c)), r = short && a >= 10000 ? Math.round(a / 100) * 100 : a; return (c < 0 && r ? "−" : "") + String(Math.floor(r / 100)).replace(/\B(?=(\d{3})+$)/g, ".") + (short && r % 100 === 0 ? "" : "," + String(r % 100).padStart(2, "0")) + " €"; };
  /** Bereich zu einem Text, "" wenn nichts passt: erst derselbe Text, dann dasselbe Geschäft, wenn jemand es selbst zugeordnet hat, dann Stichwörter */
  function catHit(text, old) {
    const n = norm(text), k = shopKey(text), late = f => (old || []).filter(x => !x.in && x.cat && f(x)).sort((a, b) => a.d < b.d ? 1 : -1)[0]; if (!n) return ""; const o = late(x => norm(x.t) === n && (x.cs || x.cat !== "Sonstiges")) || k.length > 1 && late(x => x.cs && shopKey(x.t) === k); return o ? o.cat : catWord(text);
  }
  const catOf = (text, old) => catHit(text, old) || "Sonstiges";
  /** Zu welchem Bereich gehört eine Steuerkategorie, wenn niemand etwas anderes wählt? */
  const TAXCAT = { "Handwerker": "Wohnen", "Haushaltshilfe und Garten": "Wohnen", "Kinderbetreuung": "Kinder", "Spenden und Beiträge": "Spenden", "Versicherungen": "Versicherungen", "Gesundheitskosten": "Gesundheit & Apotheke", "Telefon und Internet": "Telefon & Abos", "Reisekosten": "Urlaub & Reisen", "Sonstiges": "" }, taxCat = tx => !tx ? "" : TAXCAT[tx] == null ? "Arbeit & Schule" : TAXCAT[tx];
  /** Schnelleingabe "12,50 Rewe" oder "Rewe 12,50" */
  function parseSpend(s, old) {
    s = String(s || "").trim().replace(/\s+/g, " "); const n = "(\\d[\\d.]*(?:,\\d{1,2})?)\\s*(?:€|euro)?";
    let m = s.match(new RegExp("^" + n + "\\s+(.+)$", "i")), a = m && m[1], t = m && m[2];
    if (!m) { m = s.match(new RegExp("^(.+?)\\s+" + n + "$", "i")); if (m) { a = m[2]; t = m[1]; } else { a = s.replace(/euro$/i, ""); t = ""; } }
    const c = cents(a); return c ? { c, t: str(t, 120), cat: catOf(t, old) } : null;
  }
  const mAdd = (ym, n) => { const i = +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1 + n; return Math.floor(i / 12) + "-" + String(i % 12 + 1).padStart(2, "0"); };
  const mEnd = ym => addDays(mAdd(ym, 1) + "-01", -1);
  /** Tag, an dem ein fester Posten in diesem Monat fällig ist, sonst null. Der 31. rutscht in kurzen Monaten auf den letzten Tag. */
  function billDay(b, ym) {
    const s = b.due.slice(0, 7), n = (+ym.slice(0, 4) - +s.slice(0, 4)) * 12 + +ym.slice(5, 7) - +s.slice(5, 7); if (n < 0 || n % (+b.every || 1)) return null;
    const e = mEnd(ym), k = ym + "-" + b.due.slice(8); const d = k > e ? e : k; return b.end && d > b.end ? null : d;
  }
  /** Gezählt wird nur, was wirklich bezahlt ist: nichts mit Datum in der Zukunft und nichts, was beim Import noch bevorstand (pl) */
  const real = (x, t) => !x.pl && x.d <= t;
  /** Frühere Versionen rechnen feste Posten von selbst als Ausgabe mit. Mit einem Ende vor dem Beginn tun sie das nicht mehr, sonst zählte eine bestätigte Zahlung dort doppelt. Das echte Ende steht in p. */
  const BOFF = "2000-01-01", billOut = d => d.end === BOFF && d.p ? d : Object.assign({}, d, { p: { end: d.end || null }, end: BOFF }), billIn = d => { const o = Object.assign({}, d); if (o.p) { if (o.end === BOFF) o.end = o.p.end; delete o.p; } return o; };
  /** Fällige Zahlungen fester Posten, zu denen noch niemand etwas gesagt hat → [{ b, d, hit }], älteste zuerst.
      Bestätigt ist ein Monat, wenn eine Buchung bi (fester Posten) und bd (Fälligkeit) trägt; b.no: Monate ohne Zahlung. hit: Buchung, die es schon sein könnte. */
  function dues(ctx) {
    const M = (ctx.money || []).filter(x => !x.goal), have = new Set(M.filter(x => x.bi).map(x => x.bi + "|" + String(x.bd).slice(0, 7))), used = new Set(), O = [], t = ctx.today, word = s => fold(s).split(" ").filter(w => w.length > 2);
    (ctx.bills || []).forEach(b => {
      const no = new Set(b.no || []), W = word(b.t); for (let ym = b.due.slice(0, 7); ym <= t.slice(0, 7); ym = mAdd(ym, 1)) {
        const d = billDay(b, ym); if (!d || d > t || no.has(ym) || have.has(b.id + "|" + ym)) continue;
        const hit = M.filter(x => !x.bi && !used.has(x.id) && !!x.in === !!b.in && Math.abs(diff(d, x.d)) <= 15 && word(x.t).some(w => W.includes(w))).sort((x, y) => Math.abs(x.c - b.c) - Math.abs(y.c - b.c) || Math.abs(diff(d, x.d)) - Math.abs(diff(d, y.d)))[0] || null; if (hit) used.add(hit.id); O.push({ b, d, hit });
      }
    }); return O.sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : 0);
  }
  /** Tags einer Ausgabe: Hauptkategorie, weitere Tags und „Steuer“ */
  const tagsOf = x => [...new Set([x.in ? "Einnahme" : x.cat].concat(x.tags || [], x.tx ? ["Steuer"] : []).filter(Boolean))];
  /** Einnahmen und Ausgaben eines Monats, nur tatsächlich erfolgte */
  function money(ctx, ym) {
    const L = (ctx.money || []).filter(x => x.d.slice(0, 7) === ym && real(x, ctx.today)).sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0);
    const r = { list: L, in: 0, out: 0, cat: {}, who: {} };
    L.forEach(x => { if (x.in) { r.in += x.c; return; } r.out += x.c; r.cat[x.cat] = (r.cat[x.cat] || 0) + x.c; if (x.who) r.who[x.who] = (r.who[x.who] || 0) + x.c; });
    r.left = r.in - r.out; const e = mEnd(ym); r.days = ym === ctx.today.slice(0, 7) ? diff(ctx.today, e) + 1 : 0;
    r.budgets = (ctx.budgets || []).map(b => ({ id: b.id, cat: b.cat, c: b.c, used: budCats(b, ctx.budgets).reduce((a, k) => a + (r.cat[k] || 0), 0) })).sort((a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat));
    return r;
  }
  /** Welche Bereiche ein Budget abdeckt: Der Wocheneinkauf zählt bei den Lebensmitteln mit, solange er kein eigenes Budget hat */
  const budCats = (b, list) => b.cat === "Lebensmittel" && !(list || []).some(x => x.c > 0 && x.cat === "Wocheneinkauf" && (x.who || "") === (b.who || "")) ? ["Lebensmittel", "Wocheneinkauf"] : [b.cat];
  const billMonth = b => b.c / (+b.every || 1);
  function goal(g, list, t) {
    const saved = (g.saved || 0) + (list || []).filter(x => x.goal === g.id).reduce((a, x) => a + x.c, 0), rest = Math.max(0, g.target - saved);
    const n = g.by ? Math.max(1, (+g.by.slice(0, 4) - +t.slice(0, 4)) * 12 + +g.by.slice(5, 7) - +t.slice(5, 7)) : 0;
    return { saved, rest, per: n && rest ? Math.ceil(rest / n) : 0 };
  }
  // ---------------------------------------------------------------- Arbeitszeit und Steuer
  const KINDW = { erste: "Erste Tätigkeitsstätte", home: "Zu Hause, Homeoffice", aus: "Auswärts" };
  /** Entfernung in Metern */
  function dist(a, b) { const r = Math.PI / 180, s = Math.sin((b.lat - a.lat) * r / 2), t = Math.sin((b.lon - a.lon) * r / 2); return 12742000 * Math.asin(Math.sqrt(s * s + Math.cos(a.lat * r) * Math.cos(b.lat * r) * t * t)); }
  /** Welcher gemerkte Ort passt zum Standort? unsure: zu ungenau, um es zu sagen */
  function placeAt(places, pos) {
    const acc = +pos.acc || 0, P = (places || []).filter(p => p.lat != null).map(p => ({ p, d: dist(p, pos) })).sort((a, b) => a.d - b.d), x = P[0];
    if (acc > 400) return { place: null, unsure: true, near: x && x.d < acc + 400 ? x.p : null, d: x ? x.d : null };
    return { place: x && x.d <= (x.p.r || 200) + Math.min(acc, 100) ? x.p : null, unsure: false, near: null, d: x ? x.d : null };
  }
  /** "51.12345, 7.12345", auch aus einem Karten-Link */
  function coords(s) { const m = /(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/.exec(String(s || "")); return m && Math.abs(m[1]) <= 90 && Math.abs(m[2]) <= 180 ? { lat: +m[1], lon: +m[2] } : null; }
  const hmin = s => { const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(s || ""); return m ? +m[1] * 60 + +m[2] : null; };
  /** Arbeitsminuten ohne Pause; über Mitternacht zählt weiter */
  function workMin(w) { if (w.min != null) return +w.min || 0; const a = hmin(w.a), b = hmin(w.b); if (a == null || b == null) return 0; return Math.max(0, (b < a ? b + 1440 : b) - a - (+w.pause || 0)); }
  /** Pauschalen je Jahr in Cent. Quelle: EStG § 4 Abs. 5 Nr. 6c, § 9; Stand Dezember 2026 */
  function commute(km, year) { const k = Math.floor(+km || 0); return year >= 2026 ? k * 38 : Math.min(k, 20) * 30 + Math.max(0, k - 20) * 38; }
  /** Jahresübersicht einer Person: Tage und überschlagene Pauschalen */
  function workYear(list, year) {
    const D = {}, r = { min: 0, days: 0, erste: 0, ersteC: 0, noKm: 0, home: 0, homeAll: 0, homeC: 0, aus: 0, km: 0, kmC: 0, meal: 0, mealC: 0, extra: 0, multi: 0, one: 0 };
    (list || []).filter(w => (w.b || w.min != null) && w.d.slice(0, 4) === String(year)).forEach(w => { (D[w.d] = D[w.d] || []).push(w); });
    Object.keys(D).forEach(d => {
      const W = D[d], sum = k => W.filter(w => !k || w.kind === k).reduce((a, w) => a + workMin(w), 0), tot = sum(), h = sum("home"), E = W.filter(w => w.kind === "erste"), A = W.filter(w => w.kind === "aus");
      r.days++; r.min += tot;
      // way: Wege zwischen Wohnung und erster Tätigkeitsstätte. Ohne Angabe Hin- und Rückweg; beginnt oder endet der Tag auswärts, zählt nur die halbe Pauschale (H 9.10 LStH)
      if (E.length) { r.erste++; const km = Math.max(...E.map(w => +w.km || 0)), F = E.filter(w => w.way == null || w.way > 1), O = {}; E.forEach(w => { if (w.way === 1) O[fold(w.ort)] = Math.max(O[fold(w.ort)] || 0, commute(w.km, year) / 2); }); const c = Math.max(F.length ? commute(Math.max(...F.map(w => +w.km || 0)), year) : 0, Math.round(Object.values(O).reduce((a, x) => a + x, 0))); if (!F.length && Object.keys(O).length) r.one++; if (km) r.ersteC += c; else if (E.some(w => w.way !== 0)) r.noKm++; if (E.some(w => w.extra)) r.extra++; if (new Set(E.map(w => +w.km || 0).filter(Boolean)).size > 1) r.multi++; }
      // Homeoffice: überwiegend zu Hause und nicht im Betrieb, oder dort fehlt dauerhaft ein eigener Arbeitsplatz
      if (W.some(w => w.kind === "home")) { r.homeAll++; if (W.some(w => w.kind === "home" && w.nd) || (!E.length && (h * 2 > tot || W.every(w => w.kind === "home")))) r.home++; }
      if (A.length) { r.aus++; A.forEach(w => { if (w.auto) r.km += +w.km || 0; }); if (A.some(w => w.h8)) r.meal++; }
    });
    r.homeC = Math.min(r.home, 210) * 600; r.kmC = Math.round(r.km * 30); r.mealC = r.meal * 1400; return r;
  }
  /** Einträge im Betrieb an den Tagen, die workYear als „Entfernung fehlt“ zählt */
  function kmMissing(list, year) {
    const D = {}; (list || []).filter(w => w.kind === "erste" && (w.b || w.min != null) && w.d.slice(0, 4) === String(year)).forEach(w => { (D[w.d] = D[w.d] || []).push(w); });
    return Object.keys(D).sort().flatMap(d => D[d].some(w => +w.km > 0) ? [] : D[d].filter(w => w.way !== 0));
  }
  /** Ankunft und Abfahrt aus den Ortsmeldungen zu Besuchen verbinden. Kurze Lücken zählen als Pause, sehr kurze Besuche fallen weg. */
  function visits(ev) {
    const O = []; (ev || []).slice().sort((a, b) => a.at - b.at).forEach(e => {
      const l = O.filter(v => v.p === e.p).pop();
      if (e.in) { if (l && !l.to && keyOf(new Date(l.from)) !== keyOf(new Date(e.at))) { l.lost = true; O.push({ p: e.p, from: e.at, to: null }); } else if (l && l.to && e.at - l.to < 20 * 6e4) l.to = null; else if (!l || l.to) O.push({ p: e.p, from: e.at, to: null }); } else if (l && !l.to) l.to = e.at;
    });
    return O.filter(v => !v.to || v.to - v.from >= 10 * 6e4);
  }
  /** Wofür eine Ausgabe in der Steuererklärung zählen kann: Name, Bereich, Stichwörter */
  const TAX = [
    ["Arbeitsmittel", "Beruf (Anlage N)", "laptop|notebook|drucker|toner|druckerpatrone|schreibtisch|bürostuhl|monitor|tastatur|usb|festplatte|druckerpapier|kopierpapier|arbeitsmaterial|unterrichtsmaterial|laminier"],
    ["Fachliteratur", "Beruf (Anlage N)", "fachbuch|fachliteratur|schulbuch|fachzeitschrift|lehrerhandbuch"],
    ["Fortbildung", "Beruf (Anlage N)", "fortbildung|weiterbildung|seminar|lehrgang|tagung|fachkongress"],
    ["Software und Abos", "Beruf (Anlage N)", "claude|chatgpt|microsoft 365|office 365|adobe|software|cloudspeicher|icloud|dropbox"],
    ["Telefon und Internet", "Beruf (Anlage N)", "internet|telekom|vodafone|1&1|o2|handyvertrag|festnetz"],
    ["Berufsverband", "Beruf (Anlage N)", "gewerkschaft|gew|verdi|vbe|philologenverband|berufsverband"],
    ["Reisekosten", "Beruf (Anlage N)", "klassenfahrt|dienstreise|exkursion"],
    ["Handwerker", "Haushalt (§ 35a)", "handwerker|elektriker|installateur|klempner|maler|schornsteinfeger|heizungswartung|dachdecker"],
    ["Haushaltshilfe und Garten", "Haushalt (§ 35a)", "putzhilfe|reinigungskraft|haushaltshilfe|gärtner|winterdienst|fensterputzer|umzugsfirma"],
    ["Kinderbetreuung", "Kinder", "kita|kindergarten|tagesmutter|hort|babysitter|ogs"],
    ["Spenden und Beiträge", "Sonderausgaben", "spende|unicef|brot für die welt|rotes kreuz|kirchgeld"],
    ["Versicherungen", "Vorsorge", "haftpflicht|berufsunfähigkeit|krankenversicherung|unfallversicherung|risikoleben|riester|rürup"],
    ["Gesundheitskosten", "Außergewöhnliche Belastungen", "zahnersatz|brille|zuzahlung|physiotherapie|hörgerät|rezept"],
    ["Sonstiges", "Sonstiges", ""]];
  const taxOf = s => { const x = " " + norm(s) + " "; const h = TAX.find(t => t[2] && t[2].split("|").some(w => new RegExp("[^a-zäöüß0-9]" + w + (w.length < 6 ? "[^a-zäöüß0-9]" : "")).test(x))); return h ? h[0] : ""; };
  /** Vorschlag für eine Ausgabe: erst, wie derselbe Text früher eingeordnet wurde, dann Stichwörter */
  function taxGuess(t, old) { const k = norm(t); if (!k) return ""; const o = (old || []).filter(m => !m.in && m.tx != null && norm(m.t) === k).sort((a, b) => a.d < b.d ? 1 : -1)[0]; return o ? o.tx : taxOf(t); }
  /** Alle Ausgaben eines Jahres, die für die Steuer markiert sind, nur tatsächlich erfolgte; dazu Unmarkiertes, das passen könnte */
  function taxYear(ctx, year) {
    const X = []; for (let i = 1; i <= 12; i++) { const ym = year + "-" + String(i).padStart(2, "0"); money(ctx, ym).list.forEach(x => { if (!x.in && !x.goal) X.push(x); }); }
    const tagged = X.filter(x => x.tx).map(x => Object.assign({}, x, { part: Math.round(x.c * (x.txp == null ? 100 : x.txp) / 100) }));
    const maybe = X.filter(x => x.tx == null && taxGuess(x.t, ctx.money));
    return { groups: TAX.map(t => { const l = tagged.filter(x => x.tx === t[0]).sort((a, b) => a.d < b.d ? -1 : 1); return { n: t[0], area: t[1], list: l, c: l.reduce((a, x) => a + x.part, 0) }; }).filter(g => g.list.length), c: tagged.reduce((a, x) => a + x.part, 0), open: tagged.filter(x => !x.bl).length, maybe, tagged };
  }
  /** Tabelle für Excel: Strichpunkt, deutsches Komma. Formeln aus Texten werden entschärft. */
  const csv = rows => "\ufeff" + rows.map(r => r.map(v => { if (v == null) return ""; if (typeof v === "number") return String(v).replace(".", ","); let s = String(v).replace(/\s+/g, " "); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[;"]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(";")).join("\r\n") + "\r\n";

  function moneyHints(ctx) {
    const H = [], t = ctx.today, ym = t.slice(0, 7), m = money(ctx, ym);
    m.budgets.filter(b => b.used >= b.c * 0.9 && b.c > 0).forEach(b => { const o = b.used - b.c; H.push({ k: "money", pr: o > 0 ? 6 : 5, title: "Budget für " + b.cat + (o > 0 ? " überschritten" : o === 0 ? " aufgebraucht" : " fast aufgebraucht"), text: euro(b.used) + " von " + euro(b.c) + " in diesem Monat. " + (m.days === 1 ? "Heute ist der letzte Tag." : "Der Monat hat noch " + m.days + " Tage.") }); });
    if (m.in && m.left < 0) H.push({ k: "money", pr: 7, title: "Diesen Monat reicht das Geld nicht ganz", text: "Ihr habt bisher " + euro(-m.left) + " mehr ausgegeben, als an Einnahmen eingetragen ist." });
    // große, seltene Rechnungen früh ankündigen
    (ctx.bills || []).filter(b => !b.in && +b.every >= 3).forEach(b => { for (let i = 0; i < 2; i++) { const d = billDay(b, mAdd(ym, i)); if (d && d >= t && d <= addDays(t, 21)) { H.push({ k: "money", pr: 5, day: d, title: b.t + " wird bald fällig", text: euro(b.c) + " am " + wdm(d).replace(/\.$/, "") + "." }); break; } } });
    return H;
  }

  // ---------------------------------------------------------------- Schlaf
  /** epochs: [[zeit_ms, bewegung 0–10 (Sekunden mit Bewegung / 3), lautstärke_dB, schnarchen 0/1], ...] je 30 s. Grobe Schätzung, keine Medizin. */
  function sleepStats(epochs) {
    if (!epochs || epochs.length < 20) return null;
    const E = epochs.slice().sort((a, b) => a[0] - b[0]), n = E.length;
    const mv = E.map(e => +e[1] || 0), pos = mv.filter(x => x > 0).sort((a, b) => a - b);
    const ref = Math.min(3, Math.max(1, pos.length ? pos[Math.floor(pos.length * 0.75)] : 1));
    // gleitende Aktivität über ±2,5 Minuten
    const act = mv.map((_, i) => { let s = 0, w = 0; for (let j = -5; j <= 5; j++) if (mv[i + j] != null) { const g = 1 - Math.abs(j) / 6; s += Math.min(4, mv[i + j] / ref) * g; w += g; } return s / w; });
    let gaps = 0;
    for (let i = 1; i < n; i++) { const g = E[i][0] - E[i - 1][0]; if (g > 12e4) gaps += g - 3e4; }
    // eingeschlafen: erste 10 ruhigen Minuten; aufgewacht: Ende der letzten ruhigen 5 Minuten
    const quiet = i => act[i] < 0.45; let on = 0, off = n - 1;
    for (let i = 0, c = 0; i < n; i++) { c = quiet(i) ? c + 1 : 0; if (c >= 20) { on = i - 19; break; } if (i === n - 1) return null; }
    for (let i = n - 1, c = 0; i > on; i--) { c = quiet(i) ? c + 1 : 0; if (c >= 10) { off = i + 9; break; } }
    const st = act.map((a, i) => i < on || i > off ? "w" : a >= 1.3 ? "w" : null);
    for (let i = on; i <= off; i++) if (!st[i]) { let still = true; for (let j = -10; j <= 10; j++) if (act[i + j] != null && act[i + j] > 0.25) { still = false; break; } st[i] = still ? "d" : "l"; }
    const cnt = k => st.slice(on, off + 1).filter(x => x === k).length / 2;
    const light = cnt("l"), deep = cnt("d"), awake = cnt("w"), asleep = light + deep;
    const lat = (E[on][0] - E[0][0]) / 6e4, snore = E.slice(on, off + 1).filter(e => e[3]).length / 2;
    let wakes = 0; for (let i = on + 1; i <= off; i++) if (st[i] === "w" && st[i - 1] !== "w") wakes++;
    const eff = asleep / Math.max(1, asleep + awake + lat);
    const q = Math.round(Math.max(0, Math.min(100, 50 * Math.min(1, asleep / 450) + 35 * Math.max(0, Math.min(1, (eff - 0.5) / 0.42)) + 15 * Math.max(0, 1 - wakes / 12))));
    return { from: E[0][0], to: E[n - 1][0] + 3e4, on: E[on][0], off: E[off][0] + 3e4, asleep: Math.round(asleep), light: Math.round(light), deep: Math.round(deep),
      awake: Math.round(awake), latency: Math.round(lat), wakes, snore: Math.round(snore), eff: Math.round(eff * 100), q, gap: Math.round(gaps / 6e4), st: st.join("") };
  }

  const api = { DAY, keyOf, addDays, diff, wday, monday, isDay, WD, WDL, dm, wdm, span, DEPTS, SLOTS, WORK_WORDS, evFrom, evTo, onDay, dayEvents, hours, hasWord, words,
    isWork, week, seen, contact, busyWeek, rhythm, freeSlots, isBackground, hardRanges, choreDue, choreWho, hints, ago, hm, mergeShop, FIELDS, field, setField, slotOf, orderDay, pickVar, potUsed, demand, ware, wkey, fitW, addUp, need, missing, buyRows, changeMeals, unlist, sweep, release, planImport, planObj, hash, noteOf, fmtQ, dept, ing, parsePlan, sleepStats, num, str, norm, CATS, OLDCAT, NONFOOD, catNow, catHit, shopKey, taxCat, budCats, cents, euro, catOf, parseSpend, mAdd, billDay, billIn, billOut, dues, real, tagsOf, money, billMonth, goal, chips, chipOf, suggest, suggestMeal, CHIPS, PLACES, fold, food, isWeight, grams, kcalOf, stockItem, parseReceipt, parseBon, findStock, needOf, part, restOf, eaten, stockLines, r2, KINDW, dist, placeAt, coords, hmin, workMin, commute, workYear, kmMissing, visits, TAX, taxOf, taxGuess, taxYear, csv };
  if (typeof module === "object" && module.exports) module.exports = api; else root.FL = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
