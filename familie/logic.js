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
