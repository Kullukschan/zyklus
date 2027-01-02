package de.didi.schaltzentrale.app;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.media.ToneGenerator;
import android.os.Process;
import android.os.SystemClock;
import android.util.Log;
import de.didi.schaltzentrale.kern.Befehl;
import de.didi.schaltzentrale.kern.Eigene;
import de.didi.schaltzentrale.kern.Gehoer;
import de.didi.schaltzentrale.kern.Plan;
import de.didi.schaltzentrale.kern.Sprache;
import de.didi.schaltzentrale.kern.Zentrale;
import de.didi.schaltzentrale.sprache.Worterkenner;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** Hört auf dem alten Handy mit. Der Ton verlässt den Arbeitsspeicher nicht. Von eingesprochenen Befehlen bleibt nur ihr Klangmuster. */
final class Ohr {
    enum Stand { AUS, KEINE_ERLAUBNIS, MODELL_FEHLT, LAEDT, OEFFNEN, BEREITET_VOR, HOERT, STOERUNG }

    /** Deutsches Sprachmodell von Vosk, Apache-Lizenz. Wird einmal geholt und nur mit genau diesem Inhalt angenommen. */
    private static final String MODELL = "https://huggingface.co/rhasspy/vosk-models/resolve/main/de/vosk-model-small-de-0.15.zip",
            PRUEFSUMME = "b7e53c90b1f0a38456f4cd62b366ecd58803cd97cd42b06438e2c131713d5e43";
    static final int MODELL_MB = 47;

    private final Context c;
    private final Zentrale zentrale;
    private final Plan plan;
    final Eigene eigene;
    private final SharedPreferences p;
    private final Sprache sprache = new Sprache();
    private volatile Stand stand = Stand.AUS;
    private volatile int prozent;
    private volatile String zuletzt = "", fehler = "";
    private volatile long zuletztUm;
    private final ArrayDeque<String> gehoert = new ArrayDeque<>();
    private volatile Worterkenner erkenner;
    private volatile Thread faden;
    private boolean holt;
    private ToneGenerator toene;
    private volatile Runnable beobachter;

    Ohr(Context c, Zentrale z, Plan plan, Eigene eigene) {
        this.eigene = eigene;
        this.c = c;
        this.plan = plan;
        zentrale = z;
        p = c.getSharedPreferences("mithoeren", Context.MODE_PRIVATE);
    }

    void beobachte(Runnable r) {
        beobachter = r;
    }

    private void melde() {
        Runnable r = beobachter;
        if (r != null) r.run();
    }

    private void stand(Stand s) {
        if (stand == s) return;
        stand = s;
        melde();
    }

    Stand stand() {
        return stand;
    }

    int prozent() {
        return prozent;
    }

    String fehler() {
        return fehler;
    }

    /** Letzter ausgeführter Ruf, nur zum Anzeigen und nur im Arbeitsspeicher */
    String zuletzt() {
        return zuletzt;
    }

    /** Die letzten Rufe nach Klatschen oder „Licht“, der neueste zuerst. Nur im Arbeitsspeicher */
    List<String> gehoert() {
        synchronized (gehoert) {
            return new ArrayList<>(gehoert);
        }
    }

    private void merke(List<Gehoer.Wort> worte, String was) {
        StringBuilder s = new StringBuilder();
        for (Gehoer.Wort w : worte) s.append(s.length() > 0 ? " " : "").append(w.text.equals(Sprache.FREMD) ? "…" : w.text);
        synchronized (gehoert) {
            gehoert.addFirst("„" + s + "“: " + was);
            if (gehoert.size() > 5) gehoert.removeLast();
        }
    }

    // Einsprechen

    interface Lehrer {
        /** hinweis null: angenommen. Kommt nicht im Oberflächenfaden. */
        void gehoert(String hinweis, boolean fertig);
    }

    private volatile Eigene.Aufnahme aufnahme;
    private volatile Lehrer lehrer;

    /** Die nächsten Sätze schalten nichts, sondern sind Beispiele für einen eigenen Befehl. null beendet das. */
    synchronized void nimmAuf(Eigene.Aufnahme a, Lehrer l) {
        lehrer = l;
        aufnahme = a;
    }

    private void lerne(Eigene.Aufnahme a, short[] ton, int n, Gehoer g) {
        String hinweis;
        try {
            hinweis = eigene.lerne(a, ton, n);
        } catch (IOException | IllegalArgumentException x) {
            Log.w("Schaltzentrale", "Einsprechen", x);
            hinweis = "Speichern hat nicht geklappt.";
        }
        boolean fertig = hinweis == null && a.da() >= Eigene.Aufnahme.MAL;
        Lehrer l = lehrer;
        synchronized (this) {
            if (aufnahme != a) return;
            if (fertig) aufnahme = null;
        }
        ton(hinweis != null ? ToneGenerator.TONE_PROP_NACK : fertig ? ToneGenerator.TONE_PROP_ACK : ToneGenerator.TONE_PROP_BEEP, hinweis == null && !fertig ? 120 : 300, g);
        if (l != null) l.gehoert(hinweis, fertig);
    }

    long zuletztUm() {
        return zuletztUm;
    }

    // Einstellungen

    boolean an() {
        return p.getBoolean("an", false);
    }

    void an(boolean an) {
        p.edit().putBoolean("an", an).apply();
    }

    boolean klatschen() {
        return p.getBoolean("klatschen", true);
    }

    boolean toene() {
        return p.getBoolean("toene", true);
    }

    void setze(String was, boolean an) {
        p.edit().putBoolean(was, an).apply();
    }

    String rufname(String raum) {
        return p.getString("ruf " + raum, "");
    }

    void rufname(String raum, String ruf) {
        p.edit().putString("ruf " + raum, ruf).apply();
    }

    Set<String> menge(String was) {
        return new HashSet<>(p.getStringSet(was, new HashSet<>()));
    }

    void hoert(de.didi.schaltzentrale.kern.Geraet g, boolean ja) {
        Set<String> aus = menge("ausgenommen"), dazu = menge("dazu");
        if (ja) {
            aus.remove(g.id);
            dazu.add(g.id);
        } else {
            dazu.remove(g.id);
            aus.add(g.id);
        }
        p.edit().putStringSet("ausgenommen", aus).putStringSet("dazu", dazu).apply();
    }

    boolean hoert(de.didi.schaltzentrale.kern.Geraet g) {
        return Sprache.hoert(g, menge("ausgenommen"), menge("dazu"));
    }

    /** Wörter des Namens, die die Spracherkennung nicht kennt. Leer, solange sie nicht läuft. */
    List<String> unbekannt(String name) {
        List<String> r = new ArrayList<>();
        Worterkenner e = erkenner;
        if (e != null && stand == Stand.HOERT) for (String w : Sprache.worte(name)) if (!e.kennt(w)) r.add(w);
        return r;
    }

    // Sprachmodell

    private File ordner() {
        return new File(c.getNoBackupFilesDir(), "sprachmodell");
    }

    boolean modellDa() {
        return ordner().isDirectory();
    }

    void modellHolen() {
        synchronized (this) {
            if (holt) return;
            holt = true;
        }
        prozent = 0;
        fehler = "";
        stand(Stand.LAEDT);
        new Thread(() -> {
            File zip = new File(c.getNoBackupFilesDir(), "modell.zip"), neu = new File(c.getNoBackupFilesDir(), "sprachmodell.neu");
            try {
                laden(zip);
                loeschen(neu);
                auspacken(zip, neu);
                if (!neu.renameTo(ordner())) throw new IOException("Umbenennen");
            } catch (IOException | GeneralSecurityException e) {
                Log.w("Schaltzentrale", "Sprachmodell", e);
                fehler = e instanceof GeneralSecurityException ? "Die geladene Datei stimmt nicht mit dem Original überein. Sie wurde verworfen." : "Das Sprachmodell ließ sich nicht laden. Prüfe das Internet und den freien Speicher (150 MB).";
            } finally {
                zip.delete();
                loeschen(neu);
                synchronized (this) {
                    holt = false;
                }
            }
            stand(modellDa() ? Stand.AUS : Stand.MODELL_FEHLT);
            if (modellDa() && an()) Dienst.start(c, true);
            melde();
        }, "modell").start();
    }

    private void laden(File ziel) throws IOException, GeneralSecurityException {
        MessageDigest d = MessageDigest.getInstance("SHA-256");
        HttpURLConnection v = null;
        try {
            URL u = new URL(MODELL);
            for (int i = 0; ; i++) {
                v = new Netz(c).oeffne(u);
                v.setInstanceFollowRedirects(false);
                v.setConnectTimeout(20000);
                v.setReadTimeout(30000);
                int r = v.getResponseCode();
                if (r == 200) break;
                String weiter = v.getHeaderField("Location");
                v.disconnect();
                if (r / 100 != 3 || weiter == null || i > 5) throw new IOException("Antwort " + r);
                URL n = new URL(u, weiter);
                if (!n.getProtocol().equals(u.getProtocol())) throw new IOException("Unsichere Weiterleitung");
                u = n;
            }
            long alles = Math.max(1, v.getContentLength()), da = 0;
            try (InputStream in = v.getInputStream(); OutputStream out = new FileOutputStream(ziel)) {
                byte[] b = new byte[65536];
                for (int n; (n = in.read(b)) > 0; ) {
                    out.write(b, 0, n);
                    d.update(b, 0, n);
                    da += n;
                    if (da > 100000000) throw new IOException("Zu groß");
                    int neu = (int) (da * 100 / alles);
                    if (neu != prozent) {
                        prozent = neu;
                        melde();
                    }
                }
            }
        } finally {
            if (v != null) v.disconnect();
        }
        if (!PRUEFSUMME.equals(String.format("%064x", new java.math.BigInteger(1, d.digest())))) throw new GeneralSecurityException("Prüfsumme");
    }

    private static void auspacken(File zip, File ziel) throws IOException {
        String wurzel = ziel.getCanonicalPath() + File.separator;
        try (ZipInputStream z = new ZipInputStream(new FileInputStream(zip))) {
            byte[] b = new byte[65536];
            for (ZipEntry e; (e = z.getNextEntry()) != null; ) {
                // Der oberste Ordner im Archiv fällt weg
                File f = new File(ziel, e.getName().substring(e.getName().indexOf('/') + 1));
                if (!(f.getCanonicalPath() + File.separator).startsWith(wurzel)) throw new IOException("Pfad");
                if (e.isDirectory()) {
                    if (!f.isDirectory() && !f.mkdirs()) throw new IOException("Ordner");
                    continue;
                }
                if (!f.getParentFile().isDirectory() && !f.getParentFile().mkdirs()) throw new IOException("Ordner");
                try (OutputStream o = new FileOutputStream(f)) {
                    for (int n; (n = z.read(b)) > 0; ) o.write(b, 0, n);
                }
            }
        }
    }

    private static void loeschen(File f) {
        File[] k = f.listFiles();
        if (k != null) for (File x : k) loeschen(x);
        f.delete();
    }

    // Mithören

    boolean erlaubt() {
        return c.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    /** darf: Android erlaubt gerade das Mikrofon. Ab Android 11 geht das nach einem Neustart erst, wenn die App einmal offen war. */
    synchronized void anpassen(boolean darf) {
        if (holt) return;
        if (!an() || !erlaubt() || !modellDa()) {
            stopp();
            stand(!an() ? Stand.AUS : !erlaubt() ? Stand.KEINE_ERLAUBNIS : Stand.MODELL_FEHLT);
        } else if (faden == null) {
            if (!darf) {
                stand(Stand.OEFFNEN);
                return;
            }
            stand(Stand.BEREITET_VOR);
            Thread t = new Thread(this::lauf, "ohr");
            faden = t;
            t.start();
        }
    }

    synchronized void stopp() {
        faden = null;
        stand(Stand.AUS);
    }

    private boolean dran() {
        return faden == Thread.currentThread();
    }

    private void lauf() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_AUDIO);
        Worterkenner e = null;
        try {
            e = new Worterkenner(ordner().getPath());
            erkenner = e;
            String worte = "";
            Gehoer[] g = {null};
            g[0] = new Gehoer(e, new Gehoer.Horcher() {
                @Override
                public void satz(List<Gehoer.Wort> w, short[] ton, int n) {
                    Eigene.Aufnahme a = aufnahme;
                    if (a != null) {
                        lerne(a, ton, n, g[0]);
                        return;
                    }
                    Sprache.Ergebnis r = sprache.hoere(w, ton, n, eigene, zentrale.geraete(), g[0].zeit());
                    if (r != null && (!r.wartet || r.verfehlt)) merke(w, r.verfehlt ? "nicht verstanden" : r.text);
                    tue(r, g[0]);
                }

                @Override
                public void geklatscht() {
                    if (klatschen() && aufnahme == null) tue(sprache.geklatscht(g[0].zeit()), g[0]);
                }
            });
            short[] ton = new short[Gehoer.STUECK];
            while (dran()) {
                try (Mikrofon m = new Mikrofon(c)) {
                    for (int i = 0; dran(); i++) {
                        if (i % 200 == 0) {
                            String neu = wortschatz();
                            if (!neu.equals(worte)) {
                                List<String> alle = sprache.saetze();
                                alle.addAll(eigene.saetze());
                                e.wortschatz(alle);
                            }
                            worte = neu;
                            stand(Stand.HOERT);
                        }
                        m.lies(ton);
                        g[0].hoere(ton);
                    }
                } catch (IOException x) {
                    Log.w("Schaltzentrale", "Mikrofon", x);
                    fehler = "Das Mikrofon ist gerade von einer anderen App belegt.";
                    if (dran()) stand(Stand.STOERUNG);
                    SystemClock.sleep(5000);
                }
            }
        } catch (IOException | RuntimeException | LinkageError x) {
            Log.e("Schaltzentrale", "Mithören", x);
            fehler = "Die Spracherkennung läuft auf diesem Handy nicht.";
            if (dran()) stand(Stand.STOERUNG);
        } finally {
            synchronized (this) {
                if (dran()) faden = null;
                if (erkenner == e) erkenner = null;
            }
            if (e != null) e.close();
        }
    }

    private String wortschatz() {
        Map<String, String> ruf = new HashMap<>();
        for (Map.Entry<String, ?> x : p.getAll().entrySet()) if (x.getKey().startsWith("ruf ")) ruf.put(x.getKey().substring(4), "" + x.getValue());
        sprache.stelle(zentrale.geraete(), ruf, menge("ausgenommen"), menge("dazu"));
        return sprache.namen() + eigene.namen();
    }

    private void tue(Sprache.Ergebnis r, Gehoer g) {
        if (r == null) return;
        if (r.wartet) {
            ton(r.verfehlt ? ToneGenerator.TONE_PROP_NACK : ToneGenerator.TONE_PROP_BEEP, r.verfehlt ? 300 : 120, g);
            if (r.verfehlt) melde();
            return;
        }
        zuletzt = r.text;
        zuletztUm = System.currentTimeMillis();
        melde();
        if (r.timer != 0) {
            boolean gut = !r.timerZiele.isEmpty();
            try {
                if (r.timer == Sprache.TIMER_WEG) plan.timerWeg(r.timerZiele);
                else if (gut) plan.timer(r.timerZiele, r.timer, r.timerAn, r.timerAnlassen);
            } catch (IOException | IllegalArgumentException x) {
                Log.w("Schaltzentrale", "Timer", x);
                gut = false;
            }
            ton(gut ? ToneGenerator.TONE_PROP_ACK : ToneGenerator.TONE_PROP_NACK, 300, g);
            return;
        }
        if (r.befehle.isEmpty()) {
            ton(ToneGenerator.TONE_PROP_NACK, 300, g);
            return;
        }
        int[] offen = {r.befehle.size(), 0};
        for (Befehl b : r.befehle) plan.vonHand(b.geraet);
        for (Befehl b : r.befehle) zentrale.ausfuehren(b, schief -> {
            synchronized (offen) {
                if (schief.isEmpty()) offen[1]++;
                if (--offen[0] > 0) return;
            }
            ton(offen[1] > 0 ? ToneGenerator.TONE_PROP_ACK : ToneGenerator.TONE_PROP_NACK, 300, g);
        });
    }

    private synchronized void ton(int art, int ms, Gehoer g) {
        if (!toene()) return;
        g.weghoeren(ms + 80);
        try {
            if (toene == null) toene = new ToneGenerator(AudioManager.STREAM_MUSIC, 80);
            toene.startTone(art, ms);
        } catch (RuntimeException e) {
            Log.w("Schaltzentrale", "Ton", e);
        }
    }
}
