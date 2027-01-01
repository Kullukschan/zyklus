package de.didi.schaltzentrale.kern;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Random;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Schaltet von selbst: nach Ablauf eines Timers, zu einer Uhrzeit oder zufällig, damit die Wohnung bewohnt aussieht.
 * Läuft auf diesem Handy und braucht weder das Internet noch ein anderes Handy. Übersteht einen Neustart.
 *
 * Ein Ziel ist die Kennung eines Geräts, bei einer einzelnen Dose gefolgt von # und ihrer Nummer.
 */
public final class Plan {
    static final int MAX = 40;
    public static final int MAX_MINUTEN = 24 * 60;
    private static final long MIN = 60000, TAG = 24 * 60 * MIN;
    /** Einschalten lohnt nur, solange es ungefähr passt. Ausschalten holt die App auch später nach, etwa nach einem Stromausfall. */
    private static final long ZU_SPAET_AN = 10 * MIN, ZU_SPAET_AUS = 120 * MIN, NOCHMAL = 30000;

    public static final class Timer {
        public final String id;
        public final List<String> ziele;
        /** Zeitpunkt in Millisekunden */
        public final long um;
        public final boolean an;

        Timer(String id, List<String> ziele, long um, boolean an) {
            this.id = id;
            this.ziele = ziele;
            this.um = um;
            this.an = an;
        }
    }

    public static final class Zeit {
        public final String id;
        public final List<String> ziele;
        /** Minuten seit Mitternacht */
        public final int minute;
        /** Montag ist 1, Dienstag 2, Mittwoch 4 und so weiter. 0: nur einmal. */
        public final int tage;
        public final boolean an, aktiv;
        /** Bis hierhin ist alles erledigt. */
        final long lief;

        Zeit(String id, List<String> ziele, int minute, int tage, boolean an, boolean aktiv, long lief) {
            this.id = id;
            this.ziele = ziele;
            this.minute = minute;
            this.tage = tage;
            this.an = an;
            this.aktiv = aktiv;
            this.lief = lief;
        }
    }

    public static final class Zufall {
        public final boolean an;
        /** Minuten seit Mitternacht. Geht über Mitternacht, wenn bis vor von liegt. */
        public final int von, bis;
        public final List<String> ziele;

        public Zufall(boolean an, int von, int bis, List<String> ziele) {
            this.an = an;
            this.von = von;
            this.bis = bis;
            this.ziele = ziele;
        }
    }

    private static final class Auftrag {
        final String ziel;
        final boolean an;
        final long bis;
        long ab;

        Auftrag(String ziel, boolean an, long ab, long bis) {
            this.ziel = ziel;
            this.an = an;
            this.ab = ab;
            this.bis = bis;
        }
    }

    private final Zentrale zentrale;
    private final Zentrale.Speicher speicher;
    private final Random wuerfel;
    private final List<Timer> timer = new ArrayList<>();
    private final List<Zeit> zeiten = new ArrayList<>();
    private final List<Auftrag> offen = new ArrayList<>();
    private Zufall zufall = new Zufall(false, 18 * 60, 23 * 60, new ArrayList<>());
    /** Was der Zufallsmodus selbst angeschaltet hat */
    final Set<String> leuchtet = new LinkedHashSet<>();
    private long wechselUm, tagGewuerfelt = -1;
    private int spaeter, frueher;
    private Thread faden;

    public Plan(Zentrale zentrale, Zentrale.Speicher speicher, Random wuerfel) throws IOException {
        this.zentrale = zentrale;
        this.speicher = speicher;
        this.wuerfel = wuerfel;
        String s = speicher.lesen();
        if (s == null) return;
        try {
            JSONObject o = new JSONObject(s);
            JSONArray t = o.getJSONArray("timer"), z = o.getJSONArray("zeiten");
            for (int i = 0; i < t.length(); i++) {
                JSONObject x = t.getJSONObject(i);
                timer.add(new Timer(x.getString("id"), liste(x.getJSONArray("ziele")), x.getLong("um"), x.getBoolean("an")));
            }
            for (int i = 0; i < z.length(); i++) {
                JSONObject x = z.getJSONObject(i);
                zeiten.add(new Zeit(x.getString("id"), liste(x.getJSONArray("ziele")), x.getInt("minute"), x.getInt("tage"), x.getBoolean("an"), x.getBoolean("aktiv"), x.getLong("lief")));
            }
            JSONObject f = o.getJSONObject("zufall");
            zufall = new Zufall(f.getBoolean("an"), f.getInt("von"), f.getInt("bis"), liste(f.getJSONArray("ziele")));
            leuchtet.addAll(liste(f.getJSONArray("leuchtet")));
        } catch (JSONException e) {
            throw new IOException("Zeitplan ist unlesbar", e);
        }
    }

    static List<String> liste(JSONArray a) throws JSONException {
        Set<String> r = new LinkedHashSet<>();
        for (int i = 0; i < a.length(); i++) r.add(a.getString(i));
        return new ArrayList<>(r);
    }

    private synchronized void sichern() throws IOException {
        try {
            JSONArray t = new JSONArray(), z = new JSONArray();
            for (Timer x : timer) t.put(new JSONObject().put("id", x.id).put("ziele", new JSONArray(x.ziele)).put("um", x.um).put("an", x.an));
            for (Zeit x : zeiten) z.put(new JSONObject().put("id", x.id).put("ziele", new JSONArray(x.ziele)).put("minute", x.minute).put("tage", x.tage).put("an", x.an).put("aktiv", x.aktiv).put("lief", x.lief));
            speicher.schreiben(new JSONObject().put("timer", t).put("zeiten", z).put("zufall", new JSONObject().put("an", zufall.an).put("von", zufall.von).put("bis", zufall.bis)
                    .put("ziele", new JSONArray(zufall.ziele)).put("leuchtet", new JSONArray(leuchtet))).toString());
        } catch (JSONException e) {
            throw new IOException(e);
        }
    }

    // ---------------------------------------------------------------- Ansehen und Ändern

    /** Der nächste zuerst */
    public synchronized List<Timer> timer() {
        List<Timer> r = new ArrayList<>(timer);
        Collections.sort(r, (a, b) -> Long.compare(a.um, b.um));
        return r;
    }

    /** Nach Uhrzeit sortiert */
    public synchronized List<Zeit> zeiten() {
        List<Zeit> r = new ArrayList<>(zeiten);
        Collections.sort(r, (a, b) -> Integer.compare(a.minute, b.minute));
        return r;
    }

    public synchronized Zufall zufall() {
        return zufall;
    }

    /** Der Timer, der dieses Gerät oder eine seiner Dosen als Nächstes schaltet, oder null */
    public Timer timer(String geraet) {
        for (Timer t : timer()) for (String z : t.ziele) if (geraet(z).equals(geraet)) return t;
        return null;
    }

    static String geraet(String ziel) {
        int i = ziel.indexOf('#');
        return i < 0 ? ziel : ziel.substring(0, i);
    }

    static int dose(String ziel) {
        int i = ziel.indexOf('#');
        return i < 0 ? 0 : Integer.parseInt(ziel.substring(i + 1));
    }

    private static void pruefe(boolean gut, String sonst) {
        if (!gut) throw new IllegalArgumentException(sonst);
    }

    private Geraet kennt(String ziel) {
        for (Geraet g : zentrale.geraete()) if (g.id.equals(geraet(ziel))) return g;
        return null;
    }

    private boolean istAn(String ziel) {
        Geraet g = kennt(ziel);
        if (g == null) return false;
        Kanal k = g.kanal(dose(ziel));
        return k == null ? g.an() : g.an(k);
    }

    /**
     * Schaltet in so vielen Minuten. Ein Gerät hat höchstens einen Timer, der neue ersetzt den alten.
     * anlassen: Ist beim Ausschalt-Timer noch alles aus, geht es gleich an. Sonst hätte er keine Wirkung.
     */
    public void timer(Collection<String> ziele, int minuten, boolean an, boolean anlassen) throws IOException {
        pruefe(!ziele.isEmpty(), "Wähle mindestens ein Gerät aus.");
        pruefe(minuten > 0 && minuten <= MAX_MINUTEN, "Ein Timer läuft zwischen einer Minute und 24 Stunden.");
        List<String> z = new ArrayList<>(new LinkedHashSet<>(ziele));
        boolean leuchtet = false;
        for (String x : z) leuchtet |= istAn(x);
        synchronized (this) {
            List<Timer> vorher = new ArrayList<>(timer);
            loeseVon(z);
            pruefe(timer.size() < MAX, "Mehr Timer gehen nicht.");
            timer.add(new Timer(neu(), z, System.currentTimeMillis() + minuten * MIN, an));
            sichernOder(() -> {
                timer.clear();
                timer.addAll(vorher);
            });
            notifyAll();
        }
        if (!an && anlassen && !leuchtet) for (String x : z) schalte(x, true, System.currentTimeMillis() + MIN);
        zentrale.melde();
    }

    private static String neu() {
        return Krypto.hex(Krypto.zufall(4));
    }

    private void loeseVon(Collection<String> ziele) {
        for (int i = timer.size() - 1; i >= 0; i--) {
            Timer t = timer.get(i);
            List<String> rest = new ArrayList<>();
            for (String x : t.ziele) {
                boolean weg = false;
                // Ganzes Gerät und einzelne Dose desselben Geräts überschneiden sich
                for (String y : ziele) weg |= x.equals(y) || geraet(x).equals(geraet(y)) && (dose(x) == 0 || dose(y) == 0);
                if (!weg) rest.add(x);
            }
            if (rest.isEmpty()) timer.remove(i);
            else if (rest.size() < t.ziele.size()) timer.set(i, new Timer(t.id, rest, t.um, t.an));
        }
    }

    private void sichernOder(Runnable zurueck) throws IOException {
        try {
            sichern();
        } catch (IOException e) {
            zurueck.run();
            throw e;
        }
    }

    /** Nimmt diese Geräte aus allen Timern heraus. */
    public void timerWeg(Collection<String> ziele) throws IOException {
        synchronized (this) {
            loeseVon(ziele);
            sichern();
        }
        zentrale.melde();
    }

    public void timerWeg(String id) throws IOException {
        synchronized (this) {
            for (int i = timer.size() - 1; i >= 0; i--) if (timer.get(i).id.equals(id)) timer.remove(i);
            sichern();
        }
        zentrale.melde();
    }

    /** id null: neu anlegen, sonst ändern. */
    public void zeit(String id, Collection<String> ziele, int minute, int tage, boolean an, boolean aktiv) throws IOException {
        pruefe(!ziele.isEmpty(), "Wähle mindestens ein Gerät aus.");
        pruefe(minute >= 0 && minute < 1440 && tage >= 0 && tage < 128, "Diese Uhrzeit gibt es nicht.");
        synchronized (this) {
            int wo = -1;
            for (int i = 0; i < zeiten.size(); i++) if (zeiten.get(i).id.equals(id)) wo = i;
            pruefe(id == null || wo >= 0, "Diese Uhrzeit wurde inzwischen gelöscht.");
            pruefe(wo >= 0 || zeiten.size() < MAX, "Mehr Uhrzeiten gehen nicht.");
            // lief ist jetzt: Eine Uhrzeit, die heute schon vorbei ist, gilt erst beim nächsten Mal
            Zeit z = new Zeit(id == null ? neu() : id, new ArrayList<>(new LinkedHashSet<>(ziele)), minute, tage, an, aktiv, System.currentTimeMillis());
            List<Zeit> vorher = new ArrayList<>(zeiten);
            if (wo < 0) zeiten.add(z); else zeiten.set(wo, z);
            sichernOder(() -> {
                zeiten.clear();
                zeiten.addAll(vorher);
            });
            notifyAll();
        }
        zentrale.melde();
    }

    public void zeitWeg(String id) throws IOException {
        synchronized (this) {
            for (int i = zeiten.size() - 1; i >= 0; i--) if (zeiten.get(i).id.equals(id)) zeiten.remove(i);
            sichern();
        }
        zentrale.melde();
    }

    /** Beim Ausschalten bleiben die Lichter, wie sie sind: Meist ist dann jemand nach Hause gekommen. */
    public void zufall(Zufall z) throws IOException {
        pruefe(!z.an || !z.ziele.isEmpty(), "Wähle mindestens ein Licht aus.");
        pruefe(z.von >= 0 && z.von < 1440 && z.bis >= 0 && z.bis < 1440, "Diese Uhrzeit gibt es nicht.");
        int lang = (z.bis - z.von + 1440) % 1440;
        pruefe(!z.an || lang >= 30, "Zwischen Anfang und Ende muss mindestens eine halbe Stunde liegen.");
        synchronized (this) {
            Zufall vorher = zufall;
            Set<String> licht = new LinkedHashSet<>(leuchtet);
            zufall = new Zufall(z.an, z.von, z.bis, new ArrayList<>(new LinkedHashSet<>(z.ziele)));
            if (z.an) leuchtet.retainAll(zufall.ziele); else leuchtet.clear();
            wechselUm = 0;
            tagGewuerfelt = -1;
            sichernOder(() -> {
                zufall = vorher;
                leuchtet.addAll(licht);
            });
            notifyAll();
        }
        zentrale.melde();
    }

    // ---------------------------------------------------------------- Ablauf

    public synchronized void start() {
        if (faden == null) faden = Zentrale.thread("plan", this::lauf);
    }

    public synchronized void stopp() {
        faden = null;
        notifyAll();
    }

    private void lauf() {
        while (true) {
            synchronized (this) {
                if (faden != Thread.currentThread()) return;
            }
            schritt(System.currentTimeMillis());
            synchronized (this) {
                if (faden != Thread.currentThread()) return;
                // Kurze Pausen, damit auch eine nachgestellte Uhr bald auffällt
                long bis = 10000, jetzt = System.currentTimeMillis();
                for (Timer t : timer) bis = Math.min(bis, t.um - jetzt);
                try {
                    wait(Math.max(50, bis));
                } catch (InterruptedException e) {
                    return;
                }
            }
        }
    }

    /** Alles, was bis jetzt fällig ist */
    void schritt(long jetzt) {
        List<Auftrag> los = new ArrayList<>();
        synchronized (this) {
            boolean anders = false;
            for (int i = timer.size() - 1; i >= 0; i--) {
                Timer t = timer.get(i);
                if (t.um > jetzt) continue;
                timer.remove(i);
                anders = true;
                long bis = t.um + (t.an ? ZU_SPAET_AN : ZU_SPAET_AUS);
                if (jetzt <= bis) for (String z : t.ziele) los.add(new Auftrag(z, t.an, jetzt, bis));
            }
            for (int i = 0; i < zeiten.size(); i++) {
                Zeit z = zeiten.get(i);
                if (!z.aktiv) continue;
                long war = zuletzt(z, jetzt);
                if (war <= z.lief) continue;
                zeiten.set(i, new Zeit(z.id, z.ziele, z.minute, z.tage, z.an, z.tage != 0, war));
                anders = true;
                long bis = war + (z.an ? ZU_SPAET_AN : ZU_SPAET_AUS);
                if (jetzt <= bis) for (String x : z.ziele) los.add(new Auftrag(x, z.an, jetzt, bis));
            }
            anders |= wuerfle(jetzt, los);
            // Was neu dazukommt, ersetzt ältere Versuche für dasselbe Gerät
            for (Auftrag a : los) vergiss(a.ziel);
            for (int i = offen.size() - 1; i >= 0; i--) {
                Auftrag a = offen.get(i);
                if (a.ab > jetzt) continue;
                offen.remove(i);
                if (jetzt <= a.bis) los.add(a);
            }
            if (anders) {
                try {
                    sichern();
                } catch (IOException e) {
                    // Geschaltet wird trotzdem. Nach einem Neustart könnte derselbe Termin noch einmal kommen, das schadet nicht.
                }
            }
            if (!anders && los.isEmpty()) return;
        }
        for (Auftrag a : los) schalte(a.ziel, a.an, a.bis);
        zentrale.melde();
    }

    private void vergiss(String ziel) {
        for (int i = offen.size() - 1; i >= 0; i--) if (offen.get(i).ziel.equals(ziel)) offen.remove(i);
    }

    /** Klappt es nicht, weil das Gerät gerade nicht erreichbar ist, kommt alle halbe Minute ein neuer Versuch. */
    private void schalte(String ziel, boolean an, long bis) {
        if (kennt(ziel) == null) return;
        zentrale.ausfuehren(Befehl.schalte(geraet(ziel), dose(ziel), an), fehler -> {
            long jetzt = System.currentTimeMillis();
            if (fehler.isEmpty() || jetzt > bis) return;
            synchronized (this) {
                vergiss(ziel);
                offen.add(new Auftrag(ziel, an, jetzt + NOCHMAL, bis));
            }
        });
    }

    /** Jemand hat selbst geschaltet: Ein ausstehender Versuch von vorhin darf das nicht wieder umwerfen. */
    public synchronized void vonHand(String geraet) {
        for (int i = offen.size() - 1; i >= 0; i--) if (geraet == null || geraet(offen.get(i).ziel).equals(geraet)) offen.remove(i);
    }

    /** Wann diese Uhrzeit zuletzt war. Über den Kalender gerechnet, damit Sommer- und Winterzeit stimmen. */
    private static long zuletzt(Zeit z, long jetzt) {
        for (int i = 0; i < 8; i++) {
            Calendar c = Calendar.getInstance();
            c.setTimeInMillis(jetzt);
            c.add(Calendar.DAY_OF_MONTH, -i);
            c.set(Calendar.HOUR_OF_DAY, z.minute / 60);
            c.set(Calendar.MINUTE, z.minute % 60);
            c.set(Calendar.SECOND, 0);
            c.set(Calendar.MILLISECOND, 0);
            // Calendar zählt ab Sonntag = 1
            int tag = 1 << (c.get(Calendar.DAY_OF_WEEK) + 5) % 7;
            if (c.getTimeInMillis() <= jetzt && (z.tage == 0 || (z.tage & tag) != 0)) return c.getTimeInMillis();
        }
        return 0;
    }

    /** Zufallsmodus: meist ein Licht, manchmal zwei oder keins, und jedes Mal unterschiedlich lange. */
    private boolean wuerfle(long jetzt, List<Auftrag> los) {
        if (!zufall.an) return false;
        int lang = (zufall.bis - zufall.von + 1440) % 1440;
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(jetzt);
        int seit = (c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE) - zufall.von + 1440) % 1440;
        // Jeden Abend etwas andere Zeiten, sonst verrät sich der Automat
        long tag = (jetzt + c.getTimeZone().getOffset(jetzt) - zufall.von * MIN) / TAG;
        if (tag != tagGewuerfelt) {
            tagGewuerfelt = tag;
            int spiel = Math.min(20, lang / 6);
            spaeter = wuerfel.nextInt(spiel + 1);
            frueher = wuerfel.nextInt(spiel + 1);
        }
        if (seit < spaeter && leuchtet.isEmpty() || seit >= lang - frueher) {
            wechselUm = 0;
            if (leuchtet.isEmpty()) return false;
            for (String z : leuchtet) los.add(new Auftrag(z, false, jetzt, jetzt + ZU_SPAET_AUS));
            leuchtet.clear();
            return true;
        }
        if (jetzt < wechselUm && wechselUm - jetzt < TAG) return false;
        List<String> da = new ArrayList<>();
        for (String z : zufall.ziele) if (kennt(z) != null) da.add(z);
        if (da.isEmpty()) return false;
        Collections.shuffle(da, wuerfel);
        int w = wuerfel.nextInt(100), wieviele, dauer;
        if (da.size() == 1) {
            wieviele = leuchtet.isEmpty() ? 1 : 0;
            dauer = wieviele == 1 ? 20 + wuerfel.nextInt(61) : 5 + wuerfel.nextInt(21);
        } else {
            wieviele = w < 8 ? 0 : w < 65 ? 1 : w < 92 || da.size() < 4 ? 2 : 3;
            dauer = wieviele == 0 ? 3 + wuerfel.nextInt(10) : 10 + wuerfel.nextInt(41);
        }
        Set<String> soll = new LinkedHashSet<>(da.subList(0, wieviele));
        for (String z : leuchtet) if (!soll.contains(z)) los.add(new Auftrag(z, false, jetzt, jetzt + ZU_SPAET_AUS));
        for (String z : soll) if (!leuchtet.contains(z)) los.add(new Auftrag(z, true, jetzt, jetzt + 2 * MIN));
        leuchtet.clear();
        leuchtet.addAll(soll);
        wechselUm = jetzt + dauer * MIN + wuerfel.nextInt((int) MIN);
        return true;
    }
}
