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
    static final double SICHER = .55;
    private static final String TIMER = "timer";
    private static final Map<String, Integer> ZAHLEN = new LinkedHashMap<>(), EINHEITEN = new LinkedHashMap<>();
    private static final List<String> FUELL = Arrays.asList("bitte", "im", "in", "das", "die", "der", "und"), ALLES = Arrays.asList("alles", "alle", "überall");
    private static final Map<String, Integer> FARBEN = new LinkedHashMap<>();

    static {
        String[] n = {"rot", "orange", "gelb", "grün", "türkis", "blau", "lila", "rosa"};
        int[] t = {0, 25, 50, 120, 175, 235, 275, 325};
        for (int i = 0; i < n.length; i++) FARBEN.put(n[i], t[i]);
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

    private List<Ziel> ziele = new ArrayList<>();
    private List<Geraet> alle = new ArrayList<>();
    private long offenBis, zuletztBis;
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
        for (String w : name.toLowerCase(Locale.GERMAN).split("[^\\p{L}]+")) if (!w.isEmpty() && !w.equals(SIGNAL) && !FUELL.contains(w)) r.add(w);
        return r;
    }

    /** Alle Wörter, auf die gehört wird */
    public synchronized Collection<String> wortschatz() {
        Set<String> s = new LinkedHashSet<>();
        s.add(SIGNAL);
        for (Ziel z : ziele) s.addAll(z.worte);
        s.addAll(FUELL);
        s.addAll(ALLES);
        s.addAll(Arrays.asList("an", "ein", "aus", "heller", "dunkler", "weiß"));
        s.addAll(FARBEN.keySet());
        s.add(TIMER);
        s.addAll(ZAHLEN.keySet());
        s.addAll(EINHEITEN.keySet());
        s.addAll(Arrays.asList("halbe", "halben", "anderthalb", "eineinhalb"));
        return s;
    }

    public synchronized Ergebnis geklatscht(long jetzt) {
        offenBis = jetzt + FENSTER_MS;
        offeneTat = null;
        return new Ergebnis(true, new ArrayList<>(), "");
    }

    /** null: Der Satz war nicht gemeint. */
    public synchronized Ergebnis satz(List<Gehoer.Wort> satz, long jetzt) {
        List<String> w = new ArrayList<>();
        boolean zeitangabe = false;
        for (Gehoer.Wort x : satz) zeitangabe |= EINHEITEN.containsKey(x.text) && x.sicher >= SICHER;
        for (Gehoer.Wort x : satz) {
            // „In“, „ein“ und „eine“ sind kaum zu unterscheiden. Vor einer Dauer ist klar, was gemeint ist.
            if (x.text.equals(FREMD) || x.sicher < SICHER && !(zeitangabe && (x.text.equals("in") || x.text.equals("ein") || x.text.startsWith("eine")))) return null;
            if (!FUELL.contains(x.text)) w.add(x.text);
        }
        boolean signal = !w.isEmpty() && w.get(0).equals(SIGNAL), offen = jetzt < offenBis;
        if (signal) w.remove(0);
        int dauer = dauer(w);
        boolean timer = w.remove(TIMER), ohneZiel = timer && jetzt < zuletztBis && (w.isEmpty() || w.size() == 1 && w.get(0).equals("aus"));
        // „Schlafzimmer Timer vierzig Minuten“ ist auch ohne „Licht“ eindeutig
        if (!signal && !offen && !(timer && dauer > 0) && !ohneZiel || !signal && w.isEmpty() && !ohneZiel) return null;
        if (dauer < 0 || dauer > Plan.MAX_MINUTEN) return null;

        // Eine Tat am Ende oder am Anfang, der Rest muss genau ein Ziel sein
        String tat = signal ? null : offeneTat;
        if (!w.isEmpty() && istTat(w.get(w.size() - 1))) tat = w.remove(w.size() - 1);
        else if (w.size() > 1 && istTat(w.get(0))) tat = w.remove(0);
        if (timer && dauer == 0 && !"aus".equals(tat)) return null;
        if (w.isEmpty() && (timer || dauer > 0)) {
            if (!ohneZiel) return null;
        } else if (w.isEmpty()) {
            offenBis = jetzt + FENSTER_MS;
            offeneTat = tat;
            return new Ergebnis(true, new ArrayList<>(), "");
        }
        Ziel z = null;
        if (w.isEmpty()) z = zuletzt;
        else if (w.size() == 1 && ALLES.contains(w.get(0))) z = new Ziel("Alles", w, alle);
        else for (Ziel x : ziele) if (z == null && x.worte.equals(w)) z = x;
        // „Alles“ ohne an oder aus wäre zu unbestimmt
        if (z == null || !w.isEmpty() && ALLES.contains(w.get(0)) && tat == null && dauer == 0) return null;
        if (dauer > 0 && tat != null && !tat.equals("an") && !tat.equals("ein") && !tat.equals("aus")) return null;
        offenBis = 0;
        offeneTat = null;
        zuletzt = z;
        zuletztBis = jetzt + FENSTER_MS;
        return timer || dauer > 0 ? stelle(z, tat, dauer, timer) : tue(z, tat);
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
            } else if (z != null) n = e != null ? z * e : w.contains(TIMER) ? z : -1;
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
        boolean weg = dauer == 0, an = !weg && !timerwort && tat != null && !tat.equals("aus");
        String lang = dauer % 60 == 0 && dauer > 60 ? dauer / 60 + " Std." : dauer + " Min.";
        Ergebnis e = new Ergebnis(false, new ArrayList<>(), z.anzeige + (weg ? " Timer gelöscht" : an ? " geht in " + lang + " an" : " Timer " + lang));
        e.timer = weg ? TIMER_WEG : dauer;
        e.timerAn = an;
        // „In zehn Minuten aus“ lässt aus, was aus ist. „Timer zehn Minuten“ heißt: So lange soll es leuchten.
        e.timerAnlassen = timerwort && !"aus".equals(tat);
        for (Geraet g : z.geraete) e.timerZiele.add(g.id);
        return e;
    }

    private static boolean istTat(String w) {
        return w.equals("an") || w.equals("ein") || w.equals("aus") || w.equals("heller") || w.equals("dunkler") || w.equals("weiß") || FARBEN.containsKey(w);
    }

    private static Ergebnis tue(Ziel z, String tat) {
        List<Befehl> b = new ArrayList<>();
        if (tat == null) {
            boolean an = false;
            for (Geraet g : z.geraete) an |= g.zustand == Geraet.Zustand.BEREIT && g.an();
            tat = an ? "aus" : "an";
        }
        for (Geraet g : z.geraete) {
            Integer ton = FARBEN.get(tat);
            if (tat.equals("an") || tat.equals("ein") || tat.equals("aus")) {
                b.add(Befehl.schalte(g.id, 0, !tat.equals("aus")));
            } else if (ton != null || tat.equals("weiß")) {
                if (g.farbkanal() != null) b.add(ton == null ? Befehl.weiss(g.id) : Befehl.farbe(g.id, ton, 100));
            } else if (g.an()) {
                List<Kanal> k = g.kanaele(Kanal.HELLIGKEIT);
                Integer p = k.isEmpty() ? null : g.prozent(k.get(0));
                if (p != null) b.add(Befehl.stelle(g.id, Befehl.Tat.HELLIGKEIT, Math.max(5, Math.min(100, p + (tat.equals("heller") ? 30 : -30)))));
            }
        }
        return new Ergebnis(false, b, z.anzeige + " " + (tat.equals("ein") ? "an" : tat));
    }
}
