/* Zyklus – Oberfläche für beide Varianten:
   - Variante A (iPhone, Web-App): Eingabe und Speicherung
   - Variante X (Partner-App auf Android, läuft in einer WebView): nur Ansicht */
(function () {
  "use strict";
  var NATIVE = window.ZyklusNative || null;
  var PARTNER = !!NATIVE || /partner/.test(location.hash);
  var STORE = PARTNER ? "zyklus-partner-v1" : "zyklus-v1";
  var DEFAULT_SERVER = "https://ntfy.sh";
  var M = window.ZM;
  var $ = function (id) { return document.getElementById(id); };
  var MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  var WD = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

  var KIND = {
    per: { name: "Periode", tip: "Viele haben jetzt weniger Energie, Krämpfe oder Rückenschmerzen. Wärme, Ruhe und Rücksicht tun oft gut." },
    perp: { name: "Periode (erwartet)", tip: "Die Periode wird um diese Zeit erwartet." },
    fol: { name: "Follikelphase", tip: "Nach der Periode steigt bei vielen die Energie, die Stimmung ist oft stabil." },
    fer: { name: "Fruchtbare Tage (geschätzt)", tip: "In dieser Zeit ist eine Schwangerschaft am wahrscheinlichsten." },
    ovu: { name: "Eisprung (geschätzt)", tip: "Rund um den Eisprung fühlen sich viele besonders energiegeladen." },
    lut: { name: "Lutealphase", tip: "Nach dem Eisprung: oft etwas ruhiger, manchmal mehr Schlafbedürfnis." },
    pms: { name: "Tage vor der Periode", tip: "Manche haben jetzt Spannungsgefühle, Reizbarkeit, Heißhunger oder Kopfschmerzen (PMS)." }
  };
  var CONTRA = [
    ["none", "Keine"],
    ["barrier", "Kondom, Diaphragma o. Ä. (ohne Hormone)"],
    ["nfp", "Natürliche Methode (Temperatur, Zervixschleim)"],
    ["copper_iud", "Kupferspirale / Kupferkette"],
    ["combined", "Pille (Kombi-Pille), Vaginalring oder Pflaster"],
    ["minipill", "Minipille"],
    ["hormonal_iud", "Hormonspirale"],
    ["implant", "Hormonstäbchen (Implantat)"],
    ["injection", "Dreimonatsspritze"]
  ];

  // ------------------------------------------------------------------ Speicher
  function load() {
    try { var s = JSON.parse(localStorage.getItem(STORE)); if (s) return s; } catch (e) { }
    return PARTNER ? { pair: null, data: null, got: 0, lastCheck: 0, err: "" }
      : { setup: null, pd: [], lh: [], updated: 0, sync: { server: DEFAULT_SERVER, topic: "", key: "", relay: false, lastPub: 0, pubErr: "" } };
  }
  var S = load();
  function save() { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { toast("Speichern fehlgeschlagen"); } }
  function changed() { S.updated = Date.now(); save(); schedulePublish(); }

  // ------------------------------------------------------------------ Hilfen
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function fmt(n, wd) {
    return new Date(n * M.DAY).toLocaleDateString("de-DE", wd ? { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" } : { day: "numeric", month: "short", timeZone: "UTC" });
  }
  function fmtTime(ms) {
    if (!ms) return "nie";
    var d = new Date(ms), now = new Date();
    var t = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === now.toDateString()) return "heute " + t;
    return d.toLocaleDateString("de-DE", { day: "numeric", month: "short" }) + " " + t;
  }
  function inDays(n) { return n === 0 ? "heute" : n === 1 ? "morgen" : n > 1 ? "in " + n + " Tagen" : "vor " + (-n) + " Tagen"; }
  var toastT;
  function toast(msg) {
    var t = $("toast"); t.textContent = msg; t.classList.remove("hidden");
    clearTimeout(toastT); toastT = setTimeout(function () { t.classList.add("hidden"); }, 2600);
  }
  function openModal(html, mount) {
    $("sheet").innerHTML = html; $("modal").classList.remove("hidden");
    var c = $("sheet").querySelector("[data-close]"); if (c) c.onclick = closeModal;
    if (mount) mount($("sheet"));
  }
  function closeModal() { $("modal").classList.add("hidden"); $("sheet").innerHTML = ""; }
  $("modal").addEventListener("click", function (e) { if (e.target === $("modal")) closeModal(); });
  window.__onBack = function () {
    if (!$("modal").classList.contains("hidden")) { closeModal(); return true; }
    if (sel.size) { sel.clear(); render(); return true; }
    return false;
  };

  // ------------------------------------------------------------------ Verschlüsselung
  function b64e(bytes) {
    var s = ""; for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64d(str) {
    var s = str.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "=";
    var b = atob(s), out = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) out[i] = b.charCodeAt(i); return out;
  }
  function rnd(n) { return crypto.getRandomValues(new Uint8Array(n)); }
  function aesKey(k) { return crypto.subtle.importKey("raw", b64d(k), "AES-GCM", false, ["encrypt", "decrypt"]); }
  function seal(obj, k) {
    var iv = rnd(12);
    return aesKey(k).then(function (key) {
      return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
    }).then(function (ct) {
      var c = new Uint8Array(ct), all = new Uint8Array(12 + c.length); all.set(iv); all.set(c, 12);
      return "Z1." + b64e(all);
    });
  }
  function unseal(str, k) {
    if (typeof str !== "string" || str.indexOf("Z1.") !== 0) return Promise.reject(new Error("Format"));
    var all = b64d(str.slice(3));
    return aesKey(k).then(function (key) {
      return crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, 12) }, key, all.slice(12));
    }).then(function (pt) { return JSON.parse(new TextDecoder().decode(pt)); });
  }
  function pairCode(sy) { return "ZYKLUS1|" + sy.server + "|" + sy.topic + "|" + sy.key; }
  function parsePair(t) {
    var p = String(t || "").trim().split("|");
    if (p.length !== 4 || p[0] !== "ZYKLUS1" || !/^https:\/\//.test(p[1]) || !/^[A-Za-z0-9_-]{16,64}$/.test(p[2])) return null;
    return { server: p[1].replace(/\/+$/, ""), topic: p[2], key: p[3] };
  }
  function newPairing() {
    S.sync.topic = "zk" + b64e(rnd(18));
    S.sync.key = b64e(rnd(32));
    S.sync.lastPub = 0;
  }

  // ------------------------------------------------------------------ Abgleich (A sendet)
  function shared() {
    var cut = M.today() - 450;
    return { v: 1, u: S.updated, s: S.setup, p: M.ranges(S.pd.filter(function (d) { return d >= cut; })), l: S.lh.filter(function (d) { return d >= cut; }) };
  }
  var pubT;
  function schedulePublish() { clearTimeout(pubT); pubT = setTimeout(publish, 1500); }
  function publish() {
    if (PARTNER || !S.sync.relay || !S.sync.topic || !S.setup) return Promise.resolve();
    return seal(shared(), S.sync.key).then(function (body) {
      return fetch(S.sync.server + "/" + S.sync.topic, { method: "POST", body: body });
    }).then(function (r) {
      if (!r.ok) throw new Error("Server antwortet " + r.status);
      S.sync.lastPub = Date.now(); S.sync.pubErr = "";
    }).catch(function (e) {
      S.sync.pubErr = navigator.onLine === false ? "kein Internet" : String(e.message || e);
    }).then(function () { save(); syncLine(); });
  }

  // ------------------------------------------------------------------ Abgleich (X empfängt)
  function pollUrl() { return S.pair ? S.pair.server + "/" + S.pair.topic + "/json?poll=1&since=all" : ""; }
  function ingestText(text) {
    var msgs = [];
    String(text || "").split("\n").forEach(function (l) {
      try { var o = JSON.parse(l); if (o && o.event === "message" && o.message) msgs.push(o.message); } catch (e) { }
    });
    return msgs.reduce(function (p, m) { return p.then(function (a) { return ingest(m).then(function (b) { return a || b; }); }); }, Promise.resolve(false));
  }
  function ingest(str) {
    if (!S.pair) return Promise.resolve(false);
    return unseal(str, S.pair.key).then(function (d) {
      if (d && d.v === 1 && d.s && (!S.data || d.u > S.data.u)) { S.data = d; S.got = Date.now(); save(); return true; }
      return false;
    }).catch(function () { return false; });
  }
  var pulling = false;
  function pull(manual) {
    if (!PARTNER || !S.pair || pulling) return Promise.resolve();
    pulling = true;
    var cached = "";
    try { cached = NATIVE && NATIVE.cached ? NATIVE.cached() : ""; } catch (e) { }
    return fetch(pollUrl(), { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("Server antwortet " + r.status);
      S.err = ""; return r.text();
    }).catch(function (e) {
      S.err = navigator.onLine === false ? "kein Internet" : "Briefkasten nicht erreichbar"; return "";
    }).then(function (t) {
      S.lastCheck = Date.now(); save();
      return ingestText(t + "\n" + cached);
    }).then(function (neu) {
      pulling = false; render();
      if (manual) toast(neu ? "Neue Daten empfangen" : S.err ? "Abruf fehlgeschlagen: " + S.err : "Keine neueren Daten");
    });
  }

  // ------------------------------------------------------------------ Daten für das Modell
  function modelData() {
    if (PARTNER) return S.data ? { setup: S.data.s, pd: M.expand(S.data.p || []), lh: S.data.l || [] } : null;
    return S.setup ? { setup: S.setup, pd: S.pd, lh: S.lh } : null;
  }

  // ------------------------------------------------------------------ Ansicht
  var now = M.today(), P0 = M.parts(now);
  var view = { y: P0.y, m: P0.m };
  var sel = new Set();
  var R = null;

  function render() {
    now = M.today();
    var app = $("app");
    if (!PARTNER && !S.setup) { app.innerHTML = setupHtml(true); bindSetup(true); return; }
    if (PARTNER && !S.pair) { app.innerHTML = partnerWelcome(); bindPartnerWelcome(); return; }
    var D = modelData();
    R = D ? M.compute(D, now) : null;
    var name = PARTNER && S.data && S.data.s && S.data.s.name ? S.data.s.name : "";
    var html = '<header class="top"><div><h1>' + (PARTNER ? (name ? "Zyklus von " + esc(name) : "Partner-Ansicht") : "Mein Zyklus") + "</h1>" +
      '<div class="sub" id="syncline"></div></div><button class="icon" id="btnSet" aria-label="Einstellungen">⚙︎</button></header>';
    if (!PARTNER && !isStandalone() && /iPhone|iPad/.test(navigator.userAgent)) {
      html += '<div class="note">Tipp: Unten in Safari auf <b>Teilen</b> → <b>Zum Home-Bildschirm</b> tippen, dann startet die App wie eine normale App.</div>';
    }
    html += R ? todayCard() : '<section class="card"><p>Noch keine Daten empfangen. Sobald das iPhone etwas sendet, erscheint hier der Kalender.</p><button class="btn" id="btnPull">Jetzt abrufen</button></section>';
    if (R) html += calendarHtml() + legendHtml();
    html += '<p class="disc">Alle Phasen sind Schätzungen aus den eingetragenen Daten. Sie ersetzen keine ärztliche Beratung und sind <b>keine Verhütungsmethode</b>.</p>';
    if (!PARTNER) html += '<div id="selbar" class="selbar hidden"></div>';
    app.innerHTML = html;
    $("btnSet").onclick = PARTNER ? partnerSettings : settings;
    if ($("btnPull")) $("btnPull").onclick = function () { pull(true); };
    if (R) bindCalendar();
    syncLine();
    if (!PARTNER) selbar();
  }

  function isStandalone() { return window.navigator.standalone === true || (window.matchMedia && matchMedia("(display-mode: standalone)").matches); }

  function syncLine() {
    var el = $("syncline"); if (!el) return;
    var t;
    if (PARTNER) {
      t = S.data ? "Stand vom iPhone: " + fmtTime(S.data.u) : "Noch keine Daten";
      if (S.err) t += " · " + S.err;
    } else if (!S.sync.relay) {
      t = S.sync.topic ? "Automatischer Abgleich aus" : "Nicht mit Partner-Handy gekoppelt";
    } else {
      t = "Gesendet: " + fmtTime(S.sync.lastPub) + (S.sync.pubErr ? " · Fehler: " + S.sync.pubErr : "");
    }
    el.textContent = t;
  }

  function todayCard() {
    var e = R.map[now], lines = [];
    var phase = e ? KIND[e.k].name : (R.natural ? "–" : "Keine Blutung");
    if (R.inPeriod && (!e || e.k !== "per")) phase = "Periode";
    var head = '<div class="phase">' + (e ? '<span class="dot k-' + e.k + '"></span>' : "") + esc(phase) + "</div>";
    if (R.cycleDay) lines.push("Zyklustag <b>" + R.cycleDay + "</b>");
    if (R.nextStart != null) {
      if (R.overdue) lines.push('<span class="warn">Die Periode ist ' + R.overdue + (R.overdue === 1 ? " Tag" : " Tage") + " später als geschätzt.</span>");
      else lines.push("Nächste Periode: ca. <b>" + fmt(R.nextStart, true) + "</b> (± " + R.spread + (R.spread === 1 ? " Tag" : " Tage") + "), " + inDays(R.nextStart - now));
    }
    if (R.natural && R.nextFertile) {
      var f = R.nextFertile;
      lines.push(f[0] <= now ? "Fruchtbare Tage (geschätzt): jetzt, bis ca. " + fmt(f[1]) : "Fruchtbare Tage (geschätzt): " + fmt(f[0]) + " – " + fmt(f[1]));
    }
    if (R.stale) lines.push('<span class="warn">Seit ' + R.gapSince + " Tagen ist keine Periode eingetragen. Die Vorhersage ist deshalb grob.</span>");
    if (R.contra === "combined") lines.push('<span class="muted">Mit Kombi-Pille, Ring oder Pflaster gibt es normalerweise keinen Eisprung. Angezeigt wird nur die zu erwartende Blutung.</span>');
    else if (R.hormonal) lines.push('<span class="muted">Mit dieser hormonellen Verhütung sind Blutungen oft unregelmäßig. Zyklusphasen werden deshalb nicht geschätzt.</span>');
    if (R.reasons.length && R.natural) lines.push('<span class="muted">Schätzung unsicherer, weil ' + esc(R.reasons.join("; ")) + ".</span>");
    lines.push('<span class="muted">Grundlage: ' + (R.cycles ? R.cycles + " eingetragene" + (R.cycles === 1 ? "r Zyklus" : " Zyklen") + " und " : "") + (PARTNER ? "Angaben vom iPhone" : "deine Angaben") + " · Ø Zyklus " + R.avg + " Tage, Periode " + R.pLen + " Tage</span>");
    var tip = PARTNER && e && KIND[e.k] ? '<div class="tip">' + esc(KIND[e.k].tip) + "</div>" : "";
    return '<section class="card today">' + head + "<p>" + lines.join("<br>") + "</p>" + tip + "</section>";
  }

  function calendarHtml() {
    var f = M.first(view.y, view.m), start = f - M.parts(f).wd;
    var cells = "";
    for (var i = 0; i < 42; i++) {
      var d = start + i, p = M.parts(d), e = R.map[d];
      var cls = "c";
      if (e) cls += " k-" + e.k;
      if (p.m !== view.m) cls += " out";
      if (d === now) cls += " now";
      if (sel.has(d)) cls += " sel";
      var lh = modelData().lh.indexOf(d) >= 0 ? '<i class="lhm" title="Eisprungtest positiv"></i>' : "";
      cells += '<div class="' + cls + '" data-d="' + d + '"><span>' + p.d + "</span>" + lh + "</div>";
    }
    return '<section class="cal"><div class="calnav" id="calnav"><button class="nav" id="prev" aria-label="Vorheriger Monat">‹</button>' +
      '<button class="mtitle" id="mtitle">' + MONTHS[view.m] + " " + view.y + "</button>" +
      '<button class="nav" id="next" aria-label="Nächster Monat">›</button></div>' +
      '<div class="wd">' + WD.map(function (w) { return "<span>" + w + "</span>"; }).join("") + "</div>" +
      '<div class="grid' + (PARTNER ? "" : " editable") + '" id="grid">' + cells + "</div>" +
      (PARTNER ? "" : '<p class="hint" id="hint">Tage antippen oder mit dem Finger darüberwischen, um sie auszuwählen.</p>') + "</section>";
  }

  function legendHtml() {
    var ks = R.natural ? ["per", "perp", "fol", "fer", "ovu", "lut", "pms"] : ["per", "perp"];
    return '<section class="legend">' + ks.map(function (k) { return '<span><i class="dot k-' + k + '"></i>' + KIND[k].name + "</span>"; }).join("") +
      '<span><i class="lhm static"></i>Eisprungtest positiv</span></section>';
  }

  function shiftMonth(n) {
    var m = view.m + n; view.y += Math.floor(m / 12); view.m = ((m % 12) + 12) % 12; render();
  }

  function bindCalendar() {
    $("prev").onclick = function () { shiftMonth(-1); };
    $("next").onclick = function () { shiftMonth(1); };
    $("mtitle").onclick = function () { var p = M.parts(now); view.y = p.y; view.m = p.m; render(); };
    var swipeEl = PARTNER ? $("app") : $("calnav");
    var sx = null, sy = null;
    swipeEl.addEventListener("touchstart", function (e) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    swipeEl.addEventListener("touchend", function (e) {
      if (sx == null) return;
      var dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) shiftMonth(dx < 0 ? 1 : -1);
    }, { passive: true });
    var grid = $("grid");
    if (PARTNER) {
      grid.addEventListener("click", function (e) {
        var c = e.target.closest("[data-d]"); if (!c) return;
        dayInfo(+c.getAttribute("data-d"));
      });
      return;
    }
    // Auswahl per Tippen und Wischen
    var drag = null;
    function cellAt(x, y) { var el = document.elementFromPoint(x, y); el = el && el.closest ? el.closest("[data-d]") : null; return el && grid.contains(el) ? +el.getAttribute("data-d") : null; }
    function apply(c) {
      sel = new Set(drag.base);
      var a = Math.min(drag.anchor, c), b = Math.max(drag.anchor, c);
      for (var d = a; d <= b; d++) { if (drag.adding) sel.add(d); else sel.delete(d); }
      grid.querySelectorAll("[data-d]").forEach(function (el) { el.classList.toggle("sel", sel.has(+el.getAttribute("data-d"))); });
    }
    grid.addEventListener("pointerdown", function (e) {
      var c = cellAt(e.clientX, e.clientY); if (c == null) return;
      e.preventDefault();
      drag = { anchor: c, last: c, base: new Set(sel), adding: !sel.has(c) };
      try { grid.setPointerCapture(e.pointerId); } catch (x) { }
      apply(c);
    });
    grid.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var c = cellAt(e.clientX, e.clientY);
      if (c != null && c !== drag.last) { drag.last = c; apply(c); }
    });
    function end() { if (drag) { drag = null; selbar(); } }
    grid.addEventListener("pointerup", end);
    grid.addEventListener("pointercancel", end);
  }

  function dayInfo(d) {
    var e = R.map[d];
    var k = e ? KIND[e.k] : null;
    openModal('<h2>' + fmt(d, true) + "</h2><p><b>" + (k ? esc(k.name) : "Keine Schätzung") + "</b></p>" +
      (k ? "<p>" + esc(k.tip) + "</p>" : "") + (e && e.p && e.k !== "per" ? '<p class="muted">Geschätzt, nicht eingetragen.</p>' : "") +
      '<div class="row"><button class="btn" data-close>Schließen</button></div>');
  }

  function selbar() {
    var bar = $("selbar"); if (!bar) return;
    var hint = $("hint");
    if (!sel.size) { bar.classList.add("hidden"); if (hint) hint.classList.remove("hidden"); return; }
    if (hint) hint.classList.add("hidden");
    var days = Array.from(sel).sort(function (a, b) { return a - b; });
    var info = days.length === 1 ? fmt(days[0], true) + (R.map[days[0]] ? " · " + KIND[R.map[days[0]].k].name : "")
      : days.length + " Tage: " + fmt(days[0]) + " – " + fmt(days[days.length - 1]);
    bar.innerHTML = '<div class="selinfo">' + esc(info) + '</div><div class="selbtns">' +
      '<button class="btn red" id="sPer">Periode</button><button class="btn" id="sNo">Keine Periode</button>' +
      '<button class="btn" id="sLh">Eisprungtest</button><button class="btn ghost" id="sX" aria-label="Auswahl aufheben">✕</button></div>';
    bar.classList.remove("hidden");
    var t = M.today();
    function onlyPast() {
      var ok = days.filter(function (d) { return d <= t; });
      if (ok.length < days.length) toast("Tage in der Zukunft werden nicht eingetragen");
      return ok;
    }
    $("sPer").onclick = function () {
      var add = onlyPast(), set = new Set(S.pd); add.forEach(function (d) { set.add(d); });
      S.pd = Array.from(set).sort(function (a, b) { return a - b; }); sel.clear(); changed(); render();
    };
    $("sNo").onclick = function () {
      S.pd = S.pd.filter(function (d) { return !sel.has(d); }); sel.clear(); changed(); render();
    };
    $("sLh").onclick = function () {
      var ds = onlyPast(), set = new Set(S.lh);
      var allOn = ds.every(function (d) { return set.has(d); });
      ds.forEach(function (d) { if (allOn) set.delete(d); else set.add(d); });
      S.lh = Array.from(set).sort(function (a, b) { return a - b; }); sel.clear(); changed(); render();
      if (!allOn && ds.length) toast("Eisprung wird am Tag nach dem positiven Test angenommen");
    };
    $("sX").onclick = function () { sel.clear(); render(); };
  }

  // ------------------------------------------------------------------ Ersteinrichtung / Profil (A)
  function opt(v, cur, label) { return '<option value="' + v + '"' + (v === cur ? " selected" : "") + ">" + esc(label) + "</option>"; }
  function radio(name, v, cur, label) { return '<label class="radio"><input type="radio" name="' + name + '" value="' + v + '"' + (v === cur ? " checked" : "") + "> " + esc(label) + "</label>"; }
  function setupHtml(first) {
    var s = S.setup || { periodLen: 5, cycleLen: 28, cycleKnown: true, regularity: "regular", contra: "none", age: "20_35", special: {}, luteal: "", name: "" };
    var sp = s.special || {};
    var t = M.toISO(M.today());
    return '<div class="setup">' + (first ? '<h1>Willkommen</h1><p>Ein paar Fragen, damit die App deinen Zyklus von Anfang an möglichst gut schätzen kann. Alles bleibt auf diesem iPhone gespeichert, solange du nicht selbst ein Partner-Handy koppelst.</p>' : "<h1>Angaben ändern</h1>") +
      '<form id="setup">' +
      (first ? '<label class="q">Wann hat deine letzte Periode begonnen?<input type="date" name="lastStart" required max="' + t + '" value="' + t + '"></label>' : "") +
      '<label class="q">Wie viele Tage dauert deine Periode meistens?<input type="number" name="periodLen" min="1" max="12" required value="' + s.periodLen + '"></label>' +
      '<label class="q">Wie viele Tage liegen meistens zwischen dem Beginn einer Periode und dem Beginn der nächsten?<input type="number" name="cycleLen" min="18" max="60" value="' + s.cycleLen + '"></label>' +
      '<label class="check"><input type="checkbox" name="cycleUnknown"' + (s.cycleKnown === false ? " checked" : "") + '> Weiß ich nicht genau (dann starte ich mit 28 Tagen und lerne aus deinen Einträgen)</label>' +
      '<div class="q">Wie regelmäßig ist dein Zyklus?' + radio("regularity", "regular", s.regularity, "Regelmäßig (schwankt höchstens 1–2 Tage)") +
      radio("regularity", "slight", s.regularity, "Etwas unregelmäßig (schwankt ca. 3–7 Tage)") + radio("regularity", "irregular", s.regularity, "Sehr unregelmäßig (mehr als eine Woche)") + "</div>" +
      '<label class="q">Verhütest du aktuell? Womit?<select name="contra">' + CONTRA.map(function (c) { return opt(c[0], s.contra, c[1]); }).join("") + "</select>" +
      '<small>Hormonelle Verhütung verändert den Zyklus. Bei der Pille im Langzyklus trage oben den Abstand zwischen den Blutungen ein.</small></label>' +
      '<label class="q">Wie alt bist du?<select name="age">' + opt("u20", s.age, "unter 20") + opt("20_35", s.age, "20 – 35") + opt("36_45", s.age, "36 – 45") + opt("o45", s.age, "über 45") + "</select></label>" +
      '<div class="q">Trifft etwas davon zu? (optional)' +
      '<label class="check"><input type="checkbox" name="postpill"' + (sp.postpill ? " checked" : "") + "> Hormonelle Verhütung in den letzten 3 Monaten abgesetzt</label>" +
      '<label class="check"><input type="checkbox" name="breastfeeding"' + (sp.breastfeeding ? " checked" : "") + "> Ich stille</label>" +
      '<label class="check"><input type="checkbox" name="pcos"' + (sp.pcos ? " checked" : "") + "> PCOS (polyzystisches Ovarsyndrom) wurde festgestellt</label></div>" +
      '<label class="q">Länge der Lutealphase, falls bekannt (optional)<input type="number" name="luteal" min="9" max="18" placeholder="meist 14" value="' + (s.luteal || "") + '">' +
      "<small>Die Tage vom Eisprung bis zur nächsten Periode, z. B. aus Eisprungtests oder Temperaturmessung. Leer lassen, wenn unbekannt.</small></label>" +
      '<label class="q">Dein Vorname für die Partner-Ansicht (optional)<input type="text" name="name" maxlength="30" value="' + esc(s.name || "") + '"></label>' +
      '<p class="disc">Die App schätzt Zyklusphasen aus deinen Angaben und Einträgen. Das ist <b>keine Verhütungsmethode</b> und ersetzt keine ärztliche Beratung.</p>' +
      '<div class="row">' + (first ? "" : '<button type="button" class="btn ghost" data-close>Abbrechen</button>') + '<button class="btn red" type="submit">' + (first ? "Los geht's" : "Speichern") + "</button></div>" +
      "</form></div>";
  }
  function bindSetup(first) {
    $("setup").onsubmit = function (e) {
      e.preventDefault();
      var f = e.target, fd = new FormData(f);
      var unknown = !!fd.get("cycleUnknown");
      var setup = {
        periodLen: Math.min(12, Math.max(1, +fd.get("periodLen") || 5)),
        cycleLen: unknown ? 28 : Math.min(60, Math.max(18, +fd.get("cycleLen") || 28)),
        cycleKnown: !unknown,
        regularity: fd.get("regularity") || "regular",
        contra: fd.get("contra") || "none",
        age: fd.get("age") || "20_35",
        special: { postpill: !!fd.get("postpill"), breastfeeding: !!fd.get("breastfeeding"), pcos: !!fd.get("pcos") },
        luteal: fd.get("luteal") ? Math.min(18, Math.max(9, +fd.get("luteal"))) : "",
        name: String(fd.get("name") || "").trim().slice(0, 30)
      };
      if (first) {
        var ls = M.fromISO(fd.get("lastStart")), t = M.today();
        if (!(ls <= t)) { toast("Bitte ein Datum bis heute wählen"); return; }
        var days = [];
        for (var d = ls; d < ls + setup.periodLen && d <= t; d++) days.push(d);
        S.pd = days; S.lh = [];
        var p = M.parts(t); view = { y: p.y, m: p.m };
      }
      S.setup = setup;
      changed(); closeModal(); render();
    };
    var c = document.querySelector("#setup [data-close]"); if (c) c.onclick = closeModal;
  }

  // ------------------------------------------------------------------ Einstellungen (A)
  function settings() {
    var sy = S.sync;
    openModal('<h2>Einstellungen</h2>' +
      '<div class="group"><h3>Partner-Handy</h3>' +
      (sy.topic ? '<p>Gekoppelt. Automatischer Abgleich: <b>' + (sy.relay ? "an" : "aus") + "</b></p>" : "<p>Noch nicht gekoppelt.</p>") +
      '<button class="btn wide" id="oPair">' + (sy.topic ? "Kopplung &amp; Abgleich" : "Partner-Handy koppeln") + "</button>" +
      (sy.topic ? '<button class="btn wide" id="oQr">Daten als QR-Code zeigen (ohne Internet)</button>' : "") + "</div>" +
      '<div class="group"><h3>Meine Angaben</h3><button class="btn wide" id="oEdit">Angaben ändern</button></div>' +
      '<div class="group"><h3>Sicherung</h3><p class="muted">Die Daten liegen nur auf diesem iPhone. Eine Sicherung schützt vor Verlust, z. B. beim Handywechsel.</p>' +
      '<button class="btn wide" id="oExp">Sicherung exportieren</button><label class="btn wide filebtn">Sicherung laden<input type="file" id="oImp" accept="application/json,.json"></label></div>' +
      '<div class="group"><h3>Zurücksetzen</h3><button class="btn wide danger" id="oDel">Alle Daten löschen</button></div>' +
      '<div class="row"><button class="btn" data-close>Fertig</button></div>', function () {
        $("oPair").onclick = pairDialog;
        if ($("oQr")) $("oQr").onclick = dataQr;
        $("oEdit").onclick = function () { openModal(setupHtml(false)); bindSetup(false); };
        $("oExp").onclick = exportBackup;
        $("oImp").onchange = importBackup;
        $("oDel").onclick = function () {
          if (!confirm("Wirklich alle Zyklusdaten auf diesem iPhone löschen? Das kann nicht rückgängig gemacht werden.")) return;
          localStorage.removeItem(STORE); S = load(); closeModal(); render();
        };
      });
  }

  function pairDialog() {
    if (!S.sync.topic) { newPairing(); save(); }
    var sy = S.sync, code = pairCode(sy);
    openModal('<h2>Partner-Handy koppeln</h2>' +
      '<ol class="steps"><li>Auf dem Partner-Handy die App „Zyklus Partner“ öffnen und <b>„Koppeln“</b> tippen.</li><li>Diesen QR-Code scannen.</li></ol>' +
      '<div class="qrbox">' + qrSvg(code) + "</div>" +
      '<details><summary>Code als Text (falls Scannen nicht klappt)</summary><textarea readonly class="code" id="pcode">' + esc(code) + "</textarea>" +
      '<p class="muted">Der Code enthält den Schlüssel. Nur über einen sicheren Weg weitergeben.</p></details>' +
      '<div class="group"><h3>Automatischer Abgleich übers Internet</h3>' +
      '<p class="muted">iPhone-Web-Apps dürfen nicht direkt mit anderen Geräten im WLAN sprechen. Deshalb legt die App die Daten verschlüsselt in einem Internet-Briefkasten ab (Dienst: ' + esc(sy.server.replace("https://", "")) + '). ' +
      "Nur die gekoppelten Geräte haben den Schlüssel. Der Dienst sieht nur unlesbare Zeichen, die Internetadresse der Geräte und die Uhrzeit. Nachrichten werden dort nach ca. 12 Stunden gelöscht. " +
      "Geteilt werden: Blutungstage und Eisprungtests der letzten 15 Monate, deine Angaben aus der Ersteinrichtung und dein Vorname.</p>" +
      '<label class="check big"><input type="checkbox" id="relay"' + (sy.relay ? " checked" : "") + "> Ich bin einverstanden: automatisch verschlüsselt abgleichen</label>" +
      '<button class="btn wide" id="pubNow"' + (sy.relay ? "" : " disabled") + ">Jetzt senden</button>" +
      '<p class="muted" id="pubState">Zuletzt gesendet: ' + fmtTime(sy.lastPub) + (sy.pubErr ? " · Fehler: " + esc(sy.pubErr) : "") + "</p></div>" +
      '<details><summary>Erweitert</summary><label class="q">Briefkasten-Server<input type="url" id="srv" value="' + esc(sy.server) + '"></label>' +
      '<p class="muted">Nur ändern, wenn du einen eigenen ntfy-Server betreibst. Danach neu koppeln.</p>' +
      '<button class="btn wide danger" id="unpair">Kopplung aufheben (neuer Schlüssel)</button></details>' +
      '<div class="row"><button class="btn" data-close>Fertig</button></div>', function () {
        $("relay").onchange = function (e) {
          S.sync.relay = e.target.checked; save();
          $("pubNow").disabled = !S.sync.relay;
          if (S.sync.relay) publish().then(updPub); syncLine();
        };
        function updPub() { var el = $("pubState"); if (el) el.textContent = "Zuletzt gesendet: " + fmtTime(S.sync.lastPub) + (S.sync.pubErr ? " · Fehler: " + S.sync.pubErr : ""); }
        $("pubNow").onclick = function () { publish().then(function () { updPub(); toast(S.sync.pubErr ? "Senden fehlgeschlagen" : "Gesendet"); }); };
        $("srv").onchange = function (e) {
          var v = String(e.target.value).trim().replace(/\/+$/, "");
          if (!/^https:\/\/[^\s/]+/.test(v)) { toast("Bitte eine https-Adresse eingeben"); return; }
          S.sync.server = v; newPairing(); save(); pairDialog();
        };
        $("unpair").onclick = function () {
          if (!confirm("Kopplung aufheben? Das Partner-Handy bekommt dann keine neuen Daten mehr, bis es neu gekoppelt wird.")) return;
          S.sync.topic = ""; S.sync.key = ""; S.sync.relay = false; save(); closeModal(); render();
        };
      });
  }

  function dataQr() {
    seal(shared(), S.sync.key).then(function (payload) {
      openModal('<h2>Daten per QR-Code</h2><p>Auf dem Partner-Handy in den Einstellungen <b>„Daten-QR scannen“</b> wählen und diesen Code scannen. Das klappt ohne Internet.</p>' +
        '<div class="qrbox">' + qrSvg(payload) + '</div><div class="row"><button class="btn" data-close>Fertig</button></div>');
    }).catch(function () { toast("QR-Code konnte nicht erstellt werden"); });
  }

  function qrSvg(text) {
    var q = qrcode(0, "L"); q.addData(text); q.make();
    var n = q.getModuleCount(), m = 4, path = "";
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (q.isDark(r, c)) path += "M" + (c + m) + "," + (r + m) + "h1v1h-1z";
    return '<svg class="qr" viewBox="0 0 ' + (n + 2 * m) + " " + (n + 2 * m) + '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="' + path + '" fill="#000"/></svg>';
  }

  function exportBackup() {
    var data = JSON.stringify({ app: "zyklus", v: 1, exported: new Date().toISOString(), setup: S.setup, periodDays: S.pd.map(M.toISO), ovulationTests: S.lh.map(M.toISO) }, null, 1);
    var name = "zyklus-sicherung-" + M.toISO(M.today()) + ".json";
    try {
      var file = new File([data], name, { type: "application/json" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: name }).catch(function () { }); return; }
    } catch (e) { }
    var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type: "application/json" })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
  }
  function importBackup(e) {
    var f = e.target.files && e.target.files[0]; if (!f) return;
    f.text().then(function (t) {
      var d = JSON.parse(t);
      if (d.app !== "zyklus" || !d.setup || !Array.isArray(d.periodDays)) throw new Error();
      if (!confirm("Sicherung vom " + String(d.exported || "").slice(0, 10) + " laden? Die aktuellen Einträge werden ersetzt.")) return;
      S.setup = d.setup; S.pd = d.periodDays.map(M.fromISO); S.lh = (d.ovulationTests || []).map(M.fromISO);
      changed(); closeModal(); render(); toast("Sicherung geladen");
    }).catch(function () { toast("Diese Datei ist keine gültige Sicherung"); });
  }

  // ------------------------------------------------------------------ Partner (X)
  function partnerWelcome() {
    return '<div class="setup"><h1>Zyklus – Partner-Ansicht</h1>' +
      "<p>Diese App zeigt die Zyklus-Übersicht, die auf dem iPhone eingetragen wird. Dafür werden die beiden Handys einmal gekoppelt.</p>" +
      '<ol class="steps"><li>Auf dem iPhone in der Zyklus-App: ⚙︎ → <b>Partner-Handy koppeln</b>.</li><li>Hier auf <b>Koppeln</b> tippen und den QR-Code scannen.</li></ol>' +
      '<button class="btn red wide" id="wScan">Koppeln (QR-Code scannen)</button>' +
      '<details><summary>Code als Text eingeben</summary><textarea class="code" id="wCode" placeholder="ZYKLUS1|…"></textarea><button class="btn wide" id="wOk">Koppeln</button></details>' +
      '<p class="disc">Alle Phasen sind Schätzungen und <b>keine Verhütungsmethode</b>.</p></div>';
  }
  function bindPartnerWelcome() {
    $("wScan").onclick = scan;
    $("wOk").onclick = function () { onCode($("wCode").value); };
  }
  function scan() {
    if (NATIVE && NATIVE.scanQr) NATIVE.scanQr();
    else toast("Scannen geht nur in der Android-App. Bitte den Code als Text eingeben.");
  }
  function onCode(text) {
    var p = parsePair(text);
    if (p) {
      S.pair = p; S.data = null; S.got = 0; save();
      try { if (NATIVE && NATIVE.setUrl) NATIVE.setUrl(pollUrl()); } catch (e) { }
      closeModal(); render(); toast("Gekoppelt. Daten werden abgerufen …");
      pull(false);
      return;
    }
    if (String(text).indexOf("Z1.") === 0) {
      if (!S.pair) { toast("Bitte zuerst koppeln"); return; }
      ingest(String(text).trim()).then(function (ok) { closeModal(); render(); toast(ok ? "Daten übernommen" : S.data ? "Keine neueren Daten im QR-Code" : "QR-Code passt nicht zu dieser Kopplung"); });
      return;
    }
    toast("Das ist kein Zyklus-Code");
  }
  window.__onQr = onCode;
  window.__onResume = function () { if (PARTNER) pull(false); else { render(); maybeRepublish(); } };

  function partnerSettings() {
    openModal('<h2>Einstellungen</h2>' +
      '<div class="group"><h3>Abgleich</h3><p>Letzte Daten vom iPhone: <b>' + (S.data ? fmtTime(S.data.u) : "noch keine") + "</b><br>Zuletzt nachgesehen: " + fmtTime(S.lastCheck) + (S.err ? " (" + esc(S.err) + ")" : "") + "</p>" +
      '<button class="btn wide" id="xPull">Jetzt abrufen</button><button class="btn wide" id="xQr">Daten-QR scannen (ohne Internet)</button>' +
      '<p class="muted">Die App fragt beim Öffnen und etwa stündlich im Hintergrund nach neuen Daten. Das iPhone sendet, wenn dort etwas eingetragen oder die App geöffnet wird.</p></div>' +
      '<div class="group"><h3>Kopplung</h3><button class="btn wide" id="xRe">Neu koppeln (QR-Code scannen)</button><button class="btn wide danger" id="xDel">Kopplung und Daten entfernen</button></div>' +
      '<div class="row"><button class="btn" data-close>Fertig</button></div>', function () {
        $("xPull").onclick = function () { closeModal(); pull(true); };
        $("xQr").onclick = function () { closeModal(); scan(); };
        $("xRe").onclick = function () { closeModal(); scan(); };
        $("xDel").onclick = function () {
          if (!confirm("Kopplung und alle empfangenen Daten von diesem Handy entfernen?")) return;
          localStorage.removeItem(STORE); S = load();
          try { if (NATIVE && NATIVE.setUrl) NATIVE.setUrl(""); } catch (e) { }
          closeModal(); render();
        };
      });
  }

  // ------------------------------------------------------------------ Start
  function maybeRepublish() {
    if (!PARTNER && S.sync.relay && Date.now() - (S.sync.lastPub || 0) > 3 * 3600e3) publish();
  }
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible") window.__onResume();
  });
  render();
  if (PARTNER) {
    try { if (NATIVE && NATIVE.setUrl && S.pair) NATIVE.setUrl(pollUrl()); } catch (e) { }
    pull(false);
    setInterval(function () { if (document.visibilityState === "visible") pull(false); }, 60000);
  } else {
    maybeRepublish();
    if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(function () { });
  }
})();
