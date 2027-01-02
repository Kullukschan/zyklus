package de.didi.schaltzentrale.kern;

import java.util.List;

/**
 * Bekommt den Ton des Mikrofons in Stücken von 10 ms und entscheidet, was davon überhaupt angehört wird.
 * Bei Stille arbeitet die Spracherkennung nicht. Sie bekommt nur kurze Sätze zwischen zwei Pausen, längeres Reden wird verworfen.
 * Vom Ton bleibt nur der laufende Satz im Arbeitsspeicher, höchstens acht Sekunden. Geschrieben oder verschickt wird nichts.
 */
public final class Gehoer {
    public static final int RATE = 16000, STUECK = RATE / 100;

    public static final class Wort {
        public final String text;
        public final double sicher;

        public Wort(String text, double sicher) {
            this.text = text;
            this.sicher = sicher;
        }
    }

    public interface Erkenner {
        void hoere(short[] ton, int n);

        /** Beendet den Satz und liefert seine Wörter. Danach beginnt ein neuer. */
        List<Wort> ende();
    }

    public interface Horcher {
        /** ton: die Aufnahme dazu, n Werte. Gilt nur während des Aufrufs, danach wird sie überschrieben. */
        void satz(List<Wort> worte, short[] ton, int n);

        /** Zweimal geklatscht */
        void geklatscht();
    }

    private static final int VORLAUF = 40, PAUSE = 55, LAENGSTENS = 750, WENIGSTENS = 15;
    private static final double LAUTER = 9, LEISER = 6, BODEN_MIN = 18;
    private final Erkenner erkenner;
    private final Horcher horcher;
    private final short[][] vorlauf = new short[VORLAUF][STUECK];
    private final Klatschen klatschen = new Klatschen();
    private int zeiger, voll, laut, satz = -1, stille, stimme, pause;
    private final short[] aufnahme = new short[(LAENGSTENS + VORLAUF + 2) * STUECK];
    private int laenge;
    private boolean gerede;
    private long stuecke;
    private double boden = 40;

    public Gehoer(Erkenner erkenner, Horcher horcher) {
        this.erkenner = erkenner;
        this.horcher = horcher;
    }

    /** Millisekunden nach dem Ton gezählt, nicht nach der Uhr. So bleibt das Zeitfenster gleich lang, auch wenn ein langsames Handy hinterherhinkt. */
    public synchronized long zeit() {
        return stuecke * 10;
    }

    /** Eigene Töne nicht mithören */
    public synchronized void weghoeren(int ms) {
        pause = ms / 10;
    }

    /** ton: genau {@link #STUECK} Werte */
    public synchronized void hoere(short[] ton) {
        stuecke++;
        if (pause > 0) {
            pause--;
            if (satz >= 0) schluss(false);
            klatschen.leeren();
            voll = laut = 0;
            return;
        }
        double summe = 0, hoch = 0, mittel = 0;
        for (short s : ton) mittel += s;
        mittel /= ton.length;
        double vor = ton[0];
        for (short s : ton) {
            summe += (s - mittel) * (s - mittel);
            hoch += (s - vor) * (s - vor);
            vor = s;
        }
        double db = 10 * Math.log10(summe / ton.length + 1);
        // Der Grundpegel folgt der Stille schnell nach unten und langsam nach oben
        boden = Math.max(BODEN_MIN, db < boden ? boden + (db - boden) * .1 : boden + (satz >= 0 && !gerede ? .002 : .02));
        if (klatschen.stueck(db, summe == 0 ? 0 : hoch / summe, boden)) horcher.geklatscht();

        if (satz < 0) {
            System.arraycopy(ton, 0, vorlauf[zeiger], 0, STUECK);
            zeiger = (zeiger + 1) % VORLAUF;
            voll = Math.min(VORLAUF, voll + 1);
            laut = db > boden + LAUTER ? laut + 1 : Math.max(0, laut - 1);
            if (laut < 4) return;
            satz = voll;
            stille = 0;
            stimme = laut;
            laenge = 0;
            for (int i = VORLAUF - voll; i < VORLAUF; i++) merke(vorlauf[(zeiger + i) % VORLAUF]);
            return;
        }
        satz++;
        if (!gerede) merke(ton);
        if (db > boden + LEISER) {
            stille = 0;
            stimme++;
        } else {
            stille++;
        }
        if (stille >= PAUSE) schluss(!gerede && stimme >= WENIGSTENS);
        else if (satz > LAENGSTENS && !gerede) {
            // So lang ist kein Befehl. Bis zur nächsten Pause weghören.
            erkenner.ende();
            gerede = true;
        }
    }

    private void schluss(boolean melden) {
        List<Wort> w = gerede ? null : erkenner.ende();
        satz = -1;
        laut = voll = 0;
        gerede = false;
        if (melden && w != null) horcher.satz(w, aufnahme, laenge);
    }

    private void merke(short[] ton) {
        erkenner.hoere(ton, STUECK);
        if (laenge + STUECK > aufnahme.length) return;
        System.arraycopy(ton, 0, aufnahme, laenge, STUECK);
        laenge += STUECK;
    }

    /** Zwei einzelne, kurze, helle Knalle im Abstand von 0,2 bis 0,9 Sekunden, davor und danach Ruhe */
    static final class Klatschen {
        private static final int N = 200;
        private final double[] db = new double[N], hell = new double[N], unten = new double[N];
        private long zeit;

        void leeren() {
            zeit = 0;
        }

        private double db(long t) {
            return db[(int) (t % N)];
        }

        private double hoechstens(long a, long b) {
            double m = 0;
            for (long t = a; t <= b; t++) m = Math.max(m, db(t));
            return m;
        }

        /** Knall: steigt aus der Ruhe sofort an, klingt schnell ab und zischt mehr, als er brummt */
        private boolean knall(long t) {
            double p = db(t), h = Math.max(hell[(int) (t % N)], hell[(int) ((t + 1) % N)]);
            return p > unten[(int) (t % N)] + 24 && p > 56 && p >= hoechstens(t - 3, t + 6) && p > hoechstens(t - 12, t - 3) + 13 && p > hoechstens(t + 12, t + 17) + 10 && h > .1;
        }

        boolean stueck(double pegel, double helligkeit, double boden) {
            int i = (int) (zeit % N);
            db[i] = pegel;
            hell[i] = helligkeit;
            unten[i] = boden;
            long jetzt = zeit++, zwei = jetzt - 45;
            if (jetzt < N || !knall(zwei)) return false;
            for (long eins = zwei - 20; eins >= zwei - 90; eins--) {
                if (!knall(eins)) continue;
                double p = Math.min(db(eins), db(zwei));
                return Math.abs(db(eins) - db(zwei)) < 12 && hoechstens(eins - 40, eins - 3) < p - 12 && hoechstens(eins + 12, zwei - 3) < p - 9 && hoechstens(zwei + 14, jetzt) < p - 10;
            }
            return false;
        }
    }
}
