# Familie auf dem iPhone

Die iPhone-App zeigt dieselbe Oberfläche wie die Android-App und benutzt dieselben Daten. Wecker, Schlafmessung, Schritte, Arbeitsorte und Barcode-Scanner sind eigens fürs iPhone gebaut. Sie läuft ab iOS 26. Ein Mac ist nicht nötig, gebaut wird bei GitHub.

Reihenfolge: erst das Entwicklerkonto, dann einmal einrichten, dann bauen und auf dem iPhone installieren.

## 1. Einmal einrichten

Das machst du am Computer, nachdem Apple das Entwicklerkonto freigeschaltet hat.

1. **App-Kennung anlegen:** Öffne [Identifiers](https://developer.apple.com/account/resources/identifiers/list), tippe auf **+**, wähle **App IDs**, dann **App**. Beschreibung: `Familie`. Bundle ID: **Explicit**, `de.didi.familie`. Setze unten den Haken bei **HealthKit** und speichere.
   Ist die Kennung schon vergeben, nimm eine andere, zum Beispiel mit deinem Nachnamen. Trag sie dann bei GitHub unter [Variables](https://github.com/kullukschan/zyklus/settings/variables/actions) als `APPLE_BUNDLE_ID` ein.
2. **App anlegen:** Öffne [App Store Connect](https://appstoreconnect.apple.com/apps), **+**, **Neue App**. Plattform iOS, Sprache Deutsch, die Kennung von eben, SKU `familie`. Der Name muss weltweit einmalig sein, zum Beispiel „Familie“ mit eurem Nachnamen. Auf dem iPhone steht trotzdem nur „Familie“.
3. **Schlüssel für GitHub:** In App Store Connect unter **Benutzer und Zugriff**, **Integrationen**, **App Store Connect API** einen Team-Schlüssel mit der Rolle **Admin** erstellen. Die Datei (`.p8`) lässt sich nur einmal laden.
4. **Bei GitHub eintragen:** Öffne [Secrets](https://github.com/kullukschan/zyklus/settings/secrets/actions) und lege vier Einträge an:

| Name | Inhalt |
|---|---|
| `APPLE_TEAM_ID` | Team-ID, steht im [Entwicklerkonto](https://developer.apple.com/account) unter „Membership details“ |
| `ASC_KEY_ID` | Schlüssel-ID aus Schritt 3 |
| `ASC_ISSUER_ID` | Aussteller-ID (Issuer ID) von derselben Seite |
| `ASC_KEY` | der ganze Text aus der `.p8`-Datei |

Der Schlüssel gibt Zugriff auf dein Entwicklerkonto. Trag ihn nur bei GitHub ein, schick ihn nicht in einen Chat und leg ihn nicht ins Repository.

## 2. Bauen und installieren

1. Öffne bei GitHub [Familie iPhone, zu TestFlight](https://github.com/kullukschan/zyklus/actions/workflows/familie-testflight.yml) und klicke auf **Run workflow**. Der Knopf erscheint, sobald der Pull Request übernommen ist.
2. Lade in App Store Connect unter **Benutzer und Zugriff** die andere Person mit ihrem Apple Account ein. Lege dann bei der App unter **TestFlight** eine **interne** Gruppe an und füge die Person hinzu. Interne Tester brauchen keine Prüfung durch Apple.
3. Auf dem iPhone die App **TestFlight** aus dem App Store laden, die Einladung annehmen und **Familie** installieren.
4. In der App unter **Mit der Familie verbinden** den Code einfügen. Du kopierst ihn auf dem Xiaomi unter **Mehr**, **Google und zweites Handy**.

**Alle 90 Tage** läuft eine TestFlight-Fassung ab. Starte vorher Schritt 1 noch einmal, dann kommt eine neue Fassung aufs iPhone. Die Daten bleiben erhalten.

**Vorher die Web-App benutzt?** Zyklusdaten wandern nicht von selbst mit. Kopiere in der Web-App unter **Zyklus** die Sicherung, speichere sie als Datei mit der Endung `.json` und lade sie in der neuen App.

## 3. Erste Nacht

Unter **Mehr**, **Schlaf und Wecker** Wecker und Mikrofon erlauben. Dann **Probewecker in 10 Sekunden** antippen und den Bildschirm sperren. Tippe beim ersten Klingeln auf **1 Minute schlummern**. Klingelt es nach einer Minute nicht wieder, benutz das Schlummern nachts nicht und gib Bescheid: Im Simulator ließen sich die Knöpfe am Wecker nicht prüfen.

- Der Wecker läuft über das iPhone selbst. Er klingelt auch bei Stummschaltung, bei Fokus „Schlafen“ und wenn die App beendet wurde.
- Lass die Mitteilungen der App normal erlaubt. Im Simulator klingelte der Probewecker nicht, solange sie auf „leise zustellen“ standen. Ob das auch gilt, wenn sie ganz aus sind, ist nicht geprüft.
- Andere Entwickler berichten, dass Wecker aus Apps auf dem iPhone vereinzelt zu spät klingeln ([Apple-Forum](https://developer.apple.com/forums/thread/846063)). Darum der zweite Wecker unten.
- Sperr abends nach **Schlafen gehen** nur den Bildschirm. Wischst du die App in der App-Übersicht weg, endet die Messung.
- Der orange Punkt oben bedeutet, dass das Mikrofon läuft. Der Ton bleibt auf dem iPhone.
- Musik oder Hörbuch zum Einschlafen kann weiterlaufen.
- Bei einem Anruf pausiert die Messung.

**Stell in den ersten Nächten zusätzlich einen Wecker in der Uhr-App.**

## 4. Anders als auf Android

| Funktion | iPhone |
|---|---|
| Schritte | aus Apple Health, eine Apple Watch zählt mit |
| Zusatzwecker in der Uhr-App | musst du selbst stellen, Apple erlaubt Apps das nicht |
| Weckton | der normale Weckton von iOS, er wird nicht langsam lauter |
| Ankommen und Gehen | iOS meldet Orte ab etwa 100 bis 200 Metern, meist nach wenigen Minuten. Der Standort muss auf „Immer“ und „Genau“ stehen |
| Erinnerungen | iOS plant höchstens 64 Mitteilungen im Voraus, die App nimmt immer die nächsten. Neues von den anderen Geräten holt sie beim Öffnen und ab und zu im Hintergrund, wann genau, entscheidet iOS. Ein To-do, das inzwischen am anderen Gerät erledigt wurde, kann sich deshalb noch melden |
| Standortvergleich zum Fahrplan | iOS meldet Aufenthalte und Ortswechsel von selbst, oft erst nach einigen Minuten. Gemessen wird also nicht alle 20 Minuten |
| Kassenbons teilen | klappt mit Dateien, zum Beispiel PDF, meist eine auf einmal. Bilder aus „Fotos“ wählst du besser in der App unter „Kassenbons“ aus |
| Sport aufzeichnen | läuft bei gesperrtem Bildschirm weiter, iOS zeigt solange ein blaues Zeichen. Pause und Beenden gehen nur in der App. Wischst du sie in der App-Übersicht weg, hält die Aufzeichnung an, du kannst sie danach fortsetzen |
| Barcodes | eingebauter Scanner, ScanBridge ist nicht nötig |

Zyklus, Schlafwerte und Schritte liegen nur auf dem iPhone. Ist die iCloud-Sicherung eingeschaltet, sind sie darin enthalten, die Tonaufnahmen nicht.

## Für Entwickler

`Familie.xcodeproj` öffnet sich ab Xcode 26 ohne weitere Werkzeuge. `scripts/web.sh` kopiert die gemeinsame Oberfläche aus `familie/` in die App. Der Ablauf „Familie iPhone, Test“ baut und prüft bei jeder Änderung im Simulator.
