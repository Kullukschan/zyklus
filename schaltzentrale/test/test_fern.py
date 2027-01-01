"""Test des Fernzugriffs: Schaltkern (Java) und Familie-App (JavaScript) über einen echten ntfy-Server, mit nachgebauten Geräten.
Aufruf: JSON_JAR=pfad/json.jar NTFY=pfad/ntfy python3 test/test_fern.py
ntfy lässt sich mit Go bauen: go build -tags sqlite_omit_load_extension,osusergo,netgo im Quelltext von heckel.io/ntfy/v2"""
import glob, itertools, os, subprocess, sys, tempfile, time, urllib.request
from nachbau import *
urllib.request.install_opener(urllib.request.build_opener(urllib.request.ProxyHandler({})))

os.chdir(os.path.dirname(os.path.abspath(__file__)) + "/..")
jar, ziel, PORT = os.environ["JSON_JAR"], tempfile.mkdtemp(), 8096
WEB = f"http://127.0.0.1:{PORT}"
open(ziel + "/leer.yml", "w").close()
def vermittler(tag=3000):
    p = subprocess.Popen([os.environ["NTFY"], "serve", "--config", ziel + "/leer.yml", "--listen-http", f"127.0.0.1:{PORT}", "--base-url", WEB, "--visitor-message-daily-limit", str(tag), "--visitor-request-limit-burst", "2000", "--keepalive-interval", "45s", "--cache-file", ziel + "/cache.db", "--cache-duration", "12h"], stdout=open(ziel + "/ntfy.log", "a"), stderr=subprocess.STDOUT)
    for _ in range(100):
        try: urllib.request.urlopen(WEB + "/v1/health", timeout=1); return p
        except OSError: time.sleep(.1)
    raise SystemExit(open(ziel + "/ntfy.log").read())
ntfy = vermittler()
subprocess.run(["javac", "-nowarn", "-Xlint:-options", "--release", "11", "-cp", jar, "-d", ziel, "test/KernTest.java"] + glob.glob("android/src/de/didi/schaltzentrale/kern/*.java"), check=True, stderr=subprocess.DEVNULL)
java = subprocess.Popen(["java", "-cp", jar + os.pathsep + ziel, "de.didi.schaltzentrale.kern.KernTest"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, stderr=open(ziel + "/err", "w"))
def sag(z): java.stdin.write(z + "\n"); java.stdin.flush(); return java.stdout.readline().strip()
node = subprocess.Popen(["node", "test/fern_gegenstelle.js", WEB], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
nr, offen, fertig = itertools.count(), {}, threading.Condition()
def lesen():
    for z in node.stdout:
        a = json.loads(z)
        with fertig: offen[a["nr"]] = a; fertig.notify_all()
threading.Thread(target=lesen, daemon=True).start()
def los(f, **a):
    i = next(nr); node.stdin.write(json.dumps({"nr": i, "f": f, **a}) + "\n"); node.stdin.flush(); return i
def hol(i):
    with fertig: assert fertig.wait_for(lambda: i in offen, 60); a = offen.pop(i)
    return a.get("r") if "e" not in a else "!" + a["e"]
def app(f, **a): return hol(los(f, **a))
n = fehler = 0
def pruefe(was, ist, soll=True):
    global n, fehler
    n += 1; fehler += ist != soll
    print("ok  " if ist == soll else "FEHL", was, "" if ist == soll else f"\n     ist:  {ist}\n     soll: {soll}", flush=True)
def warte(f, sek=8):
    bis = time.time() + sek
    while time.time() < bis:
        if f(): return True
        time.sleep(.05)
    return False
def kurz(dev): return [(d["n"], d["e"], [x["v"] for x in d["k"]]) for d in dev] if isinstance(dev, list) else dev

K = "0123456789abcde"
lampe, leiste = Geraet("127.0.0.5", "3.5", K + "5", "geheimekennung1", "lampe"), Geraet("127.0.0.3", "3.3", K + "3", "geheimekennung2", "leiste")
for d in (lampe, leiste): sag(f"hand {d.id} {d.key.decode()} {d.ip} {d.version}")
pruefe("Geräte verbunden", warte(lambda: sag("zeige").count("BEREIT") == 2))

# 1. Koppeln
sag("fern " + WEB); time.sleep(.3)
pruefe("Ohne gekoppeltes Handy keine Leitung nach außen", sag("fernstand"), "AUS")
code = sag("code"); pruefe("Code hat 20 Zeichen", len(code), 20)
pruefe("Code abgetippt, klein und mit Leerzeichen", app("code", t=" " + " ".join(code[i:i + 4] for i in range(0, 20, 4)).lower()), code)
pruefe("Falscher Text ist kein Code", [app("code", t=t) for t in ("", "4001234567890", "SCHALTZENTRALE1|kurz", code + "A")], [None] * 4)
t = time.time(); ka = app("koppeln", n="a", code="SCHALTZENTRALE1|" + code, name="Didi"); pruefe("Gekoppelt", len(base64.b64decode(ka)), 32)
pruefe("Schaltzentrale nennt den Namen", sag("gekoppelt " + code), "Didi true"); pruefe(f"... in unter 5 s ({time.time() - t:.1f} s)", time.time() - t < 5)
pruefe("Zweites Handy mit demselben Code wird abgelehnt", app("koppeln", n="x", code=code, name="Fremd"), "!nein")
t = time.time(); s = app("frage", n="a", b={"b": "stand"})
pruefe("Stand geholt", kurz(s), [("geheimekennung1", True, [True, 100, 50]), ("geheimekennung2", True, [True, False, True])])
pruefe("Code ist danach verbraucht", sag("gekoppelt " + code), "null false")
L, D = s[0]["i"], s[1]["i"]
pruefe("Tuya-Kennungen und Schlüssel gehen nicht nach außen", any(x in json.dumps([[d["i"], d["k"]] for d in s]) for x in ("geheimekennung", K)), False)

# 2. Schalten
zeiten = []
for an in (False, True, False, True):
    t = time.time(); r = app("frage", n="a", b={"b": "schalte", "g": L, "dp": 20, "an": an}); zeiten.append(time.time() - t)
    pruefe(f"Lampe {'an' if an else 'aus'} ({zeiten[-1] * 1000:.0f} ms)", (lampe.dps["20"], kurz(r)[0][2][0]), (an, an))
app("frage", n="a", b={"b": "schalte", "g": D, "dp": 2, "an": True}); pruefe("Leiste: nur Dose 2", [leiste.dps[i] for i in "123"], [True] * 3)
app("frage", n="a", b={"b": "stelle", "g": L, "art": "helligkeit", "p": 40}); pruefe("Helligkeit 40 %", lampe.dps["22"], 406)
app("frage", n="a", b={"b": "stelle", "g": L, "art": "waerme", "p": 0}); pruefe("Wärme 0 %", lampe.dps["23"], 0)
r = app("frage", n="a", b={"b": "farbe", "g": L, "h": 120, "s": 100}); pruefe("Farbe aus der Familie-App", (lampe.dps["21"], lampe.dps["24"], [d.get("c") for d in r]), ("colour", "007803e80190", [{"h": 120, "s": 100, "m": True}, None]))
r = app("frage", n="a", b={"b": "weiss", "g": L}); pruefe("Zurück auf Weiß", (lampe.dps["21"], r[0]["c"]["m"]), ("white", False)); pruefe("Leiste kann keine Farbe", app("frage", n="a", b={"b": "farbe", "g": D, "h": 1, "s": 1}), "!nein")
lampe.dps["20"] = False; lampe.melde({"20": False}); pruefe("Am Taster geschaltet: App erfährt es von selbst", warte(lambda: kurz(app("dev", n="a"))[0][2][0] is False, 4))
vorher = (dict(lampe.dps), dict(leiste.dps))
pruefe("Unbekanntes Gerät schaltet nichts", (app("frage", n="a", b={"b": "schalte", "g": "", "dp": 0, "an": True}), app("frage", n="a", b={"b": "schalte", "g": "geheimekennung1", "dp": 20, "an": True})), ("!nein", "!nein"))
pruefe("Unbekannter Befehl", app("frage", n="a", b={"b": "oeffne", "g": L}), "!nein"); pruefe("... und nichts hat geschaltet", (lampe.dps, leiste.dps), vorher)

# 2b. Timer, Uhrzeiten und Zufallsmodus
def plan(**b): r = app("plan", n="a", b=b); return r["plan"] if isinstance(r, dict) else r
pruefe("Leerer Plan", plan(b="plan"), {"t": [], "u": [], "z": {"an": False, "von": 1080, "bis": 1380, "g": []}})
lampe.dps["20"] = False; lampe.melde({"20": False}); time.sleep(.3); p = plan(b="timer", g=[L, D + "#2"], m=40); time.sleep(.6)
pruefe("Timer aus der Familie-App", ([x["g"] for x in p["t"]], abs(p["t"][0]["um"] / 1000 - time.time() - 2400) < 5, sag("planzeige")), ([[L, D + "#2"]], True, "T40aus[geheimekennung1, geheimekennung2#2]"))
pruefe("Der Timer steht beim Gerät", warte(lambda: [bool(d.get("t")) for d in app("dev", n="a")] == [True, True], 4)); pruefe("Timer löschen", plan(b="timerweg", i=p["t"][0]["i"])["t"], [])
p = plan(b="zeit", g=[L], m=360, w=31, an=True); pruefe("Uhrzeit anlegen", [(x["g"], x["m"], x["w"], x["an"], x["ak"]) for x in p["u"]], [([L], 360, 31, True, True)]); i = p["u"][0]["i"]
pruefe("... ändern", [(x["i"], x["m"], x["ak"]) for x in plan(b="zeit", i=i, g=[L], m=365, w=0, an=False, ak=False)["u"]], [(i, 365, False)]); pruefe("... löschen", plan(b="zeitweg", i=i)["u"], [])
pruefe("Zufallsmodus", plan(b="zufall", an=True, von=1080, bis=1410, g=[L])["z"], {"an": True, "von": 1080, "bis": 1410, "g": [L]}); plan(b="zufall", an=False, von=1080, bis=1410, g=[L])
pruefe("Ohne Gerät, mit fremdem Gerät, unmögliche Zeit", [plan(b="timer", g=[], m=5), plan(b="timer", g=["geheimekennung1"], m=5), plan(b="zeit", g=[L], m=1440, w=0, an=True), plan(b="timer", g=[L], m=0)], ["!nein"] * 4); pruefe("... ändert nichts", sag("planzeige"), "")
for m in range(40): plan(b="zeit", g=[L, D, D + "#1", D + "#2", D + "#3"], m=m, w=127, an=True)
p = plan(b="plan"); pruefe("40 Uhrzeiten kommen vollständig an", [x["m"] for x in p["u"]], list(range(40))); pruefe("Mehr gehen nicht", plan(b="zeit", g=[L], m=99, w=127, an=True), "!nein")
pruefe("Tuya-Kennungen stehen nicht im Plan", "geheim" in json.dumps(p), False)
for x in p["u"]: plan(b="zeitweg", i=x["i"])
app("frage", n="a", b={"b": "schalte", "g": L, "dp": 20, "an": True})

# 3. Zweites Handy
c2 = sag("code"); kb = app("koppeln", n="b", code=c2, name="Partner"); pruefe("Zweites Handy hat einen eigenen Schlüssel", kb != ka and len(kb) == 44)
time.sleep(1); app("frage", n="b", b={"b": "schalte", "g": L, "dp": 20, "an": True})
pruefe("Das erste sieht, was das zweite schaltet", warte(lambda: kurz(app("dev", n="a"))[0][2][0] is True, 4)); pruefe("Beide in der Liste", sag("handys"), "Didi+ Partner+")

# 4. Angriffe: jemand mit vollem Zugriff auf den Vermittler
hin, her = app("faecher", key=ka)
def post(fach, b): urllib.request.urlopen(urllib.request.Request(f"{WEB}/{fach}?cache=no", b.encode(), method="POST")).read()
gehoert = []
def lauscher(fach):
    for z in urllib.request.urlopen(f"{WEB}/{fach}/json"):
        o = json.loads(z)
        if o["event"] == "message": gehoert.append((fach, o["message"]))
for f in (hin, her): threading.Thread(target=lauscher, args=(f,), daemon=True).start()
time.sleep(.5); app("frage", n="a", b={"b": "schalte", "g": L, "dp": 20, "an": False}); warte(lambda: len(gehoert) >= 2)
paket = next(m for f, m in gehoert if f == hin)
pruefe("Mitgelesen: nichts im Klartext", any(w in base64.b64decode(m) for _, m in gehoert for w in (b"schalte", b"geheime", b"helligkeit")), False)
lampe.dps["20"] = True; lampe.melde({"20": True}); time.sleep(1); gehoert.clear()
post(hin, paket); time.sleep(1.5); pruefe("Wiederholter Befehl schaltet nicht", lampe.dps["20"], True)
b = bytearray(base64.b64decode(paket)); b[20] ^= 1; post(hin, base64.b64encode(b).decode())
for m in ("", "AAAA", "Hallo!", base64.b64encode(os.urandom(200)).decode(), paket[:40]): post(hin, m or " ")
def gefaelscht(key, o, **m): return app("packen", key=key, o={"id": os.urandom(6).hex(), "t": int(time.time() * 1000), "b": "schalte", "g": L, "dp": 20, "an": False, **o}, **m)
post(hin, gefaelscht(base64.b64encode(bytes(32)).decode(), {})); post(hin, gefaelscht(kb, {}))  # fremder Schlüssel, Schlüssel eines anderen Handys
post(hin, gefaelscht(ka, {}, weg="her"))  # richtige Verschlüsselung, falsche Richtung
time.sleep(1); pruefe("Gefälschte Pakete schalten nicht und bekommen keine Antwort", (lampe.dps["20"], [f for f, _ in gehoert if f == her]), (True, []))
post(hin, gefaelscht(ka, {"t": int(time.time() * 1000) - 61000})); post(hin, gefaelscht(ka, {"t": int(time.time() * 1000) + 3600000})); time.sleep(1)
pruefe("Zu alter Befehl und einer aus der Zukunft schalten nicht", lampe.dps["20"], True)
post(her, app("packen", key=kb, o={"weg": True}, weg="her")); time.sleep(.5); pruefe("Gefälschtes „entfernt“ wirkt in der App nicht", app("weg", n="a"), False)
pruefe("Vermittler hat nichts gespeichert", [z for f in (hin, her) for z in urllib.request.urlopen(f"{WEB}/{f}/json?poll=1&since=all")], [])

# 5. Störungen
app("auf", n="a", key=ka, off=7200000); t = time.time(); r = app("frage", n="a", b={"b": "schalte", "g": L, "dp": 20, "an": False})
pruefe("Uhr am Handy geht zwei Stunden falsch: klappt trotzdem", (lampe.dps["20"], isinstance(r, list)), (False, True))
ntfy.kill(); ntfy.wait(); pruefe("Vermittler weg: Fehler statt Warten", app("frage", n="a", b={"b": "stand"}) in ("!netz", "!stumm")); pruefe("Schaltzentrale merkt es", warte(lambda: sag("fernstand") == "GETRENNT", 12)); pruefe("... und schaltet zu Hause weiter", sag("schalte geheimekennung1 0 an"), "ok")
ntfy = vermittler(); t = time.time(); pruefe("Vermittler wieder da: verbindet von selbst", warte(lambda: sag("fernstand") == "VERBUNDEN", 20))
pruefe("... und schaltet", (kurz(app("frage", n="a", b={"b": "schalte", "g": L, "dp": 20, "an": False}))[0][2][0], lampe.dps["20"]), (False, False))
leiste.stecker_ziehen(); pruefe("Gerät ohne Strom: Fehler kommt an", app("frage", n="a", b={"b": "schalte", "g": D, "dp": 1, "an": False}), "!nein")
app("frage", n="a", b={"b": "allesaus"}); pruefe("Alles aus", lampe.dps["20"], False)
sag("fern " + WEB); time.sleep(1.5); pruefe("Nach Neustart der Schaltzentrale noch gekoppelt", kurz(app("frage", n="b", b={"b": "stand"}))[0][0], "geheimekennung1")
sag("fern http://127.0.0.1:1"); pruefe("Schaltzentrale nicht da: App sagt es", app("frage", n="a", ms=7000, b={"b": "stand"}), "!stumm")
sag("fern " + WEB); time.sleep(1); app("frage", n="a", b={"b": "stand"})
sag("handyweg"); pruefe("Entferntes Handy erfährt es", warte(lambda: app("weg", n="a"), 4))
app("auf", n="a", key=ka); lampe.dps["20"] = False; pruefe("Entferntes Handy kann nicht mehr schalten", (app("frage", n="a", ms=5000, b={"b": "schalte", "g": L, "dp": 20, "an": True}), lampe.dps["20"]), ("!stumm", False)); pruefe("Das andere schon", isinstance(app("frage", n="b", b={"b": "schalte", "g": L, "dp": 20, "an": True}), list))

# 6. Viele Geräte passen nicht in ein Päckchen, und das Tageskontingent ist endlich
for i in range(45): sag(f"hand viele{i:02d}{'ä' * 30} {K}x 127.0.0.{100 + i} 3.3")
r = app("frage", n="b", b={"b": "stand"}); pruefe("47 Geräte kommen vollständig an", len(r) if isinstance(r, list) else r, 47)
ntfy.kill(); ntfy.wait(); ntfy = vermittler(3); warte(lambda: sag("fernstand") == "VERBUNDEN", 20)
pruefe("Tagesgrenze: verständlicher Fehler", "!voll" in [app("frage", n="b", ms=3000, b={"b": "stand"}) for _ in range(3)])
java.stdin.close(); java.wait(5); node.stdin.close(); node.wait(5); ntfy.kill()
e = open(ziel + "/err").read(); pruefe("Keine Ausnahmen in Java", "Exception" in e, False)
if "Exception" in e: print(e[:3000])
print(f"Schalten über den Vermittler: {sum(zeiten) / len(zeiten) * 1000:.0f} ms im Mittel"); print(f"{n - fehler} von {n} bestanden"); sys.exit(fehler > 0)
