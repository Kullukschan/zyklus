# Schaltzentrale

Ein altes Android-Handy oder Tablet bleibt zu Hause am Strom und im WLAN. Es schaltet Lampen und Steckdosen, die du mit Smart Life oder Tuya Smart eingerichtet hast, direkt im WLAN.

**Stand: Version 0.1, erste Stufe.** Getestet mit nachgebauten Geräten und einem nachgebauten Tuya-Server auf einem simulierten Handy mit Android 9. Noch nicht getestet mit echten Lampen, einem echten Tuya-Konto und neueren Android-Versionen.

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
- Regler: Helligkeit und Lichtfarbe von warm bis kalt, wenn die Lampe das kann. Bunte Farben gibt es noch nicht.
- Auf den Namen tippen: umbenennen, Raum ändern, entfernen.
- **Alles aus** schaltet alle Lampen und Steckdosen aus.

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
- Wer das alte Handy in der Hand hat, kann schalten.

## Wenn etwas nicht klappt

| Anzeige | Ursache und Abhilfe |
|---|---|
| Suche im WLAN … | Das Gerät hat sich noch nicht gemeldet. Bis zu einer Minute warten. |
| Nicht erreichbar | Kein Strom, anderes WLAN, oder eine andere App hält die Leitung. Viele Geräte erlauben nur eine Verbindung. Smart Life auf anderen Handys schließen. |
| Schlüssel passt nicht mehr | Das Gerät wurde neu gekoppelt. Geräte noch einmal aus Smart Life holen. |
| Nicht übernommen: hängt an einer Funkzentrale | Zigbee- und Bluetooth-Geräte gehen noch nicht. |

Wenn das Abholen per QR-Code scheitert, schick mir die Fehlermeldung. Zur Not lässt sich ein Gerät mit ID und Schlüssel **von Hand eintragen**.

## Was als Nächstes kommt

1. **Von unterwegs schalten, über die Familien-App.** Das alte Handy hält dafür selbst eine Verbindung nach draußen und wartet auf Befehle. Am Router muss nichts geöffnet werden. Nur Geräte, die du vorher zu Hause gekoppelt hast, dürfen schalten.
2. **Codewort.** Ihr sprecht es beide selbst ein. Bis es fällt, wird nur auf dem Gerät gelauscht und nichts gespeichert.

## Für Entwickler

- `android/src/de/didi/schaltzentrale/kern`: Protokoll, Suche, Abholen, Befehle. Reines Java, läuft auch ohne Android.
- `android/src/de/didi/schaltzentrale/app`: Dienst, verschlüsselter Speicher, Oberfläche.
- Alles, was schaltet, geht als `Befehl` durch `Zentrale.ausfuehren`. Fernzugriff und Sprache sollen denselben Weg nehmen.
- Bauen: `android/build.sh`. Testen: `test/test.py`. Beide erklären oben, was sie brauchen.
- Protokoll nach [TinyTuya](https://github.com/jasonacox/tinytuya) (MIT), Abholen nach [tuya-device-sharing-sdk](https://github.com/tuya/tuya-device-sharing-sdk) (MIT), QR-Code von [Project Nayuki](https://www.nayuki.io/page/qr-code-generator-library) (MIT).
