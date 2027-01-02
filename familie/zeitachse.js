"use strict";
/* Zeitachse: besuchte Orte, selbst aufgezeichnet (Track.java misst) oder aus dem Export von Google Maps. ZA liest und rechnet nur.
   Google hat keine Schnittstelle für die Zeitachse, ältere Tage kommen deshalb über die exportierte Datei.
   Alles liegt in der Datenbank dieses Geräts (familie-orte). „Meine Geräte“ (geraete.js) gleicht es verschlüsselt mit den eigenen Geräten ab, die Sicherung am Computer schreibt es in den Ordner.
   Eintrag: Besuch { a, b, y, x, p?, t?, n?, o? } oder Weg { a, b, m, km?, o? }. o: selbst aufgezeichnet. */
const ZA = (() => {
  const L = typeof require === "function" && typeof module === "object" ? require("./logic.js") : FL, DAY = 864e5;
  /** Fortbewegung bei Google → eigene Kennung */
  const MOVE = [["auto", "Auto", /VEHICLE|DRIV|TAXI|^CAR$/], ["bahn", "Bus und Bahn", /BUS|TRAIN|SUBWAY|TRAM|TRANSIT|RAIL|FUNICULAR|GONDOLA/], ["rad", "Fahrrad", /CYCLING|BICYCL|BIKING/], ["motor", "Motorrad", /MOTORCYCL/], ["fuss", "Zu Fuß", /WALK|RUN|FOOT|HIK/], ["flug", "Flugzeug", /FLY/], ["schiff", "Schiff", /FERRY|BOAT|SAIL|KAYAK|ROW/], ["weg", "Unterwegs", /./]];
  const moveOf = t => { t = String(t || "").toUpperCase(); return (/MOTORCYCL/.test(t) ? MOVE[3] : MOVE.find(m => m[2].test(t)) || MOVE[7])[0]; }, moveName = k => (MOVE.find(m => m[0] === k) || MOVE[7])[1];
  const ms = t => { const x = /^\d{12,}$/.test(t) ? +t : Date.parse(t); return x > 0 ? x : null; }, ok = (a, b) => a && b && b > a && b - a < 400 * DAY;
  /** Koordinaten in allen Schreibweisen: "51.1°, 7.2°", "geo:51.1,7.2", { latLng }, { latitudeE7, longitudeE7 } */
  function pos(v) {
    if (v && typeof v === "object") { if (v.latitudeE7 != null) return check(v.latitudeE7 / 1e7, v.longitudeE7 / 1e7); v = v.latLng; }
    const m = /^(?:geo:)?\s*(-?\d+(?:\.\d+)?)°?\s*,\s*(-?\d+(?:\.\d+)?)°?/.exec(String(v == null ? "" : v)); return m ? check(+m[1], +m[2]) : null;
  }
  const check = (a, b) => Math.abs(a) <= 90 && Math.abs(b) <= 180 && (a || b) ? [Math.round(a * 1e5) / 1e5, Math.round(b * 1e5) / 1e5] : null;
  const kindOf = s => /HOME/i.test(s || "") ? "h" : /WORK/i.test(s || "") ? "w" : "";
  /** Ein Abschnitt der Datei → Besuch { a, b, y, x, p?, t?, n? } oder Weg { a, b, m, km? }, sonst null.
      Besuche in Besuchen (hierarchyLevel ab 1, etwa ein Laden im Einkaufszentrum) bleiben weg, sonst zählte die Zeit doppelt. */
  function item(o) {
    if (!o || typeof o !== "object") return null; if (o.id && o.v) return unpack(o.id, o.v); if (o.ort && o.name) return { ort: String(o.ort), name: String(o.name).slice(0, 120) }; const V = o.visit, A = o.activity, P = o.placeVisit, S = o.activitySegment;
    if (V || A) {
      const a = ms(o.startTime), b = ms(o.endTime); if (!ok(a, b)) return null;
      if (V) { if (+V.hierarchyLevel > 0) return null; const c = V.topCandidate || {}, q = pos(c.placeLocation); return q ? visit(a, b, q, c.placeId || c.placeID, c.semanticType) : null; }
      return move(a, b, (A.topCandidate || {}).type, A.distanceMeters);
    }
    if (P || S) {
      const d = (P || S).duration || {}, a = ms(d.startTimestamp || d.startTimestampMs), b = ms(d.endTimestamp || d.endTimestampMs); if (!ok(a, b)) return null; if (S) return move(a, b, S.activityType, S.distance);
      const l = P.location || {}, q = pos(l); return q ? visit(a, b, q, l.placeId, l.semanticType, l.name || String(l.address || "").split("\n")[0]) : null;
    } return null;
  }
  const visit = (a, b, q, p, t, n) => { const v = { a, b, y: q[0], x: q[1] }, k = kindOf(t); if (p) v.p = String(p); if (k) v.t = k; if (n) v.n = String(n).slice(0, 120); return v; };
  const move = (a, b, t, d) => { const m = { a, b, m: moveOf(t) }; if (+d > 0) m.km = Math.round(+d); return m; };
  /** Liest die Datei stückweise, weil sie über 100 MB groß sein kann. Ausgewertet werden nur die Listen mit Besuchen und Wegen, Rohdaten wie WLAN-Listen überspringt es.
      Ganz außen steht entweder eine Liste (iPhone) oder ein Objekt mit der Liste darin (Android, älterer Google-Export). */
  function reader(on) {
    const WANT = /^(semanticSegments|timelineObjects|zeitachse|ortsnamen)$/; let buf = "", i = 0, depth = 0, root = "", str = false, back = false, ks = -1, key = "", at = 0, take = false, start = -1, seen = false, bad = 0;
    return {
      push(t) {
        buf += t;
        for (; i < buf.length; i++) {
          const c = buf.charCodeAt(i);
          if (str) { if (back) back = false; else if (c === 92) back = true; else if (c === 34) { str = false; if (ks >= 0) { key = buf.slice(ks, i); ks = -1; } } continue; }
          if (c === 34) { str = true; if (depth === 1 && root === "{") ks = i + 1; }
          else if (c === 123 || c === 91) {
            depth++; if (depth === 1) { root = buf[i]; if (root === "[") { take = seen = true; at = 1; } } else if (depth === 2 && root === "{" && c === 91) { take = WANT.test(key); if (take) { seen = true; at = 2; } }
            if (take && c === 123 && depth === at + 1) start = i;
          } else if (c === 125 || c === 93) { depth--; if (start >= 0 && depth === at) { try { const x = item(JSON.parse(buf.slice(start, i + 1))); if (x) on(x); } catch (e) { bad++; } start = -1; } if (take && depth < at) take = false; }
        }
        const from = Math.min(start >= 0 ? start : i, ks >= 0 ? ks : i); buf = buf.slice(from); i -= from; if (start >= 0) start -= from; if (ks >= 0) ks -= from;
      },
      /** seen: enthält eine passende Liste. whole: bis zum Ende vollständig */
      end: () => ({ seen, whole: !!root && depth === 0 && !str, bad })
    };
  }
  const read = t => { const out = [], r = reader(x => out.push(x)); r.push(t); return Object.assign(r.end(), { items: out }); };
  const id = x => x.a + (x.m ? "m" : "v"), day = t => L.keyOf(new Date(t));
  const tidy = A => { const S = {}; return A.filter(x => { const k = id(x); if (S[k]) return false; return S[k] = true; }).sort((x, y) => x.a - y.a || x.b - y.b); };
  /** Neue Datei in den Bestand: Für jeden Tag, den sie enthält, gilt sie. Andere Tage bleiben, auch wenn Google sie inzwischen gelöscht hat.
      Am ersten Tag der Datei bleibt, was vor ihrem ersten Eintrag liegt, denn dort kann sie mitten am Tag beginnen. Selbst Aufgezeichnetes bleibt, wo die Datei nichts hat. gone: von Hand gelöscht, kommt nicht wieder. */
  function merge(old, neu, gone) {
    const N = tidy(neu).filter(x => !(gone || {})[id(x)]); if (!neu.length) return { list: old, add: 0 }; const D = new Set(neu.map(x => day(x.a))), first = neu.reduce((m, x) => Math.min(m, x.a), Infinity), had = new Set(old.map(x => id(x) + x.b)), same = new Set(N.map(id));
    const rest = old.filter(x => !x.o && (!D.has(day(x.a)) || x.b <= first)), own = clip(old.filter(x => x.o && !same.has(id(x))), tidy(neu).filter(x => !x.o));
    return { list: tidy(N.concat(rest, own)), add: N.filter(x => !had.has(id(x) + x.b)).length };
  }
  /** Eigene Einträge auf die Zeiten kürzen, zu denen die anderen nichts wissen. Reste unter fünf Minuten entfallen. Beide Listen sind nach Beginn sortiert. */
  function clip(own, other) {
    if (!own.length || !other.length) return own; const O = []; other.forEach(x => { const l = O[O.length - 1]; if (l && x.a <= l[1]) l[1] = Math.max(l[1], x.b); else O.push([x.a, x.b]); }); const out = [];
    own.forEach(x => { let a = x.a, cut = false; for (const [p, q] of O) { if (q <= a) continue; if (p >= x.b) break; cut = true; if (p - a >= 3e5) out.push(part(x, a, p)); a = q; } if (!cut) out.push(x); else if (x.b - a >= 3e5) out.push(part(x, a, x.b)); }); return out;
  }
  const part = (x, a, b) => { const o = Object.assign({}, x, { a, b }); if (o.km) o.km = Math.round(o.km * (b - a) / (x.b - x.a)); return o; };
  // ---- Eigene Aufzeichnung
  const GAP = 12 * 36e5, STAY = 5 * 6e4, HOLE = 45 * 6e4, NEAR = 100, meter = (p, q) => L.dist({ lat: p[1], lon: p[2] }, { lat: q[1], lon: q[2] });
  /** Zeilen „Zeit,Breite,Länge,Genauigkeit“ → Punkte, nach Zeit sortiert, Unbrauchbares entfällt */
  const points = t => String(t || "").split("\n").map(l => l.split(",").map(Number)).filter(p => p.length === 4 && p.every(isFinite) && p[0] > 0 && Math.abs(p[1]) <= 90 && Math.abs(p[2]) <= 180 && p[3] <= 500).sort((a, b) => a[0] - b[0]).filter((p, i, A) => !i || p[0] > A[i - 1][0]);
  /** Punkte → Aufenthalte [{ i, j: erster und letzter Punkt, c: Mitte }]. Ein Aufenthalt dauert mindestens fünf Minuten in rund 100 Metern Umkreis.
      Fehlen Messungen (Handy aus, Tiefschlaf) und ist es davor und danach derselbe Ort, war es ein Aufenthalt, solange die Lücke höchstens zwei Stunden dauert, nachts zwölf. Länger am Tag weiß niemand, ob du weg warst. */
  const bridge = (a, b) => { const d = b - a; if (d <= 2 * 36e5) return true; if (d > GAP) return false; let n = 0; for (let t = a; t < b; t += 6e5) { const h = new Date(t).getHours(); if (h >= 23 || h < 7) n += 6e5; } return n >= d / 2; };
  function stays(P) {
    const S = []; let i = 0; while (i < P.length) {
      let w = 0, y = 0, x = 0, c = null, j = i; const add = p => { const g = 1 / Math.max(15, p[3]) ** 2; w += g; y += g * p[1]; x += g * p[2]; c = [0, y / w, x / w]; }, inside = p => meter(c, p) <= NEAR + Math.min(p[3], 200); add(P[i]);
      for (let k = i + 1; k < P.length; k++) { const p = P[k]; if (!bridge(P[j][0], p[0])) break; if (inside(p)) { if (p[3] <= 150) add(p); j = k; continue; } const n = P[k + 1]; if (p[3] > 100 && n && n[0] - P[j][0] < 40 * 6e4 && inside(n)) continue; break; } // ein einzelner ungenauer Ausreißer beendet nichts
      const l = S[S.length - 1]; if (P[j][0] - P[i][0] < STAY) { i++; continue; }
      if (l && meter(l.c, c) <= NEAR && P[i][0] - P[l.j][0] < 6e5) l.j = j; else S.push({ i, j, c }); i = j + 1;
    } return S;
  }
  /** Aufenthalte und Wege aus den Messpunkten in den Bestand. Ab dem ersten Punkt werden eigene Einträge ersetzt, der Rest bleibt.
      Ein neuer Ort bekommt eine eigene Kennung (@…). Bekannte Orte in der Nähe geben ihre weiter, damit der Name passt.
      drop: Punkte davor sind fertig ausgewertet und werden nicht mehr gebraucht. */
  function track(P, list, names, gone, PL) {
    if (!P.length) return { list, drop: 0, ch: false }; const t0 = P[0][0], S = stays(P), old = list.filter(x => x.o && x.a >= t0), rest = list.filter(x => !(x.o && x.a >= t0)), was = {}, K = {}, N = []; old.forEach(x => { was[id(x)] = x; });
    rest.forEach(v => { if (!v.m) K[key(v)] = v; }); const km = (i, j) => { let m = 0; for (let k = i; k < j; k++) m += meter(P[k], P[k + 1]); return m; };
    const spot = (a, c) => { const o = was[a + "v"]; if (o) return o; let best = null; Object.keys(K).forEach(k => { const v = K[k]; if (Math.abs(v.y - c[1]) > .002) return; const m = meter([0, v.y, v.x], c), n = name(v, names, PL) ? 1 : 0; if (m <= (n ? 120 : NEAR) && (!best || n > best.n || n === best.n && m < best.m)) best = { m, n, v, k }; }); return best ? { p: best.k, t: best.v.t, n: best.v.n } : { p: "@" + a.toString(36) }; };
    const go = (a, b, d) => { if (b - a >= 6e4 && (d >= 50 || b - a >= 3e5)) N.push({ a, b, m: "weg", km: Math.round(d) || undefined, o: 1 }); };
    const stay = (a, b, c) => { const q = check(c[1], c[2]); if (!q) return; const f = spot(a, c), v = { a, b, y: q[0], x: q[1], p: f.p, o: 1 }; if (f.t) v.t = f.t; if (f.n) v.n = f.n; K[v.p] = v; N.push(v); };
    /** Zwischen zwei Aufenthalten (Punkte i bis j, in und aus: dort liegt einer): Wege nur, wo gemessen wurde. Wo vor oder nach einer Lücke nur einzelne Messungen liegen, steht der Ort als „kurz gemessen“ da (unter fünf Minuten, siehe seen). */
    const between = (i, j, left, right) => { let s = i; for (let k = i; k <= j; k++) { if (k < j && P[k + 1][0] - P[k][0] < HOLE) continue; const holeL = s > i, holeR = k < j, L0 = s === i && left, R0 = k === j && right;
      const dot = (m, n) => stay(P[m][0], Math.min(Math.max(P[n][0], P[m][0] + 6e4), P[m][0] + STAY - 1), P[n]);
      if (P[k][0] - P[s][0] >= 3e5) { if (holeL && !L0) dot(s, s); go(P[s][0], P[k][0], km(s, k)); if (holeR && !R0) dot(k, k); } else if ((holeL || holeR) && !L0 && !R0) dot(s, k); s = k + 1; } };
    S.forEach((s, n) => { const l = S[n - 1]; if (l || s.i) between(l ? l.j : 0, s.i, !!l, true); stay(P[s.i][0], P[s.j][0], s.c); });
    const e = S.length ? S[S.length - 1].j : 0, z = P.length - 1; if (z > e) between(e, z, !!S.length, false);
    N.forEach(x => { if (x.km === undefined) delete x.km; }); const X = clip(N.sort((x, y) => x.a - y.a || x.b - y.b), rest.filter(x => !x.o && x.b > t0)).filter(x => !(gone || {})[id(x)]), sig = A => JSON.stringify(A.map(x => pack(x).concat(id(x))));
    return { list: tidy(rest.concat(X)), drop: S.length ? P[S[S.length - 1].i][0] : 0, ch: sig(X) !== sig(tidy(old)) };
  }
  // ---- Form für Abgleich und Sicherung: kurz, der Beginn steht in der Kennung
  const pack = x => { const A = x.m ? [x.b - x.a, x.m, x.km || 0, x.o || 0] : [x.b - x.a, x.y, x.x, x.p || 0, x.t || 0, x.n || 0, x.o || 0]; while (A.length > (x.m ? 2 : 3) && !A[A.length - 1]) A.pop(); return A; };
  function unpack(k, A) {
    const a = parseInt(k, 10), b = a + A[0], mv = /m$/.test(k); if (!Array.isArray(A) || !ok(a, b)) return null; const x = mv ? { a, b, m: String(A[1]) } : { a, b, y: +A[1], x: +A[2] };
    if (mv) { if (A[2]) x.km = +A[2]; if (A[3]) x.o = 1; } else { if (!check(x.y, x.x)) return null; if (A[3]) x.p = String(A[3]); if (A[4]) x.t = String(A[4]); if (A[5]) x.n = String(A[5]); if (A[6]) x.o = 1; } return x;
  }
  /** Bestand als { Block: { Schlüssel: JSON } } für „Meine Geräte“: Einträge je Monat, Namen, Gelöschtes und das aufzeichnende Gerät im Block „x“ */
  function flat(D) {
    const B = {}, x = {}; D.list.forEach(e => { const m = new Date(e.a).toISOString(), k = "zeit-" + m.slice(0, 4) + "m" + m.slice(5, 7); (B[k] = B[k] || {})["za/" + id(e)] = JSON.stringify(pack(e)); }); Object.keys(D.names).forEach(k => { x["zn/" + k] = JSON.stringify(D.names[k]); }); Object.keys(D.gone).forEach(k => { x["zg/" + k] = "1"; }); if (D.rec) x.zr = JSON.stringify(D.rec); if (Object.keys(x).length) B["zeit-x"] = x; return B;
  }
  /** Änderungen von anderen Geräten: ch { Schlüssel: JSON oder null } → neue Teile des Bestands */
  function put(D, ch) {
    const out = { list: D.list, names: Object.assign({}, D.names), gone: Object.assign({}, D.gone), rec: D.rec }, E = {}; let any = false;
    Object.keys(ch).forEach(k => { const i = k.slice(3), v = ch[k] == null ? null : JSON.parse(ch[k]); if (k === "zr") out.rec = v; else if (k.startsWith("za/")) { E[i] = v && unpack(i, v); any = true; } else { const o = k.startsWith("zn/") ? out.names : out.gone; if (v == null) delete o[i]; else o[i] = v; } });
    if (any) out.list = tidy(D.list.filter(x => !(id(x) in E)).concat(Object.values(E).filter(Boolean))); return out;
  }
  /** Was in einen Tag fällt, auch Besuche über Mitternacht. from und to sind auf den Tag gekürzt. */
  function ofDay(list, d) { const s = new Date(d + "T00:00").getTime(), e = new Date(L.addDays(d, 1) + "T00:00").getTime(); return list.filter(x => x.a < e && x.b > s).map(x => ({ x, from: Math.max(x.a, s), to: Math.min(x.b, e) })); }
  /** Selbst aufgezeichnet, aber nur kurz gemessen: Der Ort stimmt, die Dauer ist unbekannt */
  const seen = x => !x.m && !!x.o && x.b - x.a < STAY;
  /** Zeiten eines Tages ohne Eintrag ab 45 Minuten: [{ from, to }], erst ab lo und nur bis hi */
  function holes(list, d, lo, hi) { const s = Math.max(lo, new Date(d + "T00:00").getTime()), e = Math.min(hi, new Date(L.addDays(d, 1) + "T00:00").getTime()), out = []; let t = s; ofDay(list, d).forEach(o => { if (o.from - t >= HOLE && o.from <= e) out.push({ from: t, to: o.from }); t = Math.max(t, o.to); }); if (e - t >= HOLE) out.push({ from: t, to: e }); return out; }
  /** Kennung eines Orts: die von Google, sonst die Koordinaten auf rund 100 Meter */
  const key = v => v.p || v.y.toFixed(3) + "," + v.x.toFixed(3);
  /** Name eines Besuchs: selbst vergeben, eigener Arbeitsort oder Zuhause in der Nähe, Name aus der Datei, sonst Zuhause oder Arbeit laut Google. Leer, wenn nichts davon passt. */
  function name(v, names, P) {
    const own = (names || {})[key(v)]; if (own) return own; let best = null; (P || []).forEach(p => { if (p.lat == null) return; const m = L.dist({ lat: v.y, lon: v.x }, p); if (m <= Math.max(100, p.r || 200) && (!best || m < best.m)) best = { m, n: p.n }; });
    return best ? best.n : v.n || (v.t === "h" ? "Zuhause" : v.t === "w" ? "Arbeit" : "");
  }
  /** Orte nach Häufigkeit: [{ n, v: letzter Besuch, c: Besuche, last, ms: zusammen, max: längster Aufenthalt }]. Orte mit gleichem Namen zählen zusammen. */
  function spots(list, names, P) {
    const O = {}, N = {}; list.forEach(v => { if (v.m || seen(v)) return; const k = key(v), n = N[k] === undefined ? N[k] = name(v, names, P) : N[k], g = n ? "n" + L.fold(n) : "k" + k, o = O[g] = O[g] || { g, n, c: 0, ms: 0, last: 0, max: 0 }; o.c++; o.ms += v.b - v.a; o.max = Math.max(o.max, v.b - v.a); if (v.b > o.last) { o.last = v.b; o.v = v; } }); return Object.values(O).sort((a, b) => b.c - a.c || b.last - a.last);
  }
  // ---- Gegend und Dauer. Beides rechnet das Gerät selbst, die Städte und Bezirke liegen in geo/gegend-1.json (gebaut mit geo/bauen.js).
  /** Abstufungen nach dem längsten Aufenthalt an einem Ort, in Minuten von und bis (ausschließlich) */
  const STAYS = [["k", "Unter 10 Min.", 0, 10], ["m", "10 bis 40 Min.", 10, 40], ["l", "40 Min. bis 2 Std.", 40, 120], ["x", "Über 2 Std.", 120, Infinity]], stayOf = ms => STAYS.find(x => ms / 6e4 < x[3])[0];
  const flach = (y, x, q, z) => { const c = Math.cos((y + q) / 2 * Math.PI / 180); let d = Math.abs(x - z); if (d > 180) d = 360 - d; return 111.2 * Math.hypot(y - q, d * c); };
  /** Daten → Funktion (Breite, Länge) → { k: Kennung, n: Name, c: Land, bz: Berliner Bezirk }.
      In Berlin gelten die Bezirksgrenzen, sonst die Stadt, deren Umkreis passt, sonst die nächste bis 25 Kilometer. Kleine Orte rund um Berlin zählen zusammen als Umland. */
  function areas(J) {
    const B = J.b.map(([n, R]) => [n, R.map(r => { const P = []; let x = 0, y = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; P.push([x / 1e4, y / 1e4]); } return P; })]), T = {};
    Object.keys(J.s).forEach(c => J.s[c].split(";").forEach(t => { const [n, y, x, r] = t.split("|"), o = { n, c, y: +y, x: +x, r: +r }, k = Math.floor(o.y) + "," + Math.floor(o.x); (T[k] = T[k] || []).push(o); }));
    const inside = (P, y, x) => { let on = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) on = !on; return on; };
    return (y, x) => {
      if (y > 52.3 && y < 52.7 && x > 13 && x < 13.8) { const z = B.find(b => b[1].reduce((on, P) => inside(P, y, x) ? !on : on, false)); if (z) return { k: "b" + z[0], n: z[0], c: "DE", bz: 1 }; }
      const w = Math.min(180, Math.ceil(.5 / Math.max(.02, Math.cos(y * Math.PI / 180)))); let hit = null, next = null;
      for (let i = -1; i < 2; i++) for (let j = -w; j <= w; j++) (T[(Math.floor(y) + i) + "," + ((Math.floor(x) + j + 540) % 360 - 180)] || []).forEach(t => { const d = flach(y, x, t.y, t.x); if (d <= t.r && (!hit || d / t.r < hit.d)) hit = { t, d: d / t.r }; if (!next || d < next.d) next = { t, d }; });
      const t = hit ? hit.t : next && next.d <= 25 ? next.t : null; if ((!t || t.r < 12) && flach(y, x, 52.52, 13.405) < 40) return { k: "u", n: "Berliner Umland", c: "DE" };
      return t ? { k: "s" + t.c + t.n + t.y, n: t.n, c: t.c } : next ? { k: "l" + next.t.c, n: "", c: next.t.c } : { k: "l", n: "", c: "" };
    };
  }
  // ---- Kartenausschnitt. Karte „TopPlusOpen“ des Bundesamts für Kartographie und Geodäsie: Deutschland und Nachbarn bis Stufe 18, Europa bis 16, Welt bis 13
  const maxZoom = v => v.y > 47 && v.y < 55.2 && v.x > 5.5 && v.x < 15.5 ? 18 : v.y > 34 && v.y < 72 && v.x > -25 && v.x < 40 ? 16 : 13;
  /** Kacheln für einen Ausschnitt von w mal h Pixeln mit dem Ort in der Mitte: [{ x, y, z, l, t }], l und t sind die Lage in Pixeln */
  function tiles(v, z, w, h) {
    const n = 2 ** z, r = v.y * Math.PI / 180, cx = (v.x + 180) / 360 * n * 256, cy = (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n * 256, x0 = cx - w / 2, y0 = cy - h / 2, out = [];
    for (let y = Math.floor(y0 / 256); y * 256 < y0 + h; y++) for (let x = Math.floor(x0 / 256); x * 256 < x0 + w; x++) if (y >= 0 && y < n) out.push({ x: (x % n + n) % n, y, z, l: Math.round(x * 256 - x0), t: Math.round(y * 256 - y0) }); return out;
  }
  // ---- Namensvorschläge aus OpenStreetMap. Gefragt wird nach einem gerundeten Umkreis, der genaue Punkt bleibt auf dem Gerät. Welcher Ort am nächsten liegt, rechnet die App selbst.
  const CATK = ["amenity", "shop", "healthcare", "railway", "public_transport", "tourism", "leisure", "office", "craft", "historic", "club", "highway", "aeroway"], NOT = /^(bench|waste_basket|waste_disposal|recycling|vending_machine|post_box|atm|telephone|parking_space|parking_entrance|bicycle_parking|toilets|drinking_water|memorial|artwork|information|residential|primary|secondary|tertiary|unclassified|service|footway|path|track|cycleway|living_street|pedestrian|rail|subway|tram|light_rail|switch|signal|route|stop_area_group)$/;
  const KINDN = { station: "Bahnhof", halt: "Bahnhof", subway_entrance: "Bahnhof", train_station_entrance: "Bahnhof", tram_stop: "Haltestelle", bus_stop: "Haltestelle", platform: "Haltestelle", stop_position: "Haltestelle", stop_area: "Haltestelle", bus_station: "Busbahnhof", supermarket: "Supermarkt", convenience: "Laden", bakery: "Bäckerei", butcher: "Metzgerei", hairdresser: "Friseur", clothes: "Kleidung", chemist: "Drogerie", doityourself: "Baumarkt", hardware: "Baumarkt", furniture: "Möbel", mall: "Einkaufszentrum", restaurant: "Restaurant", cafe: "Café", fast_food: "Imbiss", bar: "Bar", pub: "Kneipe", biergarten: "Biergarten", ice_cream: "Eisdiele", doctors: "Arztpraxis", doctor: "Arztpraxis", dentist: "Zahnarztpraxis", physiotherapist: "Physiotherapie", pharmacy: "Apotheke", hospital: "Krankenhaus", clinic: "Klinik", veterinary: "Tierarztpraxis", school: "Schule", kindergarten: "Kita", university: "Hochschule", library: "Bibliothek", bank: "Bank", fuel: "Tankstelle", car_repair: "Werkstatt", parking: "Parkplatz", place_of_worship: "Gotteshaus", cinema: "Kino", theatre: "Theater", townhall: "Rathaus", post_office: "Post", hotel: "Hotel", museum: "Museum", attraction: "Sehenswürdigkeit", park: "Park", playground: "Spielplatz", sports_centre: "Sportzentrum", fitness_centre: "Fitnessstudio", pitch: "Sportplatz", swimming_pool: "Schwimmbad", water_park: "Schwimmbad", stadium: "Stadion", aerodrome: "Flughafen", terminal: "Terminal" };
  /** Umkreis auf rund 100 Meter gerundet, mindestens 200 Meter in jede Richtung */
  const area = v => { const y = Math.round(v.y * 1e3) / 1e3, x = Math.round(v.x * 1e3) / 1e3, dx = .0024 / Math.max(.2, Math.cos(y * Math.PI / 180)), f = n => n.toFixed(4); return { y, x, box: [y - .0024, x - dx, y + .0024, x + dx].map(f).join(",") }; };
  const ask = v => `[out:json][timeout:10][bbox:${area(v).box}];(${CATK.slice(0, 11).map(k => `nwr[name][${k}];`).join("")}nwr[name][highway=bus_stop];nwr[name][aeroway];);out tags center 400;`;
  /** Antwort von Overpass oder Photon → Vorschläge, der nächste zuerst: [{ n, k: Art, m: Meter }], jeder Name einmal */
  function near(j, v) {
    const R = (j && j.elements || []).map(e => { const c = e.center || e, t = e.tags || {}, k = CATK.find(q => t[q] && !NOT.test(t[q])); return { n: t.name, k: k && t[k], y: c.lat, x: c.lon }; }).concat((j && j.features || []).map(f => { const p = f.properties || {}, c = (f.geometry || {}).coordinates || []; return { n: p.name, k: CATK.includes(p.osm_key) && !NOT.test(p.osm_value) && p.osm_value, y: c[1], x: c[0] }; }));
    const S = {}; R.filter(r => r.n && r.k && r.y != null && r.x != null).map(r => ({ n: String(r.n).slice(0, 120), k: KINDN[r.k] || "", m: Math.round(L.dist({ lat: v.y, lon: v.x }, { lat: r.y, lon: r.x })) })).filter(r => r.m <= 250).sort((a, b) => a.m - b.m).forEach(r => { const k = L.fold(r.n) || r.n; if (!S[k]) S[k] = r; else if (!S[k].k) S[k].k = r.k; }); return Object.values(S).slice(0, 6);
  }
  const api = { STAYS, stayOf, areas, points, stays, track, clip, pack, unpack, flat, put, area, ask, near, maxZoom, tiles, moveName, moveOf, pos, item, reader, read, merge, ofDay, seen, holes, key, name, spots, id, day }; if (typeof module === "object" && module.exports) module.exports = api; return api;
})();

if (typeof document !== "undefined") window.ZEIT = (() => {
  const DB = "familie-orte", nf = (x, d) => x.toLocaleString("de-DE", { maximumFractionDigits: d }), km = m => m < 1000 ? m + " m" : nf(m / 1e3, m < 1e5 ? 1 : 0) + " km", full = d => L.dm(d) + d.slice(0, 4), one = (n, a, b) => n === 1 ? a : nf(n, 0) + " " + b, dur = t => { const m = Math.round(t / 6e4); return m < 60 ? m + " Min." : L.hm(m); };
  /** D: { list, names: { Ort: Name }, gone: { Eintrag: 1 }, rec: { g: Gerät, n: Name } zeichnet auf, meta: { at, nomap, tok: Stand von „Meine Geräte“, zu dem dieser Bestand passt } } */
  let rev = 0, D = null, loading = null, err = "", view = "", find = "", F = { who: "", geo: "", dur: "", by: "c", n: 12 }; const none = () => ({ list: [], names: {}, gone: {}, rec: null, meta: {} });
  const db = () => new Promise((yes, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore("o"); r.onsuccess = () => yes(r.result); r.onerror = () => no(r.error); });
  async function tx(mode, f) { const d = await db(); try { return await new Promise((yes, no) => { const t = d.transaction("o", mode); let r; t.oncomplete = () => yes(r); t.onerror = t.onabort = () => no(t.error); f(t.objectStore("o"), x => { r = x; }); }); } finally { d.close(); } }
  const load = () => loading = loading || tx("readonly", (s, done) => { const o = none(); s.openCursor().onsuccess = e => { const c = e.target.result; if (c) { o[c.key] = c.value; c.continue(); } else done(o); }; }).then(o => { D = o; err = ""; }, () => { err = "Die gespeicherten Orte ließen sich nicht lesen."; loading = null; });
  /** Immer nacheinander und immer den neuesten Stand schreiben, sonst könnte ein älterer einen neueren überholen */
  let chain = Promise.resolve(); const write = K => { const w = chain.then(() => { const o = D; if (!o) throw new Error("Speicher"); return tx("readwrite", s => { K.forEach(k => s.put(o[k], k)); }); }); chain = w.catch(() => { }); return w; };
  /** Gilt sofort, damit ein Abgleich zur selben Zeit nichts überschreibt. Schlägt das Speichern fehl, kommt das Alte zurück. quietly: ohne Meldung und ohne neuen Abgleich */
  async function keep(ch, quietly) {
    if (DEMO) { Object.assign(data(), ch); return true; } const o = D, was = {}; Object.keys(ch).forEach(k => { was[k] = o[k]; }); Object.assign(o, ch); rev++;
    try { await write(Object.keys(ch)); if (!quietly && window.OWN) OWN.soon(); return true; }
    catch (e) { Object.keys(ch).forEach(k => { if (o[k] === ch[k]) o[k] = was[k]; }); rev++; if (!quietly) toast("Der Speicher dieses Geräts reicht nicht. Es wurde nichts geändert.", 6000); return false; }
  }

  // ---------------------------------------------------------------- Für „Meine Geräte“
  let memo = null; const own = {
    ready: async () => { if (DEMO) return false; await load(); return !!D; }, rev: () => rev, tok: () => D.meta.tok,
    flat: () => { if (!memo || memo.r !== rev) memo = { r: rev, B: ZA.flat(D) }; return memo.B; },
    /** Sofort anwenden, gespeichert wird danach mit store(). Liefert, womit sich das zurücknehmen lässt. */
    put: ch => { const was = { list: D.list, names: D.names, gone: D.gone, rec: D.rec }; Object.assign(D, ZA.put(D, ch)); rev++; return () => { Object.assign(D, was); rev++; }; },
    store: async (tok, all1) => { D.meta = Object.assign({}, D.meta, { tok }); try { await write(all1 ? ["list", "names", "gone", "rec", "meta"] : ["meta"]); } catch (e) { D = loading = null; rev++; throw e; } if (all1 && V.sub === "zeitachse" && $("modal").classList.contains("hidden")) quiet(render); }
  };

  // ---------------------------------------------------------------- Aufzeichnen
  const can = () => !!NATIVE && !!NATIVE.trackData && !DEMO, state = () => { try { return can() ? JSON.parse(NATIVE.trackState()) : {}; } catch (e) { return {}; } }, devId = () => { const g = HEALTH.data(); if (!g.dev) { g.dev = uid().slice(0, 10); HEALTH.keep(); } return g.dev; };
  const synced = () => !!window.OWN && OWN.has("zeit");
  let collecting = null, claim = false;
  /** Messpunkte des Handys auswerten. Zeichnet inzwischen ein anderes eigenes Gerät auf, hört dieses auf, sonst stünde alles doppelt da. */
  function collect() {
    return collecting = collecting || (async () => {
      if (!can()) return false; await load(); if (!D) return false; const st = state(), on = st.mode && st.mode !== "aus"; let ch = false;
      const P = ZA.points(NATIVE.trackData()); if (P.length) { const T = ZA.track(P, D.list, D.names, D.gone, places()); if (T.ch) ch = await keep({ list: T.list }); if ((!T.ch || ch) && T.drop > P[0][0]) NATIVE.trackDrop(T.drop); }
      if (on) { if (D.rec && D.rec.g !== devId() && !claim) { NATIVE.trackSet("aus"); ch = true; } else if (!D.rec || D.rec.g !== devId()) await keep({ rec: { g: devId(), n: HEALTH.devName() } }); claim = false; } return ch;
    })().catch(() => false).then(x => { collecting = null; return x; });
  }
  const tick = () => collect().then(x => { if (x && V.sub === "zeitachse" && $("modal").classList.contains("hidden")) quiet(render); return x; });
  const MODES = [["aus", "Aus", ""], ["sparsam", "Sparsam", "Etwa alle 5 bis 15 Minuten ein Standort. Kurze Halte können fehlen."], ["genau", "Genau", "Unterwegs etwa jede Minute. Braucht mehr Akku und zeigt dauerhaft eine Benachrichtigung."]];
  function recHtml() {
    const r = data().rec, other = r && (!can() || r.g !== devId()) ? r : null, st = state(), m = st.mode || "aus"; if (DEMO) return "";
    if (!can()) return `<h2>Aufzeichnen</h2><p>${r ? "Deine Orte zeichnet gerade auf: " + esc(r.n) + "." : "Aufzeichnen kann nur die Android-App. Schalte es auf dem Handy ein, das du immer dabeihast."}</p>`;
    const S1 = other ? {} : HAND(); return `<h2>Aufzeichnen</h2>${other ? `<p>Deine Orte zeichnet gerade ein anderes Gerät auf: ${esc(other.n)}. Schaltest du es hier ein, hört das andere auf.</p>` : "<p>Die App merkt sich selbst, wann du wo warst. Schalte es nur auf dem Gerät ein, das du immer dabeihast.</p>"}
      <fieldset class="f"><legend class="vh">Aufzeichnung</legend>${MODES.map(x => `<label class="c"><input type="radio" name="zt" value="${x[0]}"${m === x[0] ? " checked" : ""}> <span>${x[1]}${x[2] ? `<small>${x[2]}</small>` : ""}</span></label>`).join("")}</fieldset>
      ${m === "aus" ? "" : `<p role="status" class="${st.allowed && !st.off ? "mute" : "late"}">${!st.allowed ? "Die App darf den Standort nicht im Hintergrund lesen. Wähle in den App-Einstellungen unter Standort „Immer zulassen“." : st.off ? "Am Handy ist der Standort ausgeschaltet." : st.last ? "Letzte Messung: " + esc(L.wdm(ZA.day(st.last))) + ", " + time(st.last) + " Uhr" : "Die erste Messung läuft."}</p>${st.allowed ? "" : '<div class="row"><button class="btn small" id="zloc">App-Einstellungen</button></div>'}
      ${m !== "aus" && (S1.battery === false || slept().some(s => s[1] > Date.now() - 3 * 864e5)) ? '<section class="hint"><h3>Damit nichts fehlt</h3><p>' + (slept().length ? "Das Handy hat die App zuletzt am " + esc(L.wdm(ZA.day(slept().slice(-1)[0][0]))) + " ab " + time(slept().slice(-1)[0][0]) + " Uhr angehalten oder war aus. In dieser Zeit fehlen Orte. " : "Android hält Apps an, um Akku zu sparen. Dann fehlen Orte. ") + 'Bei Xiaomi helfen drei Schritte:</p><ol class="steps"><li>Autostart für „Familie“ einschalten.</li><li>In den App-Einstellungen beim Akku „Keine Beschränkungen“ wählen.</li><li>Die App in der Übersicht der zuletzt benutzten Apps lange antippen und das Schloss wählen, damit „Alle schließen“ sie nicht beendet.</li></ol><div class="row"><button class="btn small main" id="zauto">Autostart</button><button class="btn small" id="zbat">Akku</button></div></section>' : ""}`}`;
  }
  const HAND = () => { try { return JSON.parse(NATIVE.setup()); } catch (e) { return {}; } };
  function recBind(v) {
    v.querySelectorAll("[name=zt]").forEach(b => { b.onchange = async () => { delete b.dataset.typed; const m = b.value, r = data().rec; if (m === "aus") { await collect(); NATIVE.trackSet("aus"); if (r && r.g === devId()) await keep({ rec: null }); toast("Die Aufzeichnung ist aus"); } else { claim = true; NATIVE.trackSet(m); } render(); }; });
    if ($("zloc")) $("zloc").onclick = () => NATIVE.fix("app"); if ($("zbat")) $("zbat").onclick = () => NATIVE.fix(HAND().battery === false ? "battery" : "app"); if ($("zauto")) $("zauto").onclick = () => NATIVE.fix("auto"); if ($("zog")) $("zog").onclick = () => go("mehr", "geraete");
  }
  /** Sicherungsdatei: lässt sich mit „Datei einlesen“ zurückholen */
  const backupText = d => '{"app":"Familien-App","art":"zeitachse","version":1,"tag":"' + today() + '",\n"ortsnamen":[\n' + Object.keys(d.names).map(k => JSON.stringify({ ort: k, name: d.names[k] })).join(",\n") + '],\n"zeitachse":[\n' + d.list.map(x => JSON.stringify({ id: ZA.id(x), v: ZA.pack(x) })).join(",\n") + "]}";
  /** Für die Sicherung am Computer: { list, names, name: Name eines Besuchs, text } oder null */
  async function forBackup() { if (DEMO) return null; await load(); return D && D.list.length ? { list: D.list, name: label, text: backupText(D) } : null; }
  let demo = null; const data = () => DEMO ? demo = demo || sample() : D;
  function sample() {
    const t = today(), list = [], at = (d, h) => new Date(d + "T" + h).getTime(); for (let i = 13; i >= 0; i--) { const d = L.addDays(t, -i), work = L.wday(d) < 5, z = work ? { y: 52.522, x: 13.413, t: "w", p: "w" } : { y: 52.5145, x: 13.35, p: "s", n: "Stadtpark" }, b = work ? "14:10" : "12:30";
      list.push({ a: at(d, "00:00"), b: at(d, "07:25"), y: 52.53, x: 13.37, t: "h", p: "h" }, { a: at(d, "07:25"), b: at(d, "07:45"), m: work ? "auto" : "rad", km: 8200 }, Object.assign({ a: at(d, "07:45"), b: at(d, b) }, z), { a: at(d, b), b: at(d, work ? "14:32" : "12:55"), m: work ? "auto" : "rad", km: 8400 }); if (i % 3 === 0) list.push({ a: at(d, "15:10"), b: at(d, "15:45"), y: 52.5075 + i % 2 / 100, x: 13.39, p: "u" + i % 2 }); list.push({ a: at(d, "16:05"), b: at(L.addDays(d, 1), "00:00"), y: 52.53, x: 13.37, t: "h", p: "h" }); }
    return Object.assign(none(), { list, meta: { at: Date.now() } });
  }
  const P = () => DEMO ? [] : places(), label = v => ZA.name(v, data().names, P());

  // ---------------------------------------------------------------- Einlesen
  const STEPS = `<ol class="steps"><li>Öffne am Handy die Einstellungen, dann „Standort“, „Standortdienste“ und „Zeitachse“. Bei Xiaomi können die Namen etwas abweichen.</li><li>Tippe auf „Zeitachsendaten exportieren“ und speichere die Datei.</li><li>Wähle sie hier aus.</li></ol>`;
  function importSheet() {
    if (DEMO) return toast("Mit Beispieldaten geht das nicht");
    sheet(`<h2>Google-Zeitachse einlesen</h2>${STEPS}<p>Auch ein älterer Export von takeout.google.com geht, als ZIP-Datei oder einzeln, ebenso eine Sicherung der Zeitachse aus dieser App.</p>${NATIVE || synced() ? "" : '<p class="late"><b>Du bist gerade im Browser.</b> Die Orte bleiben auf diesem Gerät, bis du unter „Mehr“, „Meine Geräte“ den Abgleich einschaltest.</p>'}<div class="row"><label class="btn main">Datei auswählen<input type="file" id="zf" multiple accept=".json,.zip,application/json,application/zip,application/x-zip-compressed,application/octet-stream"></label></div><p id="zs" role="status"></p><p id="zx" class="late" role="alert"></p><div class="row"><button class="btn" data-x>Schließen</button></div>`, () => {
      $("zf").onchange = async e => {
        const F = [...e.target.files], mine = $("zs"), live = () => $("zs") === mine; if (!F.length) return; $("zx").textContent = ""; e.target.disabled = true;
        try { await load(); if (!D) throw new Error(err); const R = await readAll(F, t => { if (live()) mine.textContent = t; }); if (live()) preview(R); } catch (x) { if (live()) { mine.textContent = ""; $("zx").textContent = x.message || "Die Datei ließ sich nicht lesen."; $("zf").value = ""; $("zf").disabled = false; } }
      };
    });
  }
  async function readAll(F, say) {
    const items = [], names = {}, total = F.reduce((s, f) => s + f.size, 0) || 1; let done = 0, seen = false, cut = false; const on = x => { if (x.ort) names[x.ort] = x.name; else items.push(x); }, close = r => { const z = r.end(); if (z.seen) { seen = true; if (!z.whole || z.bad) cut = true; } }, tell = () => say("Wird gelesen … " + Math.min(99, Math.floor(done / total * 100)) + " %");
    for (const f of F) {
      const head = new Uint8Array(await f.slice(0, 2).arrayBuffer());
      if (head[0] === 0x50 && head[1] === 0x4b) { const Z = await ZIPR.list(f); if (!Z) throw new Error("Das ZIP-Archiv ist beschädigt."); for (const z of Z.filter(z => /\.json$/i.test(z.n) && !/(^|\/)Records\.json$/i.test(z.n) && /(timeline|zeitachse|location|standort)/i.test(z.n))) { const r = ZA.reader(on); r.push(await ZIPR.text(f, z)); close(r); done += z.size; tell(); } continue; }
      const r = ZA.reader(on), dec = new TextDecoder(), N = 4 << 20; for (let i = 0; i < f.size; i += N) { const B = await f.slice(i, i + N).arrayBuffer(); r.push(dec.decode(B, { stream: true })); done += B.byteLength; tell(); await new Promise(z => setTimeout(z)); } r.push(dec.decode()); close(r);
    }
    if (!seen) throw new Error("Das ist weder ein Export der Google-Zeitachse noch eine Sicherung der Zeitachse aus dieser App."); if (!items.length) throw new Error("In der Datei stehen keine besuchten Orte."); return { items, names, cut };
  }
  function preview(R) {
    const M = ZA.merge(D.list, R.items, D.gone), NN = Object.keys(R.names).filter(k => !D.names[k]), any = M.add || NN.length, S = R.items.map(x => x.a).sort((a, b) => a - b), v = R.items.filter(x => !x.m).length;
    sheet(`<h2>${any ? "Das würde eingetragen" : "Nichts Neues gefunden"}</h2><p>Die Datei reicht vom ${full(ZA.day(S[0]))} bis ${full(ZA.day(S[S.length - 1]))} und enthält ${one(v, "einen Besuch", "Besuche")} und ${one(R.items.length - v, "einen Weg", "Wege")}. ${M.add ? one(M.add, "Ein Eintrag ist", "Einträge sind") + " neu." : "Alle Einträge sind schon da."}${NN.length ? NN.length === 1 ? " Dazu kommt ein Ortsname." : " Dazu kommen " + nf(NN.length, 0) + " Ortsnamen." : ""}</p>${R.cut ? '<p class="late">Die Datei ist unvollständig oder an einer Stelle beschädigt. Was lesbar war, steht oben. Exportiere sie am besten noch einmal.</p>' : ""}${D.list.length && M.add ? '<p class="mute">Für Tage, die in der Datei stehen, gilt die neue Datei. Alle anderen Tage, deine Ortsnamen und was die App selbst in Lücken aufgezeichnet hat, bleiben.</p>' : ""}<p class="mute">${synced() ? "Die Orte erscheinen danach verschlüsselt auf allen deinen Geräten." : "Die Orte bleiben auf diesem Gerät, bis du „Meine Geräte“ einschaltest."}</p><div class="row"><button class="btn" data-x>${any ? "Abbrechen" : "Schließen"}</button>${any ? '<button class="btn main" id="zo">Eintragen</button>' : ""}</div>`, () => {
      if ($("zo")) $("zo").onclick = async () => { $("zo").disabled = true; const M1 = ZA.merge(D.list, R.items, D.gone); if (!await keep({ list: M1.list, names: Object.assign({}, R.names, D.names), meta: Object.assign({}, D.meta, { at: Date.now() }) })) return $("zo") && ($("zo").disabled = false); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { }); view = ZA.day(S[S.length - 1]); closeSheet(); render(); toast(M.add ? one(M.add, "Ein Eintrag", "Einträge") + " übernommen" : "Ortsnamen übernommen", 4000); };
    });
  }

  // ---------------------------------------------------------------- Karte
  /* Geladen wird nur der Ausschnitt um den Ort, der gerade offen ist. Dabei erfährt der Kartenserver des Bundesamts die Gegend und die Internetadresse des Geräts, aber keinen Namen und keine Uhrzeit. */
  const mapOn = () => !data().meta.nomap, coord = v => v.y.toFixed(5) + ", " + v.x.toFixed(5), MAPS = { bkg: "https://www.bkg.bund.de", liz: "https://www.govdata.de/dl-de/by-2-0", src: "https://sgx.geodatenzentrum.de/web_public/gdz/datenquellen/Datenquellen_TopPlusOpen.html" };
  const mapHtml = () => `${mapOn() ? `<div class="zmap" id="zk" role="img" aria-label="Karte der Umgebung"></div><p class="zatt">© <button type="button" class="link" data-ml="bkg">BKG</button> (${new Date().getFullYear()}) <button type="button" class="link" data-ml="liz">dl-de/by-2-0</button>, <button type="button" class="link" data-ml="src">Datenquellen</button></p>` : ""}<p class="mute" id="zc"></p><div class="row"><button type="button" class="btn" id="zm">In Google Maps ansehen</button></div>`;
  function mapBind(v) {
    $("zc").textContent = "Koordinaten: " + coord(v); $("zm").onclick = () => openUrl("https://www.google.com/maps/search/?api=1&query=" + v.y + "," + v.x + (v.p && !DEMO && !/^@|,/.test(v.p) ? "&query_place_id=" + encodeURIComponent(v.p) : ""));
    $("sheet").querySelectorAll("[data-ml]").forEach(b => { b.onclick = () => openUrl(MAPS[b.dataset.ml]); }); const k = $("zk"); if (!k) return; const top = ZA.maxZoom(v); let z = Math.min(16, top);
    const draw = () => {
      const T = ZA.tiles(v, z, k.clientWidth || 340, k.clientHeight || 220); let left = T.length, good = 0; k.innerHTML = `<i class="zpin"></i><span class="zmsg" role="status"></span><div class="zz"><button type="button" aria-label="Näher heran"${z >= top ? " disabled" : ""}>+</button><button type="button" aria-label="Weiter weg"${z <= 5 ? " disabled" : ""}>−</button></div>`;
      const msg = k.querySelector(".zmsg"), end = () => { if (!--left && !good) msg.textContent = "Die Karte ließ sich nicht laden. Prüf die Internetverbindung."; };
      T.forEach(t => { const m = new Image(); m.alt = ""; m.draggable = false; m.referrerPolicy = "no-referrer"; m.style.left = t.l + "px"; m.style.top = t.t + "px"; m.onload = () => { good++; end(); }; const u = `https://sgx.geodatenzentrum.de/wmts_topplus_open/tile/1.0.0/web/default/WEBMERCATOR/${t.z}/${t.y}/${t.x}.png`; let again = true; m.onerror = () => { if (again) { again = false; setTimeout(() => { m.src = u + "?2"; }, 800); } else { m.remove(); end(); } }; m.src = u; k.prepend(m); });
      const [a, b] = k.querySelectorAll("button"); a.onclick = () => { z++; draw(); }; b.onclick = () => { z--; draw(); };
    }; draw();
  }

  // ---------------------------------------------------------------- Namensvorschläge
  /* Eine Anfrage je geöffnetem Ort ohne Namen, nie für alle auf einmal: Beide Dienste sind Spendenangebote mit Grenzen. Erst Overpass, antwortet es nicht, dann Photon. */
  const seen = new Map(), hintHtml = '<div id="zh"></div>';
  async function lookup(v) {
    const a = ZA.area(v); if (seen.has(a.box)) return seen.get(a.box); const get = async (u, o) => { const r = await fetch(u, Object.assign({ signal: AbortSignal.timeout(12000), credentials: "omit" }, o)); if (!r.ok) throw new Error(); const j = await r.json(); if (!j.elements && !j.features || j.remark && !(j.elements || []).length) throw new Error(); return j; };
    let j; try { j = await get("https://overpass-api.de/api/interpreter", { method: "POST", body: new URLSearchParams({ data: ZA.ask(v) }) }); } catch (e) { j = await get(`https://photon.komoot.io/reverse?lat=${a.y}&lon=${a.x}&radius=0.3&limit=50&lang=de`); } seen.set(a.box, j); return j;
  }
  /** Vorschläge unter dem Namensfeld. Ein Tipp trägt den Namen nur ins Feld ein. Kurz warten, damit schnelles Überspringen nichts abfragt. */
  function hintBind(v) {
    const h = $("zh"); if (!h) return; if (!mapOn()) return; const live = () => $("zh") === h; h.innerHTML = '<p class="mute" role="status">Vorschläge werden gesucht …</p>';
    const run = async () => {
      let j; try { j = await lookup(v); } catch (e) { if (!live()) return; h.innerHTML = '<p class="mute">Vorschläge ließen sich gerade nicht laden.</p><button type="button" class="btn small">Noch einmal versuchen</button>'; h.querySelector("button").onclick = () => hintBind(v); return; }
      if (!live()) return; const S = ZA.near(j, v); if (!S.length) { h.innerHTML = '<p class="mute">Kein Vorschlag in der Nähe gefunden.</p>'; return; }
      h.innerHTML = `<p class="mute" id="zht">Vorschläge aus der Umgebung, zum Übernehmen antippen:</p><div class="chips wrap" role="group" aria-labelledby="zht">${S.map((s, i) => `<button type="button" class="chip" data-zh="${i}">${esc(s.n)}<small>${s.k ? s.k + ", " : ""}${s.m} m entfernt</small></button>`).join("")}</div><p class="zatt">© <button type="button" class="link" id="zho">OpenStreetMap-Mitwirkende</button></p>`;
      h.querySelectorAll("[data-zh]").forEach(b => { b.onclick = () => { const f = $("ff").elements.n; f.value = S[+b.dataset.zh].n; f.dataset.typed = 1; h.querySelectorAll("[data-zh]").forEach(c => c.setAttribute("aria-pressed", c === b)); }; }); $("zho").onclick = () => openUrl("https://www.openstreetmap.org/copyright");
    }; setTimeout(() => { if (live()) run(); }, 500);
  }

  // ---------------------------------------------------------------- Seite
  const title = v => esc(label(v) || "Ort ohne Namen"), span = o => time(o.from) + " bis " + (ZA.day(o.to) !== ZA.day(o.from) ? "24:00" : time(o.to));
  /** Zeiten, in denen das Handy die App nicht messen ließ. Kennt nur das Gerät, das aufzeichnet. */
  const slept = () => { const a = state().sleep; return Array.isArray(a) ? a : []; };
  const holeRow = h => `<li class="zho"><span class="body mute">Nichts aufgezeichnet<small>${span(h)}${slept().some(s => s[0] < h.to && s[1] > h.from) ? ". Das Handy hatte die App angehalten oder war aus" : ""}</small></span><span class="mute">${dur(h.to - h.from)}</span></li>`;
  const row = o => { if (!o.x) return holeRow(o); if (ZA.seen(o.x)) return `<li><button class="body" data-zv="${esc(ZA.id(o.x))}">${title(o.x)}<small>Um ${time(o.from)} Uhr kurz gemessen${label(o.x) ? "" : ". Tippen für Karte und Namen"}</small></button></li>`; const x = o.x, i = esc(ZA.id(x)); return x.m ? `<li><span class="body mute">${esc(ZA.moveName(x.m))}<small>${span(o)}${x.km ? ", " + km(x.km) : ""}</small></span><span class="mute">${dur(o.to - o.from)}</span></li>` : `<li><button class="body" data-zv="${i}">${title(x)}<small>${span(o)}${label(x) ? "" : ". Tippen für Karte und Namen"}</small></button><b class="amt">${dur(o.to - o.from)}</b></li>`; };
  PAGES.zeitachse = { t: "Zeitachse", s: () => { const d = data(); return d && d.list.length ? "Besuchte Orte bis " + full(ZA.day(d.list[d.list.length - 1].a)) : "Wann du wo warst"; }, r: v => {
    const d = data(); if (!d) { v.innerHTML = err ? `<p class="late">${esc(err)}</p>` : '<p role="status">Wird geladen …</p>'; if (!err) load().then(() => { if (V.sub === "zeitachse") render(); }); return; }
    const priv = `<p class="mute">${DEMO ? "" : synced() ? "Die Orte gleicht die App über „Meine Geräte“ mit deinen anderen Geräten ab, auch bei ausgeschaltetem PC. " : ""}Andere in der Familie sehen sie nicht, und an Claude gehen sie nicht. ${synced() ? "In der Google-Tabelle stehen nur unlesbare Zeichen. " : ""}Wer dein entsperrtes Gerät in der Hand hat, kann sie hier ansehen.</p>${DEMO || synced() ? "" : '<section class="hint"><h3>Nur auf diesem Gerät</h3><p>Damit du die Orte auf allen deinen Geräten siehst und sie bei einem Verlust nicht weg sind, schalte „Meine Geräte“ ein und lass dort „Zeitachse“ angehakt.</p><div class="row"><button class="btn small main" id="zog">Meine Geräte</button></div></section>'}`, maps = `<label class="c"><input type="checkbox" id="zg"${mapOn() ? " checked" : ""}> <span>Karte und Namensvorschläge laden<small>Nur für den Ort, den du öffnest. Die Karte kommt vom Bundesamt für Kartographie und Geodäsie, die Vorschläge kommen von OpenStreetMap-Diensten (Overpass, ersatzweise Photon). Sie erfahren die ungefähre Gegend und deine Internetadresse, aber keinen Namen und keine Besuchszeit.</small></span></label>`;
    if (!d.list.length) { v.innerHTML = `<p>Hier siehst du für jeden Tag, wo du warst. ${can() ? "Die App kann das ab jetzt selbst aufzeichnen. Frühere Tage liest du aus deiner Google-Zeitachse ein." : ""}</p>${recHtml()}<h2>Frühere Tage aus Google Maps</h2><p>Selbst abholen kann die App sie nicht, das erlaubt Google nicht.</p>${STEPS}<button class="btn wide" id="zi">Datei einlesen</button>${priv}`; $("zi").onclick = importSheet; recBind(v); return; }
    const lo = ZA.day(d.list[0].a), hi = ZA.day(d.list.reduce((m, x) => Math.max(m, x.b - 1), 0)); if (!view || view < lo || view > hi) view = view && view < lo ? lo : hi; const X = ZA.ofDay(d.list, view), W = X.filter(o => o.x.m && o.x.km), old = L.diff(hi, today()), st0 = state(), H = DEMO ? [] : ZA.holes(d.list, view, d.list[0].a, st0.mode && st0.mode !== "aus" ? Date.now() : d.list.reduce((m, x) => Math.max(m, x.b), 0)), XH = X.concat(H).sort((a, b) => a.from - b.from);
    v.innerHTML = `<div class="mnav"><button id="zl" aria-label="Vorheriger Tag"${view <= lo ? " disabled" : ""}>‹</button><b>${esc(L.wdm(view))}<small>${view.slice(0, 4)}</small></b><button id="zr" aria-label="Nächster Tag"${view >= hi ? " disabled" : ""}>›</button></div>
      ${XH.length ? `<ul class="list">${XH.map(row).join("")}</ul>${W.length ? `<p class="mute">Unterwegs: ${km(W.reduce((s, o) => s + o.x.km, 0))}</p>` : ""}` : '<p class="empty">Für diesen Tag ist nichts aufgezeichnet.</p>'}
      <label class="f">Zu einem Tag springen<input type="date" id="zd" min="${lo}" max="${hi}" value="${view}"></label>
      ${recHtml()}<h2>Orte</h2><div id="zu"></div>
      <h2>Datei einlesen oder speichern</h2><p>${old > 0 ? "Die Orte reichen bis " + full(hi) + ". " : ""}Fehlen Tage, exportierst du die Google-Zeitachse am Handy noch einmal und liest die Datei hier ein.</p><div class="row"><button class="btn" id="zi">Datei einlesen</button><button class="btn" id="zsv">Sicherung speichern</button><button class="btn bad" id="zw">Alles löschen</button></div>${maps}${priv}`; recBind(v); $("zsv").onclick = () => DEMO ? toast("Mit Beispieldaten geht das nicht") : saveFile("Zeitachse_" + today() + ".json", backupText(d)); $("zg").onchange = e => { const on = e.target.checked; delete e.target.dataset.typed; keep({ meta: Object.assign({}, d.meta, { nomap: on ? 0 : 1 }) }).then(render); };
    const to = k => { view = k; render(); }; $("zl").onclick = () => to(L.addDays(view, -1)); $("zr").onclick = () => to(L.addDays(view, 1)); $("zd").onchange = e => { if (L.isDay(e.target.value)) { delete e.target.dataset.typed; to(e.target.value < lo ? lo : e.target.value > hi ? hi : e.target.value); } }; $("zi").onclick = importSheet; $("zw").onclick = wipe;
    v.querySelectorAll("[data-zv]").forEach(b => { b.onclick = () => show(d.list.find(x => ZA.id(x) === b.dataset.zv)); });
    placesUi($("zu"));
  } };
  // ---- Orte filtern: ohne oder mit Namen, nach Gegend und nach dem längsten Aufenthalt
  let geo = null, geoWait = null, geoErr = false; const known = new Map(), land = c => { try { return new Intl.DisplayNames(["de"], { type: "region" }).of(c); } catch (e) { return c; } };
  /** Städte und Bezirke erst laden, wenn jemand die Orte ansieht */
  const geoLoad = () => geoWait = geoWait || fetch("geo/gegend-1.json").then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(j => { geo = ZA.areas(j); geoErr = false; }).catch(() => { geoErr = true; geoWait = null; });
  const areaOf = v => { if (!geo) return null; const k = v.y + "," + v.x; let a = known.get(k); if (!a) { a = geo(v.y, v.x); known.set(k, a); } return a; }, areaName = a => !a ? "" : a.bz ? "Berlin, " + a.n : a.k === "u" ? a.n : a.n ? a.n + (a.c === "DE" ? "" : ", " + land(a.c)) : a.c ? land(a.c) + ", abseits der Städte" : "Weit draußen";
  const SORT = { c: ["Häufigste zuerst", (a, b) => b.c - a.c || b.last - a.last], max: ["Längster Aufenthalt zuerst", (a, b) => b.max - a.max], last: ["Zuletzt besucht zuerst", (a, b) => b.last - a.last] };
  function placesUi(box) {
    if (!geo && !geoErr) geoLoad().then(() => { if (box.isConnected && $("modal").classList.contains("hidden")) placesUi(box); }); const d = data(), A = ZA.spots(d.list, d.names, P()); if (!geo) F.geo = "";
    const fits = (o, no) => (no === "who" || !F.who || (F.who === "n") === !!o.n) && (no === "dur" || !F.dur || ZA.stayOf(o.max) === F.dur) && (no === "geo" || !F.geo || (F.geo === "B" ? !!areaOf(o.v).bz : areaOf(o.v).k === F.geo)), num = X => nf(X.length, 0);
    const draw = () => {
      const W = A.filter(o => fits(o, "who")), T = A.filter(o => fits(o, "dur")), R = {}; let bn = 0; if (geo) A.filter(o => fits(o, "geo")).forEach(o => { const a = areaOf(o.v), x = R[a.k] = R[a.k] || { k: a.k, a, c: 0 }; x.c++; if (a.bz) bn++; });
      if (F.geo && F.geo !== "B" && !R[F.geo]) { const o = A.find(q => areaOf(q.v).k === F.geo); if (o) R[F.geo] = { k: F.geo, a: areaOf(o.v), c: 0 }; else { F.geo = ""; return draw(); } } const X = Object.values(R).sort((a, b) => b.c - a.c || areaName(a.a).localeCompare(areaName(b.a), "de")), opt = x => `<option value="${esc(x.k)}"${x.k === F.geo ? " selected" : ""}>${esc(x.a.bz ? x.a.n : areaName(x.a))} (${nf(x.c, 0)})</option>`;
      const chip = (f, k, n, c) => `<button type="button" class="chip" data-zf="${f}" data-k="${k}" aria-pressed="${F[f] === k}">${n}<small>${c}</small></button>`;
      box.innerHTML = `<div class="chips wrap zfl" role="group" aria-label="Mit oder ohne Namen">${chip("who", "", "Alle", num(W))}${chip("who", "o", "Ohne Namen", num(W.filter(o => !o.n)))}${chip("who", "n", "Mit Namen", num(W.filter(o => o.n)))}</div>
        ${geo ? `<label class="f">Gegend<select id="zgeo"><option value="">Überall (${nf(X.reduce((s, x) => s + x.c, 0), 0)})</option>${bn || F.geo === "B" ? `<optgroup label="Berlin"><option value="B"${F.geo === "B" ? " selected" : ""}>Ganz Berlin (${nf(bn, 0)})</option>${X.filter(x => x.a.bz).map(opt).join("")}</optgroup>` : ""}<optgroup label="${bn ? "Außerhalb Berlins" : "Städte"}">${X.filter(x => !x.a.bz).map(opt).join("")}</optgroup></select></label>` : geoErr ? '<p class="late">Die Liste der Städte ließ sich nicht laden. Öffne die Seite noch einmal, wenn Internet da ist.</p>' : '<p class="mute" role="status">Gegenden werden geladen …</p>'}
        <fieldset class="f"><legend>Längster Aufenthalt</legend><div class="chips wrap zfl">${chip("dur", "", "Egal", num(T))}${ZA.STAYS.map(x => chip("dur", x[0], x[1], num(T.filter(o => ZA.stayOf(o.max) === x[0])))).join("")}</div></fieldset>
        <div id="zu2"></div><div class="two"><label class="f">Ort suchen<input type="search" id="zq" autocomplete="off" value="${esc(find)}" placeholder="z. B. Zahnarzt"></label><label class="f">Reihenfolge<select id="zby">${Object.keys(SORT).map(k => `<option value="${k}"${F.by === k ? " selected" : ""}>${SORT[k][0]}</option>`).join("")}</select></label></div><div id="zp"></div><p class="zatt">Städte: GeoNames (CC BY 4.0). Berliner Bezirke: Amt für Statistik Berlin-Brandenburg (CC BY 3.0 DE), gerundet. Die Zuordnung rechnet dieses Gerät selbst.</p>`;
      box.querySelectorAll("[data-zf]").forEach(b => { b.onclick = () => { F[b.dataset.zf] = b.dataset.k; F.n = 12; draw(); const n = box.querySelector(`[data-zf="${b.dataset.zf}"][data-k="${b.dataset.k}"]`); if (n) n.focus({ preventScroll: true }); }; }); if ($("zgeo")) $("zgeo").onchange = e => { F.geo = e.target.value; F.n = 12; draw(); $("zgeo").focus({ preventScroll: true }); };
      $("zby").onchange = e => { F.by = e.target.value; F.n = 12; delete e.target.dataset.typed; list(); }; $("zq").oninput = e => { find = e.target.value; F.n = 12; list(); }; list();
    };
    const list = () => {
      const q = L.fold(find.trim()), M = A.filter(o => fits(o) && (!q || o.n && L.fold(o.n).includes(q))).sort(SORT[F.by][1]), U = M.filter(o => !o.n);
      $("zu2").innerHTML = U.length ? `<button class="btn main wide" id="zb">${U.length === 1 ? "Einen Ort ohne Namen benennen" : num(U) + " Orte ohne Namen der Reihe nach benennen"}</button>` : ""; if (U.length) $("zb").onclick = () => queue(U, 0);
      $("zp").innerHTML = M.length ? `<p class="mute" role="status">${one(M.length, "Ein Ort", "Orte")}</p><ul class="list">${M.slice(0, F.n).map(o => `<li><button class="body" data-zg="${esc(o.g)}">${esc(o.n || "Ort ohne Namen")}<small>${geo ? esc(areaName(areaOf(o.v))) + ". " : ""}${o.c === 1 ? "Ein Besuch, " + dur(o.max) : nf(o.c, 0) + " Besuche, längster " + dur(o.max)}, zuletzt ${full(ZA.day(o.v.a))}</small></button></li>`).join("")}</ul>${M.length > F.n ? '<div class="row"><button class="btn" id="zmo">Mehr zeigen</button></div>' : ""}` : `<p class="empty">${q ? "Keinen Ort mit diesem Namen gefunden. Gesucht wird in den Namen, die du vergeben hast." : "Kein Ort passt zu dieser Auswahl."}</p>`;
      $("zp").querySelectorAll("[data-zg]").forEach(b => { b.onclick = () => spot(A.find(o => o.g === b.dataset.zg)); }); if ($("zmo")) $("zmo").onclick = () => { F.n += 50; list(); };
    }; draw();
  }
  /** Orte ohne Namen nacheinander zeigen, in der gewählten Reihenfolge. Gespeichert wird nach jedem Ort. */
  function queue(U, i) {
    const o = U[i]; if (!o) { closeSheet(); render(); return toast("Das waren alle Orte dieser Auswahl", 4000); } const v = o.v;
    sheet(`<h2>Welcher Ort ist das?</h2><p class="mute">Ort ${nf(i + 1, 0)} von ${nf(U.length, 0)}. ${geo ? "<b>" + esc(areaName(areaOf(v))) + "</b>. " : ""}${one(o.c, "Ein Besuch", "Besuche")}${o.c > 1 ? ", längster " + dur(o.max) : ""}, zuletzt ${esc(L.wdm(ZA.day(v.a)))}${ZA.day(v.a).slice(0, 4)} um ${time(v.a)} für ${dur(v.b - v.a)}</p>${mapHtml()}<form id="ff"><label class="f">Name<input type="text" name="n" maxlength="120" autocomplete="off" placeholder="z. B. Zahnarzt, Oma, Baumarkt"></label>${hintHtml}<div class="row"><button type="button" class="btn" id="zy">Fertig</button><button type="button" class="btn" id="zs2">Überspringen</button><button class="btn main">Weiter</button></div></form>`, () => {
      mapBind(v); hintBind(v); $("zs2").onclick = () => queue(U, i + 1); $("zy").onclick = async () => { if (await save()) { closeSheet(); render(); } };
      const save = async () => { const t = $("ff").elements.n.value.trim(); return !t || keep({ names: Object.assign({}, data().names, { [ZA.key(v)]: t }) }); }; $("ff").onsubmit = async e => { e.preventDefault(); if (await save()) queue(U, i + 1); };
    });
  }
  /** Ein Besuch: benennen, auf der Karte ansehen, löschen */
  function show(x) {
    if (!x) return; const n = data().names[ZA.key(x)] || "", auto = ZA.name(x, {}, P());
    form(label(x) || "Welcher Ort ist das?", `<p>${esc(L.wdm(ZA.day(x.a)))}${ZA.day(x.a).slice(0, 4)}, ${time(x.a)} bis ${ZA.day(x.b) === ZA.day(x.a) ? "" : esc(L.wdm(ZA.day(x.b))) + ", "}${time(x.b)}</p>${mapHtml()}<label class="f">Name<input type="text" name="n" maxlength="120" autocomplete="off" value="${esc(n)}" placeholder="${esc(auto || "z. B. Zahnarzt, Oma, Baumarkt")}"><small>Gilt für alle Besuche an diesem Ort.</small></label>${label(x) ? "" : hintHtml}`,
      f => { const N = Object.assign({}, data().names), t = f.n.trim(); if (t) N[ZA.key(x)] = t; else delete N[ZA.key(x)]; keep({ names: N }).then(render); },
      async () => { if (!confirm("Diesen Besuch löschen? " + (synced() ? "Er verschwindet auf allen deinen Geräten. " : "") + "In Google Maps bleibt er stehen.")) return; await keep({ list: data().list.filter(y => ZA.id(y) !== ZA.id(x)), gone: Object.assign({}, data().gone, { [ZA.id(x)]: 1 }) }); render(); });
    mapBind(x); hintBind(x);
  }
  /** Alle Besuche an einem Ort, die neuesten zuerst */
  function spot(o) {
    if (!o) return; const N = {}, L1 = data().list.filter(v => { if (v.m) return false; const k = ZA.key(v), n = N[k] === undefined ? N[k] = label(v) : N[k]; return (n ? "n" + L.fold(n) : "k" + k) === o.g; }).reverse();
    sheet(`<h2>${esc(o.n || "Ort ohne Namen")}</h2><p>${geo ? esc(areaName(areaOf(o.v))) + ". " : ""}${one(o.c, "Ein Besuch", "Besuche")}, zusammen ${dur(o.ms)}${o.c > 1 ? ", längster " + dur(o.max) : ""}</p>${mapHtml()}<ul class="list">${L1.slice(0, 50).map(v => `<li><button class="body" data-zt="${ZA.day(v.a)}">${esc(L.wdm(ZA.day(v.a)))}${ZA.day(v.a).slice(0, 4)}<small>ab ${time(v.a)}, ${dur(v.b - v.a)}</small></button></li>`).join("")}</ul>${L1.length > 50 ? '<p class="mute">Gezeigt werden die letzten 50.</p>' : ""}<div class="row"><button class="btn" id="zn">${o.n ? "Umbenennen" : "Benennen"}</button><button class="btn main" data-x>Schließen</button></div>`, s => { mapBind(o.v); s.querySelectorAll("[data-zt]").forEach(b => { b.onclick = () => { view = b.dataset.zt; closeSheet(); render(); scrollTo(0, 0); }; }); $("zn").onclick = () => show(o.v); });
  }
  async function wipe() { if (!confirm("Alle Orte und Ortsnamen löschen" + (synced() ? ", auf allen deinen Geräten" : "") + "? Deine Zeitachse in Google Maps bleibt." + (state().mode && state().mode !== "aus" ? " Die Aufzeichnung läuft weiter." : ""))) return; if (can()) NATIVE.trackDrop(Date.now()); if (await keep({ list: [], names: {}, gone: {} })) { view = find = ""; F = { who: "", geo: "", dur: "", by: "c", n: 12 }; render(); toast("Gelöscht"); } }
  /** Sicherungsdatei aus OneDrive: dieselbe Vorschau wie beim Einlesen von Hand */
  async function restore(t) { await load(); if (!D) throw new Error(err); preview(await readAll([new File([t], "Zeitachse.json")], () => { })); }
  return { load, own, tick, collect, forBackup, restore };
})();
