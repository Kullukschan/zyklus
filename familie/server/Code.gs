/* Familie – Google-Teil. Läuft als Google Apps Script im eigenen Google-Konto:
   - liest und schreibt den Google Kalender,
   - speichert die gemeinsamen Listen in einer eigenen Google-Tabelle,
   - schickt auf Wunsch morgens eine Übersicht per E-Mail,
   - bietet Claude einen Zugang (MCP),
   - sichert auf Wunsch jede Nacht nach OneDrive,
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
    if (body.a === 'od') return json_(od_(body));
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
  var full = !since || since < min, out = { ok: true, rev: rev, full: full, errors: errors, types: TYPES, rem: 1, items: [], tz: Session.getScriptTimeZone(), od: odStand_() };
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
    if (me.length) { L.push('', 'Essen'); me.forEach(function (m) { L.push('• ' + m.slot + ': ' + m.title); }); }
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

// ------------------------------------------------------------------ Sicherung nach OneDrive
/* Dieser Teil ist die einzige Stelle mit Zugang zu OneDrive. Die Geräte schicken ihm ihre Dateien, er legt sie in den Ordner „Apps/Familien-App“. Auf andere Dateien in OneDrive hat er keinen Zugriff (Files.ReadWrite.AppFolder).
   Skripteigenschaften: ODR_ID Anwendungs-ID bei Microsoft (kein Geheimnis), ODR_TOK Anmeldung, ODR_DEV laufende Anmeldung, ODR_P Personen mit eigenem Ordner, ODR_ST Stand.
   Was unter „Privat/<Person>“ liegt, gibt er nur mit dem Schlüssel dieser Person heraus. Der Familiencode allein genügt dafür nicht. Claude hat hier keinen Zugang. */
var OD_AUTH_ = 'https://login.microsoftonline.com/consumers/oauth2/v2.0/', OD_ROOT_ = 'https://graph.microsoft.com/v1.0/me/drive/special/approot', OD_SCOPE_ = 'offline_access Files.ReadWrite.AppFolder';
function odFehler_(code, msg) { var e = new Error(msg); e.od = code; return e; }
function odLies_(k) { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(k)) || {}; } catch (x) { return {}; } }
function odMerk_(k, o) { PropertiesService.getScriptProperties().setProperty(k, JSON.stringify(o)); }
function odHash_(t) { return hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(t), Utilities.Charset.UTF_8)); }
function odHolen_(url, o) {
  o.muteHttpExceptions = true;
  try { return UrlFetchApp.fetch(url, o); }
  catch (x) { var m = String(x && x.message || x); throw /permission|authoriz|berechtig|autoris/i.test(m) ? odFehler_('erlaubnis', 'Google fehlt noch die Erlaubnis. Starte im Google-Teil einmal oneDrivePruefen.') : odFehler_('netz', 'OneDrive ist gerade nicht erreichbar.'); }
}
function odJson_(r) { try { return JSON.parse(r.getContentText()) || {}; } catch (x) { return {}; } }

/** Von Hand starten (▶), wenn die App es verlangt. Dabei fragt Google nach der Erlaubnis für Verbindungen nach außen. */
function oneDrivePruefen() {
  try {
    odHolen_('https://login.microsoftonline.com/consumers/v2.0/.well-known/openid-configuration', { method: 'get' });
    if (!PropertiesService.getScriptProperties().getProperty('ODR_TOK')) return Logger.log('Die Erlaubnis ist da. Melde dich jetzt in der App unter Mehr, Sicherung bei OneDrive an.');
    nachts(); var st = odLies_('ODR_ST'); Logger.log(st.err ? 'Es klappt noch nicht: ' + st.err : 'OneDrive ist verbunden, die Sicherung wurde gerade geschrieben.');
  } catch (x) { Logger.log('Es klappt noch nicht: ' + String(x && x.message || x)); }
}

/** Zugang für etwa eine Stunde. Die Anmeldung selbst erneuert sich dabei und bleibt gültig, solange sie benutzt wird. */
function odZugang_(neu) {
  var P = PropertiesService.getScriptProperties(), C = CacheService.getScriptCache(), t = neu ? null : C.get('odTok'); if (t) return t;
  var ref = P.getProperty('ODR_TOK'); if (!ref) throw odFehler_('odaus', 'OneDrive ist nicht verbunden.');
  var r = odHolen_(OD_AUTH_ + 'token', { method: 'post', payload: { client_id: P.getProperty('ODR_ID'), grant_type: 'refresh_token', refresh_token: ref, scope: OD_SCOPE_ } }), j = odJson_(r);
  if (!j.access_token) throw /invalid_grant|interaction_required|unauthorized_client|invalid_client/.test(j.error || '') ? odFehler_('odlogin', 'Die Anmeldung bei Microsoft gilt nicht mehr. Melde dich in der App unter Mehr, Sicherung neu an.') : odFehler_('netz', 'Microsoft antwortet gerade nicht (' + r.getResponseCode() + ').');
  if (j.refresh_token && P.getProperty('ODR_TOK') === ref) P.setProperty('ODR_TOK', j.refresh_token);
  C.put('odTok', j.access_token, Math.max(60, Math.min(21000, (+j.expires_in || 3600) - 300))); return j.access_token;
}
function odRuf_(method, url, o) {
  o = o || {}; var r, c;
  for (var i = 0; i < 2; i++) {
    r = odHolen_(url, Object.assign({}, o, { method: method, headers: { Authorization: 'Bearer ' + odZugang_(i > 0) } })); c = r.getResponseCode(); if (c !== 401) break;
  }
  if (c === 507 || /quotaLimitReached|insufficientStorage/i.test(c >= 400 ? r.getContentText() : '')) throw odFehler_('voll', 'In OneDrive ist kein Platz mehr.');
  if (c === 401 || c === 403) throw odFehler_('odlogin', 'Microsoft lehnt den Zugriff auf OneDrive ab. Melde dich in der App unter Mehr, Sicherung neu an.');
  if (c === 429 || c >= 500) throw odFehler_('netz', 'OneDrive ist gerade beschäftigt. Die App versucht es später noch einmal.');
  return r;
}

/** Nur eigene Unterordner, keine Sonderzeichen, die OneDrive nicht erlaubt */
function odTeile_(p) {
  var T = String(p || '').split('/'); if (!T.length || T.length > 6) throw odFehler_('format', 'Ungültiger Dateiname');
  T.forEach(function (t) { if (!t || t.length > 140 || /[\\:*?"<>|\u0000-\u001f]/.test(t) || /^[. ]|[. ]$/.test(t)) throw odFehler_('format', 'Ungültiger Dateiname'); }); return T;
}
function odUrl_(T, tail) { return OD_ROOT_ + (T.length ? ':/' + T.map(encodeURIComponent).join('/') + (tail ? ':' + tail : '') : tail || ''); }
/** Pfad aus der App → Teile. Mit who liegt er im privaten Ordner der Person und verlangt ihren Schlüssel. */
function odPfad_(b, p) {
  var T = odTeile_(p); if (!b.who) { if (T[0].toLowerCase() === 'privat') throw odFehler_('odkey', 'Dieser Ordner ist privat.'); return T; }
  return ['Privat', odPerson_(b).dir].concat(T);
}
function odPerson_(b) {
  var A = odLies_('ODR_P'), x = Object.prototype.hasOwnProperty.call(A, String(b.who)) ? A[b.who] : null;
  if (!x || !gleich_(odHash_(b.key), x.h)) throw odFehler_('odkey', 'Dieses Gerät kennt deinen Schlüssel für OneDrive nicht. Verbinde es unter Mehr, Meine Geräte.'); return x;
}
function odOrdner_(T) {
  for (var i = 0; i < T.length; i++) {
    var c = odRuf_('post', odUrl_(T.slice(0, i), '/children'), { contentType: 'application/json', payload: JSON.stringify({ name: T[i], folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }) }).getResponseCode();
    if (c !== 409 && (c < 200 || c > 299)) throw odFehler_('netz', 'Der Ordner in OneDrive ließ sich nicht anlegen (' + c + ').');
  }
}
/** Schreiben. Zurück kommt die Größe, die OneDrive meldet; nur wenn sie stimmt, gilt die Datei als gesichert. */
function odSchreib_(T, bytes, type) {
  var put = function () { return odRuf_('put', odUrl_(T, '/content'), { contentType: type || 'application/octet-stream', payload: bytes }); }, r = put();
  if (r.getResponseCode() === 404 || r.getResponseCode() === 409) { odOrdner_(T.slice(0, -1)); r = put(); }
  var j = odJson_(r); if (r.getResponseCode() > 299 || j.size !== bytes.length) throw odFehler_('netz', 'OneDrive hat eine Datei nicht vollständig angenommen (' + r.getResponseCode() + ').'); return j.size;
}
function odListe_(T) {
  var out = [], url = odUrl_(T, '/children') + '?$select=name,size,folder,lastModifiedDateTime&$top=200';
  for (var i = 0; url && i < 40; i++) {
    if (url.indexOf('https://graph.microsoft.com/') !== 0) break; var r = odRuf_('get', url); if (r.getResponseCode() === 404) return []; var j = odJson_(r); if (r.getResponseCode() > 299 || !j.value) throw odFehler_('netz', 'OneDrive antwortet nicht wie erwartet (' + r.getResponseCode() + ').');
    j.value.forEach(function (x) { out.push({ n: x.name, b: x.size, d: !!x.folder, at: Date.parse(x.lastModifiedDateTime) || 0 }); }); url = j['@odata.nextLink'];
  } if (url) throw odFehler_('netz', 'Der Ordner in OneDrive enthält zu viele Dateien.'); return out;
}
function odLesen_(T) {
  var r = odRuf_('get', odUrl_(T, '')), j = odJson_(r); if (r.getResponseCode() === 404) throw odFehler_('fehlt', 'Diese Datei liegt nicht mehr in OneDrive.');
  var u = j['@microsoft.graph.downloadUrl']; if (!u) throw odFehler_('netz', 'OneDrive gibt die Datei gerade nicht heraus.'); if (j.size > 3e7) throw odFehler_('gross', 'Die Datei ist zu groß. Lade sie in der OneDrive-App herunter.');
  r = odHolen_(u, { method: 'get' }); if (r.getResponseCode() !== 200) throw odFehler_('netz', 'OneDrive gibt die Datei gerade nicht heraus.'); return Utilities.base64Encode(r.getContent());
}

function odStand_() {
  var P = PropertiesService.getScriptProperties(), st = odLies_('ODR_ST'), A = odLies_('ODR_P'), D = odLies_('ODR_DEV'), o = {}; Object.keys(A).forEach(function (k) { o[k] = { dev: A[k].dev, n: A[k].n, at: A[k].at }; });
  return { on: !!P.getProperty('ODR_TOK'), id: P.getProperty('ODR_ID') || '', c: P.getProperty('ODR_C') || '', at: st.at || 0, err: st.err || '', p: o, wait: D.code && D.end > Date.now() ? { code: D.code, url: D.url } : null };
}
function od_(b) {
  try { return Object.assign({ ok: true }, odMach_(b)); } catch (x) { if (!x || !x.od) throw x; return { ok: false, code: x.od, msg: x.message }; }
}
function odMach_(b) {
  var P = PropertiesService.getScriptProperties(), r, j, D, A, x;
  if (b.f === 'stand') return { od: odStand_() };
  if (b.f === 'start') {
    var id = String(b.id || '').trim().toLowerCase(); if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) throw odFehler_('format', 'Das ist keine Anwendungs-ID. Sie sieht aus wie 1234abcd-12ab-34cd-56ef-1234567890ab.');
    r = odHolen_(OD_AUTH_ + 'devicecode', { method: 'post', payload: { client_id: id, scope: OD_SCOPE_ } }); j = odJson_(r);
    if (!j.device_code) throw odFehler_('ms', 'Microsoft kennt diese Anwendungs-ID nicht oder erlaubt sie nicht für private Konten.' + (j.error_description ? ' Meldung: ' + String(j.error_description).split('\n')[0].slice(0, 200) : ''));
    odMerk_('ODR_DEV', { id: id, dc: j.device_code, code: String(j.user_code), url: /^https:\/\/([a-z]+\.)*microsoft\.com\//.test(j.verification_uri) ? j.verification_uri : 'https://www.microsoft.com/link', end: Date.now() + (+j.expires_in || 900) * 1000 }); return { od: odStand_() };
  }
  if (b.f === 'frage') {
    D = odLies_('ODR_DEV'); if (!D.dc) return { od: odStand_() };
    r = odHolen_(OD_AUTH_ + 'token', { method: 'post', payload: { client_id: D.id, grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: D.dc } }); j = odJson_(r);
    if (/authorization_pending|slow_down/.test(j.error || '') && D.end > Date.now()) return { od: odStand_() };
    P.deleteProperty('ODR_DEV');
    if (!j.access_token || !j.refresh_token) throw odFehler_('ms', /declined/.test(j.error || '') ? 'Die Anmeldung wurde abgelehnt.' : /expired/.test(j.error || '') || D.end <= Date.now() ? 'Der Code ist abgelaufen. Bitte beginne neu.' : 'Die Anmeldung hat nicht geklappt. Ist bei Microsoft „Öffentliche Clientflows zulassen“ eingeschaltet?' + (j.error_description ? ' Meldung: ' + String(j.error_description).split('\n')[0].slice(0, 200) : ''));
    P.setProperty('ODR_ID', D.id); P.setProperty('ODR_C', String(Date.now())); P.setProperty('ODR_TOK', j.refresh_token); P.deleteProperty('ODR_P'); P.deleteProperty('ODR_ST'); CacheService.getScriptCache().removeAll(['odTok']);
    odUhr_(true); nachts(); return { od: odStand_(), neu: true };
  }
  if (b.f === 'aus') { ['ODR_TOK', 'ODR_DEV', 'ODR_P', 'ODR_ST'].forEach(function (k) { P.deleteProperty(k); }); CacheService.getScriptCache().removeAll(['odTok']); odUhr_(false); return { od: odStand_() }; }
  if (b.f === 'jetzt') { nachts(); return { od: odStand_() }; }
  // Person anmelden oder ihren Schlüssel erneuern (nur mit dem alten). lead: Dieses Gerät schreibt die Tabellen.
  if (b.f === 'ich') {
    if (!P.getProperty('ODR_TOK')) throw odFehler_('odaus', 'OneDrive ist nicht verbunden.'); if (!/^[A-Za-z0-9_-]{1,64}$/.test(b.who || '') || !/^[A-Za-z0-9_-]{30,80}$/.test(b.key || '')) throw odFehler_('format', 'Ungültige Anfrage');
    var lock = LockService.getScriptLock(); lock.waitLock(20000);
    try {
      A = odLies_('ODR_P'); x = Object.prototype.hasOwnProperty.call(A, b.who) ? A[b.who] : null; var h = odHash_(b.key);
      if (!x) { if (b.lead === 0) throw odFehler_('odkey', 'Für diese Person ist noch nichts eingeschaltet.'); var dir = odTeile_(String(b.dir || 'Person').replace(/\//g, ' '))[0]; if (Object.keys(A).some(function (k) { return A[k].dir.toLowerCase() === dir.toLowerCase(); })) dir += ' ' + b.who.slice(0, 6); x = A[b.who] = { h: h, dir: dir, dev: '', n: '', at: 0 }; }
      else if (!gleich_(h, x.h)) { if (!gleich_(odHash_(b.old), x.h)) throw odFehler_('odkey', 'Dieses Gerät kennt deinen Schlüssel für OneDrive nicht. Verbinde es unter Mehr, Meine Geräte.'); x.h = h; }
      if (b.lead) { x.dev = String(b.dev || '').slice(0, 20); x.n = String(b.n || '').slice(0, 60); } odMerk_('ODR_P', A);
    } finally { lock.releaseLock(); } return { od: odStand_() };
  }
  if (b.f === 'fertig') { odPerson_(b); A = odLies_('ODR_P'); A[b.who].at = Date.now(); odMerk_('ODR_P', A); return { od: odStand_() }; }
  if (b.f === 'leg') return { b: (b.files || []).slice(0, 20).map(function (f) { return odSchreib_(odPfad_(b, f.p), f.b != null ? Utilities.base64Decode(f.b) : Utilities.newBlob(String(f.t)).getBytes(), f.b != null ? 'application/octet-stream' : 'text/plain; charset=utf-8'); }) };
  if (b.f === 'liste') return { l: odListe_(odPfad_(b, b.p)) };
  if (b.f === 'hole') return { b: odLesen_(odPfad_(b, b.p)) };
  return { ok: false, code: 'format', msg: 'Unbekannte Anfrage' };
}
function odUhr_(an) {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'nachts') ScriptApp.deleteTrigger(t); });
  if (an) ScriptApp.newTrigger('nachts').timeBased().everyDays(1).atHour(3).create();
}
/** Jede Nacht, ohne dass ein Gerät an sein muss: alle gemeinsamen Einträge als Datei, die sich in der App zurückholen lässt. Eine je Wochentag und eine je Monat, so überschreibt ein Fehler nie alles. */
function nachts() {
  if (!PropertiesService.getScriptProperties().getProperty('ODR_TOK')) return; var st = odLies_('ODR_ST');
  try {
    var items = {}, n = 0; rows_(tabelle_()).forEach(function (r) { if (r.json && r.type !== 'share') { items[r.id] = { type: r.type, data: JSON.parse(r.json) }; n++; } });
    if (!n) throw odFehler_('leer', 'In der Tabelle steht nichts, was sich sichern lässt.');
    var d = new Date(), tag = Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd'), few = st.n > 20 && n < st.n / 2;
    var B = Utilities.newBlob(JSON.stringify({ app: 'Familien-App', hinweis: 'Diese Datei schreibt die Familien-App bei jeder Sicherung neu.', version: 1, tag: tag, items: items }, null, 1)).getBytes();
    var wd = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'][new Date(tag + 'T12:00:00Z').getUTCDay()];
    odSchreib_(['Sicherung', few ? 'Familie-Sicherung auffällig klein ' + tag + '.json' : 'Familie-Sicherung ' + wd + '.json'], B, 'application/json');
    if (!few) odSchreib_(['Sicherung', 'Familie-Sicherung ' + tag.slice(0, 7) + '.json'], B, 'application/json');
    odMerk_('ODR_ST', { at: Date.now(), n: n, err: few ? 'In der Tabelle stehen viel weniger Einträge als zuletzt (' + n + ' statt ' + st.n + '). Prüfe bitte, ob etwas fehlt. Die früheren Sicherungen sind noch da.' : '' });
  } catch (x) { st.err = x && x.od ? x.message : 'Die nächtliche Sicherung ist fehlgeschlagen: ' + String(x && x.message || x).slice(0, 200); odMerk_('ODR_ST', st); }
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
var S_ = { type: 'string' }, ING_ = { type: 'object', properties: { name: S_, menge: { type: 'number' }, einheit: S_, abteilung: { type: 'string', enum: FL_DEPTS_() } }, required: ['name'] };
function FL_DEPTS_() { return ['Obst & Gemüse', 'Kräuter', 'Kühlregal', 'Fleisch & Wurst', 'Tiefkühl', 'Trockenes & Konserven', 'Backen', 'Öl, Essig & Gewürze', 'Getränke', 'Drogerie & Haushalt', 'Sonstiges']; }
var TOOLS_ = [
  { name: 'uebersicht', description: 'Zeigt Termine, Essensplan, Speisekammer, Einkaufsliste, offene To-dos, Haushaltsaufgaben, Freunde und Verwandte (zuletzt gesehen oder gesprochen) und Hinweise der Familie. Zuerst aufrufen, bevor du etwas planst.', inputSchema: { type: 'object', properties: { tage: { type: 'integer', minimum: 1, maximum: 60, description: 'Tage ab heute, Standard 14' } } }, annotations: { readOnlyHint: true } },
  { name: 'essen_planen', description: 'Trägt Mahlzeiten in den Essensplan ein. Eine vorhandene Mahlzeit am selben Tag und zur selben Tageszeit wird ersetzt. Mengen gelten für die ganze Familie.', inputSchema: { type: 'object', properties: { mahlzeiten: { type: 'array', items: { type: 'object', properties: { datum: { type: 'string', description: 'JJJJ-MM-TT' }, mahlzeit: { type: 'string', enum: ['Frühstück', 'Mittag', 'Snack', 'Abend'] }, titel: S_, kcal: { type: 'number', description: 'pro Person' }, portionen: { type: 'number' }, zutaten: { type: 'array', items: ING_ }, zubereitung: { type: 'array', items: S_ } }, required: ['datum', 'mahlzeit', 'titel'] } }, zutaten_auf_einkaufsliste: { type: 'boolean' } }, required: ['mahlzeiten'] }, annotations: { destructiveHint: true } },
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
      essen: by.meal.filter(function (m) { return m.date >= FL.addDays(t, -7) && m.date <= to; }).map(function (m) { return { datum: m.date, mahlzeit: m.slot, titel: m.title, kcal: m.kcal || undefined }; }),
      einkaufsliste: by.shop.filter(function (x) { return !x.done; }).map(function (x) { return { id: x.id, name: x.n, menge: FL.fmtQ(x.q, x.u) || undefined, abteilung: x.d }; }),
      todos: by.todo.filter(function (x) { return !x.done; }).map(function (x) { return { id: x.id, titel: x.title, faellig: x.due || undefined, person: nm(x.who) || undefined }; }),
      haushalt: by.chore.map(function (x) { return { aufgabe: x.title, faellig: FL.choreDue(x), dran: nm(FL.choreWho(x)) || undefined }; }),
      freunde: by.friend.map(function (f) { var s = FL.seen(f, c.hist.concat(c.events), t); var k = FL.contact(f, c.hist.concat(c.events), t); return { name: f.name, familie: f.kind === 'fam' || undefined, zuletzt_gesprochen: k.last || undefined, wunschabstand_gespraech_tage: +f.talk || undefined, zuletzt: s.last, naechstes_treffen: s.next || undefined, wunschabstand_tage: +f.every || undefined }; }),
      speisekammer: FL.stockLines(by.stock),
      hinweise: FL.hints(c).map(function (h) { return h.title + '. ' + h.text + (h.slots ? ' ' + h.slots.map(function (s) { return s.day + ' ' + s.from; }).join(', ') : ''); }) });
  }
  if (name === 'essen_planen') {
    var p = FL.parsePlan({ mahlzeiten: a.mahlzeiten }), ops = [], ings = [];
    p.meals.forEach(function (m) {
      by.meal.filter(function (o) { return o.date === m.date && o.slot === m.slot; }).forEach(function (o) { ops.push({ id: o.id, del: true }); });
      ops.push({ id: neu_(), type: 'meal', data: m }); ings = ings.concat(m.ing);
    });
    if (a.zutaten_auf_einkaufsliste) ops = ops.concat(shopAdd_(by, ings));
    write_(ops);
    return p.meals.length + ' Mahlzeiten eingetragen' + (a.zutaten_auf_einkaufsliste ? ', Zutaten stehen auf der Einkaufsliste' : '') + (p.bad.length ? '. Nicht lesbar: ' + p.bad.join(', ') : '') + '.';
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
    const M = ctx.meals || [], used = M.filter(m => m.date === day).map(m => m.slot), slot = ["Abend", "Mittag", "Frühstück", "Snack"].find(s => !used.includes(s)) || "Abend", D = {};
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
    const x = fold(n); if (!x) return null; const S = (stock || []).filter(s => s.q > 0).sort((a, b) => (a.exp || "9") < (b.exp || "9") ? -1 : 1), stem = w => w.replace(/(en|n|e|s)$/, "");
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
      const miss = [0, 1, 2].map(i => addDays(t, i)).filter(k => !(ctx.meals || []).some(m => m.date === k && m.slot === "Abend"));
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

  /** Zutaten in die Einkaufsliste einrechnen: gleiche Sache und Einheit wird addiert. Ergebnis: [{id|null, data}] */
  function mergeShop(shop, ings) {
    const out = [], pool = shop.filter(x => !x.done).map(x => ({ id: x.id, data: x }));
    ings.forEach(z => {
      const n = str(z.n, 80); if (!n) return;
      const q = num(z.q), u = str(z.u, 20);
      const hit = pool.find(x => norm(x.data.n) === norm(n) && norm(x.data.u) === norm(u) && (x.data.q == null) === (q == null));
      if (hit) {
        const d = Object.assign({}, hit.data); delete d.id; if (q != null) d.q = Math.round(((num(d.q) || 0) + q) * 100) / 100;
        hit.data = d; if (out.indexOf(hit) < 0) out.push(hit);
      } else { const x = { id: null, data: { n, q, u, d: dept(z.d), done: false } }; pool.push(x); out.push(x); }
    });
    return out;
  }
  function ing(z) {
    if (typeof z === "string") return { n: str(z, 80), q: null, u: "", d: "Sonstiges" };
    const raw = z.menge != null ? z.menge : z.q, q = num(raw);
    let u = str(z.einheit != null ? z.einheit : z.u, 20);
    if (q == null && raw) u = str(raw, 20);
    else if (!u && typeof raw === "string") u = str(raw.replace(/^[\s\d.,]+/, ""), 20);
    return { n: str(z.name != null ? z.name : z.n, 80), q, u, d: dept(z.abteilung != null ? z.abteilung : z.d) };
  }
  /** Essensplan aus Claude (eingefügter Text mit JSON oder fertiges Objekt) prüfen und in Einträge umwandeln */
  function parsePlan(src) {
    let o = src;
    if (typeof src === "string") {
      const m = src.match(/```(?:json)?\s*([\s\S]*?)```/), s = m ? m[1] : src.slice(src.indexOf("{"), src.lastIndexOf("}") + 1);
      try { o = JSON.parse(s); } catch (e) { throw new Error("Im Text steckt kein lesbarer Essensplan. Kopiere bitte die ganze Antwort von Claude."); }
    }
    if (!o || typeof o !== "object") throw new Error("Kein Essensplan gefunden.");
    const meals = [], bad = [];
    (Array.isArray(o.mahlzeiten) ? o.mahlzeiten : []).slice(0, 200).forEach(m => {
      if (!m || !isDay(m.datum) || !str(m.titel, 1)) { bad.push(m && m.titel || "?"); return; }
      const sl = SLOTS.find(s => norm(s) === norm(m.mahlzeit)) || (/früh/i.test(m.mahlzeit) ? "Frühstück" : /mittag/i.test(m.mahlzeit) ? "Mittag" : /snack|dessert|kaffee/i.test(m.mahlzeit) ? "Snack" : "Abend");
      meals.push({ date: m.datum, slot: sl, title: str(m.titel, 160), kcal: num(m.kcal), por: num(m.portionen) || null,
        ing: (Array.isArray(m.zutaten) ? m.zutaten : []).slice(0, 60).map(ing).filter(z => z.n), steps: (Array.isArray(m.zubereitung) ? m.zubereitung : m.zubereitung ? [m.zubereitung] : []).slice(0, 30).map(s => str(s, 600)) });
    });
    const shop = (Array.isArray(o.einkauf) ? o.einkauf : []).slice(0, 200).map(ing).filter(z => z.n);
    if (!meals.length && !shop.length) throw new Error("Im Text stehen keine Mahlzeiten und keine Einkäufe.");
    return { meals, shop, bad };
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
    isWork, week, seen, contact, busyWeek, rhythm, freeSlots, isBackground, hardRanges, choreDue, choreWho, hints, ago, hm, mergeShop, fmtQ, dept, ing, parsePlan, sleepStats, num, str, norm, CATS, OLDCAT, NONFOOD, catNow, catHit, shopKey, taxCat, budCats, cents, euro, catOf, parseSpend, mAdd, billDay, billIn, billOut, dues, real, tagsOf, money, billMonth, goal, chips, chipOf, suggest, suggestMeal, CHIPS, PLACES, fold, food, isWeight, grams, kcalOf, stockItem, parseReceipt, parseBon, findStock, needOf, part, restOf, eaten, stockLines, r2, KINDW, dist, placeAt, coords, hmin, workMin, commute, workYear, kmMissing, visits, TAX, taxOf, taxGuess, taxYear, csv };
  if (typeof module === "object" && module.exports) module.exports = api; else root.FL = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
