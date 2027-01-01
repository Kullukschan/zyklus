"""Nachgebaute Tuya-Geräte und ein nachgebauter Tuya-Server zum Testen ohne echte Lampen.
Benutzt TinyTuya zum Packen und Lesen der Pakete, also eine andere Umsetzung als die App.
Aufruf: nachbau.py [adresse=version:schluessel:kennung:art ...]"""
import base64, hashlib, hmac, json, os, socket, sys, threading, time, urllib.parse, uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from tinytuya.core import command_types as CT, header as H
from tinytuya.core.crypto_helper import AESCipher
from tinytuya.core.message_helper import TuyaMessage, pack_message, unpack_message, parse_header
from tinytuya.core.udp_helper import udpkey

LAMPE = {"20": True, "21": "white", "22": 1000, "23": 500, "24": "000003e803e8", "26": 0}
ALT = {"1": True, "2": "white", "3": 255, "4": 128, "5": "ff00000000ffff"}  # ältere Farblampe, Farbe in der langen Schreibweise
DOSE = {"1": False, "9": 0}
LEISTE = {"1": True, "2": False, "3": True, "9": 0}
DPS = {"lampe": LAMPE, "alt": ALT, "weiss": {k: v for k, v in LAMPE.items() if k != "24"}, "dose": DOSE, "leiste": LEISTE}


class Geraet:
    def __init__(self, ip, version, key, id, art, zicke=False):
        self.ip, self.version, self.key, self.id = ip, version, key.encode(), id
        self.dps, self.zicke = dict(DPS[art]), zicke  # zicke: beantwortet nur aufgezählte Fragen („device22“)
        self.client = self.sitzung = None
        self.nr, self.verbindungen, self.protokoll = 1, 0, []
        self.stumm = False
        self.srv = socket.socket()
        self.srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.srv.bind((ip, 6668)); self.srv.listen(5)
        threading.Thread(target=self.annehmen, daemon=True).start()

    def annehmen(self):
        while True:
            try: c, _ = self.srv.accept()
            except OSError: return  # Stecker gezogen
            if self.client:  # echte Geräte lassen oft nur eine Leitung zu
                try: self.client.shutdown(socket.SHUT_RDWR)
                except OSError: pass
            self.client = c; self.verbindungen += 1
            threading.Thread(target=self.bedienen, args=(c,), daemon=True).start()

    def trennen(self):
        try: self.client.shutdown(socket.SHUT_RDWR)
        except OSError: pass

    def stecker_ziehen(self):
        self.srv.shutdown(socket.SHUT_RDWR); self.srv.close(); self.trennen()

    def bedienen(self, c):
        puffer, key, seins = b"", self.key, None
        def genau(n):
            b = b""
            while len(b) < n:
                d = c.recv(n - len(b))
                if not d: raise EOFError
                b += d
            return b
        try:
            while True:
                kopf = genau(16)
                if kopf[:4] == H.PREFIX_6699_BIN: kopf += genau(2)
                h = parse_header(kopf)
                roh = kopf + genau(h.total_length - len(kopf))
                neu = self.version >= "3.4"
                m = unpack_message(roh, hmac_key=key if neu else None, no_retcode=True)
                assert m.crc_good, "Prüfsumme"
                p = m.payload
                vk = self.version.encode() + bytes(12)
                if self.version == "3.4": p = AESCipher(key).decrypt(p, False, decode_text=False, verify_padding=True)
                if m.cmd == CT.SESS_KEY_NEG_START:
                    seins, meins = p, os.urandom(16)
                    self.schick(c, key, CT.SESS_KEY_NEG_RESP, meins + hmac.new(self.key, seins, "sha256").digest())
                    continue
                if m.cmd == CT.SESS_KEY_NEG_FINISH:
                    assert p == hmac.new(self.key, meins, "sha256").digest(), "Handschlag"
                    x = bytes(a ^ b for a, b in zip(seins, meins))
                    key = AESCipher(self.key).encrypt(x, False, pad=False) if self.version == "3.4" else \
                        AESCipher(self.key).encrypt(x, False, pad=False, iv=seins[:12])[12:28]
                    self.sitzung = key
                    continue
                if neu: assert key != self.key, "ohne Handschlag"
                steuern = m.cmd in (CT.CONTROL, CT.CONTROL_NEW)
                if self.version == "3.1":
                    if steuern:
                        assert p[:3] == b"3.1"
                        assert p[3:19].decode() == hashlib.md5(b"data=" + p[19:] + b"||lpv=3.1||" + key).hexdigest()[8:24]
                        p = AESCipher(key).decrypt(p[19:], True, decode_text=False, verify_padding=True)
                else:
                    if steuern: assert p.startswith(vk), "Versionskopf"; p = p[15:]
                    if self.version == "3.3": p = AESCipher(key).decrypt(p, False, decode_text=False, verify_padding=True)
                o = json.loads(p)
                self.protokoll.append((m.cmd, o))
                if self.stumm: continue
                if m.cmd == CT.HEART_BEAT: self.schick(c, key, m.cmd, b"", m.seqno)
                elif m.cmd in (CT.DP_QUERY, CT.DP_QUERY_NEW):
                    assert neu == (m.cmd == CT.DP_QUERY_NEW)
                    if self.zicke: self.schick(c, key, m.cmd, b"json obj data unvalid", m.seqno)
                    else: self.schick(c, key, m.cmd, json.dumps({"devId": self.id, "dps": self.dps}).encode(), m.seqno)
                elif steuern:
                    dps = o["data"]["dps"] if neu else o["dps"]
                    if all(v is None for v in dps.values()):
                        self.schick(c, key, CT.STATUS, json.dumps({"dps": {k: self.dps[k] for k in dps if k in self.dps}}).encode()); continue
                    for k, v in dps.items(): assert type(self.dps[k]) is type(v), (k, v)
                    self.dps.update(dps)
                    self.schick(c, key, m.cmd, b"", m.seqno)
                    self.melde(dps)
        except (EOFError, OSError): pass
        except Exception as e:
            self.protokoll.append(("fehler", repr(e))); c.close()

    def melde(self, dps):
        o = {"protocol": 4, "t": int(time.time()), "data": {"dps": dps}} if self.version >= "3.4" else {"devId": self.id, "dps": dps}
        self.schick(self.client, self.sitzung or self.key, CT.STATUS, json.dumps(o).encode())

    def schick(self, c, key, cmd, p, nr=None):
        nr = nr or self.nr; self.nr += 1
        vk = self.version.encode() + bytes(12) if cmd == CT.STATUS else b""
        if self.version == "3.5":
            c.sendall(pack_message(TuyaMessage(nr, cmd, 0, vk + p, 0, True, H.PREFIX_6699_VALUE, True), hmac_key=key)); return
        if self.version == "3.4": p = AESCipher(key).encrypt(vk + p, False) if p or vk else b""
        elif self.version == "3.3" and p: p = vk + AESCipher(key).encrypt(p, False)
        elif self.version == "3.1" and cmd == CT.STATUS: 
            b = AESCipher(key).encrypt(p); p = b"3.1" + hashlib.md5(b"data=" + b + b"||lpv=3.1||" + key).hexdigest()[8:24].encode() + b
        c.sendall(pack_message(TuyaMessage(nr, cmd, 0, bytes(4) + p, 0, True, H.PREFIX_55AA_VALUE, None), hmac_key=key if self.version == "3.4" else None))

    def rufe(self, ziel=("127.0.0.1", 6667), ip=None):
        d = json.dumps({"ip": ip or self.ip, "gwId": self.id, "active": 2, "encrypt": True, "productKey": "x", "version": self.version}).encode()
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        if self.version == "3.1": d, ziel = pack_message(TuyaMessage(0, CT.UDP_NEW, 0, bytes(4) + d, 0, True, H.PREFIX_55AA_VALUE, None)), (ziel[0], ziel[1] - 1)
        elif self.version == "3.5": d = pack_message(TuyaMessage(0, CT.UDP_NEW, 0, d, 0, True, H.PREFIX_6699_VALUE, True), hmac_key=udpkey)
        else: d = pack_message(TuyaMessage(0, CT.UDP_NEW, 0, bytes(4) + AESCipher(udpkey).encrypt(d, False), 0, True, H.PREFIX_55AA_VALUE, None))
        s.sendto(d, ziel)


class Server:
    """Der Teil von Tuya, den die App einmal zum Abholen der Schlüssel braucht."""
    def __init__(self, geraete, port=8099, adresse=None):
        self.geraete, self.bestaetigt, self.abgemeldet = geraete, False, False
        srv = self
        class A(BaseHTTPRequestHandler):
            def log_message(self, *a): pass
            def antwort(self, o):
                b = json.dumps(o).encode(); self.send_response(200); self.send_header("Content-Length", len(b)); self.end_headers(); self.wfile.write(b)
            def do_POST(self): self.los()
            def do_GET(self): self.los()
            def los(self):
                koerper = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
                u = urllib.parse.urlsplit(self.path); q = dict(urllib.parse.parse_qsl(u.query))
                t = int(time.time() * 1000)
                if u.path.endswith("/qrcode/tokens"):
                    if q["usercode"] != "Abc123": return self.antwort({"success": False, "code": "E0020012", "msg": "user code invalid", "t": t})
                    return self.antwort({"success": True, "result": {"qrcode": "QR" + "x" * 30}, "t": t})
                if "/qrcode/tokens/" in u.path:
                    if not srv.bestaetigt: return self.antwort({"success": False, "code": "E0020007", "msg": "not login", "t": t})
                    return self.antwort({"success": True, "t": t, "result": {"access_token": "zugang", "refresh_token": "erneuerung", "expire_time": 7200, "uid": "u1",
                        "terminal_id": "t1", "username": "didi", "endpoint": adresse or "http://127.0.0.1:%d" % port}})
                rid, hk = self.headers["X-requestId"], hashlib.md5((self.headers["X-requestId"] + "erneuerung").encode()).hexdigest()
                key = hmac.new(rid.encode(), hk.encode(), "sha256").hexdigest()[:16].encode()
                enc = q.get("encdata") or (json.loads(koerper)["encdata"] if koerper else "")
                sig = "||".join(f"{k}={self.headers[k]}" for k in ("X-appKey", "X-requestId", "X-sid", "X-time", "X-token") if self.headers.get(k)) + enc
                if hmac.new(hk.encode(), sig.encode(), "sha256").hexdigest() != self.headers["X-sign"] or srv.abgemeldet:
                    return self.antwort({"success": False, "code": 1004, "msg": "sign invalid", "t": t})
                daten = {}
                if enc:
                    b = base64.b64decode(enc); daten = json.loads(AESGCM(key).decrypt(b[:12], b[12:], None))
                r = srv.ruf(u.path, daten)
                iv = os.urandom(12)
                self.antwort({"success": True, "t": t, "result": base64.b64encode(iv + AESGCM(key).encrypt(iv, (r if isinstance(r, str) else json.dumps(r)).encode(), None)).decode()})
        self.http = ThreadingHTTPServer(("0.0.0.0", port), A)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()

    def ruf(self, pfad, daten):
        if pfad.endswith("/users/homes"): return [{"ownerId": 77, "name": "Zuhause"}]
        if pfad.endswith("/home/devices"):
            assert daten == {"homeId": "77"}, daten
            return self.geraete
        if pfad.endswith("/terminal/expire"):
            assert daten == {"accessToken": "zugang", "terminalId": "t1"}; self.abgemeldet = True; return "true"
        g = next(g for g in self.geraete if g["id"] in pfad)
        if pfad.endswith("/room"): return {"id": 5, "name": g["raum"]} if g.get("raum") else {}
        if pfad.endswith("/specifications"): return {"functions": [], "status": []}
        if pfad.endswith("/custom-type"): return "false"
        if pfad.endswith("/dp-report-types"): return []
        return {"productKey": "x", "dpStatusRelationDTOS": [{"dpId": i, "dpCode": c, "statusCode": c, "valueType": "x", "valueDesc": d, "supportLocal": True,
            "valueConvert": "default", "statusFormat": "{}", "enumMappingMap": {}} for i, c, d in g["dp"]]}


BOOL, HELL = "{}", '{"min":10,"max":1000,"scale":0,"step":1}'
LAMPE_DP = [(20, "switch_led", BOOL), (21, "work_mode", "{}"), (22, "bright_value", HELL), (23, "temp_value", '{"min":0,"max":1000}'), (24, "colour_data", "{}")]
def wolke(id, name, art, key, dp, raum="", **mehr):
    return {"id": id, "name": name, "category": art, "local_key": key, "product_id": "x", "product_name": "x", "sub": False, "uuid": id, "asset_id": "", "online": True,
            "icon": "", "ip": "", "time_zone": "+01:00", "active_time": 0, "create_time": 0, "update_time": 0, "status": [], "dp": dp, "raum": raum, **mehr}
