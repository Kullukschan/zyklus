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
    static final double SICHER = .55;
    private static final List<String> FUELL = Arrays.asList("bitte", "im", "in", "das", "die", "der", "und"), ALLES = Arrays.asList("alles", "alle", "überall");
    private static final Map<String, Integer> FARBEN = new LinkedHashMap<>();

    static {
        String[] n = {"rot", "orange", "gelb", "grün", "türkis", "blau", "lila", "rosa"};
        int[] t = {0, 25, 50, 120, 175, 235, 275, 325};
        for (int i = 0; i < n.length; i++) FARBEN.put(n[i], t[i]);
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

        Ergebnis(boolean wartet, List<Befehl> befehle, String text) {
            this.wartet = wartet;
            this.befehle = befehle;
            this.text = text;
        }
    }

    private List<Ziel> ziele = new ArrayList<>();
    private List<Geraet> alle = new ArrayList<>();
    private long offenBis;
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
        for (Gehoer.Wort x : satz) {
            if (x.text.equals(FREMD) || x.sicher < SICHER) return null;
            if (!FUELL.contains(x.text)) w.add(x.text);
        }
        boolean signal = !w.isEmpty() && w.get(0).equals(SIGNAL), offen = jetzt < offenBis;
        if (signal) w.remove(0);
        else if (!offen || w.isEmpty()) return null;

        // Eine Tat am Ende oder am Anfang, der Rest muss genau ein Ziel sein
        String tat = signal ? null : offeneTat;
        if (!w.isEmpty() && istTat(w.get(w.size() - 1))) tat = w.remove(w.size() - 1);
        else if (w.size() > 1 && istTat(w.get(0))) tat = w.remove(0);
        if (w.isEmpty()) {
            offenBis = jetzt + FENSTER_MS;
            offeneTat = tat;
            return new Ergebnis(true, new ArrayList<>(), "");
        }
        Ziel z = null;
        if (w.size() == 1 && ALLES.contains(w.get(0))) z = new Ziel("Alles", w, alle);
        else for (Ziel x : ziele) if (z == null && x.worte.equals(w)) z = x;
        // „Alles“ ohne an oder aus wäre zu unbestimmt
        if (z == null || ALLES.contains(w.get(0)) && tat == null) return null;
        offenBis = 0;
        offeneTat = null;
        return tue(z, tat);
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
