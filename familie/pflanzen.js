"use strict";
/* Zimmerpflanzen. PF rechnet nur: Arten, Gießvorschlag, Rat zum Topf. Eine Pflanze liegt als Eintrag „cfg“ mit pl:1 im Abgleich.
   Der Vorschlag ist immer „Erde prüfen“, nie „gießen“: Im Winter wächst eine Pflanze weniger, trockene Heizungsluft zieht aber mehr Wasser. Was überwiegt, zeigt erst die Erde, deshalb lernt PF aus jedem Gießen. */
const PF = (() => {
  const L = typeof require === "function" && typeof module === "object" ? require("./logic.js") : FL;
  // Bedarf: 0 gleichmäßig feucht, 1 oberste Schicht darf antrocknen, 2 halb trocken, 3 ganz durchtrocknen lassen
  const NEED = [["Gleichmäßig leicht feucht", 4], ["Oberste Schicht darf antrocknen", 7], ["Bis zur Hälfte trocknen lassen", 11], ["Ganz durchtrocknen lassen", 19]];
  // Schlüssel | Name | botanisch | weitere Namen | Bedarf | Licht (h hell, m halbhell, d kommt mit wenig aus) | giftig (g, u, ?) | mag feuchte Luft (1) | Hintergrund
  const RAW = `monstera|Monstera, Fensterblatt|Monstera deliciosa|monstera,fensterblatt|1|m|g|1|Kletterpflanze aus den Wäldern Mittelamerikas. Die Luftwurzeln nicht abschneiden, ein Moosstab gibt Halt.
efeutute|Efeutute|Epipremnum aureum|efeutute,epipremnum,pothos|1|d|g|0|Sehr anspruchslos. Lange Triebe lassen sich in Wasser leicht bewurzeln.
philo|Philodendron, Baumfreund|Philodendron|philodendron,baumfreund|1|m|g|1|Kletternd oder buschig, aus tropischen Wäldern. Mag es warm und ohne Zugluft.
einblatt|Einblatt|Spathiphyllum|einblatt,spathiphyllum,friedenslilie|0|d|g|1|Lässt die Blätter deutlich hängen, wenn es Wasser braucht, und richtet sich danach wieder auf.
ficusb|Birkenfeige|Ficus benjamina|birkenfeige,benjamini,ficus benjamina|1|h|g|0|Wirft nach Umstellen oder Zugluft gern Blätter ab. Am besten einen festen Platz geben.
gummi|Gummibaum|Ficus elastica|gummibaum,ficus elastica|2|h|g|0|Große feste Blätter, ab und zu feucht abwischen. Verträgt eher Trockenheit als Nässe.
geige|Geigenfeige|Ficus lyrata|geigenfeige,ficus lyrata|2|h|g|0|Braucht viel Licht und einen festen Standort.
bogen|Bogenhanf|Dracaena trifasciata|bogenhanf,sansevieria,sansevierie,schwiegermutterzunge|3|d|g|0|Speichert Wasser in den Blättern. Zu viel Wasser ist die häufigste Ursache, wenn er eingeht.
zami|Glücksfeder|Zamioculcas zamiifolia|glücksfeder,zamioculcas,zz-pflanze|3|d|g|0|Speichert Wasser in dicken Rhizomen und kommt mit wenig Licht aus.
gruen|Grünlilie|Chlorophytum comosum|grünlilie,chlorophytum|1|m|u|0|Sehr robust, bildet Ableger an langen Stielen. Braune Spitzen kommen oft von trockener Luft.
drache|Drachenbaum|Dracaena|drachenbaum,dracaena,dracena|2|m|g|0|Kommt mit Zimmerluft gut zurecht, mag aber keine nassen Füße.
yucca|Yucca-Palme|Yucca gigantea|yucca|3|h|g|0|Keine echte Palme. Braucht viel Licht und wenig Wasser, vor allem im Winter.
elefant|Elefantenfuß|Beaucarnea recurvata|elefantenfuß,beaucarnea|3|h|u|0|Speichert Wasser im verdickten Stamm.
orchidee|Schmetterlingsorchidee|Phalaenopsis|orchidee,phalaenopsis|2|m|u|1|Wächst in der Natur auf Bäumen. Kurz tauchen, gut abtropfen lassen, nie im Wasser stehen lassen. Gehört in Rindensubstrat, nicht in Erde.
calathea|Korbmarante|Calathea, Goeppertia|korbmarante,calathea,goeppertia|0|m|u|1|Klappt die Blätter abends hoch. Verträgt trockene Luft schlecht und mag weiches, zimmerwarmes Wasser.
maranta|Pfeilwurz|Maranta leuconeura|pfeilwurz,maranta|0|m|u|1|Mag es warm, feucht und ohne direkte Sonne.
farn|Schwertfarn|Nephrolepis exaltata|schwertfarn,farn,nephrolepis|0|m|u|1|Darf nicht austrocknen und mag feuchte Luft, etwa im hellen Bad.
frauenhaar|Frauenhaarfarn|Adiantum|frauenhaarfarn,adiantum|0|m|u|1|Sehr empfindlich gegen Trockenheit. Einmal ausgetrocknet, werden die Wedel braun.
efeu|Efeu|Hedera helix|efeu,hedera|1|m|g|1|Mag es eher kühl und hell. In trockener Heizungsluft anfällig für Spinnmilben.
kentia|Kentiapalme|Howea forsteriana|kentia,kentiapalme,howea|1|m|u|0|Wächst langsam und kommt mit weniger Licht aus als die meisten Palmen.
areca|Goldfruchtpalme|Dypsis lutescens|areca,goldfruchtpalme,dypsis|0|h|u|1|Hat einen hohen Wasserbedarf und bekommt in trockener Luft braune Spitzen.
bergpalme|Bergpalme|Chamaedorea elegans|bergpalme,chamaedorea|1|m|u|1|Kleine Palme für halbhelle Plätze.
strelitzie|Strelitzie|Strelitzia|strelitzie,strelitzia,paradiesvogelblume|1|h|g|0|Braucht einen sehr hellen Platz und einen großen Topf. Im Winter gern kühler.
banane|Zimmerbanane|Musa|banane,musa|0|h|u|1|Wächst schnell und verdunstet über die großen Blätter viel Wasser.
geld|Geldbaum, Pfennigbaum|Crassula ovata|geldbaum,pfennigbaum,crassula|3|h|g|0|Speichert Wasser in den Blättern. Im Winter hell und eher kühl.
aloe|Echte Aloe|Aloe vera|aloe|3|h|g|0|Wasser nicht in die Blattrosette gießen.
echeveria|Echeverie|Echeveria|echeveria,echeverie|3|h|u|0|Braucht viel Licht, sonst wird sie lang und dünn.
haworthia|Haworthie|Haworthia|haworthia,haworthie|3|m|u|0|Kleine Sukkulente, die auch mit etwas weniger Licht auskommt.
kaktus|Kaktus|Cactaceae|kaktus,kakteen|3|h|?|0|Im Winter hell, kühl und fast trocken halten. Das fördert die Blüte.
weihnacht|Weihnachtskaktus|Schlumbergera|weihnachtskaktus,schlumbergera|1|m|u|0|Ein Waldkaktus, der mehr Wasser braucht als andere Kakteen. Mit Knospen nicht umstellen.
kalanchoe|Flammendes Käthchen|Kalanchoe blossfeldiana|flammendes käthchen,kalanchoe|2|h|g|0|Bildet neue Blüten, wenn die Nächte lang sind.
pilea|Ufopflanze|Pilea peperomioides|ufopflanze,pilea,chinesischer geldbaum|1|m|u|0|Dreht sich zum Licht, deshalb regelmäßig drehen. Bildet viele Ableger.
peperomia|Zwergpfeffer|Peperomia|zwergpfeffer,peperomia,peperomie|2|m|u|0|Kleine Wurzeln, deshalb kleinen Topf wählen und Nässe vermeiden.
hoya|Wachsblume|Hoya|wachsblume,hoya,porzellanblume|2|h|u|0|Verblühte Stiele nicht abschneiden, dort kommen neue Blüten.
begonie|Blattbegonie|Begonia|begonie,begonia|1|m|g|1|Blätter nicht besprühen, sonst droht Mehltau.
alpen|Alpenveilchen|Cyclamen persicum|alpenveilchen,cyclamen|0|m|g|0|Von unten gießen und kühl stellen. Die Knolle soll nicht nass werden.
usam|Usambaraveilchen|Saintpaulia|usambaraveilchen,saintpaulia|1|m|u|0|Von unten gießen, denn Wasser auf den Blättern macht Flecken.
stern|Weihnachtsstern|Euphorbia pulcherrima|weihnachtsstern,poinsettie|1|h|g|0|Verträgt keine Zugluft und keine Nässe. Der Milchsaft reizt die Haut.
amaryllis|Ritterstern, Amaryllis|Hippeastrum|amaryllis,ritterstern,hippeastrum|1|h|g|0|Zwiebelpflanze mit Ruhezeit im Herbst, dann nicht gießen.
klivie|Klivie|Clivia miniata|klivie,clivia|2|m|g|0|Braucht im Winter eine kühle, trockene Ruhezeit, um zu blühen.
dieffen|Dieffenbachie|Dieffenbachia|dieffenbachie,dieffenbachia|1|m|g|1|Stark reizend. Beim Schneiden Handschuhe tragen und von Kindern fernhalten.
alocasia|Pfeilblatt|Alocasia|alocasia,alokasie,elefantenohr,pfeilblatt|0|h|g|1|Verliert im Winter manchmal Blätter und treibt aus der Knolle neu aus.
purpur|Purpurtute|Syngonium podophyllum|purpurtute,syngonium|1|m|g|1|Klettert oder hängt und wächst schnell.
schefflera|Strahlenaralie|Heptapleurum arboricola|strahlenaralie,schefflera|1|h|g|0|Robust. Wirft bei zu viel Wasser oder zu wenig Licht Blätter ab.
aglaonema|Kolbenfaden|Aglaonema|kolbenfaden,aglaonema|1|d|g|1|Kommt mit wenig Licht aus, mag aber keine Kälte.
croton|Wunderstrauch|Codiaeum variegatum|wunderstrauch,croton,kroton,codiaeum|0|h|g|1|Braucht viel Licht für die bunten Blätter. Der Milchsaft reizt.
pachira|Glückskastanie|Pachira aquatica|glückskastanie,pachira|2|h|u|0|Speichert Wasser im Stamm, Nässe schadet mehr als Trockenheit.
schuster|Schusterpalme|Aspidistra elatior|schusterpalme,aspidistra|1|d|u|0|Eine der robustesten Zimmerpflanzen, auch für dunklere und kühle Räume.
trade|Dreimasterblume|Tradescantia|dreimasterblume,tradescantia,tradeskantie,zebrakraut|1|h|g|0|Wächst schnell und lässt sich leicht aus Stecklingen ziehen. Der Saft kann die Haut reizen.
tilland|Tillandsie|Tillandsia|tillandsie,luftpflanze,tillandsia|0|h|u|1|Wächst ohne Erde. Regelmäßig besprühen oder kurz tauchen und gut abtropfen lassen.
bonsai|Zimmerbonsai|Ficus, Carmona und andere|bonsai|0|h|?|0|Sehr kleiner Topf, deshalb trocknet die Erde schnell aus.
basilikum|Basilikum|Ocimum basilicum|basilikum|0|h|u|0|Von unten gießen und Triebspitzen ernten, dann verzweigt es sich.`;
  const SP = RAW.split("\n").map(l => { const a = l.split("|"); return { k: a[0], n: a[1], lat: a[2], al: a[3].split(","), need: +a[4], li: a[5], tox: a[6], hum: a[7] === "1", text: a[8] }; }), spOf = p => SP.find(s => s.k === p.sp) || null;
  /** Freier Text oder botanischer Name → Art. Längere Treffer gewinnen, „Efeutute“ ist kein „Efeu“. */
  function findSp(t) {
    const q = " " + L.fold(t || "").replace(/[^a-z0-9]+/g, " ") + " "; let best = null, len = 0;
    SP.forEach(s => s.al.concat(s.lat.split(", "), s.n.split(", ")).forEach(a => { const f = L.fold(a).replace(/[^a-z0-9]+/g, " ").trim(); if (f.length > len && (q.includes(" " + f + " ") || f.length > 5 && q.includes(" " + f))) { best = s; len = f.length; } })); return best;
  }

  // ---------------------------------------------------------------- Gießen
  const LIGHT = { 1: 1.35, 2: 1.3, 3: 1.15, 4: 1.05, 5: 1, 6: .95, 7: .95, 8: .95, 9: 1.05, 10: 1.15, 11: 1.3, 12: 1.35 }, HEAT = { 1: 1, 2: 1, 3: 1, 4: .5, 10: .5, 11: 1, 12: 1 };
  const month = d => +d.slice(5, 7), heating = d => (HEAT[month(d)] || 0) >= 1;
  /** Faktoren auf den Abstand zwischen zwei Mal Gießen: über 1 seltener, unter 1 häufiger. home: { v: Luftfeuchte in Prozent, d: Tag der Messung } */
  function factors(p, day, home) {
    const F = [], o = p.pot || {}, m = month(day), h = HEAT[m] || 0, add = (t, f) => { if (Math.abs(f - 1) > .02) F.push({ t, f }); };
    add(LIGHT[m] > 1 ? "weniger Licht in dieser Jahreszeit" : "viel Licht im Sommer", LIGHT[m]);
    const fresh = home && home.v && Math.abs(L.diff(home.d, day)) <= 30;
    if (p.heat && h) add("steht an der Heizung", 1 - .35 * h); else if (fresh) add(home.v < 40 ? "trockene Luft, gemessen " + home.v + " %" : "feuchte Luft, gemessen " + home.v + " %", home.v < 30 ? .75 : home.v < 40 ? .85 : home.v > 60 ? 1.12 : 1); else if (h) add("trockene Heizungsluft", 1 - .12 * h);
    if (p.li === "h") add("sehr heller Platz", .88); if (p.li === "d") add("dunkler Platz", 1.2);
    if (o.cm) add(o.cm < 11 ? "kleiner Topf" : "großer Topf", o.cm < 11 ? .75 : o.cm > 24 ? 1.35 : o.cm > 18 ? 1.18 : 1);
    if (o.m === "ton") add("Tontopf verdunstet mit", .85); if (o.fill === "hydro" || o.fill === "speicher") add("Wasservorrat im Gefäß", 1.8); if (o.fill === "locker") add("lockere Mischung trocknet schneller", .88); return F;
  }
  const needOf = p => p.need != null && p.need !== "" ? +p.need : spOf(p) ? spOf(p).need : 1, base = p => NEED[needOf(p)][1], model = (p, day, home) => factors(p, day, home).reduce((a, f) => a * f.f, base(p));
  /** Passte der Abstand? t: war zu trocken, f: war noch feucht, o: genau richtig */
  const FIT = { t: .75, f: 1.3, o: 1 };
  /** Verhältnis des bisher passenden Abstands zum Modell. Zählt aktuelle und gleiche Jahreszeit (Heizung an oder aus) stärker. */
  function learned(p, day) {
    const W = (p.w || []).filter(x => x.s !== "x").slice(-14); let s = .7, z = 0, n = 0;
    for (let i = W.length - 1, age = 0; i > 0; i--, age++) { const e = L.diff(W[i - 1].d, W[i].d); if (e < 1 || e > 90) continue; const r = Math.max(.3, Math.min(3.5, e * (FIT[W[i].s] || 1) / model(p, W[i].d, null))), g = Math.pow(.82, age) * (W[i].s ? 1 : .5) * (heating(W[i].d) === heating(day) ? 1 : .35); s += g; z += g * Math.log(r); n++; }
    return { f: Math.max(.35, Math.min(3, Math.exp(z / s))), n };
  }
  /** Vorschlag: { days, next, F, n }. next: Tag, an dem die Erde geprüft werden soll; null, wenn noch nie gegossen eingetragen ist */
  function plan(p, today, home) {
    const W = p.w || [], last = [...W].reverse().find(x => x.s !== "x"), chk = W.length && W[W.length - 1].s === "x" ? W[W.length - 1] : null, F = factors(p, today, home), l = learned(p, today); if (Math.abs(l.f - 1) > .05) F.push({ t: "aus deinem Gießen gelernt", f: l.f, own: 1 });
    const days = Math.max(1, Math.min(90, Math.round(F.reduce((a, f) => a * f.f, base(p))))); let next = last ? L.addDays(last.d, days) : null;
    if (chk) { const n = L.addDays(chk.d, Math.max(1, Math.round(days * .25))); if (!next || n > next) next = n; } return { days, next, last: last ? last.d : null, F, n: l.n };
  }
  /** Eintrag dazu. s: t, f, o oder "" (nicht beantwortet), x: nur geprüft, war noch feucht */
  function log(p, day, s) { const W = (p.w || []).filter(x => !(x.d === day)); W.push({ d: day, s: s || "" }); W.sort((a, b) => a.d < b.d ? -1 : 1); return Object.assign({}, p, { w: W.filter((x, i) => x.s !== "x" || i >= W.length - 3).slice(-60) }); }

  // ---------------------------------------------------------------- Topf
  const FILL = [["", "Weiß ich noch nicht"], ["erde", "Nur Erde"], ["drain", "Erde mit Drainageschicht unten"], ["locker", "Lockere Mischung, z. B. mit Perlite oder Rinde"], ["rinde", "Orchideensubstrat"], ["hydro", "Hydrokultur mit Blähton"], ["speicher", "Topf mit Wasserspeicher"]];
  const MAT = [["", "Weiß ich noch nicht"], ["plast", "Kunststoff"], ["ton", "Ton, unglasiert"], ["keramik", "Keramik, glasiert"], ["anders", "Etwas anderes"]], HOLE = [["", "Weiß ich noch nicht"], ["ja", "Ja"], ["nein", "Nein"]];
  const STATE = [["wurzel", "Wurzeln wachsen unten heraus"], ["nass", "Wasser steht im Übertopf"], ["fest", "Erde ist hart oder verdichtet"], ["weiss", "Weißer Belag auf der Erde"], ["schimmel", "Schimmel auf der Erde"], ["muecken", "Trauermücken"], ["ab", "Wasser läuft sofort durch"]];
  /** Rat zum Topf, Wichtigstes zuerst */
  function advice(p, today) {
    const o = p.pot || {}, st = o.st || [], A = [], has = k => st.includes(k), wet = o.fill === "hydro" || o.fill === "speicher";
    if (o.hole === "nein" && !wet) A.push("Der Topf hat kein Loch. Das ist wichtiger als jede Drainageschicht, denn überschüssiges Wasser kann nicht weg. Stell die Pflanze in einen Topf mit Loch und diesen in den Übertopf.");
    if (has("nass")) A.push("Schütte Wasser im Übertopf etwa eine Viertelstunde nach dem Gießen weg.");
    if (has("wurzel")) A.push("Zeit zum Umtopfen, am besten im Frühling, in einen Topf mit 2 bis 4 cm mehr Durchmesser.");
    if (has("fest")) A.push("Harte Erde nimmt Wasser schlecht auf. Lockere sie vorsichtig auf oder topfe in frische, lockere Erde um.");
    if (has("ab")) A.push("Läuft das Wasser sofort durch, ist die Erde zu trocken. Stell den Topf 20 Minuten in Wasser und lass ihn abtropfen.");
    if (has("weiss")) A.push("Weißer, harter Belag ist meist Kalk oder Dünger. Trag die oberste Schicht ab und nimm weicheres Wasser.");
    if (has("schimmel") || has("muecken")) A.push((has("schimmel") ? "Schimmel" : "Trauermücken") + " kommen oft von zu nasser Erde. Lass die oberste Schicht länger trocknen und ersetze sie.");
    if (o.fill === "erde") A.push(needOf(p) >= 2 ? "Nur Erde geht, wenn der Topf ein Loch hat. Diese Pflanze mag es aber durchlässig: Misch beim nächsten Umtopfen etwa ein Viertel Perlite, Bims oder groben Sand unter." : "Nur Erde ist in Ordnung, solange der Topf ein Loch hat. Eine Schicht Blähton ist kein Muss.");
    if (o.fill === "drain") A.push("Die Schicht unten kann das Wasser etwas besser ablaufen lassen. Ein Loch im Topf ersetzt sie nicht, und sie nimmt den Wurzeln Platz.");
    if (p.sp === "orchidee" && o.fill && o.fill !== "rinde") A.push("Orchideen gehören in grobes Rindensubstrat, in Erde faulen die Wurzeln leicht.");
    if (o.rep && L.diff(o.rep, today) > 1000) A.push("Das letzte Umtopfen ist fast drei Jahre her. Frische Erde tut im Frühling gut."); return A;
  }
  const TOX = { g: "Giftig oder reizend. Von kleinen Kindern und Haustieren fernhalten.", u: "Gilt als ungiftig.", "?": "Je nach Art verschieden. Im Zweifel von Kindern und Haustieren fernhalten." }, LI = [["", "Weiß ich noch nicht"], ["h", "Sehr hell, etwas Sonne"], ["m", "Hell ohne Sonne"], ["d", "Eher dunkel"]];
  // ---------------------------------------------------------------- Pl@ntNet
  /** Antwort des Dienstes → [{ lat, n, p, sp, img: [{ s, by }] }] */
  function readNet(body) {
    const j = JSON.parse(body), ok = u => typeof u === "string" && /^https:\/\/bs\.plantnet\.org\//.test(u);
    return (j.results || []).slice(0, 4).map(r => { const s = r.species || {}, lat = String(s.scientificNameWithoutAuthor || "").slice(0, 80), cn = (s.commonNames || []).map(String), sp = findSp(lat) || cn.map(findSp).find(Boolean) || null; return { lat, n: (cn[0] || (sp ? sp.n : lat)).slice(0, 80), p: +r.score || 0, sp: sp ? sp.k : "", img: (r.images || []).map(i => ({ s: i.url && (i.url.s || i.url.m), by: [i.author, i.license].filter(Boolean).join(", ").slice(0, 80) })).filter(i => ok(i.s)).slice(0, 3) }; }).filter(r => r.lat);
  }
  const api = { SP, NEED, FILL, MAT, HOLE, STATE, LI, TOX, spOf, findSp, factors, model, learned, plan, log, advice, needOf, readNet };
  if (typeof module === "object" && module.exports) module.exports = api; return api;
})();

if (typeof document !== "undefined") {
var plants = () => all("cfg").filter(x => x.pl).sort((a, b) => a.n.localeCompare(b.n, "de")), homeAir = () => cfg().luft || null, plantPlan = p => PF.plan(p, today(), homeAir());
window.PFLANZEN = (() => {
  const KEY = "familie-plantnet", tg = n => n === 1 ? "1 Tag" : n + " Tage", tgn = n => n === 1 ? "1 Tag" : n + " Tagen", data = p => { const d = Object.assign({}, p); delete d.id; return d; }, store = p => put("cfg", data(p), p.id);
  const due = p => { if (p.off) return false; const n = plantPlan(p).next; return !n || n <= today(); }, dueList = () => plants().filter(p => due(p) && forMe(p.who));
  const status = p => { const x = plantPlan(p); if (p.off) return "Ohne Gießvorschlag"; if (!x.last && !x.next) return "Noch kein Gießen eingetragen"; const d = x.next ? L.diff(today(), x.next) : 0; return (x.last ? (x.last === today() ? "Heute gegossen" : "Vor " + tgn(L.diff(x.last, today())) + " gegossen") + ", " : "") + (d < 0 ? "Erde prüfen, seit " + tgn(-d) : d === 0 ? "heute Erde prüfen" : "Erde prüfen " + rel(x.next)); };
  const pic = p => p.img && /^data:image\/jpeg;base64,/.test(p.img) ? `<img class="pp" src="${p.img}" alt="">` : badge("pflanzen");
  const row = (p, act) => `<li class="pl">${pic(p)}<button class="body" data-p1="${esc(p.id)}">${esc(p.n)}<small>${esc([status(p), p.place].filter(Boolean).join(" · "))}</small></button>${act ? `<span class="pa"><button class="btn small main" data-g1="${esc(p.id)}">Gegossen</button><button class="btn small" data-f1="${esc(p.id)}">Noch feucht</button></span>` : ""}</li>`;
  function water(id) {
    const p = get(id); if (!p) return; const day = today(), first = !PF.plan(p, day).last; store(PF.log(p, day, "")); if (first) { toast(p.n + ": gegossen eingetragen"); return; }
    sheet(`<h2>${esc(p.n)} gegossen</h2><p>Wie war die Erde vorher? Damit lernt die App den passenden Abstand.</p><div class="menu">${[["o", "Gerade richtig", "Der Abstand passt."], ["t", "Schon zu trocken", "Nächstes Mal früher."], ["f", "Noch recht feucht", "Nächstes Mal später."]].map(x => `<button data-s="${x[0]}"><span>${x[1]}<small>${x[2]}</small></span></button>`).join("")}</div><div class="row"><button class="btn" data-x>Überspringen</button></div>`, s => { s.querySelectorAll("[data-s]").forEach(b => { b.onclick = () => { const q = PF.log(get(id), day, b.dataset.s); store(q); closeSheet(); toast("Nächstes Mal prüfen: " + rel(PF.plan(q, day, homeAir()).next), 4000); }; }); });
  }
  const still = id => { const p = PF.log(get(id), today(), "x"); store(p); toast("Gut, nicht gegossen. Wieder prüfen: " + rel(PF.plan(p, today(), homeAir()).next), 4000); };
  function bind(v) { v.querySelectorAll("[data-p1]").forEach(b => { b.onclick = () => view(b.dataset.p1); }); v.querySelectorAll("[data-g1]").forEach(b => { b.onclick = () => water(b.dataset.g1); }); v.querySelectorAll("[data-f1]").forEach(b => { b.onclick = () => still(b.dataset.f1); }); }
  const card = () => { const D = dueList(); return D.length ? `${sec("pflanzen", "Pflanzen")}<ul class="list">${D.slice(0, 4).map(p => row(p, true)).join("")}</ul>${D.length > 4 ? `<button class="btn small" data-open="mehr:pflanzen">Alle ${D.length} Pflanzen</button>` : ""}` : ""; };
  /** Für die Erinnerungen: je Tag eine Meldung mit allen Pflanzen, deren Erde geprüft werden soll. Überfällige kommen heute und dann alle zwei Tage. */
  function rem(days) { const by = {}, t = today(); plants().filter(p => !p.off && forMe(p.who) && (p.w || []).length).forEach(p => { const n = plantPlan(p).next, a = n < t ? t : n; for (let i = 0; i < 3; i++) { const k = L.addDays(a, i * 2); if (L.diff(t, k) < days) (by[k] = by[k] || []).push(p.n); } }); return Object.keys(by).map(k => ({ k, t: "Erde prüfen", x: by[k].slice(0, 5).join(", ") + (by[k].length > 5 ? " und " + (by[k].length - 5) + " weitere" : "") })); }

  // ---------------------------------------------------------------- Ansehen
  function view(id) {
    const p = get(id); if (!p) return; const x = plantPlan(p), s = PF.spOf(p), o = p.pot || {}, A = PF.advice(p, today()), W = (p.w || []).slice().reverse(), pct = f => (f > 1 ? "+" : "−") + Math.round(Math.abs(f - 1) * 100) + " %", lab = (a, v) => (a.find(z => z[0] === v) || [0, ""])[1];
    sheet(`<div class="ph">${pic(p)}<div><h2>${esc(p.n)}</h2><p class="mute">${esc([s && L.fold(s.n) !== L.fold(p.n) ? s.n : "", p.lat || s && s.lat, p.place].filter(Boolean).join(" · "))}</p></div></div>
      <p><b>${esc(status(p))}</b></p><div class="row"><button class="btn main" id="p2">Gegossen</button><button class="btn" id="p3">Noch feucht</button></div>
      ${p.off ? "" : `<h3>Vorschlag: etwa alle ${tg(x.days)} prüfen</h3><p class="mute">Ausgangswert ${tg(PF.NEED[PF.needOf(p)][1])}${x.F.length ? ", dazu " + x.F.map(f => esc(f.t + " " + pct(f.f))).join(", ") : ""}. ${x.n > 2 ? "Gelernt aus " + x.n + " Abständen." : "Noch wenig Erfahrung, der Vorschlag wird mit jedem Gießen genauer."}</p><p>So prüfst du: Steck den Finger zwei bis drei Zentimeter in die Erde oder ein Holzstäbchen bis zur Mitte. ${["Gieß, sobald sich die Oberfläche trocken anfühlt.", "Gieß, wenn die oberen zwei Zentimeter trocken sind.", "Gieß, wenn die obere Hälfte trocken ist.", "Gieß erst, wenn auch unten nichts mehr am Stäbchen klebt."][PF.needOf(p)]}</p>`}
      <h3>Topf</h3><p>${esc([o.cm ? o.cm + " cm" : "", lab(PF.MAT, o.m || "zz"), lab(PF.FILL, o.fill || "zz"), o.hole === "ja" ? "mit Loch" : o.hole === "nein" ? "ohne Loch" : "", o.rep ? "umgetopft " + L.dm(o.rep) + o.rep.slice(0, 4) : ""].concat((o.st || []).map(k => lab(PF.STATE, k))).filter(Boolean).join(", ") || "Noch nichts eingetragen.")}</p>${A.length ? `<ul class="adv">${A.map(a => `<li>${esc(a)}</li>`).join("")}</ul>` : ""}<div class="row"><button class="btn" id="p4">Zustand des Topfs ändern</button></div>
      ${s ? `<h3>Über diese Pflanze</h3><p>${esc(s.text)}</p><p>${esc({ h: "Steht am liebsten hell.", m: "Mag es hell, aber ohne pralle Sonne.", d: "Kommt auch mit weniger Licht aus." }[s.li])} ${s.hum ? "Mag feuchte Luft, im Winter also nicht an die Heizung. " : ""}${esc(PF.TOX[s.tox])}</p>` : ""}${p.note ? `<p>${esc(p.note)}</p>` : ""}${(p.lat || s) ? '<div class="row"><button class="btn small" id="p8">Mehr bei Wikipedia</button></div>' : ""}
      ${W.length ? `<details><summary>Bisher gegossen</summary><ul class="list">${W.slice(0, 20).map(w => `<li><span class="body">${esc(L.wdm(w.d))}<small>${{ o: "gerade richtig", t: "war zu trocken", f: "war noch feucht", x: "geprüft, nicht gegossen" }[w.s] || "gegossen"}</small></span><button class="btn small" data-w="${w.d}" aria-label="Eintrag vom ${esc(L.wdm(w.d))} löschen">×</button></li>`).join("")}</ul></details>` : ""}${(p.log || []).length ? `<details><summary>Verlauf des Topfs</summary><ul class="list">${p.log.slice().reverse().map(l => `<li><span class="body">${esc(l.t)}<small>${esc(L.wdm(l.d))}</small></span></li>`).join("")}</ul></details>` : ""}
      <div class="row"><button class="btn" id="p5">Ändern</button><button class="btn" id="p6">Früher gegossen</button><button class="btn" id="p7">Etikett</button></div><div class="row"><button class="btn" data-x>Schließen</button></div>`, sh => {
      $("p2").onclick = () => { closeSheet(); water(id); }; $("p3").onclick = () => { closeSheet(); still(id); }; $("p4").onclick = () => pot(id); $("p5").onclick = () => edit(get(id)); $("p7").onclick = () => ETIKETT.print([id]);
      $("p6").onclick = () => form("Wann hast du gegossen?", `<label class="f">Tag<input type="date" name="d" required max="${today()}" value="${L.addDays(today(), -1)}"></label><label class="f">Wie war die Erde?<select name="s">${opts([["", "Weiß ich nicht mehr"], ["o", "Gerade richtig"], ["t", "Schon zu trocken"], ["f", "Noch recht feucht"]], "")}</select></label>`, d => { store(PF.log(get(id), d.d, d.s)); });
      if ($("p8")) $("p8").onclick = () => openUrl("https://de.wikipedia.org/w/index.php?search=" + encodeURIComponent((p.lat || s.lat).split(",")[0])); sh.querySelectorAll("[data-w]").forEach(b => { b.onclick = () => { const q = get(id); q.w = q.w.filter(w => w.d !== b.dataset.w); store(q); view(id); }; });
    });
  }
  // ---------------------------------------------------------------- Topf
  function pot(id) {
    const p = get(id), o = p.pot || {};
    form("Zustand des Topfs", `<div class="two"><label class="f">Durchmesser in cm<input type="text" inputmode="decimal" name="cm" value="${o.cm ? nq(o.cm) : ""}" placeholder="z. B. 14"></label><label class="f">Loch im Boden?<select name="hole">${opts(PF.HOLE, o.hole)}</select></label></div><label class="f">Was ist drin?<select name="fill">${opts(PF.FILL, o.fill)}</select></label><label class="f">Material<select name="m">${opts(PF.MAT, o.m)}</select></label><label class="f">Zuletzt umgetopft<input type="date" name="rep" max="${today()}" value="${esc(o.rep)}"></label>
      <h3>Was fällt dir auf?</h3>${PF.STATE.map(s => `<label class="c"><input type="checkbox" name="s_${s[0]}"${(o.st || []).includes(s[0]) ? " checked" : ""}> ${s[1]}</label>`).join("")}`, d => {
      const cm = d.cm.trim() ? L.num(d.cm) : null; if (d.cm.trim() && !(cm >= 2 && cm <= 150)) { toast("Bitte den Durchmesser in Zentimetern eintragen"); return false; } const q = get(id), n = { cm: cm || null, hole: d.hole, fill: d.fill, m: d.m, rep: d.rep || "", st: PF.STATE.map(s => s[0]).filter(k => d["s_" + k]) }, T = [], w = (a, k) => (a.find(z => z[0] === (n[k] || "")) || [0, ""])[1];
      if ((o.rep || "") !== n.rep && n.rep) T.push("Umgetopft am " + L.dm(n.rep)); if ((o.fill || "") !== n.fill && n.fill) T.push(w(PF.FILL, "fill")); if ((o.hole || "") !== n.hole && n.hole) T.push(n.hole === "ja" ? "Loch im Boden" : "Kein Loch im Boden"); if ((o.cm || null) !== n.cm && n.cm) T.push(nq(n.cm) + " cm"); n.st.filter(k => !(o.st || []).includes(k)).forEach(k => T.push(PF.STATE.find(s => s[0] === k)[1])); (o.st || []).filter(k => !n.st.includes(k)).forEach(k => T.push("Behoben: " + PF.STATE.find(s => s[0] === k)[1]));
      q.pot = n; if (T.length) q.log = (q.log || []).concat({ d: today(), t: T.join(", ").slice(0, 200) }).slice(-30); store(q); setTimeout(() => view(id), 0);
    });
  }

  // ---------------------------------------------------------------- Aufnehmen und ändern
  let big = null, thumb = "", cur = null;
  function edit(p) {
    const x = p || { pl: 1, n: "", sp: "", w: [] }; cur = p || null; big = null; thumb = x.img || "";
    form(p ? "Pflanze ändern" : "Neue Pflanze", `<div class="ph" id="q0">${pic(x)}<div><label class="btn small">Foto aufnehmen<input type="file" id="q1" accept="image/*" capture="environment"></label><label class="btn small">Foto auswählen<input type="file" id="q2" accept="image/*"></label></div></div><div id="q3"></div>
      <label class="f">Name<input type="text" name="n" id="q4" required maxlength="80" autocomplete="off" value="${esc(x.n)}" placeholder="z. B. Monstera im Wohnzimmer"></label><label class="f">Art<select name="sp" id="q5">${opts([["", "Weiß ich nicht oder nicht in der Liste"]].concat(PF.SP.map(s => [s.k, s.n]).sort((a, b) => a[1].localeCompare(b[1], "de"))), x.sp)}</select></label><label class="f">Botanischer Name<input type="text" name="lat" id="q6" maxlength="80" autocomplete="off" value="${esc(x.lat)}" placeholder="freiwillig"></label>
      <label class="f">Wie mag sie die Erde?<select name="need" id="q7">${opts([["", "Wie für die Art üblich"]].concat(PF.NEED.map((n, i) => [i, n[0]])), x.need)}</select></label><div class="two"><label class="f">Wo steht sie?<input type="text" name="place" list="ppl" maxlength="60" autocomplete="off" value="${esc(x.place)}"></label><label class="f">Wie hell?<select name="li">${opts(PF.LI, x.li)}</select></label></div><datalist id="ppl">${[...new Set(plants().map(z => z.place).filter(Boolean))].map(z => `<option value="${esc(z)}">`).join("")}</datalist>
      <label class="c"><input type="checkbox" name="heat"${x.heat ? " checked" : ""}> <span>Steht direkt an einer Heizung<small>Dann trocknet die Erde im Winter schneller statt langsamer.</small></span></label>${p ? "" : `<label class="f">Zuletzt gegossen<input type="date" name="last" max="${today()}" value="${today()}"></label>`}<label class="f">Wer kümmert sich?<select name="who">${whoOpts(x.who, "Alle")}</select></label><label class="c"><input type="checkbox" name="on"${x.off ? "" : " checked"}> Gießvorschläge für diese Pflanze</label><label class="f">Notiz<input type="text" name="note" maxlength="300" autocomplete="off" value="${esc(x.note)}"></label>`, d => {
      const q = Object.assign({}, p ? get(p.id) : x, { pl: 1, n: d.n.trim(), sp: d.sp, lat: d.lat.trim(), need: d.need === "" ? null : +d.need, place: d.place.trim(), li: d.li, heat: !!d.heat, who: d.who || null, off: !d.on, note: d.note.trim(), img: thumb || "" }); if (!p && d.last) q.w = [{ d: d.last, s: "" }]; if (!p) q.at = today(); q.id = p ? p.id : "pl" + uid(); store(q); toast("Gespeichert"); if (!p) REMIND.need();
    }, p ? () => { del(p.id); } : null);
    let own = !!x.sp; $("q5").onchange = () => { own = true; }; $("q4").oninput = () => { if (own) return; const s = PF.findSp($("q4").value); $("q5").value = s ? s.k : ""; }; $("q1").onchange = $("q2").onchange = e => photo(e.target);
  }
  async function photo(inp) {
    const f = inp.files[0]; inp.value = ""; if (!f) return; let b; try { b = await createImageBitmap(f); } catch (e) { return toast("Das Foto ließ sich nicht lesen", 4000); } if (!$("q3")) return;
    const s = Math.min(b.width, b.height), c = document.createElement("canvas"); c.width = c.height = s; c.getContext("2d").drawImage(b, (b.width - s) / 2, (b.height - s) / 2, s, s, 0, 0, s, s); thumb = BILD.shrink(c, s, s, 132).toDataURL("image/jpeg", .72); big = BILD.shrink(b, b.width, b.height, 1280).toDataURL("image/jpeg", .9); $("q0").firstElementChild.outerHTML = `<img class="pp" src="${thumb}" alt="">`; offer();
  }
  function offer() {
    $("q3").innerHTML = `<p>Weißt du nicht, welche Art das ist?</p><div class="row"><button type="button" class="btn main" id="q8">Mit Pl@ntNet bestimmen</button>${SCAN.canLens() ? '<button type="button" class="btn" id="q9">Mit Google Lens</button>' : ""}</div><p class="mute">Erst wenn du tippst, geht dieses eine Foto an den genannten Dienst. In der App bleibt nur ein kleines Vorschaubild.</p>`;
    $("q8").onclick = identify; if ($("q9")) $("q9").onclick = () => SCAN.lens(big);
  }
  const wait = {}; let num = 0;
  /** Anfrage an den Dienst: in der Android-App über das Handy, sonst direkt aus dem Browser */
  function send(key, jpg) {
    const b64 = jpg.split(",")[1];
    if (NATIVE && NATIVE.plant) return new Promise((ok, no) => { const id = "p" + (++num), t = setTimeout(() => { delete wait[id]; no(new Error("Netz")); }, 60000); wait[id] = d => { clearTimeout(t); d.err ? no(new Error("Netz")) : ok(d); }; NATIVE.plant(id, key, b64); });
    const F = new FormData(); F.append("images", new Blob([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], { type: "image/jpeg" }), "foto.jpg"); F.append("organs", "auto"); const c = new AbortController(), t = setTimeout(() => c.abort(), 60000);
    return fetch("https://my-api.plantnet.org/v2/identify/all?include-related-images=true&nb-results=4&lang=de&api-key=" + encodeURIComponent(key), { method: "POST", body: F, credentials: "omit", referrerPolicy: "origin", signal: c.signal }).then(async r => ({ status: r.status, body: await r.text() })).finally(() => clearTimeout(t));
  }
  async function identify() {
    const key = localStorage.getItem(KEY); if (!key) return keySheet(); const box = $("q3"), pic1 = big; $("q8").disabled = true; $("q8").textContent = "Wird bestimmt …"; let R = [], err = "";
    try { const r = await send(key, big); if (r.status === 200) R = PF.readNet(r.body); else if (r.status !== 404) err = r.status === 401 || r.status === 403 ? "Pl@ntNet nimmt den Schlüssel nicht an." : r.status === 429 ? "Für heute sind die kostenlosen Abfragen verbraucht." : "Pl@ntNet antwortet gerade nicht richtig (Fehler " + r.status + ")."; } catch (e) { err = "Pl@ntNet ist nicht erreichbar." + (NATIVE ? "" : " Im Browser muss diese Seite im Pl@ntNet-Konto freigegeben sein. In der Android-App geht es ohne."); }
    if (!box.isConnected || pic1 !== big) return; if (err || !R.length) { offer(); box.insertAdjacentHTML("afterbegin", `<p class="late" role="status">${esc(err || "Pl@ntNet hat keine passende Pflanze gefunden. Versuch es mit einem Foto von einem einzelnen Blatt.")}</p>${/Schlüssel/.test(err) ? '<button type="button" class="btn small" id="qk">Schlüssel ändern</button>' : ""}`); if ($("qk")) $("qk").onclick = keySheet; return; }
    box.innerHTML = `<h3>Welche passt?</h3>${R.map((r, i) => `<button type="button" class="net" data-r="${i}"><span><b>${esc(r.n)}</b><small>${esc(r.lat)}, ${Math.round(r.p * 100)} %</small></span>${r.img.length ? `<span class="im">${r.img.map(m => `<img src="${esc(m.s)}" alt="" title="${esc(m.by)}" referrerpolicy="no-referrer">`).join("")}</span><small>Fotos: ${esc([...new Set(r.img.map(m => m.by).filter(Boolean))].join("; "))}</small>` : ""}</button>`).join("")}<p class="mute">Bestimmt mit Pl@ntNet. Das kann danebenliegen, vergleiche die Bilder.</p>`;
    box.querySelectorAll("[data-r]").forEach(b => { b.onclick = () => { const r = R[+b.dataset.r]; if (!$("q4").value.trim()) $("q4").value = r.n; $("q5").value = r.sp; $("q5").onchange(); $("q6").value = r.lat; box.innerHTML = `<p role="status">Übernommen: <b>${esc(r.n)}</b>${r.sp ? "" : ". Zu dieser Art hat die App keine Pflegehinweise. Wähle unten, wie sie die Erde mag."}</p>`; }; });
  }
  /** Aus dem Formular einer Pflanze geöffnet, führt es danach mit allen Eingaben dorthin zurück */
  const keySheet = () => { const from = !!$("q0"), keepForm = from ? [...$("ff").elements].filter(e => e.name).map(e => [e.name, e.type === "checkbox" ? e.checked : e.value]) : [], p0 = big, t0 = thumb, back = () => { edit(cur && get(cur.id)); keepForm.forEach(([k, v]) => { const e = $("ff").elements[k]; if (e.type === "checkbox") e.checked = v; else e.value = v; }); if (p0) { big = p0; thumb = t0; $("q0").firstElementChild.outerHTML = `<img class="pp" src="${thumb}" alt="">`; offer(); } };
    sheet(`<h2>Pl@ntNet einrichten</h2><ol class="steps"><li>Öffne my.plantnet.org und leg ein kostenloses Konto an.</li><li>Kopiere dort unter „Settings“ den API-Schlüssel.</li><li>Füge ihn hier ein. Er bleibt nur auf diesem Gerät.</li></ol><div class="row"><button class="btn" id="k1">my.plantnet.org öffnen</button></div><form id="kf"><label class="f">API-Schlüssel<input type="text" id="k2" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="80" value="${esc(localStorage.getItem(KEY) || "")}"></label><div class="row"><button type="button" class="btn" id="k3">Zurück</button><button class="btn main">Speichern</button></div></form><p class="mute">Kostenlos sind laut Pl@ntNet 500 Abfragen am Tag. Fotos werden dort laut Nutzungsbedingungen nicht gespeichert.</p>`, () => {
      const done = () => { if (from) back(); else closeSheet(); }; $("k1").onclick = () => openUrl("https://my.plantnet.org/"); $("k3").onclick = done; $("kf").onsubmit = e => { e.preventDefault(); const k = $("k2").value.trim(); if (k && !/^[A-Za-z0-9]{10,80}$/.test(k)) return toast("Das sieht nicht nach einem Schlüssel aus", 4000); if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); toast(k ? "Schlüssel gespeichert" : "Schlüssel entfernt"); done(); };
    }); };

  // ---------------------------------------------------------------- Seite
  PAGES.pflanzen = { t: "Zimmerpflanzen", s: () => { const P = plants(), n = P.filter(due).length; return !P.length ? "Erfassen, gießen, Etiketten drucken" : n ? (n === 1 ? "Bei einer Pflanze" : "Bei " + n + " Pflanzen") + " Erde prüfen" : P.length === 1 ? "Eine Pflanze" : P.length + " Pflanzen"; }, r: v => {
    const P = plants(), D = P.filter(due), O = P.filter(p => !due(p)).sort((a, b) => (plantPlan(a).next || "9") < (plantPlan(b).next || "9") ? -1 : 1), air = homeAir(), w = REMIND.set(), bad = P.filter(p => (p.pot || {}).hole === "nein" || ((p.pot || {}).st || []).length);
    v.innerHTML = `<div class="row"><button class="btn main" id="p0">Neue Pflanze</button>${P.length ? '<button class="btn" id="pe">Etiketten</button>' : ""}</div>${!P.length ? '<p class="empty">Mach ein Foto von deiner ersten Pflanze. Topf und Art kannst du nach und nach ergänzen.</p>' : ""}
      ${D.length ? `<h2>Erde prüfen</h2><ul class="list">${D.map(p => row(p, true)).join("")}</ul>` : P.length ? "<p>Heute braucht keine Pflanze etwas.</p>" : ""}${O.length ? `<h2>Als Nächstes</h2><ul class="list">${O.map(p => row(p)).join("")}</ul>` : ""}
      ${bad.length ? `<h2>Topf ansehen</h2><ul class="list">${bad.map(p => `<li><button class="body" data-p1="${esc(p.id)}">${esc(p.n)}<small>${esc([(p.pot.hole === "nein" ? "Kein Loch im Boden" : "")].concat((p.pot.st || []).map(k => PF.STATE.find(s => s[0] === k)[1])).filter(Boolean).join(", "))}</small></button></li>`).join("")}</ul>` : ""}
      <h2>Luft im Winter</h2><p>Weniger Licht bremst den Durst, trockene Heizungsluft macht ihn größer. Die App rechnet mit beidem und richtet sich dann nach deinen Einträgen. Hast du ein Hygrometer, trag den Wert ein.</p><form id="pf1"><label class="f">Luftfeuchte in Prozent<input type="number" name="v" min="10" max="95" inputmode="numeric" value="${air ? esc(air.v) : ""}" placeholder="z. B. 35">${air ? `<small>Gemessen ${esc(rel(air.d))}, gilt 30 Tage.</small>` : ""}</label><div class="row"><button class="btn">Speichern</button></div></form>
      <h2>Erinnern</h2><label class="c"><input type="checkbox" id="pw"${w.pl !== false ? " checked" : ""}> <span>An das Prüfen der Erde erinnern<small>Höchstens eine Mitteilung am Tag. Gilt für dieses Gerät.</small></span></label>${w.pl !== false ? `<label class="f">Uhrzeit<input type="time" id="pt" value="${esc(w.plAt || "10:00")}"></label>` : ""}
      <details><summary>Drainage: Was hilft wirklich?</summary><p>Am wichtigsten ist ein Loch im Boden und dass kein Wasser im Übertopf stehen bleibt. Über Kies oder Blähton unten im Topf gibt es verschiedene Ansichten. Lange hieß es, die Schicht staue das Wasser sogar höher. Eine Messung von 2025 mit drei Erden fand das nicht: Meist blieb etwas weniger Wasser im Topf, manchmal änderte sich nichts. Pflanzen wurden dabei nicht untersucht. Eine Schicht ist also erlaubt, aber kein Muss. Für Pflanzen, die es trocken mögen, bringt eine lockere Mischung mehr.</p><div class="row"><button class="btn small" id="ps1">Zur Messung (englisch)</button></div></details><div class="row"><button class="btn small" id="pk">Pl@ntNet einrichten</button></div>`;
    bind(v); $("p0").onclick = () => edit(null); if ($("pe")) $("pe").onclick = () => ETIKETT.print(null, "pl"); $("pk").onclick = keySheet; $("ps1").onclick = () => openUrl("https://pmc.ncbi.nlm.nih.gov/articles/PMC11856292/");
    $("pf1").onsubmit = e => { e.preventDefault(); const n = +fd(e.target).v, c = cfg(); c.luft = n ? { v: n, d: today() } : null; put("cfg", c, "cfg"); toast("Gespeichert"); }; $("pw").onchange = () => { REMIND.save({ pl: $("pw").checked }); if ($("pw") && $("pw").checked) REMIND.need(); }; if ($("pt")) $("pt").onchange = () => { if ($("pt").value) REMIND.save({ plAt: $("pt").value }); };
  } };
  return { view, card, bind, rem, status, native: d => { const f = wait[d.id]; delete wait[d.id]; if (f) f(d); } };
})();
}
