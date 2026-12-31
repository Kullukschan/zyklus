package de.didi.schaltzentrale.kern;

import java.io.Closeable;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Iterator;
import javax.net.SocketFactory;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Eine offene Leitung zu einem Gerät im WLAN, Protokoll 3.1 bis 3.5.
 * Ein Thread ruft dauernd {@link #lauschen()}, andere dürfen gleichzeitig {@link #setze} rufen.
 */
final class Verbindung implements Closeable {
    static final int PORT = 6668;
    private static final int ANFANG = 3, ANTWORT = 4, FERTIG = 5, STEUERN = 7, STATUS = 8, HERZ = 9, FRAGE = 10, STEUERN_NEU = 13, FRAGE_NEU = 16;
    private static final int VERBINDEN_MS = 4000, PAKET_MS = 5000, HERZ_MS = 9000, STILLE_MS = 30000, BESTAETIGUNG_MS = 4000;

    /** Der Schlüssel passt nicht (mehr) zum Gerät, zum Beispiel nach neuem Koppeln. */
    static final class FalscherSchluessel extends IOException {
        FalscherSchluessel(Throwable grund) {
            super("Schlüssel passt nicht", grund);
        }
    }

    interface Meldung {
        void werte(JSONObject dps);
    }

    private final Geraet geraet;
    private final Meldung meldung;
    private final int version;
    private final byte[] versionsKopf;
    private final byte[] echterKey;
    private byte[] key;
    private final Socket socket;
    private final DataInputStream ein;
    private final OutputStream aus;
    private int nr = 1;
    /** Manche Geräte beantworten nur Fragen, in denen die gewünschten Werte aufgezählt sind. */
    private volatile boolean aufzaehlen;
    private long zuletztGehoert, zuletztHerz;

    private final Object auftrag = new Object();
    private final Object quittung = new Object();
    private JSONObject erwartet;
    private Boolean ergebnis;
    private boolean zu;

    Verbindung(Geraet g, SocketFactory fabrik, Meldung meldung) throws IOException {
        this.geraet = g;
        this.meldung = meldung;
        String v = g.version == null ? "3.3" : g.version;
        this.version = nummer(v);
        this.versionsKopf = Krypto.zusammen(Krypto.utf8(v), new byte[12]);
        this.echterKey = Krypto.utf8(g.schluessel);
        this.key = echterKey;
        this.aufzaehlen = version == 32;
        if (echterKey.length != 16) throw new FalscherSchluessel(null);
        socket = fabrik.createSocket();
        try {
            socket.connect(new InetSocketAddress(g.ip, PORT), VERBINDEN_MS);
            socket.setTcpNoDelay(true);
            socket.setSoTimeout(PAKET_MS);
            ein = new DataInputStream(socket.getInputStream());
            aus = socket.getOutputStream();
            if (version >= 34) handschlag();
            frage();
        } catch (IOException | RuntimeException e) {
            close();
            throw e;
        }
        zuletztGehoert = zuletztHerz = jetzt();
    }

    private static int nummer(String v) throws IOException {
        switch (v) {
            case "3.1": return 31;
            case "3.2": return 32;
            case "3.3": return 33;
            case "3.4": return 34;
            case "3.5": return 35;
            default: throw new IOException("Unbekannte Version " + v);
        }
    }

    private static long jetzt() {
        return System.nanoTime() / 1000000;
    }

    /** Ab 3.4 handeln beide Seiten für jede Verbindung einen eigenen Schlüssel aus. */
    private void handschlag() throws IOException {
        try {
            byte[] meins = Krypto.zufall(16);
            sende(ANFANG, meins);
            byte[] a;
            try {
                Rahmen r = empfange();
                for (int i = 0; i < 3 && r.befehl != ANTWORT; i++) r = empfange();
                if (r.befehl != ANTWORT) throw new IOException("Unerwartete Antwort");
                a = version == 34 ? Krypto.ecb(false, echterKey, r.inhalt, true) : r.inhalt;
            } catch (java.io.EOFException | java.net.SocketException e) {
                // Bei falschem Schlüssel legen die Geräte hier einfach auf
                throw new FalscherSchluessel(e);
            }
            if (a.length < 48 || !MessageDigest.isEqual(Krypto.hmac(echterKey, meins), Arrays.copyOfRange(a, 16, 48)))
                throw new FalscherSchluessel(null);
            byte[] seins = Arrays.copyOf(a, 16);
            sende(FERTIG, Krypto.hmac(echterKey, seins));
            byte[] x = new byte[16];
            for (int i = 0; i < 16; i++) x[i] = (byte) (meins[i] ^ seins[i]);
            key = version == 34 ? Krypto.ecb(true, echterKey, x, false)
                    : Arrays.copyOf(Krypto.gcm(true, echterKey, Arrays.copyOf(meins, 12), null, x), 16);
        } catch (GeneralSecurityException e) {
            throw new FalscherSchluessel(e);
        }
    }

    private synchronized void sende(int befehl, byte[] inhalt) throws IOException {
        try {
            boolean kopf = befehl == STEUERN || befehl == STEUERN_NEU;
            byte[] p;
            if (version == 35) {
                p = Rahmen.packen6699(nr++, befehl, kopf ? Krypto.zusammen(versionsKopf, inhalt) : inhalt, key);
            } else if (version == 34) {
                p = Rahmen.packen55aa(nr++, befehl, Krypto.ecb(true, key, kopf ? Krypto.zusammen(versionsKopf, inhalt) : inhalt, true), key);
            } else if (version >= 32) {
                byte[] c = Krypto.ecb(true, key, inhalt, true);
                p = Rahmen.packen55aa(nr++, befehl, kopf ? Krypto.zusammen(versionsKopf, c) : c, null);
            } else {
                if (befehl == STEUERN) {
                    byte[] c = Krypto.utf8(Krypto.base64(Krypto.ecb(true, key, inhalt, true)));
                    String md5 = Krypto.hex(Krypto.md5(Krypto.zusammen(Krypto.utf8("data="), c, Krypto.utf8("||lpv=3.1||"), key)));
                    inhalt = Krypto.zusammen(Krypto.utf8("3.1" + md5.substring(8, 24)), c);
                }
                p = Rahmen.packen55aa(nr++, befehl, inhalt, null);
            }
            aus.write(p);
            aus.flush();
        } catch (GeneralSecurityException e) {
            throw new IOException(e);
        }
    }

    private Rahmen empfange() throws IOException, GeneralSecurityException {
        return empfange(ein.readByte());
    }

    private Rahmen empfange(byte erstes) throws IOException, GeneralSecurityException {
        byte[] marke = new byte[4];
        marke[0] = erstes;
        ein.readFully(marke, 1, 3);
        int m = (marke[0] & 255) << 24 | (marke[1] & 255) << 16 | (marke[2] & 255) << 8 | marke[3] & 255;
        byte[] kopf = Arrays.copyOf(marke, Rahmen.kopfLaenge(m));
        ein.readFully(kopf, 4, kopf.length - 4);
        byte[] rest = new byte[Rahmen.restLaenge(kopf)];
        ein.readFully(rest);
        return Rahmen.lesen(Krypto.zusammen(kopf, rest), version >= 34 ? key : null);
    }

    private JSONObject basis(boolean gwId) throws JSONException {
        JSONObject o = new JSONObject();
        if (gwId) o.put("gwId", geraet.id);
        return o.put("devId", geraet.id).put("uid", geraet.id).put("t", "" + System.currentTimeMillis() / 1000);
    }

    void frage() throws IOException {
        try {
            if (version >= 34) {
                sende(FRAGE_NEU, Krypto.utf8("{}"));
            } else if (aufzaehlen) {
                JSONObject dps = new JSONObject().put("1", JSONObject.NULL);
                for (Kanal k : geraet.kanaele) dps.put("" + k.dp, JSONObject.NULL);
                // Noch nichts bekannt: nach allem fragen, was Lampen und Steckdosen üblicherweise haben
                if (geraet.kanaele.isEmpty()) for (int i : new int[]{2, 3, 4, 5, 6, 20, 21, 22, 23, 24}) dps.put("" + i, JSONObject.NULL);
                // Farbe und Modus: Listen aus Version 0.2 kennen sie noch nicht
                if (!geraet.kanaele(Kanal.HELLIGKEIT).isEmpty()) for (int i : geraet.kanal(20) != null ? new int[]{21, 24} : new int[]{2, 5}) dps.put("" + i, JSONObject.NULL);
                sende(STEUERN_NEU, Krypto.utf8(basis(false).put("dps", dps).toString()));
            } else {
                sende(FRAGE, Krypto.utf8(basis(true).toString()));
            }
        } catch (JSONException e) {
            throw new IOException(e);
        }
    }

    /** Schickt neue Werte und wartet, bis das Gerät sie bestätigt. Wirft, wenn die Leitung dabei abreißt. */
    boolean setze(JSONObject dps) throws IOException {
        synchronized (auftrag) {
            synchronized (quittung) {
                erwartet = dps;
                ergebnis = null;
            }
            try {
                if (version >= 34) {
                    JSONObject o = new JSONObject().put("protocol", 5).put("t", System.currentTimeMillis() / 1000).put("data", new JSONObject().put("dps", dps));
                    sende(STEUERN_NEU, Krypto.utf8(o.toString()));
                } else {
                    sende(STEUERN, Krypto.utf8(basis(false).put("dps", dps).toString()));
                }
            } catch (JSONException e) {
                throw new IOException(e);
            }
            synchronized (quittung) {
                long bis = jetzt() + BESTAETIGUNG_MS;
                try {
                    while (ergebnis == null && !zu && jetzt() < bis) quittung.wait(Math.max(1, bis - jetzt()));
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                boolean gut = Boolean.TRUE.equals(ergebnis);
                erwartet = null;
                if (ergebnis == null && zu) throw new IOException("Leitung abgerissen");
                if (gut) meldung.werte(dps);
                return gut;
            }
        }
    }

    /** Liest ein Paket oder hält die Leitung wach. Wirft, wenn die Verbindung weg ist. */
    void lauschen() throws IOException {
        if (jetzt() - zuletztHerz >= HERZ_MS) {
            zuletztHerz = jetzt();
            sende(HERZ, Krypto.utf8(version >= 34 ? "{}" : "{\"gwId\":\"" + geraet.id + "\",\"devId\":\"" + geraet.id + "\"}"));
        }
        if (jetzt() - zuletztGehoert > STILLE_MS) throw new IOException("Gerät antwortet nicht mehr");
        byte erstes;
        socket.setSoTimeout((int) Math.max(1, HERZ_MS - (jetzt() - zuletztHerz)));
        try {
            erstes = ein.readByte();
        } catch (SocketTimeoutException e) {
            return;
        }
        socket.setSoTimeout(PAKET_MS);
        try {
            Rahmen r = empfange(erstes);
            zuletztGehoert = jetzt();
            verarbeite(r);
        } catch (GeneralSecurityException e) {
            throw new FalscherSchluessel(e);
        }
    }

    private void verarbeite(Rahmen r) throws IOException, GeneralSecurityException {
        if (r.befehl == HERZ) return;
        byte[] klar = entschluesseln(r.inhalt);
        String text = Krypto.text(klar).trim();
        if (text.contains("data unvalid")) {
            if (warteAufQuittung()) quittieren(false);
            else if (!aufzaehlen && version < 34) {
                aufzaehlen = true;
                frage();
            }
            return;
        }
        JSONObject dps = null;
        if (text.startsWith("{")) {
            try {
                JSONObject o = new JSONObject(text);
                dps = o.optJSONObject("dps");
                if (dps == null && o.optJSONObject("data") != null) dps = o.optJSONObject("data").optJSONObject("dps");
            } catch (JSONException e) {
                throw new IOException("Unlesbare Antwort", e);
            }
        }
        if (dps != null) {
            meldung.werte(dps);
            if (enthaeltErwartetes(dps)) quittieren(true);
        }
        if (r.befehl == STEUERN || r.befehl == STEUERN_NEU) quittieren(r.code == 0);
    }

    private byte[] entschluesseln(byte[] p) throws GeneralSecurityException {
        if (p.length == 0) return p;
        if (version == 34) p = Krypto.ecb(false, key, p, true);
        if (version >= 34) return Krypto.beginntMit(p, Arrays.copyOf(versionsKopf, 3)) ? Krypto.ab(p, 15) : p;
        if (version == 31) {
            if (!Krypto.beginntMit(p, Krypto.utf8("3.1")) || p.length < 19) return p;
            return Krypto.ecb(false, key, Krypto.base64(Krypto.text(Krypto.ab(p, 19))), true);
        }
        if (Krypto.beginntMit(p, Arrays.copyOf(versionsKopf, 3)) && p.length >= 15) p = Krypto.ab(p, 15);
        // Fehlermeldungen wie „json obj data unvalid“ schicken manche Geräte unverschlüsselt
        if (p.length % 16 != 0) return p;
        return Krypto.ecb(false, key, p, true);
    }

    private boolean warteAufQuittung() {
        synchronized (quittung) {
            return erwartet != null && ergebnis == null;
        }
    }

    private void quittieren(boolean gut) {
        synchronized (quittung) {
            if (erwartet != null && ergebnis == null) {
                ergebnis = gut;
                quittung.notifyAll();
            }
        }
    }

    private boolean enthaeltErwartetes(JSONObject dps) {
        synchronized (quittung) {
            if (erwartet == null) return false;
            for (Iterator<String> i = erwartet.keys(); i.hasNext(); ) {
                String k = i.next();
                if (!String.valueOf(erwartet.opt(k)).equals(String.valueOf(dps.opt(k)))) return false;
            }
            return true;
        }
    }

    @Override
    public void close() {
        synchronized (quittung) {
            zu = true;
            quittung.notifyAll();
        }
        try {
            socket.close();
        } catch (IOException e) {
            // schon zu
        }
    }
}
