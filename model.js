/* Zyklus – Schätzmodell (ohne Oberfläche, auch in Node testbar).
   Tage werden als ganze Zahlen gezählt: Tage seit 1.1.1970 (UTC), damit Sommerzeit keine Rolle spielt. */
(function (root) {
  "use strict";
  var DAY = 864e5;

  function dnOf(date) { return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY); }
  function today() { return dnOf(new Date()); }
  function fromISO(s) { var p = String(s).split("-").map(Number); return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / DAY); }
  function toISO(n) { return new Date(n * DAY).toISOString().slice(0, 10); }
  function parts(n) { var d = new Date(n * DAY); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), wd: (d.getUTCDay() + 6) % 7 }; }
  function first(y, m) { return Math.round(Date.UTC(y, m, 1) / DAY); }

  var HORMONAL = { combined: 1, minipill: 1, hormonal_iud: 1, implant: 1, injection: 1 };

  /** aufeinanderfolgende Tage zu Bereichen [start, ende] zusammenfassen */
  function ranges(days) {
    var s = days.slice().sort(function (a, b) { return a - b; }), r = [];
    for (var i = 0; i < s.length; i++) {
      var last = r[r.length - 1];
      if (last && s[i] <= last[1] + 1) last[1] = Math.max(last[1], s[i]);
      else r.push([s[i], s[i]]);
    }
    return r;
  }
  function expand(rs) {
    var out = [];
    rs.forEach(function (r) { for (var d = r[0]; d <= r[1]; d++) out.push(d); });
    return out;
  }
  /** Perioden: Blutungstage, kleine Lücken (bis 2 Tage, z. B. vergessen einzutragen) zählen zur selben Periode */
  function periods(days) {
    var r = [];
    ranges(days).forEach(function (x) {
      var last = r[r.length - 1];
      if (last && x[0] - last[1] <= 3) last[1] = x[1];
      else r.push([x[0], x[1]]);
    });
    return r;
  }
  function mean(a) { var s = 0; a.forEach(function (x) { s += x; }); return a.length ? s / a.length : 0; }

  /**
   * data: { setup: {...}, pd: [Blutungstage], lh: [Tage mit positivem Eisprungtest] }
   * Ergebnis: map Tag -> {k: Art, p: geschätzt?} und Kennzahlen.
   * Arten: per (Periode), perp (Periode erwartet), fol (Follikelphase), fer (fruchtbare Tage),
   *        ovu (Eisprung), lut (Lutealphase), pms (späte Lutealphase)
   */
  function compute(data, t) {
    if (t == null) t = today();
    var st = data.setup || {}, sp = st.special || {};
    var pd = (data.pd || []).slice(), lh = (data.lh || []).slice().sort(function (a, b) { return a - b; });
    var pset = {}; pd.forEach(function (d) { pset[d] = 1; });
    var per = periods(pd);
    var starts = per.map(function (p) { return p[0]; });
    var hormonal = !!HORMONAL[st.contra];
    var natural = !hormonal;

    // Zykluslänge: Angabe der Nutzerin als Startwert, dann zunehmend die eigenen Daten
    var iv = [];
    for (var i = 1; i < starts.length; i++) {
      var d = starts[i] - starts[i - 1];
      if (d >= 15 && d <= 60) iv.push(d);
    }
    var recent = iv.slice(-6);
    var prior = +st.cycleLen || 28, pw = st.cycleKnown === false ? 1 : 3;
    var avgF = (prior * pw + recent.reduce(function (a, b) { return a + b; }, 0)) / (pw + recent.length);
    var avg = Math.round(avgF);

    // Periodendauer
    var plens = per.slice(-6).filter(function (p) { return p[1] < t; }).map(function (p) { return p[1] - p[0] + 1; })
      .filter(function (x) { return x >= 1 && x <= 12; });
    var pLen = Math.round(((+st.periodLen || 5) * 2 + plens.reduce(function (a, b) { return a + b; }, 0)) / (2 + plens.length));

    // Unsicherheit (Standardabweichung in Tagen)
    var sd = { regular: 1.5, slight: 3.5, irregular: 7 }[st.regularity] || 3;
    if (recent.length >= 3) {
      var m = mean(recent), v = 0;
      recent.forEach(function (x) { v += (x - m) * (x - m); });
      var s = Math.sqrt(v / (recent.length - 1));
      sd = (s * recent.length + sd * 2) / (recent.length + 2);
    }
    var reasons = [];
    if (st.age === "o45") reasons.push("ab etwa 45 werden Zyklen oft unregelmäßiger");
    if (st.age === "u20") reasons.push("in den ersten Jahren nach der ersten Periode schwanken Zyklen oft stärker");
    if (sp.breastfeeding) reasons.push("in der Stillzeit ist der Zyklus oft unregelmäßig oder setzt aus");
    if (sp.postpill) reasons.push("nach dem Absetzen hormoneller Verhütung braucht der Zyklus oft einige Monate");
    if (sp.pcos) reasons.push("bei PCOS ist der Eisprung oft unregelmäßig");
    if (st.regularity === "irregular") reasons.push("der Zyklus ist laut Angabe sehr unregelmäßig");
    if (natural && reasons.length) sd += 1.5;
    var spread = Math.max(1, Math.round(sd));

    // Lutealphase (Eisprung bis nächste Periode), Standard 14 Tage; positiver Eisprungtest verfeinert das
    var lutVals = [], lut0 = +st.luteal || 14;
    lh.forEach(function (L) {
      for (var j = 0; j < starts.length; j++) {
        if (starts[j] > L + 1) {
          var x = starts[j] - (L + 1);
          if (x >= 9 && x <= 18) lutVals.push(x);
          break;
        }
      }
    });
    var lut = Math.round((lut0 + lutVals.reduce(function (a, b) { return a + b; }, 0)) / (1 + lutVals.length));

    var map = {};
    function put(day, k, p) { map[day] = { k: k, p: !!p }; }

    var lastStart = starts.length ? starts[starts.length - 1] : null;
    var nextStart = null, overdue = 0, stale = false, gapSince = 0;
    var showPred = natural || st.contra === "combined" || (recent.length >= 2 && st.regularity !== "irregular");

    function lhIn(s, e) {
      for (var j = 0; j < lh.length; j++) if (lh[j] >= s && lh[j] < e) return lh[j];
      return null;
    }
    function phases(s, e, predicted, ovFixed) {
      if (!natural) return null;
      var L = lhIn(s, e), ov;
      if (L != null) ov = L + 1;
      else if (ovFixed != null) ov = ovFixed;
      else ov = e - lut;
      ov = Math.max(ov, s + 8);
      var u = predicted ? Math.round((spread - 1) / 2) : 0;
      for (var day = s; day < e; day++) {
        var k;
        if (day < ov - 5 - u) k = "fol";
        else if (day === ov) k = "ovu";
        else if (day <= ov + 1 + u) k = "fer";
        else if (day >= e - 5) k = "pms";
        else k = "lut";
        put(day, k, true);
      }
      return ov;
    }

    if (lastStart != null) {
      // abgeschlossene Zyklen
      for (var c = 0; c < starts.length - 1; c++) {
        if (starts[c + 1] - starts[c] <= 60) phases(starts[c], starts[c + 1], false);
      }
      // laufender Zyklus
      nextStart = lastStart + avg;
      var ovCur = null;
      if (t >= nextStart) {
        overdue = t - nextStart + 1;
        if (overdue > 14) {
          // vermutlich nicht eingetragen: Zyklen ab dem letzten Beginn weiterrechnen
          stale = true; gapSince = t - lastStart;
          var k2 = Math.floor((t - lastStart) / avgF) + 1;
          nextStart = lastStart + Math.round(k2 * avgF);
          overdue = 0;
        } else {
          ovCur = lastStart + avg - lut;
          nextStart = t + 1;
        }
      }
      var curOv = null;
      if (!stale) curOv = phases(lastStart, nextStart, true, ovCur);
      else phases(nextStart - avg, nextStart, true);
      // laufende Periode: restliche erwartete Tage anzeigen
      var lastPer = per[per.length - 1];
      if (!stale && lastPer[1] >= t - 1) {
        for (var rd = Math.max(t, lastPer[1] + 1); rd < lastStart + pLen; rd++) put(rd, "perp", true);
      }

      // Vorhersage ca. 14 Monate
      var futureOv = [];
      if (showPred) {
        for (var f = 0; f < 16; f++) {
          var fs = nextStart + Math.round(f * avgF), fe = nextStart + Math.round((f + 1) * avgF);
          if (fs > t + 430) break;
          var ov = phases(fs, fe, true);
          if (ov != null) futureOv.push(ov);
          for (var pdx = 0; pdx < pLen; pdx++) put(fs + pdx, "perp", true);
        }
      }
    }
    // eingetragene Blutungstage haben immer Vorrang
    pd.forEach(function (day) { put(day, "per", false); });

    // aktuelle Kennzahlen
    var cycleDay = null;
    if (lastStart != null && lastStart <= t && !stale) cycleDay = t - lastStart + 1;
    var nextFertile = null;
    if (natural && lastStart != null) {
      for (var q = t; q < t + 120; q++) {
        var e1 = map[q];
        if (e1 && (e1.k === "fer" || e1.k === "ovu")) {
          var q2 = q; while (map[q2 + 1] && (map[q2 + 1].k === "fer" || map[q2 + 1].k === "ovu")) q2++;
          nextFertile = [q, q2];
          break;
        }
      }
    }
    var inPeriod = !!pset[t] || (!!pset[t - 1] && lastStart != null && t - lastStart < pLen + 2);
    return {
      map: map, today: t, natural: natural, hormonal: hormonal, contra: st.contra || "none",
      avg: avg, avgF: avgF, pLen: pLen, spread: spread, lut: lut, cycles: recent.length,
      lastStart: lastStart, nextStart: lastStart != null && showPred ? nextStart : null, overdue: overdue,
      stale: stale, gapSince: gapSince, cycleDay: cycleDay, nextFertile: nextFertile, inPeriod: inPeriod,
      reasons: reasons, showPred: showPred, periods: per
    };
  }

  var api = { DAY: DAY, dnOf: dnOf, today: today, fromISO: fromISO, toISO: toISO, parts: parts, first: first,
    ranges: ranges, expand: expand, periods: periods, compute: compute, HORMONAL: HORMONAL };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ZM = api;
})(this);
