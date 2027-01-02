# Familien-App: Einrichtung

Reihenfolge: erst Google (einmal, am Computer), dann dein Xiaomi, dann das zweite Handy. Claude und die Schlafmessung kannst du später dazunehmen.

## Welche Version läuft?

Oben rechts steht auf jeder Seite die Version, zum Beispiel **Version 1.27**. Gibt es eine neuere, erscheint darunter ein farbiger Hinweis.

- **Im Browser:** Tippe auf **Jetzt laden**. Eure Einträge bleiben erhalten.
- **Android:** Installiere die neue `Familie.apk` über die vorhandene App. Lösch die alte vorher nicht.
- **iPhone-App:** Sie zeigt ihre Version, einen Hinweis auf neuere gibt es dort nicht.

## Wegweiser: Farben und Symbole

Jeder Bereich hat überall dieselbe Farbe und jede Funktion dasselbe Symbol: **Blau** Termine und Erinnerungen, **Violett** To-dos und Haushalt, **Grün** Essen und Einkauf, **Ocker** Geld und Steuer, **Oliv** Arbeit, **Türkis** Auto, Inventar, Pflanzen und Scannen, **Beere** Gesundheit, **Rostbraun** Familie und Freunde, **Grau** Einstellungen. Der Name steht immer dabei. Runde Kreise mit Buchstaben sind Personen. Im Kalender bestimmen Tags die Farbe (Abschnitt 4).

**Heute:** Ganz oben trägst du Termin, To-do, Erinnerung und Ausgabe ein. Etwas Dringendes steht direkt darunter, die übrigen Hinweise stehen am Ende. 
**Mehr:** Oben stehen bis zu sechs Punkte zum direkten Antippen, zuerst Scannen, Arbeitszeit, Ausgaben, Schlaf, Überblick und Erinnerungen. Andere wählst du ganz unten mit **Direktwahl oben ändern**, das gilt nur für dieses Gerät. Darunter liegen sieben Hauptkacheln. Tippst du eine an, klappen ihre Unterpunkte auf.

**Ausgaben:** Jede Kategorie hat ihre eigene Farbe, in der Liste, beim Eintragen und in den Diagrammen. Auch jeder eigene Tag behält immer dieselbe.

## 1. Google-Teil einrichten (einmal, am Computer)

Die App braucht eine kleine Gegenstelle in **deinem** Google-Konto. Sie liest und schreibt den Kalender und speichert die gemeinsamen Listen in einer eigenen Google-Tabelle. Es gibt keinen fremden Server und keine Kosten.

1. Öffne [script.google.com](https://script.google.com), melde dich mit dem Google-Konto an, in dem euer Kalender liegt, und klicke auf **Neues Projekt**. Nenne es oben links „Familie“.
2. Lösche den vorhandenen Text im Editor. Öffne `Code.gs` aus der Übergabe mit einem Texteditor, kopiere alles, füge es ein und speichere.
3. Klicke links bei **Dienste** auf **+**, wähle **Google Calendar API** und klicke auf **Hinzufügen**.
4. Wähle oben in der Leiste die Funktion **einrichten** und klicke auf **Ausführen**. Google fragt nach Berechtigungen. Weil das Programm nur dir gehört, erscheint „Google hat diese App nicht überprüft“. Klicke auf **Erweitert**, dann auf **Familie öffnen** und erlaube den Zugriff.
5. Unten im Ausführungsprotokoll steht jetzt der **Familiencode**. Lass das Fenster offen.
6. Klicke oben rechts auf **Bereitstellen**, dann **Neue Bereitstellung**. Wähle beim Zahnrad **Web-App**. Ausführen als: **Ich**. Zugriff: **Jeder**. Klicke auf **Bereitstellen** und kopiere die **Web-App-URL** (sie endet auf `/exec`).

„Jeder“ heißt hier: Die Adresse ist erreichbar, antwortet aber nur mit dem Familiencode. Ohne diese Einstellung kämen die Handys nicht an die Daten.

Prüfe unter **Projekteinstellungen** (Zahnrad links), ob die Zeitzone Berlin eingestellt ist.

**Kalender der anderen Person:** Sie öffnet am Computer Google Kalender, dann bei ihrem Kalender **Einstellungen und Freigabe**, und gibt ihn für dein Google-Konto frei, am besten mit „Termine ändern“. Danach erscheint er in der App unter „Mehr“, „Familie und Kalender“.

**Neue Fassung einspielen:** Neuen Text einfügen, speichern, **Bereitstellen**, **Bereitstellungen verwalten**, Stift, Version **Neue Version**, Bereitstellen. So bleibt die Adresse gleich.

## 2. Xiaomi

1. Kopiere `Familie.apk` auf das Handy und tippe sie an. Erlaube einmal die Installation aus dieser Quelle. Die Warnung kommt, weil die App nicht aus dem Play Store stammt. Machst du später das erste Foto von einer Sache ohne Barcode, fragt die App, ob sie die Bilderkennung laden darf (einmalig rund 28 MB, am besten im WLAN). Danach geht auch das ohne Internet.
2. Öffne **Mehr**, **Google und zweites Handy**, trage Web-App-Adresse und Familiencode ein und tippe auf **Verbinden**.
3. **Schritte:** Mehr, Schritte, **Schritte zählen**. Erlaube zuerst Health Connect, danach den Schrittzähler. Zählt schon eine andere App deine Schritte (zum Beispiel Google Fit), schalte in deren Einstellungen „Mit Health Connect synchronisieren“ ein, dann kommen auch ältere Tage mit. Direkt bei Google Fit anmelden geht nicht mehr, Google nimmt dort seit Mai 2024 keine neuen Apps an.

### Bevor du den Wecker benutzt

Xiaomi beendet Apps im Hintergrund gern. Geh in der App unter **Schlaf und Wecker** die Liste „Damit es nachts zuverlässig läuft“ von oben nach unten durch:

- Benachrichtigungen und Mikrofon erlauben
- Wecker auf dem Sperrbildschirm zeigen (bei Xiaomi unter „Andere Berechtigungen“ auch „Auf Sperrbildschirm anzeigen“ und „Pop-up-Fenster im Hintergrund“)
- Akku: keine Einschränkungen
- Autostart einschalten
- zuletzt **Probewecker in 10 Sekunden** und den Bildschirm sperren

**Stell in den ersten Nächten zusätzlich einen Wecker in der Uhr-App.** Der Knopf dafür ist auf derselben Seite. Lösche Sleep Cycle erst, wenn der neue Wecker ein paar Mal zuverlässig war.

### Eine Nacht messen

Tippe abends auf **Schlafen gehen**, leg das Handy neben das Kopfkissen und steck es ans Ladegerät. Der Wecker gilt jeweils für die nächste Nacht. Er ist beim System gestellt und klingelt spätestens zur eingestellten Zeit, auch wenn die Messung abbricht. Bei „in leichter Schlafphase wecken“ klingelt er früher, sobald du dich in den letzten 15 bis 45 Minuten regst.

Beim Schnarchen speichert die App höchstens 20 Ausschnitte zu je 12 Sekunden. Mit **Auch andere Geräusche aufnehmen** kommen bis zu 20 weitere dazu, etwa Fernseher, Husten oder Lärm von draußen. Darauf können auch Gespräche sein: Schalte das nur ein, wenn alle im Zimmer Bescheid wissen. Alle Aufnahmen bleiben auf dem Handy, bis du sie selbst löschst. Auf der Seite steht, wie viel Platz sie belegen, und mit **Aufnahmen aufräumen** löschst du ältere auf einmal. Schlafzeiten und Kategorien bleiben dabei.

**Einordnen:** Tippe morgens auf **Phasen und Einordnen**. Die App hört sich die Ausschnitte auf dem Handy an und schlägt eine Art vor. Du tippst auf **Stimmt** oder wählst etwas anderes. Darüber wählst du, was in der Nacht war, auch eigene Kategorien.

**Noch einmal hingelegt:** Starte einfach eine neue Messung, oder tippe auf **Schlaf nachtragen**. Alle Abschnitte zählen für den Tag und sind einzeln anklickbar. Warst du während einer Messung mindestens 20 Minuten wach, teilt die App sie selbst in Abschnitte.

**Schlafzeiten** zeigt die letzten 7, 14, 30, 90 oder beliebig viele Tage von 18 bis 18 Uhr. Farbig ist, wann du geschlafen hast.

### Tagesprotokoll und Rückblick

Auf **Heute** tippst du auf **Tag eintragen** und wählst Ja oder Nein: Alkohol, Rauchen, Sport, Freunde oder Familie getroffen und mehr. Unter **Liste anpassen** blendest du Punkte aus oder ergänzt eigene. Passt ein Termin von gestern dazu, zum Beispiel „Fußball“, fragt die App nach. Gezählt wird nur, was du bestätigst.

Unter **Mehr**, **Rückblick** blätterst du durch Wochen, Monate, Quartale, Halbjahre und Jahre: Schlafdauer, Einschlafen, Aufwachen, Schnarchen und Schritte, jeweils mit dem Zeitraum davor verglichen. Alles liegt nur auf diesem Handy, solange du es nicht für die Sicherung freigibst (Abschnitt 12).

### Schlafdaten aus Sleep Cycle

1. In Sleep Cycle: **Profil**, **Mehr**, auf Android **Datenbank**, auf dem iPhone **Konto**, dann **Export Database to CSV**. Auf Deutsch können die Namen etwas anders lauten.
2. In der Familien-App: **Mehr**, **Schlaf und Wecker**, **Aus Sleep Cycle importieren** und die Datei auswählen.
3. Vorschau prüfen und eintragen.

Übernommen werden Zeiten, Schlafdauer, Schlafwert, Einschlafdauer, Schnarchen, Husten und Notizen, dazu Phasen, falls die Datei sie enthält, auf Wunsch auch Schritte. Einträge ohne gemessenen Schlaf bleiben weg. Was sich mit vorhandenem Schlaf überschneidet, lässt die App aus. Den Verlauf einer Nacht und die Tonaufnahmen enthält die Datei nicht. Im selben Fenster machst du einen Import **rückgängig**. **Importiere auf dem Handy, nicht am Computer:** Die Daten bleiben auf dem Gerät, auf dem du importierst.

### Sport aufzeichnen

1. **Mehr**, **Sport**: wähle Radfahren, E-Bike, Laufen, Gehen oder Wandern.
2. Arbeite beim ersten Mal die Liste **Damit es bei ausgeschaltetem Bildschirm läuft** ab: genauer Standort, Benachrichtigungen, Akku ohne Einschränkungen, Autostart.
3. **Starten**. Du siehst Tempo, Strecke, Zeit, Durchschnitt, Höchstwert, Höhenmeter bergauf und bergab und geschätzte Kalorien. Das Handy kann in die Tasche. Pause und Beenden gehen auch über die Benachrichtigung.

Mach vor der ersten langen Tour eine kurze Probe mit ausgeschaltetem Bildschirm. Wird eine Aufzeichnung unterbrochen, kannst du sie fortsetzen oder speichern. Danach siehst du Strecke und Höhenprofil, noch ohne Karte. **Als GPX speichern** gibt dir eine Datei für Karten-Apps. Sie enthält deinen genauen Weg, oft auch deine Wohnadresse.

Sport ohne Aufzeichnung trägst du mit **Sport nachtragen** ein. Im Rückblick stehen Sportzeit und Strecke, und im Tagesprotokoll zählt der Tag als Sporttag. Gehen zählt dort nicht von selbst.

**Kalorien:** Trage unter **Körperdaten** dein Gewicht ein. Größe, Geburtsjahr und Geschlecht sind freiwillig.

Im Browser, auch auf dem iPhone, misst die App nur, solange die Seite offen und der Bildschirm an ist. Die installierbare iPhone-App kann noch keine Strecken aufzeichnen, Sport nachtragen geht dort.

### Daten aus Google Fit

1. Öffne <https://takeout.google.com>, tippe auf **Auswahl aufheben** und hake nur **Google Fit** an (heißt eventuell nur „Fit“).
2. Wähle ZIP als Format, erstelle den Export und lade ihn auf dein Handy. Entpacke ihn nicht: Windows meldet dabei oft einen Fehler, weil Google sehr lange Dateinamen vergibt. Die Datei selbst ist dann trotzdem in Ordnung.
3. In der Familien-App: **Mehr**, **Sport**, **Aus Google Fit importieren** und die ZIP-Datei auswählen. Besteht der Export aus mehreren Dateien, wähle alle zusammen.
4. Vorschau prüfen und eintragen. Bei vielen Jahren dauert das Lesen einige Minuten, lass die App so lange offen. Im selben Fenster machst du einen Import **rückgängig**.

Übernommen werden Schritte je Tag, Aktivitäten und Gewicht. Tage, an denen schon Schritte stehen, bleiben unverändert. Aktivitäten, die sich mit vorhandenen überschneiden, lässt die App aus. Schlaf, Puls, Kardiopunkte und genaue Strecken übernimmt sie nicht. Bewahre die ZIP-Datei deshalb auf.

**Neue Daten** kommen über Health Connect: Schalte in Google Fit „Mit Health Connect synchronisieren“ ein und tippe unter **Sport** auf **Aus Health Connect übernehmen** (ab Android 14). Google will Fit durch „Google Health“ ersetzen. Hol den Export deshalb lieber bald.

### Zeitachse: wann du wo warst

Unter **Mehr**, **Zeitachse** siehst du für jeden Tag, wo du warst und wie lange. Die Android-App zeichnet das selbst auf. Frühere Tage liest du aus Google Maps ein.

**Selbst aufzeichnen:** Wähle auf dem Handy, das du immer dabeihast, unter **Aufzeichnen** eine Stufe und erlaube den Standort mit **Immer zulassen**.

- **Sparsam** misst etwa alle 5 bis 15 Minuten. Kurze Halte können fehlen, und Beginn und Ende stimmen nur ungefähr. Im Tiefschlaf misst Android seltener.
- **Genau** misst unterwegs etwa jede Minute. Das braucht mehr Akku, und Android zeigt solange eine Benachrichtigung.
- Womit du unterwegs warst, erkennt die App nicht, dort steht „Unterwegs“.
- Es zeichnet immer nur ein Gerät auf. Schaltest du es auf einem anderen ein, hört das erste nach dem nächsten Abgleich auf.

**Ein Tag vollständig:** Halte ab fünf Minuten stehen mit Beginn und Ende da. Wurde ein Ort nur kurz gemessen, steht „Um … Uhr kurz gemessen“ dabei. Fehlen Messungen ab 45 Minuten, steht dort **Nichts aufgezeichnet**, auf dem aufzeichnenden Handy mit dem Hinweis, falls Android die App angehalten hatte oder das Handy aus war.

**Wenn Orte fehlen (Xiaomi):** Schalte den **Autostart** für „Familie“ ein, wähle in den App-Einstellungen beim Akku **Keine Beschränkungen** und sperre die App in der Übersicht der zuletzt benutzten Apps mit dem Schloss. Sonst beendet „Alle schließen“ auch die Aufzeichnung.

**Auf allen Geräten:** Ist **Meine Geräte** eingeschaltet, erscheinen Orte und Ortsnamen von selbst auf allen deinen Geräten, auch bei ausgeschaltetem PC. Bei geschlossener App überträgt Android etwa stündlich. Was du löschst, verschwindet überall.

**Frühere Tage aus Google Maps:**

1. Öffne am Handy die Einstellungen, dann **Standort**, **Standortdienste**, **Zeitachse** und tippe auf **Zeitachsendaten exportieren**. Bei Xiaomi können die Namen etwas abweichen.
2. In der Familien-App: **Mehr**, **Zeitachse**, **Datei einlesen** und die Datei auswählen. Ein älterer Export von takeout.google.com geht auch.
3. Vorschau prüfen und eintragen.

**Von selbst geht das nicht:** Google bietet anderen Apps keinen Zugang zur Zeitachse. Für neue Tage exportierst du noch einmal und liest die Datei ein. Tage aus der neuen Datei ersetzen die alten, alle anderen bleiben. Was die App selbst aufgezeichnet hat, bleibt überall stehen, wo die Datei eine Lücke hat.

**Namen:** Der Export vom Handy enthält keine Ortsnamen. Zuhause, Arbeit und deine Tätigkeitsstätten erkennt die App, andere Orte benennst du einmal selbst. Tippe auf einen Ort, dann siehst du einen Kartenausschnitt, die Koordinaten, Namensvorschläge aus der Umgebung und das Feld für den Namen. Ein Vorschlag gilt erst, wenn du ihn antippst und speicherst. Mit **der Reihe nach benennen** gehst du alle Orte ohne Namen durch, die gerade ausgewählt sind. Der Name gilt für alle Besuche dort, und du kannst danach suchen.

**Orte filtern:** Unter **Orte** wählst du, was die Liste zeigt, zum Beispiel alle Orte ohne Namen in Berlin mit weniger als 10 Minuten Aufenthalt. Das geht für Orte mit und ohne Namen:

- **Gegend:** Berlin nach Bezirken, sonst nach Städten mit einem Umkreis von 5 bis 50 Kilometern, je nach Größe. Kleine Orte rund um Berlin stehen zusammen unter „Berliner Umland“.
- **Längster Aufenthalt:** unter 10 Minuten, 10 bis 40 Minuten, 40 Minuten bis 2 Stunden, über 2 Stunden. Warst du mehrmals an einem Ort, zählt der längste Besuch.
- Die Zuordnung rechnet dein Gerät selbst. Dafür verlässt keine Koordinate das Gerät.

**Was dabei übertragen wird:** Die Karte kommt vom Bundesamt für Kartographie und Geodäsie (BKG). Die Vorschläge kommen aus OpenStreetMap, über die Dienste Overpass oder ersatzweise Photon. Beides lädt die App nur für den Ort, den du gerade öffnest. Die Dienste erfahren dabei die ungefähre Gegend und deine Internetadresse, aber keinen Namen und keine Besuchszeit. Unter **Karte und Namensvorschläge laden** schaltest du das ab. Google verrät den genauen Namen zu einer Orts-ID nur über einen Zugang mit eigenem Schlüssel, deshalb können Vorschläge fehlen oder danebenliegen. **In Google Maps ansehen** schickt Koordinaten und Kennung des Orts an Google.

**Sicherung:** Nimm den PC unter **Meine Geräte** dazu, dann schreibt die Sicherung dort die Zeitachse in den Ordner, je Jahr eine Tabelle und eine Datei zum Zurückholen. Beides ist unverschlüsselt. Am Handy geht es mit **Sicherung speichern** auf der Seite **Zeitachse**. Zurück holst du sie mit **Datei einlesen**.

### Reaktionstest

Unter **Mehr**, **Reaktionstest**, und bis zwei Stunden nach einer gemessenen Nacht auch auf **Heute**. Zuerst siehst du, welches Bild in welcher Farbe zählt. Danach erscheinen auf dem ganzen Bildschirm drei bis fünf Bilder in wechselnder Größe und Lage, darunter dasselbe Bild in der falschen Farbe. Tippe nur das richtige an. In einem Teil der zehn Runden fehlt es, dann tippst du nichts an. Die App merkt sich Tempo und Fehler. Ergebnisse der früheren, einfacheren Fassung zählen nicht in den neuen Verlauf.

### Rauchfrei

Unter **Mehr**, **Rauchfrei** auf **Einschalten** tippen und Zeitpunkt der letzten Zigarette und Ausgaben pro Tag eintragen. Danach zählt die App Tage, Stunden und Erspartes, auf Wunsch auch auf **Heute**. Dazu gibt es Platz für eigene Beobachtungen und eine Übersicht, was sich im Körper verändern kann, mit Quellen. Unter **Ich habe geraucht** trägst du eine Unterbrechung ein, auch nachträglich für gestern oder früher und auch über mehrere Tage. Gezählt wird dann ab der letzten Zigarette. Die Zeit davor bleibt im **Verlauf** stehen, Erspartes und nicht gerauchte Zigaretten werden angepasst. Tippe im Verlauf auf eine Unterbrechung, um sie zu ändern oder zu löschen. Solange der Zähler läuft, steht im Tagesprotokoll bei „Geraucht“ von selbst Nein.

## 3. Zweites Handy

**iPhone:** Öffne in Safari <https://kullukschan.github.io/zyklus/familie/>, tippe auf **Teilen** und **Zum Home-Bildschirm**. Öffne die App von dort und füge unter „Mit der Familie verbinden“ den Code ein, den du auf dem Xiaomi unter **Mehr**, **Google und zweites Handy** kopierst.

**Android:** `Familie.apk` installieren und denselben Code einfügen.

Barcodes und Gegenstände erkennt das iPhone in der Web-App direkt mit der Kamera. Beim ersten Mal fragt es nach der Erlaubnis und lädt für die Bilderkennung rund 45 MB, am besten im WLAN.

Auf dem iPhone gibt es keine Schrittzählung, keine Schlafmessung und keinen Wecker, weil Apple das einer Web-App nicht erlaubt.

### Zwei Personen, beliebig viele Geräte

Die App kennt zwei Personen, die beide über dasselbe Google-Konto laufen. Jedes Gerät gehört zu einer davon, egal ob Handy, Tablet oder Computer. Beim Verbinden fragt die App, wer es benutzt.

Sind durch verschiedene Namen zu viele Personen entstanden, erscheint auf **Heute** die Karte **Wer benutzt die App?**. Tippe auf **Festlegen**, trag beide Namen ein und wähle bei jedem alten Namen, zu wem er gehört. Arbeitszeiten, Ausgaben, Steuer und alles andere ziehen mit um, gelöscht wird nichts. Das machst du einmal auf einem Gerät, die anderen übernehmen es beim nächsten Abgleich. Rückgängig machen kannst du es auf demselben Gerät unter **Mehr**, **Familie und Kalender**. Dort wechselst du auch die Person eines Geräts.

Unter **Steuer** wählst du oben, ob du alles, eine Person oder nur Gemeinsames sehen möchtest. Beim Kassenbon steht dabei, für wen er zählt.

### Private Angaben auf allen eigenen Geräten

Schlaf, Schritte, Sport, Gewicht, Tagesprotokoll, Rauchfrei, Reaktionstest und private Jubiläen liegen zunächst nur auf dem Gerät, auf dem du sie einträgst. So siehst du sie überall, auch bei ausgeschaltetem PC:

1. Fang mit dem Gerät an, auf dem das meiste liegt: **Mehr**, **Meine Geräte**, **Einschalten**.
2. Wähle auf dem nächsten Gerät dich als Person und tippe dort auf **Mehr**, **Meine Geräte**, **Dieses Gerät dazunehmen**. Es zeigt eine Zahl.
3. Dieselbe Zahl erscheint auf dem ersten Gerät. Tippe dort auf **Dieselbe Zahl, freigeben**.

Kamera und Tastatur brauchst du dafür nicht. Übertragen wird verschlüsselt über eure Google-Tabelle. Den Schlüssel haben nur deine Geräte, die andere Person und Google können nichts davon lesen. Jede Person schaltet das für sich ein. Ein neues Code.gs ist nicht nötig.

- Hast du auf zwei Geräten dieselbe Datei importiert, steht trotzdem alles nur einmal da. **Rückgängig** wirkt auf allen Geräten.
- Änderst du etwas auf zwei Geräten, gilt die neuere Angabe. Was du löschst, verschwindet überall. Löschst du auf dem Tablet eine Nacht, die das Handy gemessen hat, bleiben ihre Tonaufnahmen auf dem Handy liegen.
- Neue Bereiche, wie ab dieser Version die **Zeitachse**, kommen auf allen verbundenen Geräten von selbst dazu. Unter **Was wird abgeglichen?** kannst du sie abwählen.
- **Sportstrecken** und **Arbeitsorte und Standortvergleich** enthalten genaue Standorte. Hattest du den Abgleich schon vor Version 1.29 eingeschaltet, fragt die App auf **Heute** danach. Tippe auf jedem Gerät auf **Auch abgleichen**. **Zyklus** ist nur dabei, wenn du ihn anhakst. Tonaufnahmen werden nicht übertragen.
- Arbeitszeiten, Tätigkeitsstätten, Strecken und Fahrplan brauchen das alles nicht. Sie stehen in eurer Google-Tabelle und sind auf jedem verbundenen Gerät gleich.

**Schritte mit Handy und Tablet:** Tippe auf jedem Gerät einmal auf **Mehr**, **Schritte**, **Schritte zählen**. Danach kannst du wechseln, wie du willst:

- Trägst du morgens das Tablet und nachmittags das Handy, werden die Schritte zusammengezählt.
- Trägst du beide gleichzeitig, zählen dieselben Schritte nur einmal. Das ist eine Schätzung nach der Uhrzeit, denn jedes Gerät weiß nur ungefähr, wann es gezählt hat.
- Unter **Schritte** steht, was jedes Gerät heute gezählt hat.
- Öffnest du die App, überträgt sie sofort. Bei geschlossener App geschieht es auf Android etwa stündlich, wenn Internet da ist. Liegt das Tablet zu Hause, fehlen seine letzten Schritte auf dem Handy also höchstens so lange. Schläft das Gerät tief, kann es länger dauern.
- Auf beiden Geräten muss Version 1.29 oder neuer laufen.

**Standortvergleich mit zwei Geräten:** Es genügt, wenn eines am geplanten Ort war. Schalte ihn trotzdem am besten nur auf dem Gerät ein, das du meistens dabeihast. Ein zu Hause liegendes Gerät weiß unterwegs nichts vom anderen und kann sich unnötig melden. In der App steht es nach dem Abgleich richtig.
- Geht ein Gerät verloren: auf einem anderen **Auf allen Geräten** beenden und neu einschalten. Auf dem verlorenen Gerät kommt dann nichts Neues mehr an. Was schon darauf ist, bleibt dort. Erneuere dann auch den Familiencode.

## 4. Felder in den Kalender ziehen

Über dem Monat stehen Felder wie „Einkaufen“, „Arzt“ oder „Freunde“. Zieh eins mit dem Finger auf einen Tag, dann öffnet sich die Maske schon ausgefüllt. Die App nimmt übliche Uhrzeit, Dauer, Ort und Kalender aus euren früheren Terminen und weicht aus, wenn dort schon etwas steht. Am unteren Rand rollt die Seite mit, und über den Pfeilen neben dem Monat wechselt sie den Monat. Du kannst auch erst das Feld und dann den Tag antippen.

**Ältere Termine:** Blättere mit den Pfeilen zurück, so weit du möchtest. Was länger als 45 Tage her ist oder mehr als 200 Tage voraus liegt, lädt die App dabei aus Google Kalender nach. Die zuletzt angesehenen 18 Monate merkt sie sich, sie erscheinen auch ohne Internet.

Unter **Anpassen** blendest du Felder aus und legst eigene an. Was ihr oft einzeln eintragt, erscheint von selbst als Feld.

### Tags und Farben

Ein Tag ist ein Etikett für Termine und To-dos, zum Beispiel „Arbeit“ in Grün. Du findest alles unter **Mehr**, **Tags und Farben**.

1. **Tags vorschlagen** legt übliche Tags an, die Termine nach Wörtern im Titel erkennen, auch künftige. Mit **Neuer Tag** legst du eigene an.
2. **Vorhandene Termine taggen** zeigt alles ohne Tag, nach Titel gesammelt. Gleichnamige Termine werden zusammen getaggt. Aus Cozi übernommene Termine gehören dazu.
3. Unter **Dunkel für** legst du fest, wessen Termine dunkel erscheinen.

**Die App lernt mit:** Taggst du einen Termin oder ein To-do von Hand, merkt sie sich die Wörter im Titel und den Ort. Nach dem ersten Mal schlägt sie den Tag bei ähnlichen Einträgen in der Maske vor (gestrichelt, einmal antippen genügt). Ab dem zweiten Mal vergibt sie ihn selbst, auch für schon vorhandene Termine ohne Tag. Nimmst du einen Tag bei einem Eintrag weg, zählt das als Gegenbeispiel. Von Hand gesetzte Tags und deine eigenen Wörter gehen immer vor. Namen aus eurer Familie, Wochentage und Allerweltswörter lernt sie nicht. Was sie gelernt hat, steht beim jeweiligen Tag unter **Selbst gelernt** und lässt sich dort ausschalten. Das Gelernte liegt in eurer Google-Tabelle und gilt auf allen Geräten.

**Der Ton zeigt, wen es betrifft:** dunkel für die eine Person, hell für die andere, schraffiert in mittlerem Ton für gemeinsam. Der Buchstabe steht zusätzlich dabei. Termine eines Kindes haben den mittleren Ton ohne Schraffur. Solange es keine Tags gibt, bleiben die Farben der Personen. Danach ist alles ohne Tag grau.

**Mehrere Tags:** Der oberste in der Liste bestimmt die Farbe. Mit dem Pfeil änderst du die Reihenfolge. Im Termin oder To-do kannst du Tags ändern und eine eigene Farbe wählen, die dann vorgeht. Bei Serien gilt das für alle Termine der Serie.

**Nur einen Tag ansehen:** Tippe über dem Monat auf **Alle Tags ausblenden** und dann auf den einen Tag. Du siehst alles, was ihn trägt, auch wenn ein Termin noch andere Tags hat. **Alle Tags einblenden** holt alles zurück. Der Knopf **To-dos** bleibt dabei, wie er ist.

**Einzeln ein- und ausblenden:** Tippe über dem Monat auf einen Tag. Hat ein Termin mehrere Tags, verschwindet er, sobald einer davon ausgeblendet ist. Die Auswahl gilt nur auf diesem Gerät und nur im Kalender. „Heute“, Überblick und Erinnerungen bleiben vollständig.

Tags und Farben gelten in der App auf allen euren Geräten. Google Kalender zeigt sie nicht.

### To-dos im Kalender

To-dos mit Frist stehen am letzten Tag im Kalender der App und lassen sich dort abhaken. To-dos ohne Frist findest du darunter gesammelt.

Sie erscheinen auch in **Google Kalender**, ganztägig und mit ☐ vor dem Titel, passend zur Person oder im gemeinsamen Kalender. Wohin sie kommen, wählst du unter **Tags und Farben**. Geänderte Fristen und Löschen kommen dort an. Abgehakte bleiben mit ✓ stehen. Google erinnert daran nicht zusätzlich. Ändere To-dos immer in der App: Was du in Google Kalender änderst, kommt nicht zurück.

Spiel die neue App auf allen Geräten ein. Ältere Fassungen zeigen diese To-dos sonst doppelt. Mit dem neuen `Code.gs` (Abschnitt 1, „Neue Fassung einspielen“) stehen sie auch in der Morgenmail und bei Claude nicht doppelt und gelten in Google nicht als belegte Zeit.

### Termine aus Cozi oder einem anderen Kalender

1. Melde dich am Computer auf [my.cozi.com](https://my.cozi.com) an: **Settings**, **Shared Cozi Calendars**, **All** auf **Shared** stellen, **View or send Cozi URL**, Adresse kopieren und im Browser öffnen. Er lädt eine Datei herunter, die auf `.ics` endet. Stell die Freigabe danach wieder ab.
2. In der App: **Mehr**, **Familie und Kalender**, **Termine aus einem anderen Kalender importieren**, **Dateien auswählen**. Es gehen `.ics` und die Tagesmails von Cozi (`.eml`), auch mehrere auf einmal.
3. **Wer ist wer?** Ordne die Namen aus der Datei einmal zu. Für Schulen oder Themen wählst du **Nur ein Stichwort**. Der Name kommt dann in die Notiz.
4. Wähle die Kalender und prüfe die Termine. Haken weg heißt: nicht übernehmen.

Was mit gleichem Titel und Beginn schon im Kalender steht, ist abgewählt. Gesundheitsangaben wie der Zyklus sind es auch, denn im Kalender könnten sie alle sehen, die ihn sehen. Serien ohne Ende werden echte Serien, die übrigen einzelne Termine. Jeden Import kannst du **rückgängig** machen. Kalender, die in Cozi nur abonniert sind, zum Beispiel ein Stundenplan, können in der Datei fehlen.

## 5. Claude

**Essen planen, geht mit beiden Konten:** Unter **Essen**, **Mit Claude planen** kopiert die App einen fertigen Auftrag mit euren Wünschen, der Speisekammer und freien Abenden. Du fügst ihn bei Claude ein und liest die Antwort unter **Essensplan einlesen** wieder ein. Wie das geht, steht in Abschnitt 7 unter „Essensplan einlesen“.

**Claude am Computer direkt verbinden:** Damit liest Claude eure Termine, den Essensplan und die Listen selbst und trägt auf Wunsch etwas ein.

1. Installiere die Claude-App auf dem Computer (Windows oder Mac) und melde dich an.
2. Klicke die Datei `Familie.mcpb` doppelt an und wähle **Installieren**. Öffnet sie sich nicht, geht es in der Claude-App unter **Einstellungen**, **Erweiterungen**, **Erweiterte Einstellungen**. Claude weist darauf hin, dass die Erweiterung nicht geprüft ist. Das ist bei selbst gebauten Erweiterungen normal.
3. Füge bei „Adresse für Claude“ die Adresse ein, die in der Familien-App unter **Mehr**, **Claude** steht. Sie ist wie ein Schlüssel, gib sie nicht weiter.
4. Frag im Chat zum Beispiel: „Was steht bei Familie diese Woche an?“

Jeder Computer wird einzeln eingerichtet. Am Handy, am Tablet und im Browser geht die direkte Verbindung nicht, weil Google Antworten über eine zweite Adresse umleitet und Claude das dort ablehnt.

**Beim Eintragen:** Kommt vom anderen Gerät etwas Neues, während du tippst oder etwas aufgeklappt hast, wartet die Anzeige, bis du fertig bist. Eine Maske schließt sich nur über ihre Knöpfe oder wenn du bewusst daneben tippst. Hast du schon etwas eingetragen, fragt die App vorher nach.

## 6. Geld und Budget

Unter **Mehr**, **Geld und Budget**. So fangt ihr an:

1. **Feste Posten:** Gehalt, Miete, Strom, Versicherungen und Abos einmal eintragen. Die App erinnert dich an sie, zählt sie aber erst, wenn du die Zahlung bestätigst (siehe „Zahlungen prüfen“).
2. **Monatsbeträge festlegen:** zum Beispiel 600 Euro gemeinsam und einen Betrag für jede Person (siehe unten). Wer mag, setzt zusätzlich **Budgets für Kategorien**, etwa für Lebensmittel.
3. **Ausgaben:** Bon aufnehmen, **Ohne Kassenbon** antippen oder „12,50 Rewe“ eintippen. Kennt die App das Geschäft nicht, fragt sie nach der Kategorie. Tippe auf eine Buchung, um sie zu ändern.
4. **Sparziele:** Ziel und Datum eintragen, die App rechnet aus, wie viel im Monat nötig ist.

Die App warnt, wenn ein Budget zu 90 Prozent verbraucht ist, wenn die Einnahmen nicht reichen und wenn eine seltene Rechnung in den nächsten drei Wochen fällig wird. Mit eurem Bankkonto ist sie nicht verbunden, Ausgaben tragt ihr selbst ein.

### Monatsbeträge: Was ist noch übrig?

Unter **Geld und Budget** legst du mit **Beträge festlegen** fest, wie viel im Monat da ist: für **Gemeinsam**, für jede Person und für alles, was du selbst benennst, zum Beispiel „Urlaubskasse“. Darunter siehst du jederzeit „noch 505,75 €“ oder „20,00 € im Minus“.

- **Was wird wo abgezogen?** Gemeinsame Ausgaben bei Gemeinsam, deine bei dir. Gibt es selbst benannte Beträge, wählst du beim Eintragen unter **Vom Monatsbetrag abziehen**, ob die Ausgabe dort zählt. Jede Ausgabe zählt nur an einer Stelle.
- **Nachträglich ändern:** Blättere oben zum Monat und ändere den Betrag. **Ab** diesem Monat gilt er auch danach, **nur in** diesem Monat bleibt der Rest, wie er war. Frühere Monate ändern sich nie mit.
- **Vergangene Monate** zeigen, ob es gereicht hat: „übrig geblieben“ oder „im Minus“. Der Rest wandert nicht in den nächsten Monat.
- **Miete, Abos und Sparbeträge** werden nicht abgezogen, sonst wären 600 Euro sofort weg. Tippe auf einen Betrag, um das umzuschalten. Dort steht auch, welche Ausgaben abgezogen wurden.
- Ab 90 Prozent erinnert dich die App auf **Heute**. Den Betrag der anderen Person meldet sie dir nicht, in „Geld und Budget“ seht ihr beide alles.

### Alle Ausgaben in einer Liste

Unter **Mehr**, **Alle Ausgaben** steht jede Ausgabe, die wirklich erfolgt ist. Steuer, Diagramme, Budgets und Auto zeigen dieselben Einträge. Was du hier änderst, gilt dort sofort.

- **Steuer:** Tippe in der Zeile auf **Steuer**, fertig. Der Tag hängt nicht an „Arbeit & Schule“, du kannst ihn bei jeder Kategorie setzen. Bereich und Anteil änderst du unter **+ Tag** oder in der Buchung.
- **Mehrere Tags:** Tippe auf **+ Tag** und wähle so viele, wie du magst, auch eigene wie „Balkon“. In den Diagrammen zählt nur die Hauptkategorie, damit kein Betrag doppelt vorkommt.
- **Viele auf einmal:** **Mehrere auswählen**, Einträge anhaken, **ändern**. Vorher kannst du nach Text, Zeitraum, Person, Tag oder Herkunft filtern.
- **Vertippt?** **Letzte Änderung zurücknehmen** steht oben in der Liste.
- **Herkunft:** Unter jedem Eintrag steht, woher er kommt, zum Beispiel „Kassenbon gefilmt“, „Von Hand eingetragen“ oder „Import“ mit dem Namen der Datei. Vor Version 1.32 hat die App das nicht gespeichert. Dann steht dort, dass der Weg nicht vermerkt ist.

### Zahlungen prüfen

Feste Posten, geplante und zukünftige Beträge zählen nicht mit. Unter **Mehr**, **Zahlungen prüfen** steht, was fällig war. Hak an, was wirklich abgebucht wurde, und tippe auf **bezahlt**. Tag und Betrag kannst du vorher ändern. **Nicht bezahlt** nimmt den Monat von der Liste. Steht die Zahlung schon als Buchung in der App, schlägt sie das vor. Mit **Ja, das ist sie** entsteht keine zweite.

**Alle Geräte aktualisieren:** Geräte mit einer Version vor 1.32 rechnen feste Posten noch so lange von selbst mit, bis du auf einem neuen Gerät etwas an dem Posten bestätigst oder änderst.

**Du, die andere Person oder gemeinsam:** Bei jeder Ausgabe, jedem festen Posten, Budget und Sparziel wählst du, wem es gehört. Oben filterst du danach. Ein gemeinsames Budget zählt alle Ausgaben des Bereichs, ein persönliches nur die der Person. **Gemeinsam** teilt nichts auf: Bei der Steuer steht eine gemeinsame Ausgabe für sich, wer sie ansetzt, entscheidet ihr. Alte Einträge bleiben, wie sie sind, und lassen sich ändern.

### Buchungen aus den Meldungen der ING-App

Meldet die ING-App auf dem Handy eine Zahlung, schlägt die Familien-App sie dir als Ausgabe vor. Das geht nur mit der Android-App und nur auf dem Handy, auf dem die Meldungen ankommen. Dein Konto und die ING-App selbst bleiben verschlossen.

Das Mitlesen übernimmt ein kleiner Zusatz, **Familie-ING.apk**. Er ist getrennt, weil Google Play Protect Apps mit Benachrichtigungszugriff nicht aus dem Browser oder Dateimanager installieren lässt. Dieselbe Sperre traf Version 1.38 der Familien-App. Ab 1.39 lässt sich die Familien-App wieder normal installieren.

**Den Zusatz installieren.** Es gibt zwei Wege, einer genügt:

- **Über den Computer, Play Protect bleibt an:**
  1. Lade am Computer die „SDK Platform-Tools“ von developer.android.com/tools/releases/platform-tools und entpack sie. Leg Familie-ING.apk in denselben Ordner.
  2. Tippe am Handy unter **Einstellungen**, **Über das Telefon** siebenmal auf die Version des Systems (HyperOS oder MIUI). Schalte danach in den **Entwickleroptionen** „USB-Debugging“ und „Über USB installieren“ ein. Xiaomi kann dafür ein Xiaomi-Konto und eine eingelegte SIM-Karte verlangen.
  3. Verbinde das Handy per Kabel, öffne im Ordner ein Terminal und gib `.\adb install Familie-ING.apk` ein. Bestätige die Fragen am Handy.
  4. Schalte beide Entwickleroptionen danach wieder aus.
- **Am Handy, Play Protect macht kurz Pause:**
  1. Öffne den Play Store, tippe auf dein Bild, **Play Protect**, Zahnrad, und schalte „Apps mit Play Protect scannen“ aus.
  2. Installiere Familie-ING.apk.
  3. Schalte das Scannen sofort wieder ein. Solange es aus ist, prüft Google auch keine andere App.

**Einschalten:**

1. Prüf in der ING-App unter **Service**, **App-Einstellungen**, **Benachrichtigungen**, ob Umsätze mit Details gemeldet werden. Ohne Details fehlt der Betrag.
2. Öffne den Zusatz **Familie: ING-Meldungen** und tippe auf **Zugriff erlauben**.
3. Ist der Schalter gesperrt, tippe im Zusatz auf **App-Info öffnen**, dann oben rechts auf die drei Punkte und auf **Eingeschränkte Einstellungen zulassen**. Danach noch einmal Schritt 2.
4. Tippe im Zusatz auch auf **Akku: keine Einschränkungen** und **Autostart einschalten**, sonst beendet Xiaomi das Mitlesen.

**Übernehmen:** Neue Buchungen stehen als Hinweis auf **Heute** und unter **Geld und Budget**. Kategorie, Monatsbetrag und beliebig viele Tags wählst du direkt auf der Karte, auch **Steuer** und eigene. Mit **Übernehmen** ist die Buchung fertig eingetragen, vorher zählt sie nicht. Die Kategorie merkt sich die App für das nächste Mal. **Ändern** brauchst du nur noch für Name, Tag oder Betrag. Steht ein gleicher Betrag schon in der Liste, etwa vom Kassenbon, fragt die App nach, statt ihn doppelt einzutragen. Liest du den Kassenbon erst danach ein, ordnet sie ihn der übernommenen Buchung zu. Passt eine Buchung zu einem festen Posten wie der Miete, bestätigst du damit den Posten.

**Grenzen:** Es kommt nur an, was die ING-App meldet, und erst ab dem Einschalten. Die ING veröffentlicht nicht, wie ihre Meldungen genau lauten. Versteht die App eine nicht, zeigt sie dir den Text. Du trägst die Ausgabe dann von Hand ein und kannst den Wortlaut kopieren, damit wir die Erkennung verbessern.

**Was der Zusatz sieht:** Android erlaubt den Zugriff nur auf die Meldungen aller Apps zusammen. Der Zusatz verwirft alles, was nicht von der ING-App kommt, sofort und ungelesen. Er hat keine Berechtigung für das Internet und gibt Buchungen nur an die Familien-App weiter. Von der ING speichert er keine TAN-Meldungen und Freigaben, keinen Kontostand und keine Kontonummern, die er erkennt. Deinstallierst du ihn, ist alles wieder gelöscht.

### Kassenbon aufnehmen

Tippe oben auf **Scannen**, dann **Kassenbon**. Das geht für jeden Einkauf.

1. **Bon filmen:** Halte die Kamera so nah über den Anfang, dass der Bon die Breite füllt. Erkannte Preise erscheinen im Bild, die Posten darunter. Mit dem Häkchen bestätigst du jeden einzeln, mit dem Kreuz verwirfst du ihn, Name und Preis lassen sich antippen und ändern. **Alle bestätigen** geht auch.
2. **Langer Bon:** Geh langsam nach unten und halt kurz an. Zwei oder drei Zeilen vom vorigen Abschnitt sollten im Bild bleiben. Die App zeigt, wie viel bis zur Summe noch fehlt, und meldet, wenn alles passt.
3. **Lieber ein Foto?** Auch das geht, ebenso das Eintippen von Hand.
4. **Kategorie antippen:** zum Beispiel Wocheneinkauf, Drogerie & Kosmetik, Kleidung, Geschenke oder Unternehmungen. Die App schlägt eine vor und merkt sich deine Wahl für das Geschäft. **Für die Steuer** tippst du zusätzlich an.
5. **Etwas anderes dabei?** Haken beim Posten weg, dann bekommt der Rest eine eigene Kategorie.

**Kein Kassenbon vorhanden:** Das wählst du beim Eintragen an. Auch dann gehört eine Kategorie dazu.

**Aufheben für Umtausch oder Garantie:** Setz den Haken. Die App schlägt eine Frist vor: beim Umtausch die vom Bon oder 14 Tage, bei Garantie zwei Jahre. Prüf sie, denn den Umtausch regelt jedes Geschäft selbst. Dazu kannst du eintragen, wo der Bon liegt. Unter **Mehr**, **Aufgehobene Bons** steht alles nach Frist, und die App erinnert dich vorher.

**Foto behalten:** Auf Wunsch bleibt ein Foto vom Bon, nur auf dem Gerät, mit dem du es gemacht hast.

**Rabatte:** Zeilen wie „Lidl Plus Rabatt −0,68“ oder der gesenkte Preis bei H&M zählt die App je Bon zusammen. Die Posten behalten ihren Preis vom Bon, als Ausgabe zählt, was du bezahlt hast. Nimmst du Posten heraus, teilt sie den Rabatt anteilig auf.

### Wofür ausgegeben: Diagramme

Unter **Mehr**, **Wofür ausgegeben?** siehst du Monat, Jahr oder zwölf Monate nach Kategorie, im Verlauf und nach Geschäft. Oben wählst du alle, eine Person oder **Gemeinsam**. Ohne Auswahl zeigen Farben, wer was ausgegeben hat. Tippe auf eine Kategorie, dann stehen darunter ihr Verlauf und die Einträge. Unten steht alles als Tabelle, auch zum Speichern.

**Wocheneinkauf und Lebensmittel** sind zwei Kategorien. Ein Budget für Lebensmittel zählt den Wocheneinkauf mit, solange er kein eigenes Budget hat.

### Frühere Ausgaben sortieren

Unter **Mehr**, **Ausgaben sortieren** fasst die App alles, was du noch nicht selbst zugeordnet hast, nach Geschäft zusammen und schlägt eine Kategorie vor. **Passt** gilt für die ganze Gruppe und für künftige Einkäufe dort. Einzelne Einträge ordnest du darunter anders zu. **Letzten Schritt zurücknehmen** macht es rückgängig.

Darunter steht, was in der Speisekammer vermutlich kein Essen ist. Mit einem Tipp kommt es heraus und beim nächsten Bon nicht wieder hinein. Deine Ausgaben ändern sich dadurch nicht.

Einige Kategorien haben neue Namen, etwa **Imbiss & Restaurant** statt Essen gehen. Frühere Einträge ordnet die App selbst um. Aus **Auto & Bahn** sind **Auto & Tanken** und **Bus & Bahn** geworden: Ein altes Budget dafür gilt jetzt nur für Auto & Tanken.

### Posten nachtragen

Zu jeder Ausgabe kannst du später einzelne Posten ergänzen, auch zu importierten. Tippe auf die Ausgabe und dann auf **Posten**. Dort schreibst du Posten von Hand dazu oder tippst auf **Kassenbon scannen**. Der Betrag der Ausgabe bleibt, wie er ist. Steht auf dem Bon ein anderer, sagt die App es, und du übernimmst ihn mit **Betrag vom Bon nehmen**.

### Digitale Kassenbons

Unter **Mehr**, **Kassenbons** liest die App bis zu 100 Dateien auf einmal: Bildschirmfotos, Fotos von Papierbons, PDF, Text und gespeicherte Mails (.eml).

**Viele Papierbons auf einmal:** Fotografiere jeden Bon einzeln und glatt, so nah, dass er das Bild füllt. Quer oder auf dem Kopf ist in Ordnung, die App dreht das Bild selbst. Wähl dann alle Fotos zusammen aus. Pro Foto braucht das Handy einige Sekunden. Ein langer Bon darf auf mehrere Fotos verteilt sein, mit ein paar gemeinsamen Zeilen.

**Bons von Claude lesen lassen:** Hat Claude mehrere Bons in einer Antwort oder Datei zusammengestellt, füg alles auf einmal ein oder wähl die Datei aus. Die App macht daraus einzelne Bons zum Prüfen.

**Aus Lidl Plus:**

1. Öffne in Lidl Plus den Kassenbon und mach ein Bildschirmfoto. Ist er länger als der Bildschirm, mach mehrere und lass jedes Mal zwei oder drei Zeilen vom vorigen Bild stehen. Kann dein Handy lange Bildschirmfotos, reicht eines.
2. Wiederhole das für alle Bons, der Reihe nach.
3. Tippe in der Familien-App auf **Dateien wählen** und nimm alle Bilder zusammen. Auf Android kannst du sie auch in der Galerie markieren, auf **Teilen** tippen und **Familie** wählen.

Die App setzt zusammengehörende Bilder zu einem Bon zusammen und sucht zu jedem Bon die passende Ausgabe. Du prüfst die Liste:

- **Gibt es die Ausgabe schon,** kommen nur die Posten dazu. Der Betrag zählt nicht doppelt.
- **Gibt es sie nicht,** trägt die App den Bon als neue Ausgabe ein.
- **Falsch zusammengesetzt?** Dafür gibt es **Bilder trennen** und **Gehört zum Bon darüber**.
- Ergeben die Posten nicht die Summe, steht es dabei. Dann fehlt meist ein Bild, oder ein Preis ist falsch gelesen.

Gespeichert wird erst, wenn du auf **übernehmen** tippst. Das lässt sich direkt danach zurücknehmen. Die Bilder selbst speichert die App nicht.

### Scannen und fotografieren

Der Knopf **Scannen** steht oben auf jeder Seite, auf schmalen Handys nur als Kamera, und als Erstes unter **Mehr**. Dort wählst du, wohin es geht: Kassenbon, Einkauf ohne Kassenbon und digitale Kassenbons (Abschnitt 6), Produkte für die Speisekammer (Abschnitt 7) oder Sachen fürs Inventar (Abschnitt 9).

## 7. Speisekammer

Unter **Essen**, oben auf **Speisekammer**.

1. **Bon scannen:** Kassenbon filmen oder glatt hinlegen und fotografieren, Vorschläge prüfen. Name, Menge und Ort lassen sich ändern, Haken weg heißt: nicht übernehmen. Korrekturen merkt sich die App für den nächsten Bon. Auf Wunsch trägt sie die Summe gleich als Ausgabe ein, und Gekauftes hakt sie auf der Einkaufsliste ab.
2. **Zerknitterter Bon:** auf **Auftrag kopieren** tippen, das Foto mit dem Auftrag an Claude schicken und die Antwort in der App einfügen.
3. **Etwas verbraucht:** Produkt antippen, Grund wählen (gegessen, gekocht, war schlecht, ausgelaufen, sonst verloren) und Menge eintragen. Unter **Zuletzt verwendet** lässt sich das zurücknehmen.
4. **Gekocht:** Zutaten und Mengen wählen, dann eintragen, wer wie viel gegessen hat, zum Beispiel 40 % oder 1/3. Von 2000 kcal sind 40 % also 800 kcal. Der Rest bleibt in der Speisekammer, bis ihn jemand isst oder wegwirft.
5. **Gegessen** zeigt die ungefähren Kalorien jeder Person pro Tag.

**Schon vorhandene Sachen:** auf **Produkt scannen** tippen. Beim ersten Mal fragt die App, womit du scannen möchtest. Sie merkt sich die Wahl, und du kannst sie im selben Fenster jederzeit wechseln.

- **Kamera dieses Geräts:** Halte die Kamera über den Barcode, eins nach dem anderen.
- **Ohne Barcode:** Halte die Kamera auf die Sache und tippe auf **Ohne Barcode erkennen**, oder tippe auf **Foto machen**. Die App schlägt bis zu fünf Begriffe vor, zum Beispiel Klopapierrollen. Tippe den richtigen an oder schreib ihn hin. Das Foto bleibt dabei auf dem Gerät.
- **Mit Google Lens suchen:** Kennt die App die Sache nicht, gibst du das Foto damit an Google. Das Ergebnis siehst du dort und trägst den Namen dann selbst ein, denn Google gibt ihn nicht an andere Apps zurück.
- **Externes Tool:** Auf Android öffnest du hier die Scanner-App **ScanBridge**, falls sie installiert ist, und gehst nach dem Scannen mit **Zurück** wieder in die Familien-App. Handscanner mit Bluetooth oder USB schreiben die Nummer direkt in das Feld. Du kannst auch ein vorhandenes Bild auswählen.

Die App sucht die Nummer online und schlägt Name, Packungsgröße, Kalorien und Ort vor. Prüf die Liste, trag bei Bedarf das Haltbarkeitsdatum ein und speichere. Dasselbe Produkt zweimal gescannt zählt als zwei. Was die Suche nicht kennt, trägst du einmal ein, danach merkt es sich die App. Die Suche lässt sich im selben Fenster abschalten.

Trägst du ein Haltbarkeitsdatum ein, erinnert die App rechtzeitig. Auf dem Bon steht es nicht.

### Essensplan einlesen

Unter **Essen** auf **Essensplan einlesen** tippen, die Datei von Claude wählen oder die ganze Antwort einfügen, dann **Übernehmen**. Mahlzeiten, Rezepte und Einkauf dürfen zusammen in einer Datei stehen. In der Android-App geht es auch aus einer anderen App über **Teilen** und **Essensplan in Familie**.

- **Habt ihr das noch?** Hier steht, was der Plan als vorhanden annimmt. Tippe an, was fehlt, dann kommt es auf die Liste.
- **Steht zur selben Zeit schon etwas da,** bleibt beides stehen. Erst mit dem Haken wird eine von Hand eingetragene Mahlzeit ersetzt. Eine neue Fassung desselben Plans ersetzt nur die alte Fassung.
- **Rückgängig** nimmt das ganze Einlesen zurück: Mahlzeiten, Rezepte und Einkaufsliste. Abgehaktes bleibt. Das geht auf dem Gerät, auf dem du eingelesen hast.
- **Felder:** Frühstück, Mittag, Obst, Süßes, Snack, Abend oder ein eigener Name. Pro Feld gehen mehrere Einträge.
- **Varianten:** Der Knopf mit ⇄ schaltet einen Tag um. Die Knöpfe über der Woche schalten alle kommenden Tage des Plans um. Kalorien und offene Einkaufsliste ändern sich mit.
- **Kochtag:** Wird einmal für mehrere Mahlzeiten gekocht, steht am Kochtag **Kochen** mit den Mahlzeiten, für die es reicht. Eingekauft wird nur einmal.
- **Einkaufsliste:** Die App zieht ab, was in der Speisekammer ist, und rechnet Einheiten um. Geschätztes trägt „ca.“. Passt etwas nur vielleicht, bleibt es auf der Liste. Abgelaufenes zählt nicht, und „glutenfrei“ muss auch in der Speisekammer so stehen.
- **Änderst oder löschst du eine Mahlzeit,** passt sich die offene Menge auf der Liste an. Von Hand Eingetragenes und Abgehaktes bleibt.

**Plan aus einem anderen Chat:** Unter **Essensplan einlesen**, **Format für andere Chats** kopierst du die Formatbeschreibung für Claude. Dieselbe Beschreibung steht in [FORMAT-ESSENSPLAN.md](FORMAT-ESSENSPLAN.md).

**Beide Handys aktualisieren:** Ein Handy mit älterer Version zeigt Obst und Süßes als Snack und verliert nichts. Ändert es dort eine Mahlzeit, passt sich die Einkaufsliste nicht an.

### Rezepte

Unter **Essen**, oben auf **Rezepte**. Beide Handys sehen dieselben Rezepte.

- **Mengen bei jedem Schritt:** Über jedem Schritt steht, was du dafür brauchst und wie viel. Kommt eine Zutat in mehreren Schritten vor und das Rezept nennt keine Teilmenge, steht dort „insgesamt“.
- **Stimmt eine Menge nicht?** Die App erkennt die Zutaten am Wortlaut und kann sich irren. Tippe unten auf **Mengen je Schritt ändern** und dann beim Schritt auf **Mengen ändern**.
- **Portionen:** Mit **−** und **+** rechnet die App alle Mengen um, auch die im Text. Zeiten und Formgröße bleiben gleich.
- **Beim Kochen:** Tippe auf die Nummer, wenn ein Schritt erledigt ist. In der Android-App bleibt der Bildschirm an, solange das Rezept offen ist.
- **Neues Rezept:** eine Zutat und ein Schritt pro Zeile. Eine Zeile mit Doppelpunkt am Ende, zum Beispiel „Teig:“, beginnt einen Abschnitt. **Fließtext in Schritte teilen** macht aus einem langen Absatz einzelne Schritte.
- **Rezepte einlesen:** Text einfügen oder Dateien wählen (PDF, Text, HTML, JSON), auch mehrere auf einmal. Am besten klappt bei PDF-Dateien die Druckansicht von Chefkoch. Andere PDF-Dateien gehen, wenn „Zutaten“ und „Zubereitung“ als Überschriften darin stehen. Vor dem Eintragen siehst du, was gefunden wurde und welche Datei nicht ging. Unter **Mit Claude gliedern lassen** kopierst du einen Auftrag, mit dem Claude Fließtext in Abschnitte teilt und die Mengen zuordnet.
- **Einkaufen und planen:** **Zutaten einkaufen** setzt die Zutaten auf die Einkaufsliste, **In den Essensplan** trägt das Gericht an einem Tag ein. Ein Gericht aus dem Essensplan behältst du mit **Zum Rezept**.

## 8. Arbeitszeit und Steuer

Unter **Mehr**, **Arbeitszeit**:

1. **Tätigkeitsstätten und Zuhause** aufklappen und eintragen, so viele du brauchst. Je Arbeitsverhältnis gibt es höchstens eine **erste** Tätigkeitsstätte, bei einem zweiten Arbeitgeber legst du noch eine an. Alle anderen festen Einsatzorte sind **weitere** und zählen für die Steuer als auswärts. Tippe auf **Ich bin gerade hier**, wenn du dort bist. Ab dann erkennt die App den Ort.
   Bist du nicht dort, füge stattdessen die Koordinaten aus Google Maps ein.
   **Umzug oder neue Stelle:** den Ort antippen und ändern. Schon eingetragene Arbeitstage behalten Ort und Kilometer. Zieht dein Zuhause um, fragt die App nach dem neuen Arbeitsweg.
2. **Arbeit beginnen** und **Beenden**, auch auf der Seite **Heute**. Die App trägt den Ort selbst ein. Bist du woanders, fragt sie nach Ort, Anlass und Kilometern. Mit **Als Tätigkeitsstätte merken** kennt sie den Ort beim nächsten Mal.
3. **Vergessen?** Mit **Nachtragen** geht es auch später.
   **Was hast du gemacht?** Tippe so viele Tags an, wie passen. Sie sind nach Unterricht, IT, Schulalltag und Weiteres geordnet. Mit **Eigener Tag** und **Dazu** ergänzt du neue. Unter **Womit verbracht?** steht je Tag die Zeit im Monat, ein Tipp darauf filtert die Liste. Ein Eintrag mit mehreren Tags zählt bei jedem ganz.
   **Räume:** In der Gruppe **Räume** tippst du an, wo in der Schule etwas war. Einen neuen Raum trägst du dort mit **Dazu** ein. Räume stehen in der Übersicht für sich und ändern die Zeit je Tätigkeit nicht. Deine Tätigkeitsstätten bleiben davon unberührt.
   **Namen und Farben** änderst du unter **Mehr**, **Arbeit**, **Tätigkeiten und Farben**. Dort steht auch, wie die App ältere Angaben liest: „IT und Unterricht“ gilt als zwei Tags. An den alten Einträgen selbst ändert sich nichts. Was die App nicht erkennt, ordnest du dort einmal zu.
4. **Ankommen und Gehen merken** (nur Android): einschalten und beim Standort **Immer zulassen** wählen. Das Handy meldet sich dann an deinen Arbeitsorten, und du bestätigst die Zeiten. Android prüft den Ort im Hintergrund nur etwa alle 30 Minuten, die Uhrzeit kann also danebenliegen. Genauer ist es, selbst auf **Arbeit beginnen** zu tippen. Zu Hause meldet es sich nicht, denn daheim sein heißt nicht arbeiten. Auf dem Xiaomi braucht die App dafür die Einstellungen aus Abschnitt 2 (Autostart, Akku ohne Beschränkung).

Unter **Mehr**, **Steuer** steht die Jahresübersicht: Arbeitstage mit den üblichen Pauschalen und alle markierten Ausgaben, beides auch als Tabelle für Excel. Steht bei den Fahrten, dass an Tagen die Entfernung fehlt, tippe darunter auf **Entfernung für diese Tage eintragen**. Du gibst sie einmal ein, und sie gilt für alle diese Tage. Tage an einem anderen Ort nimmst du vorher heraus. Am schnellsten markierst du Ausgaben unter **Alle Ausgaben** mit einem Tipp auf **Steuer**. In der Buchung selbst geht es auch, dort mit Anteil und Beleg. Bei Wörtern wie „Toner“ oder „Fortbildung“ schlägt die App die Kategorie vor.

### Tätigkeitsstätten je Person und Strecken

Oben auf der Seite **Arbeitszeit** wählst du die Person. Jede hat eigene Tätigkeitsstätten, ein eigenes Zuhause und einen eigenen Fahrplan. Was du vor Version 1.28 eingetragen hast, gehört danach automatisch dir.

Die Entfernungen zwischen zwei Orten kennt die App nicht von selbst. Trag sie **einmal** ein: Tippe auf einen Ort, dort stehen unter **Einfache Strecken in km** das Zuhause und alle anderen Orte. Sind beide Standorte bekannt, führt ein Link zur Route in Google Maps. Danach rechnet die App jeden Tag selbst aus. Fährst du von zu Hause zur ersten Schule, dann zur zweiten und nach Hause, zählt:

- zur ersten Tätigkeitsstätte **nur ein Weg**, also die halbe Entfernungspauschale,
- für die zweite Schule die Strecke dorthin und von dort nach Hause, je gefahrenem Kilometer.

Passen schon eingetragene Tage nicht dazu, schlägt die App die Berichtigung vor. Die App rechnet nur vor, sie ersetzt keine Steuerberatung.

### Fahrplan: planmäßig wohin

1. Unter **Fahrplan** auf **Regel hinzufügen**: Wochentage, jede Woche oder nur gerade oder ungerade Kalenderwochen, und die Orte der Reihe nach mit Uhrzeit.
2. An Feiertagen und in den Schulferien in Nordrhein-Westfalen ist nichts geplant. Das kannst du umstellen. Eigene freie Tage trägst du unter **Freie Zeit eintragen** ein.
3. Vergangene geplante Tage erscheinen unter **Heute** und auf der Seite. **Durchgehen** zeigt sie, und du sagst: ja, nein oder später. **Ohne deine Bestätigung zählt kein Tag.**

**Mit dem Standort vergleichen** (nur Android): einschalten und beim Standort **Immer zulassen** wählen. Zu geplanten Zeiten und kurz davor und danach sieht das Handy etwa alle 20 Minuten nach. Bist du nicht am geplanten Ort, meldet es sich. Bist du länger an einem Ort, den die App nicht kennt, fragt sie, ob du dort gearbeitet hast. Kann das Handy den Standort nicht bestimmen, gilt das **nicht** als „nicht dort“. Verglichen wird nur auf deinen eigenen Geräten, und nur mit Orten, deren Standort du eingetragen hast. Android kann Messungen verschieben, wenn das Handy lange ruht.

**Ausflüge aus dem Kalender:** Hat ein vergangener Termin den Tag **Schultermine** und klingt nach Ausflug, Fortbildung oder Ähnlichem, oder steht ein fremder Ort dabei, schlägt die App ihn als Arbeit auswärts vor. Eingetragen wird er erst, wenn du zustimmst. Der Tag muss genau so heißen, sonst wählst du ihn auf der Seite aus.

### Kassenbon für die Steuer

Unter **Steuer** den Bon aufnehmen, gefilmt oder als Foto (Abschnitt 6). Die App liest Geschäft, Datum, Posten und Summe auf dem Handy. Der ganze Bon zählt für die Steuer, in die Speisekammer kommt nichts davon.

1. **Posten:** Was die App lesen konnte, steht schon da. Fehlt etwas, schreib es in das nächste freie Feld. Es kommt immer ein neues dazu, auch für lange Bons. Der Preis ist freiwillig. Unter **Zeilen vom Bon übernehmen** tippst du an, was die App lesen, aber nicht zuordnen konnte. Auch später geht das noch: Ausgabe antippen, dann **Posten**.
2. **Prüfen:** Geschäft, Datum, Summe und Preise lassen sich ändern. Ergeben die Posten nicht die Summe, sagt die App es. Dann zählt die Summe auf dem Bon.
3. **Etwas Privates dabei?** Haken weg. Die App zieht den Posten ab und trägt ihn auf Wunsch als normale Ausgabe ein.
4. **Kategorie und Anteil:** Die App schlägt eine Kategorie vor, ohne Hinweis im Text „Arbeitsmittel“. Den Anteil senkst du, wenn du etwas auch privat nutzt.
5. **Schon eingetragen?** Gibt es eine passende Ausgabe, schlägt die App vor, die Posten dort zu ergänzen, damit nichts doppelt zählt. Du kannst auch eine andere wählen.

Das Foto behält die App nur, wenn der Haken gesetzt ist, und nur auf diesem Gerät. Heb den Bon trotzdem auf.

### Vorhandene Daten übernehmen

Unter **Arbeitszeit** oder **Steuer** auf **Importieren** tippen. Termine und Schlafdaten gehen dort auch (Abschnitte 4 und 2). Die App liest nur, deine Dateien bleiben unverändert.

- **Fertige Importdatei (.json):** Datei auswählen, Vorschau prüfen, eintragen.
- **Importdatei für mehrere Personen:** Die Vorschau zeigt je Person Arbeitstage, Ausgaben, Einnahmen und Erstattungen. Du ordnest die Namen einmal euren Personen zu. Was schon da ist, überspringt die App.
- **Excel oder CSV:** Die App schlägt vor, welche Spalte was bedeutet. Zeilen ohne Datum und Uhrzeit gehören zum Eintrag darüber. Orte, die sie nicht kennt, ordnest du einmal zu, auch direkt deinen Tätigkeitsstätten. Hat die Datei mehrere Tabellenblätter mit denselben Tagen, nimm nur eines.
- **IT-Protokolle** (Text oder JSON): auch viele Dateien auf einmal.
- **Andere Dokumentation in Claude:** **Auftrag kopieren**, im passenden Claude-Projekt einfügen, die Antwort in der App einfügen.

Vor dem Eintragen siehst du alles, auch was die App nicht übernehmen konnte. Was mit gleichem Tag und gleicher Uhrzeit schon da ist, überspringt sie. Jeden Import kannst du im selben Fenster **rückgängig** machen. Nachnamen anderer Personen kürzt die App bei Protokollen auf den Anfangsbuchstaben, bei Excel-Tabellen nicht.

## 9. Inventar

Unter **Mehr**, **Inventar**: auf **Scannen oder fotografieren** tippen, die Art wählen (Bücher, Spiele, Werkzeug oder eine eigene), eintragen, wo es steht, und dann scannen wie in der Speisekammer. Bei Büchern findet die App Titel und Autor über die ISBN. Sachen ohne Barcode fotografierst du, die App schlägt Name und Art vor. Mit **Von Hand** trägst du alles selbst ein. Du kannst suchen, einen Wert und Notizen wie „verliehen an …“ ergänzen und alles als Tabelle speichern, zum Beispiel für die Versicherung.

### Zimmerpflanzen

Unter **Mehr**, **Zimmerpflanzen** legst du jede Pflanze mit Name, Art und Standort an. Alles andere kannst du nach und nach ergänzen, zum Beispiel unter **Zustand des Topfs**, ob ein Loch im Boden ist oder die Wurzeln unten herauswachsen.

**Gießen:** Die App schlägt vor, wann du die Erde prüfst. Sie rechnet mit Art, Topf, Licht, Jahreszeit und trockener Heizungsluft. Nach dem Gießen fragt sie, wie die Erde war, und passt den Abstand daran an. War die Erde noch feucht, tippe auf **Noch feucht**.

**Art per Foto bestimmen (Pl@ntNet):** Dafür brauchst du einmal einen kostenlosen Schlüssel.

1. Lege auf [my.plantnet.org](https://my.plantnet.org) ein Konto an.
2. Kopiere dort in deinen Einstellungen den **API-Schlüssel** (API key).
3. Tippe in der App unter **Zimmerpflanzen** auf **Pl@ntNet einrichten** und füge ihn ein. Er bleibt nur auf diesem Handy. Schick ihn niemandem.

Das Foto geht nur an Pl@ntNet, wenn du auf den Knopf zum Bestimmen tippst.

### Etiketten

Bei **Zimmerpflanzen** und **Inventar** auf **Etiketten** tippen, Größe wählen und drucken. Es gibt gängige A4-Bögen (vergleiche die Maße auf der Packung) und einzelne Etiketten in eigener Größe für Etikettendrucker.

- Drucke in **tatsächlicher Größe (100 %)** und probiere es zuerst auf normalem Papier mit **Rahmen mitdrucken**.
- Für Topfböden eignen sich wetterfeste Folienetiketten und ein Laserdrucker.
- Ab etwa 21 mm Höhe liest sich der Code am leichtesten. Die 10 mm hohen gehen auch, das Handy muss dann nah heran.

**Scannen:** Oben auf **Scannen**, **Etikett aus dieser App**. Es öffnet sich genau diese Pflanze oder Sache. Der Code ist ein QR-Code. Handscanner müssen deshalb QR-Codes (2D) lesen können, einfache Strichcode-Scanner nicht. Im Code steht nur eine Kennung wie FAM-7K3PQ2, keine Namen.

## 10. Freunde und Familie

Unter **Mehr**, **Freunde und Familie** legst du Personen an und trägst ein, alle wie viele Tage ihr Kontakt haben wollt und wie oft ihr euch sehen möchtet. Nach einem Telefonat tippst du auf **Gesprochen**. Ist es zu lange her, steht es auf der Seite **Heute**, nach einer vollen Arbeitswoche weiter oben. Unter **Wer hält Kontakt?** legst du fest, ob das für euch alle gilt oder nur für eine Person.

## 11. Auto

Unter **Mehr**, **Auto** legst du ein Auto an und trägst ein, wann Hauptuntersuchung, Inspektion, Reifenwechsel oder ein Werkstatttermin anstehen. Die App zeigt, wie viele Monate oder Tage noch bleiben, und schreibt den Termin auf Wunsch in den Google Kalender. Tippst du auf **Erledigt**, trägt sie den nächsten Termin und auf Wunsch die Kosten ein.

Darunter stehen alle Autokosten des Jahres nach Art, zum Beispiel Tanken, Versicherung und Werkstatt. Ausgaben, die nach Auto klingen, schlägt die App dort vor. Versicherung und Kfz-Steuer trägst du als festen Posten ein und bestätigst jede Zahlung.

## 12. Sicherung nach OneDrive

Das geht am Computer mit Chrome oder Edge. OneDrive muss dort eingerichtet sein.

1. Leg in OneDrive einen eigenen Ordner an, zum Beispiel „Familien-App“.
2. Öffne <https://kullukschan.github.io/zyklus/familie/> und verbinde die App mit dem Familien-Code, falls noch nicht geschehen.
3. Geh auf **Mehr**, **Sicherung**, **Ordner wählen**, such den Ordner aus und erlaube das Speichern. Am besten wählst du „Bei jedem Besuch erlauben“.

4. Unter **Was soll gesichert werden?** ist alles angehakt. Nimm weg, was du nicht möchtest, und tippe auf **Jetzt sichern**.

Die App legt Unterordner an, zum Beispiel Geld, Steuer, Arbeit, Auto, Inventar, Gesundheit, Kalender und Listen. Darin liegen Tabellen (`.csv`, öffnen sich in Excel) und lesbare Textdateien, getrennt nach dir, der anderen Person und gemeinsam. Im Ordner **Sicherung** liegen die Dateien, aus denen du Verlorenes zurückholen kannst.

**Private Angaben freigeben:** Schlaf, Tagesprotokoll, Sport, Körperdaten, Rauchfrei, Reaktionstest, Zyklus, private Jubiläen und genaue Arbeitsorte liegen nur auf dem Handy. Damit sie am Computer ankommen, tippst du einmal **auf deinem Handy** unter **Mehr**, **Sicherung** auf **Für meinen Computer**. Sie werden verschlüsselt übertragen. Jede Person entscheidet das auf ihrem eigenen Gerät. Hattest du schon vor Version 1.21 für die ganze Familie freigegeben, sind **Sport und Körperdaten** und **Sportstrecken** dort zunächst aus.

**Tonaufnahmen:** auf dem Handy unter **Mehr**, **Sicherung**, **Tonaufnahmen sichern**. Alle Aufnahmen kommen in eine ZIP-Datei, nach Nächten geordnet und überall abspielbar. Wähle als Ort OneDrive, falls dein Handy es anbietet. Sonst speichere sie unter Downloads und lade sie in der OneDrive-App hoch. Beim nächsten Mal genügt **Nur neue sichern**.

**Ältere Termine** kommen mit, wenn du auf **Jetzt sichern** tippst, bis zu zehn Jahre zurück. Von selbst erneuert die App nur die Termine rund um heute.

Gesichert wird, wenn du auf **Jetzt sichern** tippst, und danach einmal am Tag von selbst, sobald du die App am Computer öffnest und der Browser den Ordner dauerhaft freigegeben hat. Die Dateien werden dabei neu geschrieben, eigene Notizen gehören deshalb in andere Dateien. Fremde Dateien ändert die App nicht, und sie löscht nichts.

### Vom Handy über das Fotoalbum

So kommt alles vom Handy oder Tablet nach OneDrive, auch Tonaufnahmen und Fotos von Kassenbons, ohne dass der PC dabei an sein muss. Die OneDrive-App lädt von selbst nur Bilder hoch. Deshalb legt die Familien-App ihre Dateien mit Bild-Endung in ein eigenes Album. Das braucht Android 10 oder neuer.

| Name beginnt mit | Inhalt | Ziel im Sicherungsordner |
|---|---|---|
| `TON_` | Tonaufnahme | `Schlaf - <Name>\Aufnahmen`, wieder als `.wav` |
| `BON_` | Foto vom Kassenbon | `Kassenbons` |
| `DAT_` | alle übrigen Bereiche in einem Paket, von Geld bis Zeitachse, höchstens einmal am Tag und nur, wenn sich etwas geändert hat | dieselben Unterordner wie oben |

**Einmal am Handy und am Tablet:** **Mehr**, **Sicherung**, **Einschalten**. Danach in der OneDrive-App auf das Kontosymbol, **Einstellungen**, **Kamerasicherung**, **Sichern von Geräteordnern** und dort **Familien-App** einschalten.

**Einmal am PC:** Wähl unter **Mehr**, **Sicherung** erst den Sicherungsordner und dann unter **Vom Handy einsortieren** den Ordner **Bilder\Eigene Aufnahmen**. Erlaube beides „Bei jedem Besuch“. Nimm den PC auch unter **Meine Geräte** dazu, wenn du das am Handy nutzt. Das Datenpaket ist dann verschlüsselt, und nur deine eigenen Geräte können es öffnen.

Danach sortiert der PC von selbst ein, solange die App dort im Browser offen ist. Er fasst nur Dateien mit diesen drei Kennungen an, prüft ihren Inhalt und liest die Kopie zur Kontrolle zurück. Erst dann verschwindet die Datei aus **Eigene Aufnahmen**, und das Handy räumt sein Album auf, sobald es davon erfährt. Dafür geht eine kurze Prüfsumme über die Google-Tabelle, der Inhalt nicht.

**In der App selbst** bleiben Aufnahmen und Bonfotos zwei Monate. Danach nimmt die App sie vom Gerät, aber nur, wenn der PC sie bestätigt hat. Alles andere bleibt.

**Mehrere Geräte:** Handy und Tablet nutzen denselben Ordner. Vier Zeichen im Dateinamen stehen für das Gerät, nichts überschreibt sich. Bei gemeinsamen Daten gilt der neuere Stand. Sind die Geräte nicht unter **Meine Geräte** verbunden, bekommen die privaten Angaben des zweiten Geräts eigene Dateien mit dem Zusatz „(Gerät …)“.

**Gut zu wissen:** Im Album sind Aufnahmen und Bonfotos unverschlüsselt, und Apps mit Zugriff auf deine Fotos können sie sehen. Das Datenpaket ist nur mit **Meine Geräte** verschlüsselt. Sichere das Album nicht zusätzlich in Google Fotos.

Die Dateien sind **nicht verschlüsselt** und liegen mit OneDrive auch bei Microsoft. Wer den Ordner sehen darf, kann Geldbeträge und Gesundheitsangaben lesen. Teile ihn also nur bewusst.

## 13. Erinnerungen, To-dos und Überblick

**Vor Terminen:** Im Termin wählst du bis zu zwei Erinnerungen und unter **Für wen**, ob er dir, der anderen Person oder euch beiden gehört. Erinnert wird, wem er gehört. Bei Auto-Fristen geht es genauso.

**Ohne Termin:** **Mehr**, **Erinnerungen**, **Neue Erinnerung**. Einmal, täglich, an bestimmten Wochentagen, monatlich, jährlich, in eigenem Abstand oder an einzelnen Tagen.

**To-dos:** Schreib unter **Listen**, **To-dos**, was zu tun ist, und tippe auf eine Frist. **Kurzfristig** heißt bis heute Abend, ab 20 Uhr bis morgen. **Mittelfristig** heißt bis Sonntag, am Sonntag selbst bis zum nächsten. **Langfristig** heißt bis Monatsende, in den letzten sieben Tagen bis zum Ende des nächsten Monats. Über **Eigenes** wählst du Datum und Person selbst.
Die App erinnert am Vortag um 18 Uhr, am letzten Tag um 10 und 18 Uhr und einmal am Tag danach um 10 Uhr, bei Fristen ab zwei Wochen auch eine Woche vorher. Ein To-do, das du nach 18 Uhr für denselben Tag anlegst, meldet sich um 21 Uhr. Nach dem Abhaken kommt nichts mehr. To-dos ohne Frist erinnern nicht, sie stehen nur im Überblick.

**Überblick:** Sonntags um 16 Uhr meldet sich das Handy mit der nächsten Woche, die Uhrzeit änderst du unter **Erinnerungen**. Jederzeit geht es über **Heute**, **Überblick und Vorlesen**: Zahl der Tage und Person wählen, **Vorlesen** tippen. Der Ton kommt über angeschlossene Kopfhörer.

**Was auf welchem Gerät geht**

| Gerät | Erinnerungen |
|---|---|
| Xiaomi mit Familie.apk | auch bei geschlossener App. Einträge von anderen Geräten holt es etwa stündlich und beim Öffnen |
| iPhone mit der Web-App, Computer | nur, solange die App offen ist |

Auf dem Xiaomi brauchst du dafür Autostart und **Akku ohne Beschränkung** aus Abschnitt 2. Mit **Probe in 10 Sekunden** unter **Erinnerungen** kannst du es prüfen.

**Nicht doppelt:** Google Kalender erinnert nach seiner eigenen Voreinstellung zusätzlich. Mit dem neuen `Code.gs` (Abschnitt 1, „Neue Fassung einspielen“) schaltet die App das bei Terminen ab, für die du hier eine Erinnerung gewählt hast. Ohne das neue `Code.gs` schaltest du die Mitteilungen der App Google Kalender auf dem Xiaomi aus.

**iPhone über Google Kalender:** Mit dem neuen `Code.gs` kannst du unter **Erinnerungen** den Haken **Google Kalender soll auch erinnern** setzen. Dann meldet die App Google Kalender auf dem iPhone die Termine zur gewählten Zeit. Schalte ihre Mitteilungen dafür auf dem Xiaomi aus. To-dos und freie Erinnerungen gehen so nicht.

**Jubiläen:** Unter **Mehr**, **Jubiläen** trägst du beliebige Anlässe mit Datum ein. Die App zählt mit und meldet sich an runden Tagen und Jahrestagen. Mit **Nur für mich** bleibt ein Jubiläum auf deinem Gerät.

### Sprachknopf

Auf jeder Seite liegt ein kleiner Mikrofonknopf. Du kannst ihn verschieben, er bleibt dort.

1. Antippen und sprechen, entweder in einem Satz oder in zwei Schritten: erst „Steuer“, dann „Ausgabe, Name, 30 Euro, Schule, Zeichenmaterial“.
2. Die App füllt den passenden Eintrag aus. **Gespeichert wird er erst, wenn du ihn bestätigst.**

Es geht für Steuer, Ausgaben und Einnahmen, Termine, To-dos, Erinnerungen, Einkauf, Essen, Haushalt, Arbeitszeit und Pflanzen, zum Beispiel „Termin Zahnarzt am Dienstag um halb vier“ oder „Einkauf Milch, Brot und Butter“. Statt zu sprechen, kannst du auch tippen.

**Wohin geht deine Stimme?** Kann das Gerät Deutsch selbst erkennen, bleibt alles darauf. Auf Android lädt es dafür einmal ein Sprachpaket. Geht das nicht, nennt dir die App vor der ersten Aufnahme den Dienst, der den Ton bekäme, und fragt nach. Den Text wertet immer die App auf dem Gerät aus.

Unter **Mehr**, **Sprachknopf** blendest du den Knopf aus, änderst den Weg der Aufnahme und trägst ein, wie Namen beim Sprechen noch geschrieben werden, wenn einer oft falsch ankommt.

## 14. Was ist wo gespeichert?

| Daten | Ort |
|---|---|
| Termine und To-dos mit Frist | euer Google Kalender |
| Tags und Farben | Google-Tabelle „Familie – Daten“. Was ausgeblendet ist, merkt sich jedes Gerät selbst |
| Einkauf, To-dos, Essen, Haushalt, Freunde und Familie, Geld, Speisekammer, Inventar, Pflanzen, Auto, Erinnerungen, Jubiläen, gegessene Kalorien, Arbeitszeiten mit Ortsnamen | Google-Tabelle „Familie – Daten“ in deinem Konto |
| Zyklus, Schlaf, Schritte, Sport, Sportstrecken, Körperdaten, Tagesprotokoll, Rauchfrei, Reaktionstest, private Jubiläen | nur auf dem jeweiligen Gerät. Mit **Meine Geräte** auch auf deinen anderen, verschlüsselt über die Google-Tabelle |
| davon Freigegebenes | verschlüsselt in der Tabelle, lesbar nur auf euren Geräten. Nach der Freigabe für die Sicherung auch lesbar im Sicherungsordner |
| Tätigkeitsstätten (Name, Strecken) und Fahrplan je Person | eure Google-Tabelle, alle verbundenen Handys sehen sie |
| Standortvergleich zum Fahrplan | nur auf dem jeweiligen Gerät, mit **Meine Geräte** auch auf deinen anderen (verschlüsselt), wird nach 14 Tagen gelöscht. Koordinaten merkt es sich nur bei unbekannten Orten |
| genaue Standorte der Arbeitsorte | nur auf dem jeweiligen Gerät, mit **Meine Geräte** auch auf deinen anderen (verschlüsselt), außer du gibst sie für die Sicherung frei |
| Zeitachse (besuchte Orte und ihre Namen) | auf dem Gerät, das aufzeichnet oder einliest. Mit **Meine Geräte** auch auf deinen anderen, verschlüsselt über die Google-Tabelle. Ist der PC dabei, auch lesbar im Sicherungsordner. Rohe Messpunkte bleiben auf dem Handy und werden nach dem Auswerten gelöscht |
| Karte und Namensvorschläge in der Zeitachse | kommen beim Öffnen eines Orts vom Bundesamt für Kartographie und Geodäsie und von OpenStreetMap-Diensten, die dabei die ungefähre Gegend und deine Internetadresse erfahren. Abschaltbar |
| Schlüssel zum Schalten von Lampen und Steckdosen | nur auf dem gekoppelten Handy und in der Schaltzentrale zu Hause. Die Google-Tabelle, Claude und die Sicherung bekommen ihn nicht |
| Namen von Lampen und Steckdosen | in der Schaltzentrale, eigene Namen in der Google-Tabelle, der letzte Stand auf dem jeweiligen Gerät |
| Meldungen der ING-App | nur auf dem Handy, bis du sie übernimmst oder verwirfst. Übernommenes steht wie jede Ausgabe in der Google-Tabelle |
| Sicherung | in dem Ordner, den du am Computer freigibst, zum Beispiel in OneDrive |
| Tonaufnahmen | auf dem Handy, in den ZIP-Dateien, die du selbst speicherst, und mit der Sicherung über das Fotoalbum im Album, in OneDrive und im Sicherungsordner. Nach zwei Monaten dann nur noch dort |
| Nummern gescannter Barcodes | gehen bei der Online-Suche an Open Food Facts, bei Büchern an die Deutsche Nationalbibliothek und Open Library, ohne Namen oder Familiendaten |
| Fotos von Gegenständen | werden auf dem Gerät erkannt und nicht gespeichert. Nur wenn du auf **Mit Google Lens suchen** tippst, geht das Foto an Google |
| Fotos zum Bestimmen von Pflanzen | gehen nur an Pl@ntNet, wenn du es antippst. In der App bleibt ein kleines Vorschaubild |
| Fotos und Videos von Kassenbons | werden auf dem Gerät gelesen. Das Video wird nie gespeichert, ein Foto nur mit deinem Haken und nur auf diesem Gerät. In die Sicherung kommt es nur über das Fotoalbum (Abschnitt 12) |
| Bildschirmfotos und PDF von Kassenbons | werden auf dem Gerät gelesen und nicht gespeichert |
| Aufnahme beim Sprachknopf | wird nicht gespeichert. Bleibt auf dem Gerät oder geht, nur nach deiner Zustimmung, an den Dienst, den die App nennt, etwa Google, Microsoft oder Apple |

Den Zyklus gibt jede Person selbst frei: gar nicht, nur als Hinweis „könnten anstrengendere Tage kommen“ oder mit Phase. Claude bekommt über die direkte Verbindung weder Gesundheitsdaten noch Geldbeträge, Arbeitszeiten, gegessene Kalorien oder das Inventar. Den Vorrat selbst kann Claude sehen, um passend zu planen.

Was nur auf dem Handy liegt, ist weg, wenn du die App löschst oder das Handy verlierst. Für Schlaf, Schritte, Tagesprotokoll, Rauchfrei und Reaktionstest sorgt die Freigabe für die Sicherung vor (Abschnitt 12). Von Hand geht es unter **Rückblick**, für den Zyklus auf seiner Seite. Handy verloren? Führe im Google-Teil die Funktion **neuerFamiliencode** aus und verbinde die anderen Geräte neu.

## 15. Wie genau ist das?

- **Schlafdauer** ist eine brauchbare Schätzung, **Schlafphasen** sind nur grob. Das gilt für jede App, die neben dem Bett misst, auch für Sleep Cycle: In einem Vergleich mit dem Schlaflabor stimmten dessen Phasen nur in knapp der Hälfte der Zeit ([Studie, 12 Nächte](https://pmc.ncbi.nlm.nih.gov/articles/PMC6806072/)).
- **Geräusche** ordnet die App nur als Vorschlag ein. In einem Test mit 1.440 kurzen Aufnahmen stimmte der erste Vorschlag bei 85 von 100. Das waren klare Einzelgeräusche, nachts ist es schwieriger.
- **Gießabstände** sind Startwerte. Verlässlich ist nur die Erde: vor dem Gießen immer fühlen.
- Schlafen zwei Personen im Bett, zählt die App auch Bewegung und Schnarchen der anderen.
- **Zyklus-Hinweise** sind Rechnungen aus früheren Zyklen, keine Diagnose und keine Verhütung.
- **Kalorien** sind Richtwerte je Lebensmittel mal geschätzter Anteil. Als grobe Orientierung taugt das, zum genauen Zählen nicht. Den Wert von der Packung kannst du beim Produkt eintragen.
- **Gegenstände auf Fotos:** Die App kennt gut 440 alltägliche Dinge. In einem Test mit 612 Fotos stand das Richtige bei 88 von 100 unter den ersten drei Vorschlägen. Am besten klappt es mit einer einzelnen Sache vor ruhigem Hintergrund. Marken und genaue Modelle erkennt sie nicht.
- **Sport:** Strecke und Tempo kommen vom GPS und schwanken zwischen Häusern und im Wald. Höhenmeter misst die App über den Luftdruck, wenn das Handy einen Sensor dafür hat, sonst grob über GPS. Kleine Wellen zählen nicht mit. Kalorien sind aus Sportart, Tempo, Dauer und Gewicht geschätzt und enthalten den Ruheumsatz. Sie können leicht um ein Viertel danebenliegen. Grundlage ist das [Compendium of Physical Activities 2024](https://pacompendium.com/).
- **Kassenbons:** Bei Bildschirmfotos liest die App meist sauber, bei Fotos von Papier bleibt etwa jeder zehnte Posten falsch oder fehlt, bei zerknittertem mehr. Prüf vor dem Übernehmen Datum und Summe.
- **Steuer:** ein Überschlag mit den Pauschalen, Stand Dezember 2026, keine Steuerberatung. Ob etwas zählt, entscheidet das Finanzamt.

## 16. Lampen und Steckdosen

Unter **Mehr**, **Lampen und Steckdosen** schaltest du WLAN-Lampen und -Steckdosen an und aus, zu Hause und unterwegs. Lampen lassen sich dort auch dimmen und von warm bis kalt einstellen. Farblampen haben zusätzlich Farbfelder und einen Regler für den Farbton. **Weiß** stellt sie zurück. Farben brauchen auf dem alten Handy die Schaltzentrale ab Version 0.3. Tippe auf einen Namen, um ihn zu ändern oder das Gerät auf **Heute** zu zeigen.

Dafür muss zu Hause das alte Handy mit der App **Schaltzentrale** laufen, ab deren Version 0.2. Wie du sie einrichtest, steht in ihrer eigenen Anleitung.

Das geht nur in der **Android-App** der Familie, ab Version 1.47. Im Browser und auf dem iPhone geht es nicht, weil der Vermittler [keine Befehle von Webseiten annimmt](https://docs.ntfy.sh/publish/#publishing-from-a-website).

### Koppeln (einmal für jedes Handy)

1. Öffne auf dem alten Handy die **Schaltzentrale**, tippe unten auf **Familie-App koppeln** und dann auf **Handy koppeln**. Dort erscheint ein QR-Code.
2. Öffne auf deinem Handy die Familie-App, **Mehr**, **Lampen und Steckdosen**, und tippe auf **Code scannen**. Halte die Kamera davor oder tippe die 20 Zeichen ab.

Der Code gilt zehn Minuten und nur für ein Handy. Für das nächste Handy lässt du dir einen neuen anzeigen.

### So läuft ein Befehl

Familie-App, Vermittler im Internet, Schaltzentrale, Gerät. Google und Tuya sind nicht beteiligt, am Google-Teil ändert sich nichts.

- **Kein offener Router:** Dein Handy und die Schaltzentrale melden sich beide selbst beim Vermittler. Am Router gibst du nichts frei.
- **Verschlüsselt:** Vermittler ist der freie Dienst [ntfy.sh](https://ntfy.sh). Er bekommt nur verschlüsselte Päckchen und die Anweisung, sie nicht aufzuheben. Er sieht, wann etwas gesendet wird und von welchem Internetanschluss, aber nicht, was.
- **Nur eure Handys:** Jedes gekoppelte Handy hat einen eigenen Schlüssel. Er liegt nur auf diesem Handy und in der Schaltzentrale, nicht im Abgleich und nicht in der Sicherung. Der Familiencode allein reicht zum Schalten nicht.
- **Nicht wiederholbar:** Ein Befehl gilt nur eine Minute und nur einmal.
- **Handy verloren:** Entferne es in der Schaltzentrale unter **Familie-App**. Danach kann es nicht mehr schalten.

### Grenzen

- Ist das alte Handy aus oder dein Internet zu Hause gestört, geht das Schalten hier nicht. In der Schaltzentrale selbst geht es ohne Internet weiter, und der Knopf am Gerät geht immer.
- Der Vermittler nimmt 250 Nachrichten am Tag je Internetanschluss an. Einmal Schalten braucht zwei. Zu Hause zählen dein Handy und das alte zusammen. Ist die Grenze erreicht, sagt es dir die App.
- Geschaltet werden nur Lampen und Steckdosen. Schlösser, Tore, Heizungen und Kameras bietet die Schaltzentrale nicht an.
- Am Google-Teil ändert sich für Lampen und Steckdosen nichts.

