package de.didi.schaltzentrale.kern;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * Macht aus erkannten Wörtern Befehle. Geschaltet wird nur, wenn „Licht“ gefallen ist oder geklatscht wurde und danach ein Raum oder eine Lampe kommt.
 * Der Satz muss ganz aus bekannten Wörtern bestehen. So löst normales Reden, in dem „Licht“ vorkommt, nichts aus.
 */
public final class Sprache {
    public static final String SIGNAL = "licht", FREMD = "[unk]";
    public static final int FENSTER_MS = 7000;
    /** Wert von {@link Ergebnis#timer}: laufenden Timer löschen */
    public static final int TIMER_WEG = -1;
    /** So lange nach einem Befehl reicht „heller“ oder „blau“ allein, um weiterzustellen. */
    private static final int FOLGE_MS = 10000, GEMERKT_MS = 300000;
    /** Nach dem Signal ist klar, dass die App gemeint ist. Dann genügt ihr weniger Gewissheit als sonst. */
    static final double SICHER = .55, SICHER_OFFEN = .4, SICHER_FOLGE = .7;
    private static final String TIMER = "timer";
    private static final Map<String, Integer> ZAHLEN = new LinkedHashMap<>(), EINHEITEN = new LinkedHashMap<>();
    private static final List<String> FUELL = Arrays.asList("bitte", "im", "in", "das", "die", "der", "den", "und", "mal", "mach", "noch", "etwas", "bisschen"), ALLES = Arrays.asList("alles", "alle", "überall");
    private static final Map<String, Integer> FARBEN = new LinkedHashMap<>();
    /** Gesprochenes Wort und was damit gemeint ist */
    private static final Map<String, String> TATEN = new LinkedHashMap<>();

    static {
        String[] n = {"rot", "orange", "gelb", "grün", "türkis", "blau", "lila", "rosa"};
        int[] t = {0, 25, 50, 120, 175, 235, 275, 325};
        for (int i = 0; i < n.length; i++) FARBEN.put(n[i], t[i]);
        for (String x : new String[]{"an", "aus", "heller", "dunkler", "hell", "dunkel", "wärmer", "kälter", "warm", "kalt", "weiß"}) TATEN.put(x, x);
        // „Hell“ und „heller“ klingen gleich
        TATEN.put("hell", "heller");
        TATEN.put("dunkel", "dunkler");
        for (String x : n) TATEN.put(x, x);
        TATEN.put("ein", "an");
        TATEN.put("kühler", "kälter");
        TATEN.put("pink", "rosa");
        TATEN.put("violett", "lila");
        String[] z = {"eine", "einer", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf", "fünfzehn", "zwanzig", "fünfundzwanzig", "dreißig",
                "fünfunddreißig", "vierzig", "fünfundvierzig", "fünfzig", "fünfundfünfzig", "sechzig", "neunzig"};
        int[] w = {1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 90};
        for (int i = 0; i < z.length; i++) ZAHLEN.put(z[i], w[i]);
        for (String e : new String[]{"minute", "minuten"}) EINHEITEN.put(e, 1);
        for (String e : new String[]{"stunde", "stunden"}) EINHEITEN.put(e, 60);
    }

    /** Was sich rufen lässt: ein Raum mit seinen Lampen oder ein einzelnes Gerät */
    public static final class Ziel {
        public final String anzeige;
        final List<String> worte;
        final List<Geraet> geraete;

        Ziel(String anzeige, List<String> worte, List<Geraet> geraete) {
            this.anzeige = anzeige;
            this.worte = worte;
            this.geraete = geraete;
        }
    }

    public static final class Ergebnis {
        /** Fenster offen: Jetzt wird ein Raum erwartet. */
        public final boolean wartet;
        /** Nach dem Signal kam etwas, das zu nichts passt. */
        public boolean verfehlt;
        public final List<Befehl> befehle;
        /** Zum Anzeigen, zum Beispiel „Schlafzimmer aus“ */
        public final String text;
        /** Minuten bis zum Schalten, 0 ohne Timer oder {@link #TIMER_WEG} */
        public int timer;
        public boolean timerAn, timerAnlassen;
        public final List<String> timerZiele = new ArrayList<>();

        Ergebnis(boolean wartet, List<Befehl> befehle, String text) {
            this.wartet = wartet;
            this.befehle = befehle;
            this.text = text;
        }
    }

    private static final String[] ZIFFERN = {"eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf"};
    private List<Ziel> ziele = new ArrayList<>();
    private List<Geraet> alle = new ArrayList<>();
    private long offenBis, zuletztBis, gemerktBis;
    private boolean schonVerfehlt;
    /** Kurz nach einem Befehl darf „Timer vierzig Minuten“ ohne Raum folgen. */
    private Ziel zuletzt;
    private String offeneTat;

    /**
     * rufnamen: eigener Rufname je Raum, sonst gilt der Name des Raums.
     * ausgenommen und dazu: Kennungen, die entgegen der Vorgabe nicht oder doch auf den Raum hören. Vorgabe: Lampen ja, Steckdosen nein, dort könnte ein Kühlschrank hängen.
     */
    public synchronized void stelle(List<Geraet> geraete, Map<String, String> rufnamen, Set<String> ausgenommen, Set<String> dazu) {
        Map<String, List<Geraet>> raeume = new LinkedHashMap<>();
        List<Ziel> z = new ArrayList<>();
        alle = new ArrayList<>();
        for (Geraet g : geraete) {
            List<String> w = worte(g.name);
            if (!w.isEmpty()) z.add(new Ziel(g.name, w, Arrays.asList(g)));
            // „Schlafzimmer Stehlampe“, falls es mehrere Stehlampen gibt
            if (!w.isEmpty() && !g.raum.isEmpty()) {
                String ruf = rufnamen.get(g.raum);
                List<String> lang = worte(ruf == null || ruf.trim().isEmpty() ? g.raum : ruf);
                lang.addAll(w);
                z.add(new Ziel(g.name, lang, Arrays.asList(g)));
            }
            if (!hoert(g, ausgenommen, dazu)) continue;
            alle.add(g);
            if (g.raum.isEmpty()) continue;
            if (!raeume.containsKey(g.raum)) raeume.put(g.raum, new ArrayList<>());
            raeume.get(g.raum).add(g);
        }
        List<Ziel> r = new ArrayList<>();
        for (Map.Entry<String, List<Geraet>> e : raeume.entrySet()) {
            String ruf = rufnamen.get(e.getKey());
            List<String> w = worte(ruf == null || ruf.trim().isEmpty() ? e.getKey() : ruf);
            if (!w.isEmpty()) r.add(new Ziel(e.getKey(), w, e.getValue()));
        }
        // Heißen Raum und Gerät gleich, gewinnt der Raum
        r.addAll(z);
        ziele = r;
    }

    public static boolean hoert(Geraet g, Set<String> ausgenommen, Set<String> dazu) {
        return g.lampe || !g.kanaele(Kanal.HELLIGKEIT).isEmpty() ? !ausgenommen.contains(g.id) : dazu.contains(g.id);
    }

    public static List<String> worte(String name) {
        List<String> r = new ArrayList<>();
        for (String w : name.toLowerCase(Locale.GERMAN).split("[^\\p{L}\\p{N}]+")) {
            // „Lampe 2“ wird „Lampe zwei“ gesprochen
            if (w.matches("[1-9]|1[0-2]")) w = ZIFFERN[Integer.parseInt(w) - 1];
            if (w.matches("\\p{L}+") && !w.equals(SIGNAL) && !FUELL.contains(w)) r.add(w);
        }
        return r;
    }

    /** Ändert sich das, braucht die Spracherkennung neue {@link #saetze()}. Wird alle zwei Sekunden gefragt, also billig. */
    public synchronized String namen() {
        StringBuilder s = new StringBuilder();
        for (Ziel z : ziele) s.append(z.worte);
        return s.toString();
    }

    /**
     * Übliche Sätze für die Spracherkennung. Daraus lernt sie, welche Wörter aufeinander folgen: „elf“ kommt nur nach „Timer“, also hat sie vorher „hell“ gehört.
     * Was oft allein gesagt wird, steht mehrmals darin.
     */
    public synchronized List<String> saetze() {
        List<String> s = new ArrayList<>();
        Set<String> namen = new LinkedHashSet<>(ALLES);
        for (Ziel z : ziele) namen.add(String.join(" ", z.worte));
        for (int i = 0; i < 20; i++) s.add(SIGNAL);
        for (String t : TATEN.keySet()) {
            for (int i = 0; i < 12; i++) s.add(t);
            s.add(SIGNAL + " " + t);
            s.add("mach das licht " + t);
            s.add("mach mal " + t);
            s.add("bitte " + t);
            if (t.endsWith("er")) {
                s.add("noch " + t);
                s.add("ein bisschen " + t);
                s.add("noch etwas " + t);
            }
        }
        for (String n : namen) {
            for (int i = 0; i < 12; i++) s.add(n);
            for (String t : TATEN.keySet()) s.add(n + " " + t);
            s.add(SIGNAL + " " + n);
            s.add(n + " " + SIGNAL);
            s.add(n + " " + SIGNAL + " an");
            s.add(n + " " + SIGNAL + " aus");
            s.add(n + " bitte an");
            s.add("licht im " + n);
            s.add("licht in der " + n);
            s.add("mach das " + n + " an");
            s.add("mach die " + n + " aus");
            s.add(n + " timer aus");
            s.add(n + " timer");
        }
        for (String z : ZAHLEN.keySet()) {
            s.add("timer " + z + " minuten");
            s.add("timer in " + z + " stunden");
            s.add("timer eine stunde " + z + " minuten");
        }
        for (String z : new String[]{"eine halbe stunde", "eine stunde", "eine minute", "in einer halben stunde", "in einer stunde", "anderthalb stunden", "eineinhalb stunden"}) s.add("timer " + z);
        return s;
    }

    public synchronized Ergebnis geklatscht(long jetzt) {
        offenBis = jetzt + FENSTER_MS;
        offeneTat = null;
        schonVerfehlt = false;
        return new Ergebnis(true, new ArrayList<>(), "");
    }

    /** Gerade nach dem Signal: Ein Raum, eine Lampe oder ein eigener Befehl wird erwartet. */
    public synchronized boolean offen(long beginn) {
        return beginn < offenBis;
    }

    /** Im offenen Fenster kam etwas Unverständliches. Einmal geht das Fenster noch einmal auf, dann zu. false: Es war gar nicht offen. */
    public synchronized boolean verfehlt(long beginn, long ende) {
        if (beginn >= offenBis) return false;
        offenBis = schonVerfehlt ? 0 : ende + FENSTER_MS;
        schonVerfehlt = true;
        return true;
    }

    public Ergebnis satz(List<Gehoer.Wort> satz, long jetzt) {
        return satz(satz, jetzt, jetzt);
    }

    /** null: Der Satz war nicht gemeint. beginn zählt für das Zeitfenster, damit auch ein langer Satz noch hineinpasst. */
    public synchronized Ergebnis satz(List<Gehoer.Wort> satz, long beginn, long ende) {
        List<String> w = new ArrayList<>();
        boolean zeitangabe = false, offen = beginn < offenBis, folge = beginn < zuletztBis;
        double unsicher = 1;
        for (Gehoer.Wort x : satz) zeitangabe |= EINHEITEN.containsKey(x.text) && x.sicher >= SICHER;
        for (Gehoer.Wort x : satz) {
            if (x.text.equals(FREMD)) return null;
            // „In“, „ein“ und „eine“ sind kaum zu unterscheiden. Vor einer Dauer ist klar, was gemeint ist.
            if (!(zeitangabe && (x.text.equals("in") || x.text.equals("ein") || x.text.startsWith("eine")))) unsicher = Math.min(unsicher, x.sicher);
            // „Ein bisschen heller“
            if (x.text.equals("bisschen") && !w.isEmpty() && w.get(w.size() - 1).startsWith("ein")) w.remove(w.size() - 1);
            if (!FUELL.contains(x.text)) w.add(x.text);
        }
        if (unsicher < (offen ? SICHER_OFFEN : SICHER)) return null;
        // „Licht“ darf überall stehen: „Mach das Licht im Schlafzimmer an“
        boolean signal = w.removeAll(java.util.Collections.singleton(SIGNAL));
        int dauer = dauer(w);
        boolean timer = w.remove(TIMER);
        if (dauer < 0 || dauer > Plan.MAX_MINUTEN) return null;

        Ziel z = ziel(w);
        String tat = null;
        int mal = 1;
        if (z == null) {
            // Was geschehen soll, darf vorn oder hinten stehen. Der Rest muss genau ein Ziel sein.
            List<String> taten = new ArrayList<>();
            for (int i = w.size() - 1; i >= 0; i--) if (TATEN.containsKey(w.get(i))) taten.add(TATEN.get(w.remove(i)));
            // „Schlafzimmer blau an“
            if (new LinkedHashSet<>(taten).size() > 1 && !taten.contains("aus")) taten.removeAll(java.util.Collections.singleton("an"));
            if (new LinkedHashSet<>(taten).size() > 1) return null;
            if (!taten.isEmpty()) {
                tat = taten.get(0);
                mal = taten.size();
            }
        }
        boolean ohneZiel = w.isEmpty() && z == null, schalten = tat == null || tat.equals("an") || tat.equals("aus");
        folge &= ohneZiel && unsicher >= SICHER_FOLGE && (timer || dauer == 0 && tat != null);
        // „Schlafzimmer Timer vierzig Minuten“ ist auch ohne „Licht“ eindeutig
        if (!signal && !offen && !folge && !(timer && dauer > 0)) return null;
        if (!signal && satz.isEmpty()) return null;
        if (timer && dauer == 0 && !"aus".equals(tat) || dauer > 0 && !schalten) return null;
        if (!signal && tat == null) tat = offeneTat;
        if (ohneZiel) {
            if (folge) {
                z = zuletzt;
            } else if (timer || dauer > 0) {
                return null;
            } else if (!schalten && beginn < gemerktBis) {
                z = zuletzt;
            } else if (!schalten && !leuchtende().isEmpty()) {
                // „Licht dunkler“ ohne Raum: alles, was gerade an ist
                z = new Ziel("Licht", new ArrayList<>(), leuchtende());
            } else {
                if (!signal && tat == null) return null;
                offenBis = ende + FENSTER_MS;
                offeneTat = tat;
                schonVerfehlt = false;
                return new Ergebnis(true, new ArrayList<>(), "");
            }
        }
        if (z == null) z = ziel(w);
        // „Alles“ ohne an oder aus wäre zu unbestimmt
        if (z == null || z.geraete == alle && tat == null && dauer == 0) return null;
        merke(z, ende);
        return timer || dauer > 0 ? stelle(z, tat, dauer, timer) : tue(z, tat, mal);
    }

    private Ziel ziel(List<String> w) {
        if (w.size() == 1 && ALLES.contains(w.get(0))) return new Ziel("Alles", w, alle);
        for (Ziel x : ziele) if (x.worte.equals(w)) return x;
        return null;
    }

    private List<Geraet> leuchtende() {
        List<Geraet> r = new ArrayList<>();
        for (Geraet g : alle) if (g.zustand == Geraet.Zustand.BEREIT && g.an()) r.add(g);
        return r;
    }

    private void merke(Ziel z, long ende) {
        offenBis = 0;
        offeneTat = null;
        zuletzt = z;
        zuletztBis = ende + FOLGE_MS;
        gemerktBis = ende + GEMERKT_MS;
    }

    /**
     * Alles, was Gehoer liefert: erst die eigenen Befehle, dann die eingebauten. ende: Zeitpunkt des Satzendes.
     * Passt nach dem Signal gar nichts, ist das Ergebnis „verfehlt“.
     */
    public synchronized Ergebnis hoere(List<Gehoer.Wort> worte, short[] ton, int n, Eigene eigene, List<Geraet> geraete, long ende) {
        long beginn = ende - n * 1000L / Gehoer.RATE;
        boolean offen = offen(beginn);
        Eigene.Treffer t = eigene.klang(ton, n);
        // Zwei richtig verstandene Wörter sagen mehr als der Klang, ein einzelnes weniger
        Eigene.Eintrag e = eigene.wortlaut(worte, offen);
        if (t != null && t.sicher && (offen || t.frei) && (e == null || worte.size() < 2)) e = t.eintrag;
        if (e != null) return eigener(e, geraete, ende);
        Ergebnis r = satz(worte, beginn, ende);
        if (r != null) return r;
        if (offen && t != null) return eigener(t.eintrag, geraete, ende);
        // Ein Räuspern oder Rascheln ist kein misslungener Ruf
        if (worte.isEmpty() || !verfehlt(beginn, ende)) return null;
        r = new Ergebnis(true, new ArrayList<>(), "");
        r.verfehlt = true;
        return r;
    }

    /** Ein eingesprochener Befehl. Ohne eigenes Ziel gilt er für das zuletzt Gerufene, sonst für alles, was leuchtet. */
    public synchronized Ergebnis eigener(Eigene.Eintrag e, List<Geraet> geraete, long ende) {
        List<Geraet> g = new ArrayList<>();
        for (Geraet x : geraete) if (e.ziele.contains(x.id)) g.add(x);
        Ziel z = new Ziel(e.name, new ArrayList<>(), g);
        if (e.ziele.isEmpty()) z = ende < gemerktBis ? zuletzt : new Ziel("Licht", new ArrayList<>(), leuchtende());
        merke(z, ende);
        Ergebnis r = tue(z, e.tat.equals("um") ? null : e.tat, 1);
        return new Ergebnis(false, r.befehle, "„" + e.name + "“, " + r.text);
    }

    /** Nimmt eine Dauer wie „vierzig Minuten“ aus dem Satz. 0: keine da, -1: unverständlich */
    private static int dauer(List<String> w) {
        int r = 0;
        for (int i = 0; i < w.size(); i++) {
            String x = w.get(i);
            // „Eine“ klingt schnell gesprochen wie „ein“
            if (x.equals("ein") && i + 1 < w.size() && ZAHLEN.containsKey(w.get(i + 1))) {
                w.remove(i--);
                continue;
            }
            if (x.equals("ein") && i + 1 < w.size() && (EINHEITEN.containsKey(w.get(i + 1)) || w.get(i + 1).startsWith("halbe"))) x = "eine";
            Integer e = i + 1 < w.size() ? EINHEITEN.get(w.get(i + 1)) : null, z = ZAHLEN.get(x);
            int n;
            if (x.equals("halbe") || x.equals("halben")) n = e != null && e == 60 ? 30 : -1;
            else if (x.equals("anderthalb") || x.equals("eineinhalb")) n = e != null && e == 60 ? 90 : -1;
            // „Eine halbe Stunde“
            else if (z != null && z == 1 && i + 1 < w.size() && w.get(i + 1).startsWith("halbe")) {
                w.remove(i--);
                continue;
            } else if (z != null && e == null && !(i > 0 && w.get(i - 1).equals(TIMER))) continue; // Teil eines Namens wie „Lampe zwei“
            else if (z != null) n = e != null ? z * e : z;
            else if (EINHEITEN.containsKey(x)) n = -1;
            else continue;
            if (n < 0) return -1;
            r += n;
            w.remove(i);
            if (e != null) w.remove(i);
            i--;
        }
        return r;
    }

    private static Ergebnis stelle(Ziel z, String tat, int dauer, boolean timerwort) {
        boolean weg = dauer == 0, an = !weg && !timerwort && "an".equals(tat);
        String lang = dauer % 60 == 0 && dauer > 60 ? dauer / 60 + " Std." : dauer + " Min.";
        Ergebnis e = new Ergebnis(false, new ArrayList<>(), z.anzeige + (weg ? " Timer gelöscht" : an ? " geht in " + lang + " an" : " Timer " + lang));
        e.timer = weg ? TIMER_WEG : dauer;
        e.timerAn = an;
        // „In zehn Minuten aus“ lässt aus, was aus ist. „Timer zehn Minuten“ heißt: So lange soll es leuchten.
        e.timerAnlassen = timerwort && !"aus".equals(tat);
        for (Geraet g : z.geraete) e.timerZiele.add(g.id);
        return e;
    }

    private static Ergebnis tue(Ziel z, String tat, int mal) {
        List<Befehl> b = new ArrayList<>();
        if (tat == null) {
            boolean an = false;
            for (Geraet g : z.geraete) an |= g.zustand == Geraet.Zustand.BEREIT && g.an();
            tat = an ? "aus" : "an";
        }
        // „Schlafzimmer heller“, wenn dort alles aus ist
        boolean leuchtet = false;
        for (Geraet g : z.geraete) leuchtet |= g.an();
        for (Geraet g : z.geraete) b.addAll(befehle(g, tat.equals("heller") && !leuchtet ? "an" : tat, mal));
        return new Ergebnis(false, b, z.anzeige + " " + tat);
    }

    /** Was sich einem eigenen Befehl zuordnen lässt: Kürzel und Beschriftung. „um“ schaltet um. */
    public static final String[][] AUSWAHL = {{"um", "An und aus im Wechsel"}, {"an", "An"}, {"aus", "Aus"}, {"heller", "Heller"}, {"dunkler", "Dunkler"}, {"hell", "Ganz hell"}, {"dunkel", "Gedimmt"},
            {"wärmer", "Wärmer"}, {"kälter", "Kälter"}, {"warm", "Warmweiß"}, {"kalt", "Kaltweiß"}, {"weiß", "Weiß statt Farbe"}, {"rot", "Rot"}, {"orange", "Orange"}, {"gelb", "Gelb"}, {"grün", "Grün"}, {"türkis", "Türkis"},
            {"blau", "Blau"}, {"lila", "Lila"}, {"rosa", "Rosa"}};

    static List<Befehl> befehle(Geraet g, String tat, int mal) {
        List<Befehl> b = new ArrayList<>();
        Integer ton = FARBEN.get(tat);
        if (tat.equals("an") || tat.equals("aus")) {
            b.add(Befehl.schalte(g.id, 0, tat.equals("an")));
        } else if (ton != null || tat.equals("weiß")) {
            if (g.farbkanal() != null) b.add(ton == null ? Befehl.weiss(g.id) : Befehl.farbe(g.id, ton, 100));
        } else {
            boolean waerme = tat.startsWith("w") || tat.startsWith("k"), schritt = tat.endsWith("er");
            List<Kanal> k = g.kanaele(waerme ? Kanal.WAERME : Kanal.HELLIGKEIT);
            // Ein Schritt ändert, was leuchtet. Ein fester Wert schaltet die Lampe auch an.
            if (k.isEmpty() || schritt && !g.an()) return b;
            Integer p = g.prozent(k.get(0));
            int ist = p == null ? 50 : p, mehr = tat.equals("heller") || tat.equals("kälter") ? 30 * mal : -30 * mal;
            int soll = schritt ? ist + mehr : tat.equals("hell") || tat.equals("kalt") ? 100 : tat.equals("dunkel") ? 10 : 0;
            if (!schritt && !g.an()) b.add(Befehl.schalte(g.id, 0, true));
            b.add(Befehl.stelle(g.id, waerme ? Befehl.Tat.WAERME : Befehl.Tat.HELLIGKEIT, Math.max(waerme ? 0 : 5, Math.min(100, soll))));
        }
        return b;
    }
}
