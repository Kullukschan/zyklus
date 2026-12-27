package de.didi.schaltzentrale.kern;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Holt einmalig die Geräteliste samt Schlüsseln bei Tuya ab und meldet sich danach wieder ab.
 * Der Weg ist der, den Tuya für Home Assistant anbietet: Nutzer-Code eingeben, QR-Code mit Smart Life scannen.
 * Es braucht kein Entwicklerkonto, und das Tuya-Passwort bekommt diese App nie zu sehen.
 * Nachgebaut nach tuya-device-sharing-sdk (MIT-Lizenz, Copyright Tuya Inc.).
 */
public final class Tuya {
    public static final String ANMELDUNG = "https://apigw.iotbing.com";
    private static final String KENNUNG = "HA_3y9q4ak7g4ephrvke", SCHEMA = "haauthorize";
    private static final List<String> LAMPEN = Arrays.asList("dj", "dd", "xdd", "fwd", "dc", "gyd", "fsd", "tyndj", "tgq", "tgkg");
    // Bewusst eng: keine Schlösser, Tore, Heizungen oder Kameras
    private static final List<String> SCHALTER = Arrays.asList("cz", "pc", "kg", "tdq", "qjdcz");

    public static final class Fehler extends IOException {
        public Fehler(String s) {
            super(s);
        }
    }

    public static final class Ergebnis {
        public final List<Geraet> geraete = new ArrayList<>();
        /** Namen von Geräten, die diese App nicht schaltet, mit Grund. */
        public final List<String> ausgelassen = new ArrayList<>();
    }

    private final String anmeldung, nutzerCode;
    private String qrToken, endpunkt, zugang, erneuerung, terminal;

    public Tuya(String anmeldung, String nutzerCode) {
        this.anmeldung = anmeldung;
        this.nutzerCode = nutzerCode;
    }

    /** Erster Schritt: liefert den Text für den QR-Code. */
    public String qrText() throws IOException {
        JSONObject o = roh("POST", anmeldung + "/v1.0/m/life/home-assistant/qrcode/tokens?clientid=" + KENNUNG + "&usercode=" + url(nutzerCode) + "&schema=" + SCHEMA, null, null);
        JSONObject r = o.optJSONObject("result");
        if (!o.optBoolean("success") || r == null || r.optString("qrcode").isEmpty()) throw fehler(o);
        qrToken = r.optString("qrcode");
        return "tuyaSmart--qrLogin?token=" + qrToken;
    }

    /** Zweiter Schritt: true, sobald der QR-Code in Smart Life bestätigt wurde. */
    public boolean bestaetigt() throws IOException {
        JSONObject o = roh("GET", anmeldung + "/v1.0/m/life/home-assistant/qrcode/tokens/" + url(qrToken) + "?clientid=" + KENNUNG + "&usercode=" + url(nutzerCode), null, null);
        JSONObject r = o.optJSONObject("result");
        if (!o.optBoolean("success") || r == null) return false;
        endpunkt = r.optString("endpoint");
        zugang = r.optString("access_token");
        erneuerung = r.optString("refresh_token");
        terminal = r.optString("terminal_id");
        if (!endpunkt.startsWith("https://") && !endpunkt.startsWith(anmeldung)) throw new Fehler("Tuya nennt eine unsichere Adresse.");
        return true;
    }

    /** Dritter Schritt. */
    public Ergebnis geraete() throws IOException {
        Ergebnis e = new Ergebnis();
        try {
            JSONArray haeuser = (JSONArray) ruf("GET", "/v1.0/m/life/users/homes", null);
            for (int h = 0; h < haeuser.length(); h++) {
                JSONArray a = (JSONArray) ruf("GET", "/v1.0/m/life/ha/home/devices", new JSONObject().put("homeId", haeuser.getJSONObject(h).get("ownerId").toString()));
                for (int i = 0; i < a.length(); i++) uebernimm(a.getJSONObject(i), e);
            }
        } catch (JSONException | ClassCastException x) {
            throw new Fehler("Tuya hat unerwartet geantwortet.");
        }
        return e;
    }

    private void uebernimm(JSONObject o, Ergebnis e) throws IOException, JSONException {
        String id = o.getString("id"), name = o.optString("name", id), art = o.optString("category"), key = o.optString("local_key");
        boolean lampe = LAMPEN.contains(art);
        if (!lampe && !SCHALTER.contains(art)) {
            e.ausgelassen.add(name + ": keine Lampe oder Steckdose");
            return;
        }
        if (o.optBoolean("sub")) {
            e.ausgelassen.add(name + ": hängt an einer Funkzentrale statt am WLAN");
            return;
        }
        if (key.length() != 16) {
            e.ausgelassen.add(name + ": Tuya liefert keinen Schlüssel");
            return;
        }
        List<Kanal> kanaele = new ArrayList<>();
        try {
            JSONObject d = (JSONObject) ruf("GET", "/v1.0/m/life/devices/" + id + "/status", null);
            kanaele = kanaele(d.optJSONArray("dpStatusRelationDTOS"));
        } catch (Fehler | ClassCastException x) {
            // Dann zeigt das Gerät selbst beim ersten Verbinden, was es kann
        }
        String raum = "";
        try {
            Object r = ruf("GET", "/v1.0/m/thing/ha/" + id + "/room", null);
            if (r instanceof JSONObject) raum = ((JSONObject) r).optString("name");
        } catch (Fehler x) {
            // Räume sind nur Beiwerk
        }
        e.geraete.add(new Geraet(id, name, raum, lampe, key, null, null, kanaele));
    }

    static List<Kanal> kanaele(JSONArray dps) throws JSONException {
        List<Kanal> r = new ArrayList<>();
        int dosen = 0;
        for (int i = 0; dps != null && i < dps.length(); i++) if (istSchalter(dps.getJSONObject(i).optString("dpCode"))) dosen++;
        for (int i = 0; dps != null && i < dps.length(); i++) {
            JSONObject o = dps.getJSONObject(i);
            String code = o.optString("dpCode");
            int dp = o.getInt("dpId");
            if (istSchalter(code)) {
                String nr = code.replaceAll("\\D", "");
                r.add(new Kanal(dp, Kanal.SCHALTER, dosen < 2 ? "" : code.startsWith("switch_usb") ? "USB " + nr : nr.isEmpty() ? "Schalter" : "Dose " + nr, 0, 0));
            } else if (code.matches("bright_value(_v2|_1)?") || code.matches("temp_value(_v2)?")) {
                JSONObject b = new JSONObject(o.optString("valueDesc", "{}"));
                int max = b.optInt("max", 1000);
                r.add(new Kanal(dp, code.startsWith("b") ? Kanal.HELLIGKEIT : Kanal.WAERME, "", b.optInt("min"), max));
            }
        }
        // Ohne Schalter ist die Auskunft unbrauchbar, dann zeigt das Gerät selbst, was es kann
        return dosen == 0 ? new ArrayList<>() : r;
    }

    private static boolean istSchalter(String code) {
        return code.matches("switch(_led|_usb)?(_?\\d)?|led_switch");
    }

    /** Letzter Schritt: Der Zugang wird bei Tuya beendet und hier vergessen. */
    public void abmelden() {
        if (zugang == null) return;
        try {
            ruf("POST", "/v1.0/m/token/terminal/expire", new JSONObject().put("accessToken", zugang).put("terminalId", terminal));
        } catch (IOException | JSONException e) {
            // Der Zugang läuft bei Tuya nach kurzer Zeit von selbst ab
        } finally {
            zugang = erneuerung = terminal = null;
        }
    }

    private Object ruf(String art, String pfad, JSONObject daten) throws IOException {
        try {
            String rid = UUID.randomUUID().toString(), zeit = "" + System.currentTimeMillis();
            String hash = Krypto.hex(Krypto.md5(Krypto.utf8(rid + erneuerung)));
            byte[] key = Krypto.utf8(Krypto.hex(Krypto.hmac(Krypto.utf8(rid), Krypto.utf8(hash))).substring(0, 16));
            String enc = "";
            if (daten != null) {
                byte[] iv = Krypto.zufall(12);
                enc = Krypto.base64(Krypto.zusammen(iv, Krypto.gcm(true, key, iv, null, Krypto.utf8(daten.toString()))));
            }
            String zuSignieren = "X-appKey=" + KENNUNG + "||X-requestId=" + rid + "||X-time=" + zeit + "||X-token=" + zugang + enc;
            String[] kopf = {"X-appKey", KENNUNG, "X-requestId", rid, "X-sid", "", "X-time", zeit, "X-token", zugang,
                    "X-sign", Krypto.hex(Krypto.hmac(Krypto.utf8(hash), Krypto.utf8(zuSignieren)))};
            boolean get = art.equals("GET");
            JSONObject o = roh(art, endpunkt + pfad + (get && daten != null ? "?encdata=" + url(enc) : ""),
                    get || daten == null ? null : new JSONObject().put("encdata", enc).toString(), kopf);
            if (!o.optBoolean("success")) throw fehler(o);
            Object r = o.opt("result");
            if (!(r instanceof String)) return r;
            byte[] b = Krypto.base64((String) r);
            if (b.length < 28) throw new Fehler("Tuya hat unerwartet geantwortet.");
            String klar = Krypto.text(Krypto.gcm(false, key, Arrays.copyOf(b, 12), null, Krypto.ab(b, 12))).trim();
            if (klar.startsWith("{")) return new JSONObject(klar);
            if (klar.startsWith("[")) return new JSONArray(klar);
            return klar;
        } catch (GeneralSecurityException | JSONException e) {
            throw new Fehler("Die Antwort von Tuya ließ sich nicht lesen.");
        }
    }

    private static Fehler fehler(JSONObject o) {
        String m = o.optString("msg");
        return new Fehler("Tuya meldet: " + (m.isEmpty() ? "unbekannter Fehler" : m) + (o.has("code") ? " (" + o.optString("code") + ")" : ""));
    }

    private static String url(String s) throws IOException {
        return URLEncoder.encode(s, "UTF-8");
    }

    private static JSONObject roh(String art, String url, String koerper, String[] kopf) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        try {
            c.setRequestMethod(art);
            c.setConnectTimeout(10000);
            c.setReadTimeout(15000);
            c.setInstanceFollowRedirects(false);
            for (int i = 0; kopf != null && i < kopf.length; i += 2) c.setRequestProperty(kopf[i], kopf[i + 1]);
            if (art.equals("POST")) {
                byte[] b = Krypto.utf8(koerper == null ? "" : koerper);
                c.setDoOutput(true);
                if (koerper != null) c.setRequestProperty("Content-Type", "application/json");
                c.setFixedLengthStreamingMode(b.length);
                try (OutputStream o = c.getOutputStream()) {
                    o.write(b);
                }
            }
            if (c.getResponseCode() != 200) throw new Fehler("Tuya antwortet mit Fehler " + c.getResponseCode() + ".");
            ByteArrayOutputStream r = new ByteArrayOutputStream();
            try (InputStream i = c.getInputStream()) {
                byte[] p = new byte[8192];
                for (int n; (n = i.read(p)) > 0; ) r.write(p, 0, n);
            }
            return new JSONObject(Krypto.text(r.toByteArray()));
        } catch (JSONException e) {
            throw new Fehler("Tuya hat unerwartet geantwortet.");
        } finally {
            c.disconnect();
        }
    }
}
