"""Prüft, was aus gesprochenen Wörtern wird. Braucht dasselbe wie test.py. Die Erkennung selbst prüft SprachTest.java mit Tonaufnahmen und dem Sprachmodell.
Aufruf: JSON_JAR=pfad/json.jar python3 test/test_sprache.py"""
import glob, os, re, subprocess, sys, tempfile, time
from nachbau import *

os.chdir(os.path.dirname(os.path.abspath(__file__)) + "/..")
jar, ziel = os.environ["JSON_JAR"], tempfile.mkdtemp()
subprocess.run(["javac", "-nowarn", "-Xlint:-options", "--release", "11", "-encoding", "UTF-8", "-cp", jar, "-d", ziel, "test/KernTest.java"] + glob.glob("android/src/de/didi/schaltzentrale/kern/*.java"), check=True, stderr=subprocess.DEVNULL)
java = subprocess.Popen(["java", "-cp", jar + os.pathsep + ziel, "de.didi.schaltzentrale.kern.KernTest"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, encoding="utf-8", stderr=subprocess.DEVNULL)
def sag(z):
    java.stdin.write(z + "\n"); java.stdin.flush(); return java.stdout.readline().strip()
n = fehler = 0
def pruefe(was, ist, soll=True):
    global n, fehler
    n += 1; fehler += ist != soll
    print("ok  " if ist == soll else "FEHL", was, "" if ist == soll else f"\n     ist:  {ist}\n     soll: {soll}")
K = "0123456789abcde"
G = [Geraet(f"127.0.0.{40 + i}", "3.3", K + str(i), f"g{i}", art) for i, art in enumerate(("lampe", "lampe", "dose", "weiss", "leiste"))]
for g, (name, raum) in zip(G, (("Stehlampe", "Wohnzimmer"), ("Lichterkette", "Wohnzimmer"), ("Router", "Wohnzimmer"), ("Spiegel", "WC"), ("Leiste", ""))):
    sag(f"hand {g.id} {g.key.decode()} {g.ip} 3.3"); sag(f"raum {g.id} {name} {raum}")
for _ in range(80):
    if sag("zeige").count("=BEREIT") == 5: break
    time.sleep(.1)
an = lambda: [g.dps.get("20", g.dps.get("1")) for g in G]
G[2].dps["1"] = True; G[2].melde({"1": True}); time.sleep(.3)
pruefe("Alles an", an(), [True] * 5)
pruefe("Licht, Wohnzimmer: beide Lampen aus, Router bleibt an", (sag("sag 0 licht wohnzimmer"), an()), ("Wohnzimmer aus 2", [False, False, True, True, True]))
pruefe("Noch einmal: wieder an", (sag("sag 0 licht wohnzimmer"), an()[:3]), ("Wohnzimmer an 2", [True] * 3))
sag("schalte g0 0 aus"); pruefe("Eine von zweien an: Der Raum geht aus", (sag("sag 0 licht wohnzimmer"), an()[:2]), ("Wohnzimmer aus 2", [False, False]))
pruefe("Mit Tat und Füllwörtern", (sag("sag 0 licht im wohnzimmer bitte an"), an()[:2]), ("Wohnzimmer an 2", [True, True]))
pruefe("Tat vor dem Raum", sag("sag 0 licht aus im wohnzimmer"), "Wohnzimmer aus 2")
pruefe("Nur ein Raum ohne Signal schaltet nicht", sag("sag 100000 wohnzimmer"), "nichts")
pruefe("Erst Licht, dann der Raum", (sag("sag 200000 licht"), sag("sag 204000 wohnzimmer")), ("wartet", "Wohnzimmer an 2"))
pruefe("Das Fenster gilt nur einmal", sag("sag 205000 wohnzimmer"), "nichts")
pruefe("Nach sieben Sekunden ist es zu", (sag("sag 300000 licht"), sag("sag 307001 wohnzimmer")), ("wartet", "nichts"))
sag("klatsch 400000"); pruefe("Klatschen, dann Raum", sag("sag 403000 wohnzimmer"), "Wohnzimmer aus 2")
pruefe("Licht aus, dann der Raum", (sag("sag 500000 licht aus"), sag("sag 502000 wohnzimmer"), an()[:2]), ("wartet", "Wohnzimmer aus 2", [False, False]))
pruefe("Unbekanntes Wort im Satz", sag("sag 0 licht [unk] wohnzimmer"), "nichts")
pruefe("Unsicher erkannt", sag("sag 0 licht wohnzimmer:0.4"), "nichts")
pruefe("Dazwischengerede schließt das Fenster nicht", (sag("sag 600000 licht"), sag("sag 601000 [unk] die"), sag("sag 603000 wohnzimmer an")), ("wartet", "nichts", "Wohnzimmer an 2"))
pruefe("Zwei Räume auf einmal", sag("sag 0 licht wohnzimmer toilette"), "nichts")
pruefe("Rufname für WC", (sag("sag 0 licht toilette aus"), an()[3]), ("WC aus 1", False))
pruefe("Einzelnes Gerät", (sag("sag 0 licht stehlampe aus"), an()[:2]), ("Stehlampe aus 1", [False, True]))
pruefe("Steckdose hört auf ihren Namen", (sag("sag 0 licht router aus"), an()[2]), ("Router aus 1", False)); sag("schalte g2 0 an")
pruefe("Farbe", (sag("sag 0 licht wohnzimmer blau"), G[0].dps["21"], G[0].dps["24"][:4], G[1].dps["21"]), ("Wohnzimmer blau 2", "colour", "00eb", "colour"))
pruefe("Zurück auf Weiß", (sag("sag 0 licht wohnzimmer weiß"), G[0].dps["21"]), ("Wohnzimmer weiß 2", "white"))
pruefe("Lampe ohne Farbe", sag("sag 0 licht toilette blau"), "WC blau 0")
sag("schalte g3 0 an"); time.sleep(.3); pruefe("Dunkler", (sag("sag 0 licht toilette dunkler"), G[3].dps["22"]), ("WC dunkler 1", 703))
pruefe("Alles aus lässt Steckdosen an", (sag("sag 0 licht alles aus"), an()), ("Alles aus 3", [False, False, True, False, True]))
pruefe("Alles ohne an oder aus", sag("sag 0 licht alles"), "nichts")

# Timer
pz = lambda: re.sub(r"\[(.*?)\]", lambda m: "[" + ",".join(sorted(m[1].split(", "))) + "]", sag("planzeige"))
def frisch():
    for g in ("g0", "g1", "g2", "g3", "g4"): sag(f"sag 0 licht {dict(g0='stehlampe', g1='lichterkette', g2='router', g3='spiegel', g4='leiste')[g]} timer aus")
sag("schalte alle 0 aus"); time.sleep(.3)
pruefe("Timer für den Raum, auch ohne „Licht“", (sag("sag 1000000 wohnzimmer timer vierzig minuten"), pz()), ("Wohnzimmer Timer 40 Min. 2", "T40aus[g0,g1]")); time.sleep(.5)
pruefe("... alles war aus, also geht es an", an()[:3], [True, True, False])
pruefe("Neuer Timer ersetzt den alten nur für dieses Gerät", (sag("sag 0 licht stehlampe timer eine halbe stunde"), pz()), ("Stehlampe Timer 30 Min. 1", "T30aus[g0] T40aus[g1]"))
pruefe("Timer löschen", (sag("sag 0 licht wohnzimmer timer aus"), pz(), an()[:2]), ("Wohnzimmer Timer gelöscht 2", "", [True, True]))
for satz, soll in (("in zehn minuten aus", "T10aus"), ("timer eine stunde", "T60aus"), ("timer zwei stunden", "T120aus"), ("timer eine stunde dreißig minuten", "T90aus"), ("timer ein:0.4 halbe stunde", "T30aus"), ("ein:0.4 zehn minuten aus", "T10aus"), ("timer anderthalb stunden", "T90aus"), ("timer fünfundvierzig", "T45aus"), ("in einer stunde an", "T60an"), ("timer auf zwanzig minuten".replace("auf ", ""), "T20aus")):
    sag("sag 0 licht toilette " + satz); pruefe("„" + satz + "“", pz(), soll + "[g3]")
frisch(); pruefe("Alle Timer weg", pz(), "")
sag("schalte g3 0 aus"); time.sleep(.3); sag("sag 0 licht toilette in zehn minuten aus"); time.sleep(.3); pruefe("„In zehn Minuten aus“ schaltet nichts an", an()[3], False)
pruefe("Nachgeschoben gilt der letzte Raum", (sag("sag 2000000 licht toilette"), sag("sag 2003000 timer fünf minuten"), pz()), ("WC an 1", "WC Timer 5 Min. 1", "T5aus[g3]")); pruefe("... aber nur kurz danach", sag("sag 2012000 timer fünf minuten"), "nichts"); frisch()
for satz in ("wohnzimmer vierzig minuten", "licht timer vierzig minuten", "licht wohnzimmer timer", "licht wohnzimmer timer minuten", "licht wohnzimmer blau timer zehn minuten", "timer zehn minuten", "licht wohnzimmer vierzig", "wohnzimmer timer vierzig:0.4 minuten", "licht wohnzimmer timer zwölf stunden neunzig stunden"): pruefe("Kein Timer: „" + satz + "“", (sag("sag 3000000 " + satz), pz()), ("nichts", ""))
java.stdin.close()
print(f"{n - fehler} von {n} bestanden"); sys.exit(fehler > 0)
