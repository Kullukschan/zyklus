package de.didi.schaltzentrale.kern;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Nimmt Befehle aus der Familie-App an, auch von unterwegs.
 *
 * Dieses Handy hält selbst eine Verbindung nach außen offen, am Router wird nichts freigegeben. Der Vermittler (ntfy) reicht nur
 * verschlüsselte Päckchen weiter und speichert sie nicht. Jedes gekoppelte Handy hat einen eigenen Schlüssel, den nur es selbst und
 * dieses Handy kennen. Ein Päckchen gilt nur kurz und nur einmal, darum lässt sich ein mitgeschnittener Befehl nicht wiederholen.
 */
public final class Fernzugriff {
    public static final String VERMITTLER = "https://ntfy.sh";
    /** So weit dürfen die Uhren auseinanderliegen. So lange werden auch die Nummern der Befehle gemerkt. */
    static final long FRISCH_MS = 60000;
    private static final long KOPPELN_MS = 600000, ZUSCHAUEN_MS = 600000, STAND_VERZOEGERT_MS = 700;
    /** Der Vermittler schickt alle 45 Sekunden ein Lebenszeichen. */
    private static final int LESEN_MS = 110000, VERBINDEN_MS = 20000;
    /** Der Vermittler nimmt höchstens 4096 Zeichen an, verschlüsselt und in Base64 wächst der Text um gut ein Drittel. */
    private static final int TEIL_BYTES = 2600, MAX_ZEILE = 20000;
    // Ohne I, O, 0 und 1, damit sich beim Abtippen nichts verwechseln lässt
    private static final String ZEICHEN = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final int CODE_LAENGE = 20;

    public enum Stand { AUS, VERBINDE, VERBUNDEN, GETRENNT }

    /** Öffnet Verbindungen. Die App ergänzt auf alten Handys fehlende Wurzelzertifikate. */
    public interface Netz {
        HttpURLConnection oeffne(URL u) throws IOException;
    }

    /** Ein gekoppeltes Handy, wie die Oberfläche es sieht. */
    public static final class Handy {
        public final String id;
        public final String name;
        /** Letzter gültiger Befehl oder 0. */
        public final long zuletzt;

        Handy(String id, String name, long zuletzt) {
            this.id = id;
            this.name = name;
            this.zuletzt = zuletzt;
        }
    }

    /** Alles, was aus einem Geheimnis abgeleitet wird. Die Fächer beim Vermittler verraten nichts über den Schlüssel. */
    static final class Kanalschluessel {
        final byte[] aes;
        final String hin, her;

        Kanalschluessel(byte[] geheimnis) throws GeneralSecurityException {
            aes = Krypto.hmac(geheimnis, Krypto.utf8("schaltzentrale schluessel"));
            hin = fach(geheimnis, "hin");
            her = fach(geheimnis, "her");
        }

        private static String fach(byte[] g, String richtung) throws GeneralSecurityException {
            return "sz" + Krypto.hex(Krypto.hmac(g, Krypto.utf8("schaltzentrale fach " + richtung))).substring(0, 40);
        }

        String zu(String richtung, String klartext) throws GeneralSecurityException {
            byte[] iv = Krypto.zufall(12);
            return Krypto.base64(Krypto.zusammen(iv, Krypto.gcm(true, aes, iv, Krypto.utf8(richtung), Krypto.utf8(klartext))));
        }

        String auf(String richtung, String paket) throws GeneralSecurityException {
            byte[] b = Krypto.base64(paket);
            if (b.length < 29) throw new GeneralSecurityException("zu kurz");
            return Krypto.text(Krypto.gcm(false, aes, java.util.Arrays.copyOf(b, 12), Krypto.utf8(richtung), Krypto.ab(b, 12)));
        }
    }

    private static final class Eintrag {
        final String id, name;
        final byte[] geheimnis;
        final Kanalschluessel k;
        long zuletzt, schautBis;
        String gesendet = "";

        Eintrag(String id, String name, byte[] geheimnis) throws GeneralSecurityException {
            this.id = id;
            this.name = name;
            this.geheimnis = geheimnis;
            k = new Kanalschluessel(geheimnis);
        }
    }

    /** Der Code auf dem Bildschirm. Gilt zehn Minuten und nur für ein Handy. */
    private static final class Kopplung {
        final String code;
        final Kanalschluessel k;
        final long bis = System.currentTimeMillis() + KOPPELN_MS;
        /** Das Handy, das sich damit gemeldet hat. */
        Eintrag handy;

        Kopplung(String code) throws GeneralSecurityException {
            this.code = code;
            k = new Kanalschluessel(Krypto.utf8(code));
        }

        boolean gilt() {
            return System.currentTimeMillis() < bis;
        }
    }

    private final Zentrale zentrale;
    private final Zentrale.Speicher speicher;
    private final Plan plan;
    private final String vermittler;
    private final Netz netz;
    private final List<Eintrag> handys = new ArrayList<>();
    private final Map<String, Long> gesehen = new HashMap<>();
    private final ScheduledExecutorService arbeit = Executors.newScheduledThreadPool(3, r -> {
        Thread t = new Thread(r, "fernzugriff");
        t.setDaemon(true);
        return t;
    });
    private final Zentrale.Beobachter horcher = this::standGeaendert;
    private Kopplung kopplung;
    private HttpURLConnection leitung;
    private Thread faden;
    private boolean standGeplant;
    /** Ältere Befehle zählen nicht: Nach einem Neustart fehlt die Liste der schon ausgeführten. */
    private long seit;
    private volatile Stand stand = Stand.AUS;
    private volatile boolean voll;
    private volatile Zentrale.Beobachter beobachter;

    public Fernzugriff(Zentrale zentrale, Plan plan, Zentrale.Speicher speicher, String vermittler, Netz netz) throws IOException {
        this.zentrale = zentrale;
        this.plan = plan;
        this.speicher = speicher;
        this.vermittler = vermittler;
        this.netz = netz;
        String s = speicher.lesen();
        if (s == null) return;
        try {
            JSONArray a = new JSONArray(s);
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                Eintrag e = new Eintrag(o.getString("id"), o.getString("name"), Krypto.base64(o.getString("geheimnis")));
                e.zuletzt = o.optLong("zuletzt");
                handys.add(e);
            }
        } catch (JSONException | GeneralSecurityException e) {
            throw new IOException("Liste der Handys ist unlesbar", e);
        }
    }

    public void beobachte(Zentrale.Beobachter b) {
        beobachter = b;
    }

    private void melde() {
        Zentrale.Beobachter b = beobachter;
        if (b != null) b.geaendert();
    }

    public Stand stand() {
        return stand;
    }

    /** Der Vermittler nimmt gerade nichts mehr an, weil das Tageskontingent verbraucht ist. */
    public boolean voll() {
        return voll;
    }

    public synchronized List<Handy> handys() {
        List<Handy> r = new ArrayList<>();
        for (Eintrag e : handys) r.add(new Handy(e.id, e.name, e.zuletzt));
        return r;
    }

    public synchronized void start() {
        if (faden != null) return;
        seit = System.currentTimeMillis();
        zentrale.horche(horcher);
        faden = Zentrale.thread("vermittler", this::lauschen);
    }

    public synchronized void stopp() {
        zentrale.vergiss(horcher);
        faden = null;
        neuVerbinden();
    }

    /** Nach einem Netzwechsel oder wenn ein Handy dazukommt: Leitung neu aufbauen. */
    public synchronized void neuVerbinden() {
        final HttpURLConnection c = leitung;
        leitung = null;
        // Schließen kann ins Netz schreiben, das darf nicht im Oberflächen-Thread passieren
        if (c != null) arbeit.execute(c::disconnect);
        // Der alte Thread hängt vielleicht noch im Lesen fest. Der neue wartet nicht auf ihn, der alte endet von selbst.
        if (faden != null) faden = Zentrale.thread("vermittler", this::lauschen);
        notifyAll();
    }

    // ---------------------------------------------------------------- Koppeln

    /** Neuer Code für genau ein Handy. Ein älterer gilt damit nicht mehr. */
    public synchronized String koppeln() {
        StringBuilder s = new StringBuilder();
        for (byte b : Krypto.zufall(CODE_LAENGE)) s.append(ZEICHEN.charAt(b & 31));
        try {
            kopplung = new Kopplung(s.toString());
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
        neuVerbinden();
        return s.toString();
    }

    /** Name des Handys, das sich mit diesem Code gemeldet hat, sonst null. */
    public synchronized String gekoppelt(String code) {
        return kopplung != null && kopplung.code.equals(code) && kopplung.handy != null ? kopplung.handy.name : null;
    }

    public synchronized boolean codeGilt(String code) {
        return kopplung != null && kopplung.code.equals(code) && kopplung.gilt();
    }

    public synchronized void koppelnBeenden() {
        // Das neue Handy bekommt seine Antwort noch, danach verfällt der Code von selbst
        if (kopplung == null || kopplung.handy != null) return;
        kopplung = null;
        neuVerbinden();
    }

    public synchronized void entfernen(String id) throws IOException {
        for (int i = 0; i < handys.size(); i++) {
            Eintrag e = handys.get(i);
            if (!e.id.equals(id)) continue;
            handys.remove(i);
            try {
                sichern();
            } catch (IOException x) {
                handys.add(i, e);
                throw x;
            }
            if (kopplung != null && kopplung.handy == e) kopplung = null;
            neuVerbinden();
            melde();
            try {
                JSONObject o = new JSONObject().put("weg", true);
                arbeit.execute(() -> sende(e.k, o));
            } catch (JSONException x) {
                throw new IllegalStateException(x);
            }
            return;
        }
    }

    private synchronized void sichern() throws IOException {
        JSONArray a = new JSONArray();
        try {
            for (Eintrag e : handys) a.put(new JSONObject().put("id", e.id).put("name", e.name).put("geheimnis", Krypto.base64(e.geheimnis)).put("zuletzt", e.zuletzt));
        } catch (JSONException e) {
            throw new IOException(e);
        }
        speicher.schreiben(a.toString());
    }

    // ---------------------------------------------------------------- Leitung zum Vermittler

    private synchronized String faecher() {
        StringBuilder s = new StringBuilder();
        for (Eintrag e : handys) s.append(',').append(e.k.hin);
        if (kopplung != null && kopplung.gilt()) s.append(',').append(kopplung.k.hin);
        return s.length() == 0 ? "" : s.substring(1);
    }

    private void stand(Stand s) {
        synchronized (this) {
            if (stand == s || faden != Thread.currentThread()) return;
            stand = s;
        }
        melde();
    }

    /** Läuft, bis ein neuerer Thread die Leitung übernimmt. */
    private void lauschen() {
        int fehlversuche = 0;
        while (true) {
            String f = faecher();
            HttpURLConnection c = null;
            if (f.isEmpty()) {
                stand(Stand.AUS);
            } else {
                try {
                    if (stand == Stand.AUS) stand(Stand.VERBINDE);
                    c = netz.oeffne(new URL(vermittler + "/" + f + "/json"));
                    c.setConnectTimeout(VERBINDEN_MS);
                    c.setReadTimeout(LESEN_MS);
                    c.setRequestProperty("Accept-Encoding", "identity");
                    synchronized (this) {
                        if (faden != Thread.currentThread()) return;
                        leitung = c;
                    }
                    if (c.getResponseCode() != 200) throw new IOException("Vermittler antwortet mit " + c.getResponseCode());
                    try (BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
                        for (String z; (z = zeile(r)) != null; ) {
                            synchronized (this) {
                                if (faden != Thread.currentThread()) return;
                            }
                            fehlversuche = 0;
                            stand(Stand.VERBUNDEN);
                            JSONObject o = new JSONObject(z);
                            if (!"message".equals(o.optString("event"))) continue;
                            String fach = o.optString("topic"), paket = o.optString("message");
                            arbeit.execute(() -> annehmen(fach, paket));
                        }
                    }
                } catch (Exception e) {
                    // Abrisse sind normal, unten geht es nach einer Pause weiter
                } finally {
                    synchronized (this) {
                        if (leitung == c) leitung = null;
                    }
                    if (c != null) c.disconnect();
                }
                if (++fehlversuche > 1) stand(Stand.GETRENNT);
            }
            synchronized (this) {
                long bis = System.nanoTime() / 1000000 + Math.min(60000, 1000L << Math.min(6, fehlversuche));
                try {
                    while (faden == Thread.currentThread()) {
                        long rest = bis - System.nanoTime() / 1000000;
                        if (f.isEmpty()) wait(); else if (rest > 0) wait(rest); else break;
                    }
                } catch (InterruptedException e) {
                    return;
                }
                if (faden != Thread.currentThread()) return;
            }
        }
    }

    /** Wie readLine, aber eine endlose Zeile darf den Speicher nicht füllen. */
    private static String zeile(BufferedReader r) throws IOException {
        StringBuilder s = new StringBuilder();
        for (int c; (c = r.read()) >= 0; ) {
            if (c == '\n') return s.toString();
            if (s.length() >= MAX_ZEILE) throw new IOException("Zeile zu lang");
            s.append((char) c);
        }
        return null;
    }

    private boolean sende(Kanalschluessel k, JSONObject o) {
        HttpURLConnection c = null;
        try {
            o.put("t", System.currentTimeMillis());
            byte[] b = Krypto.utf8(k.zu("her", o.toString()));
            // cache=no: nichts aufheben. firebase=no: nicht an Google weiterreichen.
            c = netz.oeffne(new URL(vermittler + "/" + k.her + "?cache=no&firebase=no"));
            c.setConnectTimeout(VERBINDEN_MS);
            c.setReadTimeout(VERBINDEN_MS);
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setFixedLengthStreamingMode(b.length);
            try (OutputStream a = c.getOutputStream()) {
                a.write(b);
            }
            int code = c.getResponseCode();
            boolean war = voll;
            voll = code == 429;
            if (war != voll) melde();
            if (code != 200) return false;
            // Zu Ende lesen, damit die Verbindung für die nächste Antwort offen bleibt
            try (InputStream e = c.getInputStream()) {
                byte[] weg = new byte[1024];
                while (e.read(weg) >= 0) { }
            }
            return true;
        } catch (IOException | JSONException | GeneralSecurityException e) {
            if (c != null) c.disconnect();
            return false;
        }
    }

    // ---------------------------------------------------------------- Befehle

    private void annehmen(String fach, String paket) {
        Eintrag e = null;
        Kopplung p = null;
        synchronized (this) {
            for (Eintrag x : handys) if (x.k.hin.equals(fach)) e = x;
            if (e == null && kopplung != null && kopplung.gilt() && kopplung.k.hin.equals(fach)) p = kopplung;
        }
        if (e == null && p == null) return;
        Kanalschluessel k = e != null ? e.k : p.k;
        try {
            JSONObject o = new JSONObject(k.auf("hin", paket));
            String id = o.getString("id");
            long t = o.getLong("t"), jetzt = System.currentTimeMillis();
            synchronized (this) {
                for (Iterator<Long> i = gesehen.values().iterator(); i.hasNext(); ) if (i.next() < jetzt - 3 * FRISCH_MS) i.remove();
                // Schon ausgeführt: nicht einmal antworten
                if (gesehen.containsKey(id)) return;
                if (Math.abs(jetzt - t) <= FRISCH_MS && t >= seit) gesehen.put(id, jetzt); else t = -1;
            }
            if (t < 0) {
                // Meist geht nur eine Uhr falsch. Die Antwort nennt die hiesige Zeit, damit fragt die Familie-App noch einmal richtig.
                sende(k, new JSONObject().put("zu", id).put("ok", false).put("uhr", true));
                return;
            }
            if (p != null) aufnehmen(p, id, o); else ausfuehren(e, id, o);
        } catch (GeneralSecurityException | JSONException | IllegalArgumentException x) {
            // Falscher Schlüssel oder Unsinn: Wer nicht gekoppelt ist, bekommt keine Antwort
        }
    }

    private void aufnehmen(Kopplung p, String id, JSONObject o) throws JSONException, GeneralSecurityException {
        if (!"koppeln".equals(o.getString("b"))) return;
        byte[] neu = Krypto.base64(o.getString("neu"));
        if (neu.length != 32) return;
        String name = o.optString("name").trim();
        name = name.isEmpty() ? "Handy" : name.substring(0, Math.min(40, name.length()));
        boolean ok = true;
        synchronized (this) {
            if (kopplung != p) return;
            if (p.handy == null) {
                Eintrag e = new Eintrag(Krypto.hex(Krypto.zufall(8)), name, neu);
                handys.add(e);
                try {
                    sichern();
                    p.handy = e;
                } catch (IOException x) {
                    handys.remove(e);
                    ok = false;
                }
                neuVerbinden();
            } else {
                // Dasselbe Handy darf nachfragen, falls die Antwort verloren ging. Ein zweites nicht.
                ok = java.security.MessageDigest.isEqual(p.handy.geheimnis, neu);
            }
        }
        melde();
        JSONObject a = new JSONObject().put("zu", id).put("ok", ok);
        if (!ok) a.put("f", "Dieser Code wurde schon benutzt. Lass dir in der Schaltzentrale einen neuen anzeigen.");
        sende(p.k, a);
    }

    private void ausfuehren(Eintrag e, String id, JSONObject o) throws JSONException {
        synchronized (this) {
            long jetzt = System.currentTimeMillis();
            boolean merken = jetzt - e.zuletzt > 3600000;
            e.zuletzt = jetzt;
            e.schautBis = jetzt + ZUSCHAUEN_MS;
            // Der Code hat seinen Dienst getan, sobald das neue Handy seinen eigenen Schlüssel benutzt
            if (kopplung != null && kopplung.handy == e) kopplung = null;
            if (merken) {
                try {
                    sichern();
                } catch (IOException x) {
                    // Nur die Anzeige „zuletzt benutzt“ wäre nach einem Neustart alt
                }
            }
        }
        Befehl b;
        switch (o.getString("b")) {
            case "stand":
                antworte(e, id, null);
                melde();
                return;
            case "schalte":
                b = Befehl.schalte(echt(o.getString("g")), o.optInt("dp"), o.getBoolean("an"));
                break;
            case "stelle":
                b = Befehl.stelle(echt(o.getString("g")), Kanal.WAERME.equals(o.getString("art")) ? Befehl.Tat.WAERME : Befehl.Tat.HELLIGKEIT, o.getInt("p"));
                break;
            case "farbe":
                b = Befehl.farbe(echt(o.getString("g")), o.getInt("h"), o.getInt("s"));
                break;
            case "weiss":
                b = Befehl.weiss(echt(o.getString("g")));
                break;
            case "allesaus":
                b = Befehl.allesAus();
                break;
            case "plan":
            case "timer":
            case "timerweg":
            case "zeit":
            case "zeitweg":
            case "zufall":
                planen(e, id, o);
                return;
            default:
                sende(e.k, new JSONObject().put("zu", id).put("ok", false).put("f", "Diesen Befehl kennt die Schaltzentrale noch nicht. Bitte dort die neue Version installieren."));
                return;
        }
        plan.vonHand(b.geraet);
        // Kurz warten: Das Gerät meldet seinen neuen Stand gleich nach der Bestätigung
        zentrale.ausfuehren(b, fehler -> arbeit.schedule(() -> antworte(e, id, fehler), 250, TimeUnit.MILLISECONDS));
    }

    // ---------------------------------------------------------------- Timer, Uhrzeiten und Zufallsmodus

    private void planen(Eintrag e, String id, JSONObject o) throws JSONException {
        String fehler = null;
        try {
            switch (o.getString("b")) {
                case "timer": plan.timer(echteZiele(o), o.getInt("m"), o.optBoolean("an"), true); break;
                case "timerweg": plan.timerWeg(o.getString("i")); break;
                case "zeit": plan.zeit(o.has("i") ? o.getString("i") : null, echteZiele(o), o.getInt("m"), o.getInt("w"), o.getBoolean("an"), o.optBoolean("ak", true)); break;
                case "zeitweg": plan.zeitWeg(o.getString("i")); break;
                case "zufall": plan.zufall(new Plan.Zufall(o.getBoolean("an"), o.getInt("von"), o.getInt("bis"), echteZiele(o))); break;
                default:
            }
        } catch (IllegalArgumentException x) {
            fehler = x.getMessage();
        } catch (IOException x) {
            fehler = "Die Schaltzentrale konnte das nicht speichern.";
        }
        // Der Plan geht als Text in Stücken, weil ein Päckchen nicht beliebig groß sein darf
        String s = planText();
        int stueck = TEIL_BYTES / 2, von = (s.length() + stueck - 1) / stueck;
        long nummer = System.currentTimeMillis();
        for (int i = 0; i < von; i++) {
            JSONObject a = new JSONObject().put("zu", id).put("ok", fehler == null).put("s", nummer).put("teil", i).put("von", von).put("p", s.substring(i * stueck, Math.min(s.length(), (i + 1) * stueck)));
            if (fehler != null) a.put("f", fehler);
            if (!sende(e.k, a)) return;
        }
    }

    private List<String> echteZiele(JSONObject o) throws JSONException {
        List<String> r = new ArrayList<>();
        for (String z : Plan.liste(o.getJSONArray("g"))) {
            String g = echt(Plan.geraet(z));
            if (!g.isEmpty()) r.add(Plan.dose(z) == 0 ? g : g + "#" + Plan.dose(z));
        }
        return r;
    }

    private JSONArray getarnt(List<String> ziele) {
        JSONArray a = new JSONArray();
        for (String z : ziele) a.put(tarnung(Plan.geraet(z)) + z.substring(Plan.geraet(z).length()));
        return a;
    }

    private String planText() throws JSONException {
        JSONArray t = new JSONArray(), u = new JSONArray();
        for (Plan.Timer x : plan.timer()) t.put(new JSONObject().put("i", x.id).put("g", getarnt(x.ziele)).put("um", x.um).put("an", x.an));
        for (Plan.Zeit x : plan.zeiten()) u.put(new JSONObject().put("i", x.id).put("g", getarnt(x.ziele)).put("m", x.minute).put("w", x.tage).put("an", x.an).put("ak", x.aktiv));
        Plan.Zufall z = plan.zufall();
        return new JSONObject().put("t", t).put("u", u).put("z", new JSONObject().put("an", z.an).put("von", z.von).put("bis", z.bis).put("g", getarnt(z.ziele))).toString();
    }

    /** Nach außen gehen nicht die Tuya-Kennungen, sondern daraus errechnete. Leer heißt unbekannt, niemals „alle“. */
    static String tarnung(String id) {
        try {
            return Krypto.hex(Krypto.hmac(Krypto.utf8("schaltzentrale geraet"), Krypto.utf8(id))).substring(0, 16);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    private String echt(String getarnt) {
        for (Geraet g : zentrale.geraete()) if (tarnung(g.id).equals(getarnt)) return g.id;
        return "";
    }

    private JSONArray geraete() throws JSONException {
        JSONArray a = new JSONArray();
        for (Geraet g : zentrale.geraete()) {
            JSONArray k = new JSONArray();
            for (Kanal x : g.kanaele) {
                if (x.art.equals(Kanal.FARBE)) continue;
                JSONObject y = new JSONObject().put("d", x.dp).put("a", x.art);
                if (!x.name.isEmpty()) y.put("n", x.name);
                if (x.art.equals(Kanal.SCHALTER)) y.put("v", g.an(x)); else if (g.prozent(x) != null) y.put("v", g.prozent(x)); else continue;
                k.put(y);
            }
            JSONObject d = new JSONObject();
            // Eigenes Feld statt eines Kanals: Familie bis 1.47 kennt keine Farben und überliest es
            Farbe f = g.farbe();
            Plan.Timer t = plan.timer(g.id);
            if (t != null) d.put("t", new JSONObject().put("um", t.um).put("an", t.an));
            if (f != null) d.put("c", new JSONObject().put("h", f.ton).put("s", f.satt).put("m", g.farbig()));
            a.put(d.put("i", tarnung(g.id)).put("n", kurz(g.name)).put("r", kurz(g.raum)).put("l", g.lampe)
                    .put("e", g.zustand == Geraet.Zustand.BEREIT).put("k", k));
        }
        return a;
    }

    private static String kurz(String s) {
        return s.length() > 60 ? s.substring(0, 60) : s;
    }

    /** fehler null: nur der Stand war gefragt. */
    private void antworte(Eintrag e, String zu, List<String> fehler) {
        try {
            JSONObject o = new JSONObject().put("zu", zu).put("ok", fehler == null || fehler.isEmpty());
            if (fehler != null && !fehler.isEmpty()) {
                StringBuilder s = new StringBuilder();
                for (String f : fehler) s.append(s.length() == 0 ? "Hat nicht reagiert: " : ", ").append(f);
                o.put("f", s.toString());
            }
            schickeStand(e, o, true);
        } catch (JSONException x) {
            throw new IllegalStateException(x);
        }
    }

    private void schickeStand(Eintrag e, JSONObject kopf, boolean immer) throws JSONException {
        JSONArray g = geraete();
        String s = g.toString();
        synchronized (e) {
            if (!immer && s.equals(e.gesendet)) return;
            e.gesendet = s;
        }
        List<JSONArray> teile = new ArrayList<>();
        JSONArray teil = new JSONArray();
        int n = 0;
        for (int i = 0; i < g.length(); i++) {
            int l = Krypto.utf8(g.getJSONObject(i).toString()).length + 1;
            if (n + l > TEIL_BYTES && teil.length() > 0) {
                teile.add(teil);
                teil = new JSONArray();
                n = 0;
            }
            teil.put(g.getJSONObject(i));
            n += l;
        }
        teile.add(teil);
        long nummer = System.currentTimeMillis();
        for (int i = 0; i < teile.size(); i++) {
            JSONObject o = new JSONObject(kopf.toString()).put("s", nummer).put("teil", i).put("von", teile.size()).put("g", teile.get(i));
            if (!sende(e.k, o)) {
                synchronized (e) {
                    e.gesendet = "";
                }
                return;
            }
        }
    }

    /** Jemand hat am Schalter gedrückt oder ein Gerät ist weg: Wer gerade zuschaut, sieht es sofort. */
    private void standGeaendert() {
        synchronized (this) {
            if (standGeplant) return;
            boolean zuschauer = false;
            for (Eintrag e : handys) zuschauer |= e.schautBis > System.currentTimeMillis();
            if (!zuschauer) return;
            standGeplant = true;
        }
        arbeit.schedule(() -> {
            List<Eintrag> z = new ArrayList<>();
            synchronized (this) {
                standGeplant = false;
                for (Eintrag e : handys) if (e.schautBis > System.currentTimeMillis()) z.add(e);
            }
            try {
                for (Eintrag e : z) schickeStand(e, new JSONObject(), false);
            } catch (JSONException x) {
                throw new IllegalStateException(x);
            }
        }, STAND_VERZOEGERT_MS, TimeUnit.MILLISECONDS);
    }
}
