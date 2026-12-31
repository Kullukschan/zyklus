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
