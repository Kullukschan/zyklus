"""Test des Schaltkerns gegen nachgebaute Geräte. Braucht JDK, json.jar (org.json) und: pip install tinytuya tuya-device-sharing-sdk
Aufruf: JSON_JAR=pfad/json.jar python3 test/test.py"""
import glob, os, subprocess, sys, tempfile, time
import tinytuya, tuya_sharing.user
from tuya_sharing import Manager
from nachbau import *

os.chdir(os.path.dirname(os.path.abspath(__file__)) + "/..")
jar, ziel = os.environ["JSON_JAR"], tempfile.mkdtemp()
subprocess.run(["javac", "-nowarn", "-Xlint:-options", "--release", "11", "-cp", jar, "-d", ziel, "test/KernTest.java"] + glob.glob("android/src/de/didi/schaltzentrale/kern/*.java"), check=True, stderr=subprocess.DEVNULL)
java = subprocess.Popen(["java", "-cp", jar + os.pathsep + ziel, "de.didi.schaltzentrale.kern.KernTest"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, stderr=open(ziel + "/err", "w"))
def sag(z):
    java.stdin.write(z + "\n"); java.stdin.flush(); return java.stdout.readline().strip()
n = fehler = 0
def pruefe(was, ist, soll=True):
    global n, fehler
    n += 1
    if ist != soll: fehler += 1
    print("ok  " if ist == soll else "FEHL", was, "" if ist == soll else f"\n     ist:  {ist}\n     soll: {soll}")
def warte(text, sek=12):
    bis = time.time() + sek
    while time.time() < bis:
        if text in sag("zeige"): return True
        time.sleep(.1)
    print("    ", sag("zeige")); return False

K = "0123456789abcde"
g = {v: Geraet(f"127.0.0.{i}", v, K + str(i), "id" + v.replace(".", ""), art) for i, (v, art) in enumerate([("3.1", "dose"), ("3.3", "leiste"), ("3.4", "dose"), ("3.5", "lampe")], 2)}
z = Geraet("127.0.0.9", "3.3", K + "9", "zicke", "lampe", zicke=True)

# 1. Stimmen die Nachbauten? Das prüft TinyTuya als zweite, unabhängige Gegenstelle.
for v, d in list(g.items()) + [("3.3", z)]:
    c = tinytuya.OutletDevice(d.id, d.ip, d.key.decode(), version=float(v), connection_timeout=2, connection_retry_limit=1)
    pruefe(f"Nachbau {d.id}: TinyTuya liest", "dps" in (c.status() or {})); c.close()

# 2. Suche und Schalten in allen Versionen
for d in list(g.values()) + [z]: sag(f"hand {d.id} {d.key.decode()} - -")
def rufen():  # wie echte Geräte immer wieder, hier nur schneller
    for _ in range(8):
        for d in list(g.values()) + [z]: d.rufe()
        time.sleep(1)
threading.Thread(target=rufen, daemon=True).start()
for v, d in g.items(): pruefe(f"{v} gefunden und verbunden", warte(d.id + "=BEREIT"))
pruefe("Gerät mit aufgezählten Fragen: verbindet", warte("zicke=BEREIT", 3))
s = sag("zeige")
pruefe("Lampe erkannt: Schalter, Helligkeit, Wärme", "id35=BEREIT::20strue,22h100,23w50,24fnull," in s)
pruefe("Lampe mit aufgezählten Fragen erkannt", "zicke=BEREIT::20strue,22h100,23w50,24fnull," in s)
pruefe("Leiste erkannt: drei Dosen", "id33=BEREIT::1strueDose1,2sfalseDose2,3strueDose3," in s)
for v, d in g.items():
    dp = "20" if v == "3.5" else "1"
    for an in ("an", "aus", "an"):
        t = time.time(); r = sag(f"schalte {d.id} 0 {an}")
        pruefe(f"{v} {an} ({(time.time() - t) * 1000:.0f} ms)", (r, d.dps[dp]), ("ok", an == "an"))
pruefe("Leiste: alle drei an", [g["3.3"].dps[i] for i in "123"], [True] * 3)
pruefe("Leiste: nur Dose 2 aus", (sag("schalte id33 2 aus"), [g["3.3"].dps[i] for i in "123"]), ("ok", [True, False, True]))
pruefe("Helligkeit 40 %", (sag("stelle id35 HELLIGKEIT 40"), g["3.5"].dps["22"]), ("ok", 406))
pruefe("Wärme 0 %", (sag("stelle id35 WAERME 0"), g["3.5"].dps["23"]), ("ok", 0))
L = g["3.5"].dps
pruefe("Farbe: Lampe geht an, Helligkeit bleibt", (sag("schalte id35 0 aus"), sag("farbe id35 240 100"), L["20"], L["21"], L["24"]), ("ok", "ok", True, "colour", "00f003e80190"))
pruefe("Farbe wird angezeigt", "id35=240/100/40" in sag("farben")); pruefe("Dimmen im Farbmodus ändert die Farbe", (sag("stelle id35 HELLIGKEIT 80"), L["24"], L["22"]), ("ok", "00f003e80320", 406))
pruefe("Weiß", (sag("weiss id35"), L["21"], "id35~240/100/80" in sag("farben")), ("ok", "white", True))
sag("farbe id35 0 100"); pruefe("Wärme stellt auf Weiß zurück", (sag("stelle id35 WAERME 0"), L["21"], L["23"]), ("ok", "white", 0))
alt, nw = Geraet("127.0.0.21", "3.3", K + "a", "altlampe", "alt"), Geraet("127.0.0.22", "3.3", K + "w", "weisslampe", "weiss")
for d in (alt, nw): sag(f"hand {d.id} {d.key.decode()} {d.ip} 3.3"); warte(d.id + "=BEREIT")
pruefe("Ältere Lampe: lange Schreibweise", (sag("farbe altlampe 120 100"), alt.dps["2"], alt.dps["5"]), ("ok", "colour", "00ff000078ffff"))
pruefe("Lampe ohne Farbe bekommt keine", ("weisslampe" in sag("farben"), sag("farbe weisslampe 120 100")), (False, "nicht [weisslampe]"))
pruefe("Dose kann keine Farbe", sag("farbe id34 120 100"), "nicht [id34]")
for d in (alt, nw): sag("entferne " + d.id)
pruefe("Dose kann keine Helligkeit", sag("stelle id34 HELLIGKEIT 40"), "nicht [id34]")

# 3. Meldungen vom Gerät, zum Beispiel am Taster geschaltet
for v, d in g.items():
    dp = "20" if v == "3.5" else "1"
    d.dps[dp] = False; d.melde({dp: False})
    pruefe(f"{v} meldet von selbst aus", warte(f"{d.id}=BEREIT::{dp}sfalse", 2))

# 4. Störungen
for i in range(10):
    for d in g.values(): d.trennen()
    an = i % 2 == 0
    pruefe(f"Abriss {i + 1}: Schalten klappt trotzdem", ([sag(f"schalte {d.id} 0 " + ("an" if an else "aus")) for d in g.values()], g["3.4"].dps["1"]), (["ok"] * 4, an))
g["3.3"].stumm = True
t = time.time(); pruefe("Stummes Gerät wird als Fehler gemeldet", sag("schalte id33 1 an"), "nicht [id33]"); pruefe("... in unter 8 s", time.time() - t < 8)
g["3.3"].stumm = False
sag("hand falsch 0000000000000000 127.0.0.4 3.4")
pruefe("Falscher Schlüssel wird erkannt", warte("falsch=SCHLUESSEL_FALSCH"))
sag("entferne falsch")  # sonst wirft es das echte Gerät an derselben Adresse immer wieder aus der Leitung
sag("hand weg 0000000000000000 127.0.0.77 3.3")
pruefe("Fehlendes Gerät wird erkannt", warte("weg=NICHT_ERREICHBAR"))
s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
for m in (b"", b"\0\0\x55\xaa", b"\0\0\x66\x99" + b"\xff" * 40, os.urandom(300), b"\0\0\x55\xaa" + bytes(12)): s.sendto(m, ("127.0.0.1", 6667))
fremd = Geraet("127.0.0.10", "3.3", K + "x", "fremd", "dose"); fremd.rufe()
pruefe("Müll im Netz stört nicht, Gerät ohne Schlüssel wird gezählt", warte("fremd=1", 3))
sag("neustart")
pruefe("Nach Neustart ohne neue Suche verbunden", all(warte(d.id + "=BEREIT") for d in g.values()))
time.sleep(31)
v = {d.id: d.verbindungen for d in g.values()}
pruefe("Leitungen halten im Ruhezustand", warte("id35=BEREIT") and all(CT.HEART_BEAT in [p[0] for p in d.protokoll] for d in g.values()))
time.sleep(5); pruefe("... ohne neu zu verbinden", {d.id: d.verbindungen for d in g.values()}, v)
pruefe("Keine Protokollfehler am Gerät", [p for d in list(g.values()) + [z] for p in d.protokoll if p[0] == "fehler" and "Prüfsumme" not in p[1]], [])
sag("schalte alle 0 aus")
pruefe("Alles aus", [d.dps["20" if d.id in ("id35", "zicke") else "1"] for d in list(g.values()) + [z]], [False] * 5)

# 5. Schlüssel abholen. Zuerst prüft Tuyas eigenes SDK, dass der nachgebaute Server stimmt.
w = [wolke("idA", "Stehlampe", "dj", K + "5", LAMPE_DP, "Wohnzimmer"), wolke("idB", "Leiste", "pc", K + "3", [(1, "switch_1", BOOL), (2, "switch_2", BOOL), (7, "switch_usb1", BOOL), (9, "countdown_1", "{}")]),
     wolke("idC", "Haustür", "ms", K + "c", []), wolke("idD", "Funklampe", "dj", K + "d", LAMPE_DP, sub=True), wolke("id35", "Alt", "dj", K + "5", LAMPE_DP, "Küche")]
srv = Server(w, 8097); srv.bestaetigt = True
m = Manager("HA_3y9q4ak7g4ephrvke", "Abc123", "t1", "http://127.0.0.1:8097", {"t": int(time.time() * 1000), "uid": "u1", "expire_time": 7200, "access_token": "zugang", "refresh_token": "erneuerung"})
m.update_device_cache(); pruefe("Nachbau-Server: Tuyas SDK liest 5 Geräte", len(m.device_map), 5)
srv.bestaetigt = False
pruefe("Falscher Nutzer-Code", sag("qr http://127.0.0.1:8097 falsch"), "FEHLER Tuya meldet: user code invalid (E0020012)")
pruefe("QR-Text", sag("qr http://127.0.0.1:8097 Abc123"), "tuyaSmart--qrLogin?token=QR" + "x" * 30)
pruefe("Noch nicht bestätigt", sag("bestaetigt"), "false"); srv.bestaetigt = True
pruefe("Bestätigt", sag("bestaetigt"), "true")
pruefe("Geräte geholt", sag("holen"), "3 [Haustür: keine Lampe oder Steckdose, Funklampe: hängt an einer Funkzentrale statt am WLAN]")
pruefe("Zugang bei Tuya beendet", srv.abgemeldet)
s = sag("zeige")
g["3.4"].stecker_ziehen(); pruefe("Stecker gezogen", warte("id34=NICHT_ERREICHBAR", 8))
g["3.4"] = Geraet("127.0.0.4", "3.4", K + "4", "id34", "dose"); time.sleep(1); g["3.4"].rufe(); t = time.time()
pruefe("Stecker wieder drin: sofort verbunden", warte("id34=BEREIT", 2))
pruefe("Raum und Kanäle übernommen", "idA=SUCHE:Wohnzimmer:20sfalse,22hnull,23wnull," in s and "idB=SUCHE::1sfalseDose1,2sfalseDose2,7sfalseUSB1," in s)
pruefe("Nicht gefundenes Gerät wird gemeldet", warte("idA=NICHT_ERREICHBAR", 35))
pruefe("Bekanntes Gerät bleibt verbunden", warte("id35=BEREIT", 5))
java.stdin.close(); java.wait(5)
e = open(ziel + "/err").read(); pruefe("Keine Ausnahmen in Java", "Exception" in e, False)
if "Exception" in e: print(e)
print(f"{n - fehler} von {n} bestanden"); sys.exit(fehler > 0)
