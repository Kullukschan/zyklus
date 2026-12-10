# Zyklus – iPhone-App (A) und Partner-App fürs Xiaomi (X)

**Wichtig vorab:** Alle Zyklusphasen sind **Schätzungen** aus den eingetragenen Daten.
Die App ist **keine Verhütungsmethode** und ersetzt keine ärztliche Beratung.

## Was ist was?

| Datei | Wofür |
|---|---|
| `zyklus-webapp.zip` | Die iPhone-App (A) als Web-App. Muss einmal auf eine https-Adresse (siehe Schritt 1). |
| `ZyklusPartner.apk` | Die Partner-App (X) für das Xiaomi Redmi Note 14. |
| `Zyklus-Quellcode.zip` | Quellcode beider Teile, zum Weiterentwickeln. |

## 1. iPhone-App ins Netz stellen (einmalig)

Ohne Mac und Apple-Entwicklerkonto lässt sich keine echte iPhone-App installieren. Die Web-App
funktioniert genauso, muss aber von einer https-Adresse geladen werden. Die Dateien enthalten
**keine persönlichen Daten**; die Zyklusdaten bleiben nur auf dem iPhone gespeichert.

**Am einfachsten:** GitHub mit Claude verbinden, dann richte ich das ein.

**Selbst machen mit GitHub Pages (kostenlos):**
1. Auf github.com ein Konto anlegen.
2. Oben rechts „+“ → „New repository“, Name z. B. `zyklus`, **Public**, „Create repository“.
3. „uploading an existing file“ wählen und alle Dateien aus `zyklus-webapp.zip`
   (vorher entpacken) hineinziehen, „Commit changes“.
4. Im Repository: „Settings“ → „Pages“ → Branch „main“, Ordner „/ (root)“ → „Save“.
5. Nach 1–2 Minuten ist die App unter `https://DEIN-NAME.github.io/zyklus/` erreichbar.

## 2. iPhone (A) einrichten

1. Die Adresse aus Schritt 1 in **Safari** öffnen (nicht Chrome, sonst klappt Schritt 2 nicht).
2. Unten auf **Teilen** (Quadrat mit Pfeil) → **Zum Home-Bildschirm** → „Hinzufügen“.
3. Die App „Zyklus“ vom Home-Bildschirm starten und die Fragen beantworten:
   Beginn der letzten Periode, Periodendauer, Zykluslänge, Regelmäßigkeit, Verhütung, Alter,
   Besonderheiten (Stillen, Pille kürzlich abgesetzt, PCOS), optional Lutealphase und Vorname.

**Benutzen:**
- Monatsansicht mit Ende des Vormonats und Anfang des Folgemonats. Mit ‹ › blättern,
  auf den Monatsnamen tippen springt zu heute.
- **Tage antippen** oder **mit dem Finger darüberwischen**, um mehrere Tage auszuwählen.
  Unten erscheinen die Knöpfe: **Periode**, **Keine Periode** (Eintrag löschen),
  **Eisprungtest** (positiver Ovulationstest, verfeinert die Schätzung).
- Farben: Rot = Periode, rot gestreift = erwartete Periode, gelb = Follikelphase,
  türkis = fruchtbare Tage (geschätzt), dunkeltürkis = Eisprung (geschätzt),
  hellviolett = Lutealphase, violett = Tage vor der Periode.
- Je mehr Perioden eingetragen sind, desto besser lernt die App Zykluslänge und Schwankung.
  Die Unsicherheit wird als „± Tage“ angezeigt.
- Bei Kombi-Pille, Ring oder Pflaster gibt es normalerweise keinen Eisprung: dann zeigt die
  App nur die erwartete Blutung. Bei Minipille, Hormonspirale, Stäbchen oder Spritze werden
  keine Phasen geschätzt.
- ⚙︎ → **Sicherung exportieren**: legt eine Datei mit allen Einträgen an (z. B. in „Dateien“
  speichern). Ratsam, weil die Daten nur auf dem iPhone liegen.

## 3. Xiaomi (X) einrichten

1. `ZyklusPartner.apk` aufs Handy bringen und antippen (wie bei ScanBridge: „unbekannte Apps
   installieren“ erlauben, bei Play-Protect-Warnung „Trotzdem installieren“).
2. App „Zyklus Partner“ öffnen → **Koppeln (QR-Code scannen)**, Kamera erlauben.
3. Auf dem iPhone: ⚙︎ → **Partner-Handy koppeln**. Den QR-Code mit dem Xiaomi scannen.
4. Auf dem iPhone im selben Fenster den Haken setzen:
   **„Ich bin einverstanden: automatisch verschlüsselt abgleichen“**.

Danach zeigt das Xiaomi dieselbe Monatsansicht (nur lesen) mit kurzen Hinweisen zur
jeweiligen Phase. Tippen auf einen Tag zeigt die Phase dieses Tages.

## Wie der Austausch funktioniert (Datenschutz)

- iPhone-Web-Apps dürfen nicht direkt mit anderen Geräten im WLAN sprechen (Sperre von Apple).
  Deshalb legt das iPhone die Daten in einem Internet-„Briefkasten“ ab (Dienst ntfy.sh),
  das Xiaomi holt sie dort ab. Das klappt in jedem WLAN und auch unterwegs.
- Die Daten sind **Ende-zu-Ende verschlüsselt** (AES-256). Der Schlüssel steckt nur im QR-Code
  und auf den beiden Handys. ntfy.sh sieht nur unlesbare Zeichen, die Internetadresse und die
  Uhrzeit. Nachrichten werden dort nach etwa 12 Stunden gelöscht.
- Geteilt werden nur: Blutungstage und Eisprungtests der letzten 15 Monate, die Angaben aus der
  Einrichtung und der Vorname.
- Das iPhone sendet, sobald etwas eingetragen wird und wenn die App geöffnet wird (höchstens alle
  3 Stunden erneut). Das Xiaomi fragt beim Öffnen, jede Minute während es offen ist und etwa
  stündlich im Hintergrund nach. Hat es länger nichts abgeholt, zeigt es die letzte bekannte
  Übersicht weiter an; die Vorhersage rechnet es selbst weiter.
- **Ganz ohne Internet:** iPhone ⚙︎ → „Daten als QR-Code zeigen“, Xiaomi ⚙︎ → „Daten-QR scannen“.
- Den automatischen Abgleich kann man jederzeit abschalten oder die Kopplung aufheben
  (neuer Schlüssel). Wer einen eigenen ntfy-Server hat, kann ihn unter „Erweitert“ eintragen.

## Wie geschätzt wird

- Zykluslänge: Startwert aus der Einrichtung, danach Mittel der letzten bis zu 6 Zyklen
  (Ausreißer unter 15 oder über 60 Tagen zählen nicht).
- Eisprung: ca. 14 Tage vor der nächsten Periode (Lutealphase; eigener Wert, falls angegeben
  oder aus Eisprungtests gelernt: Eisprung = Tag nach dem positiven Test).
- Fruchtbare Tage: 5 Tage vor bis 1 Tag nach dem Eisprung, bei Vorhersagen je nach Schwankung
  breiter.
- Tage vor der Periode: die letzten 5 Tage des Zyklus.
- Unsicherer (größeres ±) bei unregelmäßigem Zyklus, unter 20 oder über 45 Jahren, in der
  Stillzeit, nach Absetzen hormoneller Verhütung und bei PCOS.

## Für Entwickler

- `web/`: die Web-App (HTML/JS, ohne Build). `model.js` enthält die Schätzung.
  Lokal testen: Ordner mit einem Webserver öffnen; `index.html#partner` zeigt die Partner-Ansicht.
- `android/`: Partner-App, zeigt `web/` in einer WebView. Bauen mit `android/build/build.sh`
  (wie ScanBridge, ohne Android Studio). Updates müssen mit `android/build/zyklus.jks`
  (Passwort `zyklus`) signiert werden.
- QR-Code-Erzeugung: qrcode-generator (MIT, Kazuhiko Arase), QR-Lesen: ZXing (Apache-2.0).
