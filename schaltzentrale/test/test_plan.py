"""Prüft Timer, Uhrzeiten und Zufallsmodus mit nachgebauten Geräten und vorgestellter Uhr. Braucht dasselbe wie test.py.
Aufruf: JSON_JAR=pfad/json.jar python3 test/test_plan.py"""
import glob, os, subprocess, sys, tempfile, time
from nachbau import *

os.chdir(os.path.dirname(os.path.abspath(__file__)) + "/..")
jar, ziel = os.environ["JSON_JAR"], tempfile.mkdtemp()
subprocess.run(["javac", "-nowarn", "-Xlint:-options", "--release", "11", "-encoding", "UTF-8", "-cp", jar, "-d", ziel, "test/KernTest.java"] + glob.glob("android/src/de/didi/schaltzentrale/kern/*.java"), check=True, stderr=subprocess.DEVNULL)
java = subprocess.Popen(["java", "-cp", jar + os.pathsep + ziel, "de.didi.schaltzentrale.kern.KernTest"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, encoding="utf-8", stderr=open(ziel + "/err", "w"))
def sag(z):
    java.stdin.write(z + "\n"); java.stdin.flush(); return java.stdout.readline().strip()
n = fehler = 0
def pruefe(was, ist, soll=True):
    global n, fehler
    n += 1; fehler += ist != soll
    print("ok  " if ist == soll else "FEHL", was, "" if ist == soll else f"\n     ist:  {ist}\n     soll: {soll}")
K = "0123456789abcde"
L, D, M = (Geraet(f"127.0.0.{50 + i}", "3.3", K + str(i), f"g{i}", art) for i, art in enumerate(("lampe", "dose", "leiste")))
for g in (L, D, M): sag(f"hand {g.id} {g.key.decode()} {g.ip} 3.3")
def bereit(x): 
    for _ in range(150):
        if sag("zeige").count("=BEREIT") == x: return True
        time.sleep(.1)
    return False
pruefe("Geräte verbunden", bereit(3))
def an():
    time.sleep(.4); return [L.dps["20"], D.dps["1"], [M.dps[i] for i in "123"]]
def stelle(l, d, m): L.dps["20"] = l; D.dps["1"] = d; M.dps.update(zip("123", m)); [g.melde(dict(g.dps)) for g in (L, D, M)]; time.sleep(.3)
AN = [True] * 3

# 1. Timer
stelle(True, True, AN)
sag("timer 40 g0,g1 aus"); pruefe("Timer läuft", sag("planzeige"), "T40aus[g0, g1]")
sag("schritt 39"); pruefe("Vorher passiert nichts", an(), [True, True, AN])
sag("planneu"); pruefe("Übersteht einen Neustart", sag("planzeige"), "T40aus[g0, g1]")
sag("schritt 40.1"); pruefe("Abgelaufen: beide aus, der Rest bleibt an", (an(), sag("planzeige")), ([False, False, AN], ""))
sag("timer 10 g0 aus"); pruefe("War es aus, geht es für die Dauer an", an()[0]); sag("schritt 11"); pruefe("... und danach aus", an()[0], False)
sag("timer 10 g2#2 aus"); sag("schritt 11"); pruefe("Einzelne Dose", an()[2], [True, False, True])
sag("timer 10 g2#1 aus"); sag("timer 20 g2 aus"); pruefe("Timer fürs ganze Gerät ersetzt den der Dose", sag("planzeige"), "T20aus[g2]"); sag("schritt 21")
stelle(True, True, AN); sag("timer 10 g0 aus"); sag("planneu"); sag("schritt 100"); pruefe("Strom war weg: Ausschalten wird nachgeholt", an()[0], False)
sag("timer 10 g0 an"); sag("schritt 30"); pruefe("... Einschalten nach 20 Minuten Verspätung nicht mehr", (an()[0], sag("planzeige")), (False, ""))
pruefe("Unsinnige Dauer", [sag(f"timer {m} g0 aus")[:6] for m in (0, -5, 1441)], ["FEHLER"] * 3)

# 2. Gerät gerade nicht erreichbar
stelle(True, True, AN); sag("timer 10 g1 aus"); D.stecker_ziehen(); time.sleep(.5); sag("schritt 10.1"); time.sleep(7)
D = Geraet("127.0.0.51", "3.3", K + "1", "g1", "dose"); D.dps["1"] = True; D.rufe(); bereit(3)
sag("schritt 11"); pruefe("Neuer Versuch klappt", an()[1], False)
stelle(True, True, AN); sag("timer 10 g1 aus"); D.stecker_ziehen(); time.sleep(.5); sag("schritt 10.1"); time.sleep(7)
D = Geraet("127.0.0.51", "3.3", K + "1", "g1", "dose"); D.dps["1"] = True; D.rufe(); bereit(3); sag("vonhand g1"); sag("schritt 11"); pruefe("Inzwischen von Hand geschaltet: kein neuer Versuch", an()[1])

# 3. Uhrzeiten
stelle(False, False, [False] * 3); TAG = 1440
sag("zeit 60 immer g0 an"); sag("schritt 58"); pruefe("Uhrzeit noch nicht erreicht", an()[0], False)
sag("schritt 61"); pruefe("Zur Uhrzeit an", an()[0]); stelle(False, False, [False] * 3)
sag("schritt 62"); pruefe("Nur einmal am Tag", an()[0], False); sag("planneu"); sag("schritt 63"); pruefe("... auch nach einem Neustart", an()[0], False)
sag(f"schritt {TAG + 61}"); pruefe("Am nächsten Tag wieder", (an()[0], sag("planzeige")), (True, "Z+an[g0]")); sag("zeitweg")
sag("zeit -60 immer g0 aus"); sag("schritt 1"); pruefe("Heute schon vorbei: gilt erst morgen", an()[0]); sag(f"schritt {TAG - 59}"); pruefe("... dann schaltet es", an()[0], False); sag("zeitweg")
sag("zeit 60 einmal g0 an"); sag("schritt 61"); pruefe("Einmal: schaltet und ist erledigt", (an()[0], sag("planzeige")), (True, "Z-an[g0]")); sag("zeitweg"); stelle(False, False, [False] * 3)
sag("zeit 60 einmal g0 an"); sag("schritt 90"); pruefe("Verpasst: nicht mehr einschalten und am nächsten Tag auch nicht", (an()[0], sag("planzeige")), (False, "Z-an[g0]")); sag("zeitweg")
sag("zeit 60 2 g0 an"); [sag(f"schritt {d * TAG + 61}") for d in (0, 1)]; pruefe("Anderer Wochentag: nichts", an()[0], False); sag(f"schritt {2 * TAG + 61}"); pruefe("Am richtigen Wochentag", an()[0]); stelle(False, False, [False] * 3)
[sag(f"schritt {d * TAG + 61}") for d in range(3, 9)]; pruefe("Dann eine Woche Ruhe", an()[0], False); sag(f"schritt {9 * TAG + 61}"); pruefe("Nächste Woche wieder", an()[0]); sag("zeitweg")
pruefe("Leere Auswahl", sag("zeit 60 immer , an")[:6], "FEHLER")

# 4. Zufallsmodus im Zeitraffer über 60 Tage
for lampen, von, bis, was in ((4, 1080, 1380, "18 bis 23 Uhr, 4 Lampen"), (4, 1200, 60, "20 bis 1 Uhr, über Mitternacht"), (1, 1080, 1380, "nur eine Lampe"), (2, 1020, 1050, "nur eine halbe Stunde")):
    aussen, hell, wechsel, anfang, benutzt = map(int, sag(f"zufall {lampen} {von} {bis} 60").split())
    print(f"     {was}: {hell} % der Zeit Licht, {wechsel} Wechsel am Abend, {anfang} verschiedene Anfangszeiten")
    pruefe(f"{was}: nie außerhalb, jede Lampe kommt vor, Anfang wechselt", (aussen, benutzt, 50 < hell < 97, wechsel > 0, anfang > 3), (0, lampen, True, True, True))
java.stdin.close(); java.wait(5)
e = open(ziel + "/err").read(); pruefe("Keine Ausnahmen in Java", "Exception" in e, False)
if "Exception" in e: print(e[:3000])
print(f"{n - fehler} von {n} bestanden"); sys.exit(fehler > 0)
