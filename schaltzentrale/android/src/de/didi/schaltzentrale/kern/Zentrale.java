package de.didi.schaltzentrale.kern;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.SocketFactory;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Kennt alle Geräte, hält die Leitungen offen und führt Befehle aus. */
public final class Zentrale {
    /** Legt die Geräteliste samt Schlüsseln ab. Die App verschlüsselt sie dabei. */
    public interface Speicher {
        String lesen() throws IOException;

        void schreiben(String s) throws IOException;
    }

    public interface Beobachter {
        /** Kommt aus beliebigen Threads. */
        void geaendert();
    }

    public interface Antwort {
        /** Leere Liste: alles geschaltet. Sonst die Namen der Geräte, die nicht reagiert haben. */
        void fertig(List<String> fehlgeschlagen);
    }

    private static final int WARTE_AUF_LEITUNG_MS = 6000;
    private final Speicher speicher;
    private final Map<String, Arbeiter> geraete = new LinkedHashMap<>();
    private final Map<String, String> fremde = new ConcurrentHashMap<>();
    private final Suche suche = new Suche(this::gefunden);
    private final ExecutorService befehle = Executors.newCachedThreadPool(r -> {
        Thread t = new Thread(r, "befehl");
        t.setDaemon(true);
        return t;
    });
    private volatile Beobachter beobachter;
    private final List<Beobachter> horcher = new CopyOnWriteArrayList<>();
    private volatile SocketFactory fabrik = SocketFactory.getDefault();
    private boolean laeuft;

    public Zentrale(Speicher speicher) throws IOException {
        this.speicher = speicher;
        String s = speicher.lesen();
        if (s == null) return;
        try {
            JSONArray a = new JSONArray(s);
            for (int i = 0; i < a.length(); i++) {
                Geraet g = Geraet.aus(a.getJSONObject(i));
                geraete.put(g.id, new Arbeiter(g));
            }
        } catch (JSONException e) {
            throw new IOException("Geräteliste ist unlesbar", e);
        }
    }

    static Thread thread(String name, Runnable r) {
        Thread t = new Thread(r, name);
        t.setDaemon(true);
        t.start();
        return t;
    }

    public void beobachte(Beobachter b) {
        beobachter = b;
    }

    /** Wie {@link #beobachte}, aber neben der Oberfläche. */
    void horche(Beobachter b) {
        horcher.add(b);
    }

    void vergiss(Beobachter b) {
        horcher.remove(b);
    }

    /** Damit die Leitungen sicher über das WLAN laufen und nicht über das Mobilfunknetz. */
    public void netz(SocketFactory f) {
        fabrik = f;
        for (Arbeiter a : alle()) a.neuVerbinden();
        melde();
    }

    public synchronized void start() {
        if (laeuft) return;
        laeuft = true;
        suche.start();
        for (Arbeiter a : geraete.values()) a.start();
    }

    public synchronized void stopp() {
        laeuft = false;
        suche.stopp();
        for (Arbeiter a : geraete.values()) a.stopp();
    }

    private synchronized List<Arbeiter> alle() {
        return new ArrayList<>(geraete.values());
    }

    private synchronized Arbeiter arbeiter(String id) {
        return geraete.get(id);
    }

    /** Nach Raum und Name sortiert, Geräte ohne Raum zuletzt. */
    public List<Geraet> geraete() {
        List<Geraet> r = new ArrayList<>();
        for (Arbeiter a : alle()) r.add(a.g);
        Collections.sort(r, (x, y) -> {
            if (x.raum.isEmpty() != y.raum.isEmpty()) return x.raum.isEmpty() ? 1 : -1;
            int c = x.raum.compareToIgnoreCase(y.raum);
            return c != 0 ? c : x.name.compareToIgnoreCase(y.name);
        });
        return r;
    }

    /** Tuya-Geräte im WLAN, zu denen der Schlüssel fehlt. */
    public int unbekannte() {
        int n = 0;
        for (String id : fremde.keySet()) if (arbeiter(id) == null) n++;
        return n;
    }

    /** Übernimmt Geräte. Bekannte bekommen den neuen Schlüssel, behalten aber den selbst vergebenen Namen und Raum. */
    public synchronized void uebernehmen(List<Geraet> neue) throws IOException {
        Map<String, Arbeiter> vorher = new LinkedHashMap<>(geraete);
        List<Arbeiter> dazu = new ArrayList<>(), weg = new ArrayList<>();
        for (Geraet g : neue) {
            Arbeiter alt = geraete.get(g.id);
            if (alt != null) {
                g.name = alt.g.name;
                g.raum = alt.g.raum;
                if (g.ip == null) g.ip = alt.g.ip;
                if (g.version == null) g.version = alt.g.version;
                weg.add(alt);
            }
            String f = fremde.get(g.id);
            if (f != null) {
                g.ip = f.substring(0, f.indexOf('|'));
                g.version = f.substring(f.indexOf('|') + 1);
            }
            Arbeiter a = new Arbeiter(g);
            geraete.put(g.id, a);
            dazu.add(a);
        }
        try {
            sichern();
        } catch (IOException e) {
            geraete.clear();
            geraete.putAll(vorher);
            throw e;
        }
        for (Arbeiter a : weg) a.stopp();
        if (laeuft) for (Arbeiter a : dazu) a.start();
        melde();
    }

    public synchronized void umbenennen(String id, String name, String raum) throws IOException {
        Arbeiter a = geraete.get(id);
        if (a == null) return;
        a.g.name = name;
        a.g.raum = raum;
        sichern();
        melde();
    }

    public synchronized void entfernen(String id) throws IOException {
        Arbeiter a = geraete.remove(id);
        if (a == null) return;
        a.stopp();
        sichern();
        melde();
    }

    private synchronized void sichern() throws IOException {
        try {
            JSONArray a = new JSONArray();
            for (Arbeiter x : geraete.values()) a.put(x.g.json());
            speicher.schreiben(a.toString());
        } catch (JSONException e) {
            throw new IOException(e);
        }
    }

    private void melde() {
        Beobachter b = beobachter;
        if (b != null) b.geaendert();
        for (Beobachter h : horcher) h.geaendert();
    }

    private void gefunden(String id, String ip, String version) {
        Arbeiter a = arbeiter(id);
        boolean neu = !(ip + "|" + version).equals(fremde.put(id, ip + "|" + version));
        if (a != null) a.gefunden(ip, version);
        else if (neu) melde();
    }

    /** Führt einen Befehl aus und meldet, was nicht geklappt hat. Die Antwort kommt aus einem Hintergrund-Thread. */
    public void ausfuehren(Befehl b, Antwort antwort) {
        final List<Arbeiter> ziele = new ArrayList<>();
        for (Arbeiter a : alle()) if (b.geraet == null || a.g.id.equals(b.geraet)) ziele.add(a);
        final List<String> fehler = Collections.synchronizedList(new ArrayList<String>());
        if (ziele.isEmpty()) {
            if (b.geraet != null) fehler.add("Unbekanntes Gerät");
            antwort.fertig(fehler);
            return;
        }
        final int[] offen = {ziele.size()};
        for (final Arbeiter a : ziele) {
            befehle.execute(() -> {
                boolean gut = false;
                try {
                    gut = a.setze(b);
                } catch (IOException | JSONException e) {
                    a.neuVerbinden();
                }
                if (!gut) fehler.add(a.g.name);
                melde();
                boolean letzter;
                synchronized (offen) {
                    letzter = --offen[0] == 0;
                }
                if (letzter) antwort.fertig(new ArrayList<>(fehler));
            });
        }
    }

    /** Kümmert sich in einem eigenen Thread um genau ein Gerät. */
    private final class Arbeiter implements Runnable {
        final Geraet g;
        private Verbindung leitung;
        private boolean aktiv, sofort;
        /** Nach Stopp und schnellem Neustart darf nur der neueste Thread weiterlaufen. */
        private Thread faden;

        Arbeiter(Geraet g) {
            this.g = g;
        }

        synchronized void start() {
            if (aktiv) return;
            aktiv = true;
            faden = thread("geraet", this);
        }

        synchronized void stopp() {
            aktiv = false;
            neuVerbinden();
        }

        synchronized void neuVerbinden() {
            if (leitung != null) leitung.close();
            leitung = null;
            sofort = true;
            notifyAll();
        }

        synchronized void gefunden(String ip, String version) {
            boolean anders = !ip.equals(g.ip) || !version.equals(g.version);
            if (!anders) {
                // Wieder am Strom: gleich verbinden statt die Pause abzuwarten
                if (leitung == null && g.zustand == Geraet.Zustand.NICHT_ERREICHBAR) {
                    sofort = true;
                    notifyAll();
                }
                return;
            }
            g.ip = ip;
            g.version = version;
            neuVerbinden();
            befehle.execute(() -> {
                try {
                    sichern();
                } catch (IOException e) {
                    // Beim nächsten Start findet die Suche das Gerät erneut
                }
            });
        }

        private void zustand(Geraet.Zustand z) {
            if (g.zustand == z) return;
            g.zustand = z;
            melde();
        }

        @Override
        public void run() {
            int fehlversuche = 0;
            while (true) {
                synchronized (this) {
                    if (!aktiv || faden != Thread.currentThread()) return;
                    sofort = false;
                }
                if (g.ip != null) {
                    Verbindung v = null;
                    try {
                        if (fehlversuche == 0) zustand(Geraet.Zustand.VERBINDE);
                        v = new Verbindung(g, fabrik, this::werte);
                        // Erst eine lesbare Antwort zeigt, dass der Schlüssel stimmt
                        synchronized (this) {
                            if (!aktiv || faden != Thread.currentThread()) return;
                            leitung = v;
                            notifyAll();
                        }
                        while (true) {
                            v.lauschen();
                            if (g.zustand == Geraet.Zustand.BEREIT) fehlversuche = 0;
                        }
                    } catch (Verbindung.FalscherSchluessel e) {
                        fehlversuche++;
                        zustand(Geraet.Zustand.SCHLUESSEL_FALSCH);
                    } catch (IOException | RuntimeException e) {
                        // Ein einzelner Abriss ist normal, erst danach als weg anzeigen
                        if (++fehlversuche > 1) zustand(Geraet.Zustand.NICHT_ERREICHBAR);
                    } finally {
                        synchronized (this) {
                            if (v != null) v.close();
                            if (leitung == v) leitung = null;
                        }
                    }
                } else if (++fehlversuche > 4) {
                    zustand(Geraet.Zustand.NICHT_ERREICHBAR);
                }
                synchronized (this) {
                    long bis = System.nanoTime() / 1000000 + Math.min(30000, 1000L << Math.min(5, fehlversuche));
                    try {
                        while (aktiv && !sofort) {
                            long rest = bis - System.nanoTime() / 1000000;
                            if (rest <= 0) break;
                            wait(rest);
                        }
                    } catch (InterruptedException e) {
                        return;
                    }
                }
            }
        }

        private void werte(JSONObject dps) {
            g.merke(dps);
            ergaenzeKanaele();
            g.zustand = Geraet.Zustand.BEREIT;
            melde();
        }

        /** Von Hand eingetragene Geräte: Was sie können, zeigen erst ihre Werte. */
        private void ergaenzeKanaele() {
            List<Kanal> k = new ArrayList<>(g.kanaele);
            if (!k.isEmpty()) {
                // Farbe erkennt die App erst seit Version 0.3, ältere Listen werden hier ergänzt
            } else if (g.hatSchalter(20)) {
                k.add(new Kanal(20, Kanal.SCHALTER, "", 0, 0));
                if (g.hat(22)) k.add(new Kanal(22, Kanal.HELLIGKEIT, "", 10, 1000));
                if (g.hat(23)) k.add(new Kanal(23, Kanal.WAERME, "", 0, 1000));
            } else if (g.hatSchalter(1)) {
                int n = 1;
                while (n < 6 && g.hatSchalter(n + 1)) n++;
                for (int i = 1; i <= n; i++) k.add(new Kanal(i, Kanal.SCHALTER, n > 1 ? "Dose " + i : "", 0, 0));
            }
            if (g.farbkanal() == null) {
                int schalter = k.isEmpty() ? 0 : k.get(0).dp, dp = schalter == 20 ? 24 : schalter == 1 ? 5 : 0;
                if (dp > 0 && Farbe.aus(g.wert(dp)) != null && g.wert(Farbe.modus(dp)) instanceof String) k.add(new Kanal(dp, Kanal.FARBE, "", 0, 0));
            }
            if (k.size() == g.kanaele.size()) return;
            g.kanaele = k;
            befehle.execute(() -> {
                try {
                    sichern();
                } catch (IOException e) {
                    // wird beim nächsten Verbinden erneut erkannt
                }
            });
        }

        boolean setze(Befehl b) throws IOException, JSONException {
            JSONObject dps = new JSONObject();
            switch (b.tat) {
                case AN:
                case AUS:
                    for (Kanal k : g.kanaele(Kanal.SCHALTER)) if (b.dp == 0 || b.dp == k.dp) dps.put("" + k.dp, b.tat == Befehl.Tat.AN);
                    break;
                case FARBE:
                case WEISS: {
                    Kanal k = g.farbkanal();
                    if (k == null) return false;
                    for (Kanal s : g.kanaele(Kanal.SCHALTER)) dps.put("" + s.dp, true);
                    dps.put("" + Farbe.modus(k.dp), b.tat == Befehl.Tat.FARBE ? "colour" : "white");
                    if (b.tat == Befehl.Tat.FARBE) {
                        List<Kanal> h = g.kanaele(Kanal.HELLIGKEIT);
                        Integer hell = h.isEmpty() ? null : g.prozent(h.get(0));
                        dps.put("" + k.dp, new Farbe(b.ton, b.prozent, hell == null ? 100 : hell).wie(g.wert(k.dp)));
                    }
                    break;
                }
                case HELLIGKEIT:
                    if (g.farbig()) {
                        Kanal k = g.farbkanal();
                        dps.put("" + k.dp, g.farbe().hell(b.prozent).wie(g.wert(k.dp)));
                        break;
                    }
                    for (Kanal k : g.kanaele(Kanal.HELLIGKEIT)) dps.put("" + k.dp, k.wert(b.prozent));
                    break;
                case WAERME:
                    for (Kanal k : g.kanaele(Kanal.WAERME)) dps.put("" + k.dp, k.wert(b.prozent));
                    // Warm bis kalt gibt es nur bei weißem Licht
                    if (dps.length() > 0 && g.farbig()) dps.put("" + Farbe.modus(g.farbkanal().dp), "white");
            }
            if (dps.length() == 0) return false;
            Verbindung v = leitung();
            if (v == null) return false;
            try {
                return v.setze(dps);
            } catch (IOException e) {
                // Oft war die Leitung schon tot und niemand hatte es gemerkt. Doppelt schalten schadet nicht.
                synchronized (this) {
                    if (leitung == v) neuVerbinden();
                }
                v = leitung();
                return v != null && v.setze(dps);
            }
        }

        /** Die offene Leitung. Fehlt sie, wird sofort eine aufgebaut und kurz darauf gewartet. */
        private Verbindung leitung() {
            synchronized (this) {
                long bis = System.nanoTime() / 1000000 + WARTE_AUF_LEITUNG_MS;
                if (leitung == null) {
                    sofort = true;
                    notifyAll();
                }
                try {
                    while (aktiv && leitung == null) {
                        long rest = bis - System.nanoTime() / 1000000;
                        if (rest <= 0) return null;
                        wait(rest);
                    }
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                return leitung;
            }
        }
    }
}
