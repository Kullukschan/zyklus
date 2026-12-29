"use strict";
/* Farben und Symbole. Jeder Bereich hat eine Farbe, jede Funktion ein Liniensymbol, überall gleich.
   Die Farbe steht nie allein: Daneben stehen immer Symbol und Text. Orange bleibt den Knöpfen für die wichtigste Aktion vorbehalten. */
const SYM = {
  heute: '<path d="M4 11.5 12 5l8 6.5V20H4z"/><path d="M10 20v-5h4v5"/>',
  kal: '<rect x="4" y="5.5" width="16" height="15" rx="2.5"/><path d="M4 10.5h16M8.5 3.5v4M15.5 3.5v4"/>',
  listen: '<path d="M10 6.5h10M10 12.5h10M10 18.5h10"/><path d="m3.5 6.5 1.3 1.3L7 5.2M3.5 12.5l1.3 1.3L7 11.2M3.5 18.5l1.3 1.3L7 17.2"/>',
  essen: '<path d="M4 11h16a8 8 0 0 1-16 0zM9 21h6"/><path d="M9 7.5c0-1.5 1-1.5 1-3M14 7.5c0-1.5 1-1.5 1-3"/>',
  gesund: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.2a4.2 4.2 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/><path d="M5 12.5h3.5l1.5-2.5 2.5 4.5 1.5-2H19"/>',
  plan: '<rect x="4" y="5.5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8.5 3.5V7M15.5 3.5V7M8.5 15l2.5 2.5 4.5-4.5"/>',
  taetig: '<path d="M4 4.5h6v6H4zM14 4.5h6v6h-6zM4 14.5h6v5H4zM14 14.5h6v5h-6z"/>',
  zeitachse: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><path d="M12 6.8V10l2.2 1.4"/>',
  mehr: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
  scan: '<path d="M4 8.5h3.5L9 6h6l1.5 2.5H20V19H4z"/><circle cx="12" cy="13.3" r="3.2"/>',
  todo: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8 12.3 2.8 2.8L16 9.5"/>',
  einkauf: '<path d="M3 4.5h2.4l2 10.5h10.2l2-7.5H6.2"/><circle cx="9" cy="19" r="1.4"/><circle cx="16.5" cy="19" r="1.4"/>',
  haushalt: '<path d="M18.5 9A7 7 0 0 0 6 7.5M5.5 15A7 7 0 0 0 18 16.5"/><path d="M6 3.5v4h4M18 20.5v-4h-4"/>',
  woche: '<path d="M4 13v-1a8 8 0 0 1 16 0v1"/><rect x="3" y="13" width="4.5" height="7" rx="2"/><rect x="16.5" y="13" width="4.5" height="7" rx="2"/>',
  erinnern: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5h4M12 5V3.5"/>',
  geld: '<rect x="3.5" y="6.5" width="17" height="13" rx="2.5"/><path d="M3.5 9.5 15 4.5v2M20.5 11h-4a2 2 0 0 0 0 4h4"/>',
  ausgabe: '<circle cx="12" cy="12" r="8.5"/><path d="M15.5 8.8a4.4 4.4 0 1 0 0 6.4M7 11h5.5M7 13.2h5.5"/>',
  arbeit: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V5h6v2.5M3.5 12.5h17M12 11.5v2"/>',
  ausgaben: '<path d="M12 3.5v8.5h8.5A8.5 8.5 0 1 1 12 3.5z"/><path d="M15.5 3.7a8.5 8.5 0 0 1 4.8 4.8h-4.8z"/>',
  aufheben: '<path d="M6 3.5h12v17l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5z"/><path d="m9 10.5 2.2 2.2 4-4"/>',
  sortieren: '<path d="M4 6h9M4 12h6M4 18h3M17 5v14M13.5 15.5 17 19l3.5-3.5"/>',
  steuer: '<path d="M6 3.5h12v17l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5-2 1.5z"/><path d="m9.5 13.5 5-5M9.7 8.7h.01M14.3 13.3h.01"/>',
  auto: '<path d="M4 17v-4.5L6 7h12l2 5.5V17zM4 12.5h16M4 17v2h3v-2M17 17v2h3v-2M7.5 14.8h1M15.5 14.8h1"/>',
  inventar: '<path d="m12 3.5 8 4v9l-8 4-8-4v-9zM4 7.5l8 4 8-4M12 11.5v9"/>',
  vorrat: '<path d="M7 3.5h10v3H7zM8 6.5c-1.5 1-2 2-2 3.5v8.5a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V10c0-1.5-.5-2.5-2-3.5M6 11.5h12M6 16.5h12"/>',
  rezepte: '<path d="M12 6.5C10 5 7.5 4.5 4 4.5V18c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4.5c-3.5 0-6 .5-8 2zM12 6.5V20"/>',
  gegessen: '<path d="M7 3.5v17M4.5 3.5V8A2.5 2.5 0 0 0 7 10.5 2.5 2.5 0 0 0 9.5 8V3.5M17 20.5V3.5c-2.5 1-3.5 4-3.5 7.5 0 1.5 1 2.5 3.5 2.5"/>',
  freunde: '<circle cx="9" cy="8" r="3.5"/><path d="M3 19.5c0-3.5 2.5-5.5 6-5.5s6 2 6 5.5M15.5 4.8a3.5 3.5 0 0 1 0 6.4M17.5 14.5c2.2.7 3.5 2.4 3.5 5"/>',
  schlaf: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
  schritte: '<path d="M4 18.5V11l4-4.5c1 2 2.5 3 4.5 3.5l1.5 2.5 4.5 1.5c1.5.5 2 1.5 2 3v1.5zM4 15.5h16.5M10.5 12l1.5-1.5"/>',
  zyklus: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/><circle cx="12" cy="4" r="1.5" fill="currentColor"/>',
  claude: '<path d="M4 5h16v11.5h-8L7.5 20v-3.5H4zM8 9.5h8M8 12.5h5"/>',
  familie: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h7M15 17h5"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="13" cy="17" r="2"/>',
  google: '<rect x="3.5" y="5" width="11" height="14" rx="2"/><path d="M14.5 9H19a1.5 1.5 0 0 1 1.5 1.5v7A1.5 1.5 0 0 1 19 19h-4.5M8 16h2"/>',
  version: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.01"/>',
  sicherung: '<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2zM12 10.5v5M9.8 13.5l2.2 2.2 2.2-2.2"/>',
  hinweis: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  arzt: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8v8M8 12h8"/>',
  sport: '<path d="M8.5 12h7M5.5 7.5v9M8.5 6v12M15.5 6v12M18.5 7.5v9M3 10.5v3M21 10.5v3"/>',
  smart: '<path d="M9 3.5v4M15 3.5v4M6.5 7.5h11V11a5.5 5.5 0 0 1-11 0zM12 16.5v4"/>',
  lampe: '<path d="M9 17.5h6M10 20.5h4M9 17.5c0-2.5-3-3.8-3-7.5a6 6 0 0 1 12 0c0 3.7-3 5-3 7.5"/>',
  pflanzen: '<path d="M7 14h10l-1.3 6.5H8.3zM12 14V8.5M12 9.5C12 6 9.5 4 5.5 4c0 3.8 2.5 5.5 6.5 5.5zM12 11.5c0-3 2-5 6-5 0 3.4-2.2 5-6 5z"/>',
  rauchfrei: '<path d="M12 20.5s-7.5-4.3-7.5-10A4.3 4.3 0 0 1 12 8a4.3 4.3 0 0 1 7.5 2.5c0 5.7-7.5 10-7.5 10z"/><path d="m9 12.8 2.2 2.2 4-4"/>',
  wach: '<path d="M13 3.5 5.5 13.5H12l-1 7 7.5-10H12z"/>',
  jubel: '<circle cx="12" cy="9.5" r="5.5"/><path d="m8.5 14-1.5 6.5 5-2.5 5 2.5-1.5-6.5M12 7v2.5l1.5 1"/>',
  rueck: '<path d="M4 4v16h16M8 16v-4M12 16V8M16 16v-6"/>',
  geraete: '<rect x="3" y="4" width="12" height="9" rx="1.5"/><path d="M6 17h5M8.5 13v4"/><rect x="14.5" y="9" width="6.5" height="11.5" rx="1.5" fill="var(--bg)"/>',
  tags: '<circle cx="8" cy="8" r="4"/><circle cx="16" cy="8" r="4"/><circle cx="8" cy="16" r="4"/><path d="M13 16.5h7M16.5 13v7"/>',
  etikett: '<path d="M4 4h7.5L20 12.5 12.5 20 4 11.5zM8 8h.01"/>',
  bons: '<path d="M5 3.5h9v16l-1.5-1-1.5 1-1.5-1-1.5 1-1.5-1-1.5 1zM8 8h3M8 11.5h3"/><path d="M17.5 9.5v7M14.8 13.8l2.7 2.7 2.7-2.7"/>',
  liste: '<path d="M8.5 6H20M8.5 12H20M8.5 18H20M4 6h.01M4 12h.01M4 18h.01"/>',
  pruefen: '<rect x="4" y="5" width="16" height="15.5" rx="2"/><path d="M4 9.5h16M8 3v4M16 3v4M8.5 15l2.5 2.5 4.5-4.5"/>',
  bank: '<path d="M4 9.5 12 4l8 5.5zM5.5 19.5h13M7 10v6.5M12 10v6.5M17 10v6.5"/>',
  sprache: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/>',
  geburtstag: '<path d="M4 20v-6.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2V20zM4 16c2 1.5 3.3 1.5 5.3 0 2 1.5 3.4 1.5 5.4 0 2 1.5 3.3 1.5 5.3 0M12 11.5V8M12 5.5V4"/>'
};
/** Bereich → Funktionen; daraus folgt die Farbe (style.css, Klassen a-…) */
const AREA = { zeit: ["kal", "tags", "woche", "erinnern", "geburtstag", "plan"], tun: ["listen", "todo", "haushalt"], essen: ["essen", "rezepte", "einkauf", "vorrat", "gegessen"], geld: ["geld", "liste", "pruefen", "bank", "ausgabe", "ausgaben", "aufheben", "sortieren", "steuer", "bons"], job: ["arbeit", "taetig"], haus: ["heute", "auto", "inventar", "scan", "pflanzen", "etikett", "smart", "lampe"], fit: ["schlaf", "schritte", "rueck", "wach", "rauchfrei", "zyklus", "arzt", "sport", "gesund"], leute: ["freunde", "jubel", "zeitachse"], sys: ["sprache", "mehr", "claude", "familie", "google", "sicherung", "hinweis", "geraete", "version"] };
const areaOf = k => Object.keys(AREA).find(a => AREA[a].includes(k)) || "sys";
const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${SYM[k] || SYM.hinweis}</svg>`;
/** Symbol auf getönter Fläche */
const badge = k => `<span class="ic a-${areaOf(k)}">${svg(k)}</span>`;
/** Symbol in der Textzeile */
const mini = k => `<span class="mi a-${areaOf(k)}">${svg(k)}</span>`;
/** Überschrift eines Abschnitts */
const sec = (k, t) => `<h2 class="sec">${badge(k)}${t}</h2>`;
/** Hauptkategorien auf „Mehr“, jede eine Kachel in der Farbe ihres Bereichs. keys: Unterpunkte. Neue Seiten hier bei keys eintragen; was fehlt, erscheint in der letzten Kachel. */
const GROUPS = [
  { id: "gesund", t: "Gesundheit", sym: "gesund", area: "fit", keys: ["schlaf", "schritte", "sport", "rueck", "wach", "rauchfrei", "zyklus"] },
  { id: "geld", t: "Geld und Steuer", sym: "geld", area: "geld", keys: ["liste", "geld", "ausgaben", "steuer", "pruefen", "bank", "bons", "aufheben", "sortieren"] },
  { id: "job", t: "Arbeit", sym: "arbeit", area: "job", keys: ["arbeit", "taetig"] },
  { id: "plan", t: "Organisation", sym: "plan", area: "zeit", keys: ["woche", "erinnern", "tags"] },
  { id: "haus", t: "Zuhause und Auto", sym: "heute", area: "haus", keys: ["smart", "auto", "inventar", "pflanzen"] },
  { id: "leute", t: "Familie und Freunde", sym: "freunde", area: "leute", keys: ["freunde", "jubel", "zeitachse"] },
  { id: "sys", t: "Einstellungen", sym: "familie", area: "sys", keys: ["familie", "google", "geraete", "sprache", "claude", "sicherung", "version"] }];
/** Kurze Namen für Kacheln und Direktwahl */
const SHORT = { scan: "Scannen", rezepte: "Rezepte", schlaf: "Schlaf", liste: "Ausgaben", geld: "Budget", ausgaben: "Diagramme", woche: "Überblick", smart: "Lampen", freunde: "Freunde", familie: "Familie", google: "Google", taetig: "Tätigkeiten", bank: "ING", pruefen: "Prüfen", tags: "Tags", geraete: "Geräte", pflanzen: "Pflanzen", aufheben: "Garantie" };
/* Farbe je Ausgabenkategorie: Farbton und Stufe (0 dunkel, 1 mittel, 2 hell), jede Verbindung nur einmal. Sie hängt an der Kategorie, nicht am Rang. Eigene Tags bekommen aus ihrem Namen immer dieselbe Farbe. */
const KATF = { "Wocheneinkauf": [145, 0], "Lebensmittel": [145, 1], "Drogerie & Kosmetik": [350, 1], "Haushalt & Reinigung": [195, 1], "Imbiss & Restaurant": [55, 1], "Kleidung": [300, 1], "Geschenke": [25, 1], "Möbel & Einrichtung": [55, 0], "Elektronik": [255, 1], "Baumarkt & Garten": [145, 2], "Kinder": [95, 1], "Gesundheit & Apotheke": [25, 0], "Haustiere": [95, 0], "Bücher & Medien": [300, 0], "Hobby & Sport": [195, 0], "Unternehmungen": [350, 0], "Urlaub & Reisen": [195, 2], "Auto & Tanken": [255, 0], "Bus & Bahn": [255, 2], "Arbeit & Schule": [300, 2], "Wohnen": [25, 2], "Versicherungen": [-1, 0], "Telefon & Abos": [350, 2], "Spenden": [55, 2], "Sparen": [95, 2], "Sonstiges": [-1, 1], "Steuer": [95, 1] };
const katTone = {}, katCol = k => { if (!katTone[k]) { const H = [25, 55, 95, 145, 195, 255, 300, 350], a = KATF[k] || [H[[...String(k)].reduce((s, c) => (s * 31 + c.codePointAt(0)) >>> 0, 7) % 8], 1], g = a[0] < 0, f = (l, c) => TG.hex(l, g ? .012 : c, g ? 190 : a[0]); katTone[k] = `--c:${f([.5, .66, .79][a[1]], [.14, .15, .12][a[1]])};--cd:${f([.6, .74, .87][a[1]], [.15, .13, .08][a[1]])}`; } return katTone[k]; };
/** Farbiges Feld vor dem Namen einer Ausgabenkategorie */
const katDot = k => `<i class="jd kc" style="${katCol(k)}"></i>`;
/** Symbol zu einem Hinweis oder einem Feld über dem Kalender */
const HINTSYM = { stock: "vorrat", cycle: "zyklus", work: "arbeit", clash: "kal", talk: "freunde", friend: "freunde", todo: "todo", chore: "haushalt", meal: "essen", sleep: "schlaf", money: "geld", car: "auto", bon: "bons" };
const CHIPSYM = { shop: "einkauf", friend: "freunde", meal: "essen", todo: "todo", doc: "arzt", work: "arbeit", sport: "sport", bday: "geburtstag" };
