# Schaltzentrale

Ein altes Android-Handy oder Tablet bleibt zu Hause am Strom und im WLAN. Es schaltet Lampen und Steckdosen, die du mit Smart Life oder Tuya Smart eingerichtet hast, direkt im WLAN.

**Stand: Version 0.6.** Schalten zu Hause und aus der Familie-App, Sprache und Klatschen laufen mit echten Geräten. Eigene Befehle (neu), Timer, Uhrzeiten und Zufallsmodus sind mit künstlichen Stimmen und nachgebauten Geräten getestet.

Aktualisieren: Installiere die neue `Schaltzentrale.apk` einfach über die alte. Deine Geräte bleiben erhalten. Lösch die alte vorher nicht.

## Was du brauchst

- Ein Handy oder Tablet mit Android 6 oder neuer, dauerhaft am Ladekabel
- Dasselbe WLAN, in dem auch die Lampen und Steckdosen hängen (kein Gastnetz)
- Dein normales Handy mit Smart Life oder Tuya Smart, in dem die Geräte schon funktionieren

## Einrichten

1. Kopiere `Schaltzentrale.apk` auf das alte Handy, tippe sie an und erlaube die Installation.
2. Öffne die App und erlaube Benachrichtigungen. Tippe auf **Dauerbetrieb erlauben**, damit Android sie nicht beendet.
3. Tippe auf **Geräte aus Smart Life holen**. Die App braucht deinen Nutzer-Code. Er steht in Smart Life unter **Ich**, Zahnrad, **Konto und Sicherheit**, **Nutzer-Code** (User Code).
4. Das alte Handy zeigt einen QR-Code. Scanne ihn mit deinem normalen Handy **in Smart Life** (Plus, dann Scannen) und bestätige. Dort steht „Home Assistant“, das ist richtig.
5. Die Lampen und Steckdosen erscheinen nach Räumen sortiert. Es kann bis zu einer Minute dauern, bis alle gefunden sind.

Auf Xiaomi-Geräten zusätzlich: Einstellungen, Apps, Schaltzentrale, **Autostart** einschalten und den Akkusparmodus auf **Keine Einschränkungen** stellen.

Nach einem Neustart startet die App von selbst. Hat das alte Handy eine Bildschirmsperre, muss es dafür einmal entsperrt werden.

## Bedienen

- Schalter: an und aus. Bei Mehrfachsteckdosen gibt es einen Schalter für alle und einen für jede Dose.
- Regler: Helligkeit und Lichtfarbe von warm bis kalt, wenn die Lampe das kann.
- Farben: Farblampen haben Farbfelder und einen Regler für den Farbton. Eine Farbe schaltet die Lampe auch an, das weiße Feld stellt sie zurück auf weißes Licht. Die Felder erscheinen von selbst, neu holen musst du die Lampen nicht.
- Auf den Namen tippen: umbenennen, Raum ändern, entfernen.
- **Alles aus** schaltet alle Lampen und Steckdosen aus.

## Mit Klatschen oder Stimme schalten

1. Tippe in der Schaltzentrale unten auf **Mithören** und schalte es ein. Erlaube das Mikrofon. Die App lädt einmal ein Sprachmodell (47 MB) und braucht dafür Internet und etwa 150 MB freien Speicher.
2. **Klatsche zweimal** oder sag **„Licht“**. Nach dem Ton hast du sieben Sekunden.
3. Sag den Raum, zum Beispiel **„Schlafzimmer“**. Ist dort ein Licht an, gehen alle aus, sonst gehen alle an.

Hoher Doppelton: erledigt. **Tiefer Ton: nicht verstanden.** Sag es dann gleich noch einmal, ohne neu zu klatschen. Auf der Seite **Mithören** steht, was die App zuletzt gehört hat.

Es geht auch in einem Satz:

- „Licht Schlafzimmer“, „Licht Küche aus“, „Licht im Wohnzimmer an“
- „Licht Wohnzimmer blau“ (rot, orange, gelb, grün, türkis, blau, lila, rosa, weiß)
- „Licht Wohnzimmer dunkler“ oder „heller“, „wärmer“ oder „kälter“, jeweils ein Schritt von 30 Prozent. „Warm“ und „kalt“ stellen ganz warm oder ganz kalt.
- „Schlafzimmer Licht an“ oder „Mach das Licht im Schlafzimmer an“
- „Licht heller“ ohne Raum gilt für die zuletzt gerufenen Lampen, nach fünf Minuten für alle, die an sind
- „Licht Stehlampe“ für ein einzelnes Gerät mit seinem Namen
- „Licht alles aus“ für alle Lampen
- „Schlafzimmer Timer vierzig Minuten“, „Licht Küche Timer eine halbe Stunde“, „Licht Flur in zehn Minuten aus“
- „Licht Schlafzimmer Timer aus“ löscht den Timer

Bis zehn Sekunden nach einem Ruf reicht ein Wort zum Weiterstellen, also „dunkler“ und noch einmal „dunkler“.

### Eigene Befehle

Einzelne kurze Wörter wie „warm“ oder „rot“ klingen aus der Entfernung fast gleich. Zuverlässiger ist eine eigene Formulierung, die ihr beide einsprecht.

1. **Mithören**, dann **Eigene Befehle einsprechen** und **Befehl hinzufügen**.
2. Schreib auf, was ihr sagen wollt, wähle, was geschehen soll, und die Geräte. Ohne Gerät gilt der Befehl für die zuletzt gerufenen Lampen. Das passt gut zu heller, dunkler, wärmer und kälter.
3. Tippe auf **Erste Person: dreimal einsprechen**, sag die Formulierung und warte jedes Mal auf den Ton. Danach macht die zweite Person dasselbe.

Ab dann reicht die Formulierung allein, ohne Klatschen und ohne „Licht“. Das lässt sich je Befehl abschalten. Nach dem Klatschen hört die App großzügiger hin, das hilft aus einem anderen Raum.

**Was gut klappt:** drei bis sechs Silben, die ihr sonst nicht sagt und die sich deutlich unterscheiden.

| Formulierung | Wirkung |
| --- | --- |
| Kuschelstunde | Gedimmt |
| Mehr Helligkeit | Heller |
| Bitte abdunkeln | Dunkler |
| Kaminfeuer | Warmweiß |
| Arbeitsmodus | Kaltweiß |

„Feierabend“ und „Filmabend“ wären zusammen schlecht, sie klingen fast gleich. Die App warnt beim Einsprechen davor.

**Gut zu wissen:**

- Sprich den Befehl für sich, mit einer kurzen Pause davor und danach. Mitten im Gespräch reagiert die App absichtlich nicht.
- Räume heißen so wie in der Übersicht. Kennt die Spracherkennung einen Namen nicht, steht das auf der Seite **Mithören**. Tippe dort auf den Raum und gib einen anderen Rufnamen ein.
- **Steckdosen hören anfangs nicht auf den Raum**, damit ein Ruf nichts abschaltet, was laufen soll. Hängt eine Lampe an einer Steckdose, schalte sie unter **Was schaltet mit dem Raum?** ein.
- Laufen Fernseher oder Musik laut, versteht die App schlechter. Stell das Handy nicht direkt daneben.
- Ab Android 11 darf eine App das Mikrofon nach einem Neustart erst wieder benutzen, wenn du sie einmal öffnest. Die Meldung oben am Bildschirm erinnert dich daran.

**Was mit dem Ton passiert:** Er wird nur auf dem alten Handy ausgewertet und sofort verworfen. Nichts wird verschickt. Die letzten fünf Rufe stehen nur im Arbeitsspeicher. Gespeichert wird allein das Klangmuster eurer eigenen Befehle, verschlüsselt und nur auf diesem Handy. Das ist keine Aufnahme, aber es stammt von euren Stimmen. Mit dem Befehl löschst du es wieder. Schaltest du **Mithören** aus, ist auch das Mikrofon aus.

## Timer, Uhrzeiten und Zufallsmodus

Das alles schaltet das alte Handy selbst, auch ohne Internet und wenn dein eigenes Handy aus ist. Es muss nur an und im WLAN sein. Einstellen kannst du es hier und in der Familie-App ab Version 1.49.

- **Timer:** Tippe beim Gerät auf **Timer** und wähle, nach wie langer Zeit es ausgeht. **Timer für den Raum** gilt für alle Lampen dort. Ist gerade alles aus, geht es für diese Zeit an. Ein neuer Timer ersetzt den alten.
- **Uhrzeiten:** Unten auf **Uhrzeiten und Zufallsmodus**, dann **Uhrzeit hinzufügen**. Ohne Wochentag schaltet es nur einmal.
- **Zufallsmodus:** Schaltet abends nur die Lichter, die du auswählst, in wechselnder Folge an und aus. Steckdosen sind nicht dabei, außer du wählst sie aus, weil eine Lampe daran hängt. Ausschalten musst du ihn selbst, wenn du wieder da bist. Die Lichter bleiben dann, wie sie gerade sind.
- Ist ein Gerät gerade nicht erreichbar, versucht es die App alle halbe Minute erneut: beim Einschalten zehn Minuten lang, beim Ausschalten zwei Stunden lang.
- Zahlen für die Sprache: 1 bis 12, dann 15, 20, 25 und so weiter bis 60, außerdem 90.

## Aus der Familie-App schalten

1. Tippe in der Schaltzentrale unten auf **Familie-App koppeln** und dann auf **Handy koppeln**. Es erscheint ein QR-Code.
2. Öffne auf deinem Handy die Android-App Familie ab Version 1.47, **Mehr**, **Lampen und Steckdosen**, und tippe auf **Code scannen**. Halte die Kamera vor das alte Handy oder tippe die 20 Zeichen ab.
3. Fertig. Schalte zum Ausprobieren am Handy das WLAN aus und versuch es über das Mobilfunknetz.

Jedes Handy koppelst du einzeln, mit einem neuen Code. Unter **Familie-App** siehst du alle gekoppelten Handys, wann sie zuletzt geschaltet haben, und kannst sie entfernen. Ein entferntes Handy kann sofort nicht mehr schalten.

**So ist es abgesichert:**

- Das alte Handy baut die Verbindung nach außen selbst auf. Am Router wird nichts freigegeben, und von außen ist zu Hause nichts erreichbar.
- Als Vermittler dient der freie Dienst [ntfy.sh](https://ntfy.sh). Er reicht verschlüsselte Päckchen weiter und bekommt die Anweisung, sie nicht aufzuheben. Er sieht, wann etwas gesendet wird und von welchem Internetanschluss, aber nicht, was. Deine Gerätekennungen und Schlüssel verlassen das alte Handy nicht.
- Jedes gekoppelte Handy hat einen eigenen, zufälligen Schlüssel. Der QR-Code dient nur dazu, ihn einmal zu übergeben, und ist danach wertlos.
- Ein Befehl gilt eine Minute und nur einmal. Ein mitgeschnittener lässt sich nicht wiederholen.

ntfy.sh nimmt 250 Nachrichten am Tag je Internetanschluss an, einmal Schalten braucht zwei. Fällt der Dienst aus, geht das Schalten aus der Familie-App nicht, in der Schaltzentrale schon.

## Neue Geräte aufnehmen

1. Richte die neue Lampe oder Steckdose zuerst in Smart Life oder Tuya Smart ein, im selben WLAN wie das alte Handy, und gib ihr dort Namen und Raum.
2. Tippe in der Schaltzentrale auf **Geräte aus Smart Life holen** und scanne den QR-Code wie beim ersten Mal. Bekannte Geräte behalten ihren Namen und Raum, das neue kommt dazu.
3. In der Familie-App erscheint es von selbst, sobald du **Lampen und Steckdosen** öffnest. Die Handys musst du nicht neu koppeln.

Denselben Weg gehst du, wenn du ein Gerät in Smart Life neu gekoppelt hast oder „Schlüssel passt nicht mehr“ erscheint.

**Beim Kaufen:** Es muss WLAN haben und mit Smart Life oder Tuya Smart laufen. Zigbee- und Bluetooth-Geräte gehen noch nicht, auch keine Heizungen, Schlösser oder Kameras. Matter-Geräte ohne Smart Life sind nicht getestet.

## Wie viel Tuya noch drinsteckt

- **Einmal nötig:** Jedes Gerät hat einen geheimen Schlüssel, und nur Tuya kennt ihn. Die App holt ihn mit Schritt 3 und 4 ab und meldet sich danach bei Tuya wieder ab. Ein Entwicklerkonto brauchst du nicht, und verlängern musst du nichts.
- **Wieder nötig:** nur für neue Geräte und wenn du ein Gerät neu koppelst. Dann bekommt es einen neuen Schlüssel.
- **Das Schalten läuft ohne Tuya.** Die App spricht dabei nur mit dem Gerät im WLAN.
- **Die Geräte selbst** melden ihren Zustand weiter an Tuya, solange sie Internet haben. Das kann die App nicht verhindern. Man könnte es im Router sperren, aber viele Geräte reagieren dann irgendwann auch im WLAN nicht mehr.
- **Der Weg über den QR-Code** ist der Zugang, den Tuya für die Software Home Assistant anbietet. Tuya könnte ihn ändern. Schon abgeholte Schlüssel gelten trotzdem weiter.

## Sicherheit

- Die Schlüssel liegen verschlüsselt auf dem alten Handy und werden nicht in Sicherungen übernommen. Die App zeigt sie nirgends an. Schick sie auch nicht in einen Chat.
- Dein Tuya-Passwort gibst du nie in der App ein.
- Die App schaltet bewusst nur Lampen und Steckdosen, keine Schlösser, Tore, Heizungen oder Kameras.
- Wer das alte Handy in der Hand hat, kann schalten und Handys koppeln. Eine Bildschirmsperre hilft.

## Wenn etwas nicht klappt

| Anzeige | Ursache und Abhilfe |
|---|---|
| Suche im WLAN … | Das Gerät hat sich noch nicht gemeldet. Bis zu einer Minute warten. |
| Nicht erreichbar | Kein Strom, anderes WLAN, oder eine andere App hält die Leitung. Viele Geräte erlauben nur eine Verbindung. Smart Life auf anderen Handys schließen. |
| Schlüssel passt nicht mehr | Das Gerät wurde neu gekoppelt. Geräte noch einmal aus Smart Life holen. |
| Familie-App: kein Internet | Das alte Handy erreicht den Vermittler nicht. WLAN und Router prüfen. Es verbindet sich von selbst wieder. |
| Familie-App: Tagesgrenze erreicht | Am nächsten Tag geht es weiter. In der Schaltzentrale selbst kannst du weiter schalten. |
| Nicht übernommen: hängt an einer Funkzentrale | Zigbee- und Bluetooth-Geräte gehen noch nicht. |

Wenn das Abholen per QR-Code scheitert, schick mir die Fehlermeldung. Zur Not lässt sich ein Gerät mit ID und Schlüssel **von Hand eintragen**.

## Für Entwickler

- `android/src/de/didi/schaltzentrale/kern`: Protokoll, Suche, Abholen, Befehle. Reines Java, läuft auch ohne Android.
- `android/src/de/didi/schaltzentrale/app`: Dienst, verschlüsselter Speicher, Oberfläche.
- Alles, was schaltet, geht als `Befehl` durch `Zentrale.ausfuehren`. Der Fernzugriff (`kern/Fernzugriff.java`, Gegenstück `familie/fern.js`) und die Sprache (`kern/Gehoer.java`, `kern/Sprache.java`, `app/Ohr.java`) nehmen denselben Weg.
- Bauen: `android/build.sh`. Testen: `test/test.py` (Geräte) und `test/test_fern.py` (Familie-App über einen echten ntfy-Server). `test/test_plan.py` prüft Timer, Uhrzeiten und Zufallsmodus mit vorgestellter Uhr. `test/test_sprache.py` prüft, was aus Wörtern wird, `test/SprachTest.java` die Erkennung an Tonaufnahmen. Alle erklären oben, was sie brauchen.
- Spracherkennung: [Vosk](https://alphacephei.com/vosk/) mit dem Modell `vosk-model-small-de-0.15` (Apache 2.0) und JNA (Apache 2.0). Beim Bauen und beim Laden wird die Prüfsumme verglichen.
- Protokoll nach [TinyTuya](https://github.com/jasonacox/tinytuya) (MIT), Abholen nach [tuya-device-sharing-sdk](https://github.com/tuya/tuya-device-sharing-sdk) (MIT), QR-Code von [Project Nayuki](https://www.nayuki.io/page/qr-code-generator-library) (MIT).
