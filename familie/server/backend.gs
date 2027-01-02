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
