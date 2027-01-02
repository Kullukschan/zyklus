# Essensplan für die Familien-App (Format 2)

Gib den fertigen Plan als eine einzige JSON-Datei aus (Endung .json). Geht das nicht, als einen JSON-Block. Die App übernimmt alles genau so, wie es dasteht. Ändere am Inhalt nichts, kürze nichts und lass keine Mahlzeit weg.

```json
{
  "format": "familie-essensplan",
  "version": 2,
  "id": "2027-KW02",
  "titel": "Woche vom 11. Januar",
  "personen": 2,
  "mahlzeiten": [
    { "datum": "2027-01-11", "mahlzeit": "Frühstück", "variante": "Porridge", "rezept": "Porridge", "portionen": 2,
      "alternativen": [ { "name": "Stullen", "titel": "Stullen mit Käse", "kcal": 480, "portionen": 2,
        "zutaten": [ { "name": "Brot", "menge": 4, "einheit": "Scheiben", "hinweis": "glutenfrei", "abteilung": "Backen" }, { "name": "Käse", "menge": 80, "einheit": "g", "abteilung": "Kühlregal" } ] } ] },
    { "datum": "2027-01-11", "mahlzeit": "Mittag", "rezept": "Linsensuppe", "portionen": 2 },
    { "datum": "2027-01-11", "mahlzeit": "Obst", "titel": "Orange", "kcal": 85, "portionen": 2, "zutaten": [ { "name": "Orangen", "menge": 2, "einheit": "Stück", "abteilung": "Obst & Gemüse" } ] },
    { "datum": "2027-01-11", "mahlzeit": "Süßes", "titel": "Ein Stück Schokolade", "kcal": 55 },
    { "datum": "2027-01-12", "mahlzeit": "Mittag", "rezept": "Linsensuppe", "portionen": 2 }
  ],
  "rezepte": [
    { "titel": "Porridge", "portionen": 2, "minuten": 10, "kcal": 450, "tags": ["Frühstück"],
      "zutaten": [ { "name": "Haferflocken", "menge": 100, "einheit": "g", "abteilung": "Trockenes & Konserven" }, { "name": "Milch", "menge": 400, "einheit": "ml", "abteilung": "Kühlregal" }, { "name": "Zimt", "menge": 1, "einheit": "TL", "abteilung": "Öl, Essig & Gewürze" } ],
      "schritte": [ { "abschnitt": "Kochen", "text": "Haferflocken mit Milch aufkochen und 4 Minuten quellen lassen." } ] },
    { "titel": "Linsensuppe", "portionen": 4, "minuten": 40, "kcal": 390, "tags": ["Suppe"],
      "zutaten": [ { "name": "Rote Linsen", "menge": 300, "einheit": "g", "abteilung": "Trockenes & Konserven" }, { "name": "Möhren", "menge": 3, "einheit": "Stück", "abteilung": "Obst & Gemüse" } ],
      "schritte": [ { "text": "Alles 25 Minuten kochen." } ] }
  ],
  "kochen": [ { "datum": "2027-01-10", "rezept": "Linsensuppe", "portionen": 4, "hinweis": "abends, reicht für Mo und Di" } ],
  "einkauf": [
    { "name": "Rote Linsen", "menge": 300, "einheit": "g", "abteilung": "Trockenes & Konserven" },
    { "name": "Möhren", "menge": 3, "einheit": "Stück", "abteilung": "Obst & Gemüse" },
    { "name": "Haferflocken", "menge": 1, "einheit": "Packung", "abteilung": "Trockenes & Konserven" },
    { "name": "Milch", "menge": 1, "einheit": "l", "abteilung": "Kühlregal" },
    { "name": "Orangen", "menge": 2, "einheit": "Stück", "abteilung": "Obst & Gemüse" }
  ],
  "vorrat": [ { "name": "Zimt" } ]
}
```

Regeln:
- **Pflicht** sind nur "datum" (JJJJ-MM-TT), "mahlzeit" und "titel" oder "rezept". Was es nicht gibt, lässt du weg. Jeder Teil darf auch allein stehen, zum Beispiel nur "rezepte".
- **id:** eine feste Kennung für diesen Plan. Bei einer geänderten Fassung bleibt sie gleich, dann ersetzt die neue Fassung die alte. Ein neuer Plan bekommt eine neue.
- **mahlzeit:** üblich sind Frühstück, Mittag, Obst, Süßes, Snack und Abend. Jeder andere Name geht auch und bleibt unverändert. Mehrere Einträge im selben Feld sind erlaubt: Obst und Bananenbrot getrennt, jeweils mit eigenen kcal. Die Reihenfolge der Datei bleibt erhalten.
- **kcal** gilt pro Person. "portionen" bei einer Mahlzeit sind die Portionen, die dabei gegessen werden, zusammen für alle.
- **rezept** ist der genaue Titel aus "rezepte". Dann lässt du "zutaten" weg, die App rechnet sie aus den Portionen aus. "zutaten" neben "rezept" sind nur Zusätzliches, etwa Brot zur Suppe. Ohne Rezept stehen Zutaten (Mengen für alle zusammen) und "zubereitung" direkt bei der Mahlzeit.
- **kochen** nur, wenn einmal für mehrere Mahlzeiten gekocht oder gebacken wird: Tag, Rezept und Portionen im Topf. Die Zutaten zählen dann nur einmal. Die Mahlzeiten daraus nennen dasselbe "rezept".
- **alternativen:** andere Fassungen derselben Mahlzeit mit "name" und eigenen Angaben. Die Mahlzeit selbst ist die gewählte Fassung, "variante" ist ihr Name. Gleiche Varianten heißen an allen Tagen gleich.
- **einkauf** ist der gesamte Bedarf der gewählten Fassungen. Zieh nichts ab, was zu Hause ist, das rechnet die App mit der Speisekammer aus. Fehlt "einkauf", nimmt die App die Zutaten der Mahlzeiten.
- **vorrat:** was du als vorhanden annimmst, zum Beispiel Salz, Öl oder Zimt. Die App fragt danach. Es steht nicht zusätzlich in "einkauf".
- **name** ist nur die Ware. Worauf zu achten ist, kommt in "hinweis": "glutenfrei", "kein Roggen, kein Dinkel". "menge" ist eine Zahl, die Einheit steht in "einheit".
- **abteilung:** Obst & Gemüse, Kräuter, Kühlregal, Fleisch & Wurst, Tiefkühl, Trockenes & Konserven, Backen, Öl, Essig & Gewürze, Getränke, Drogerie & Haushalt, Sonstiges.
