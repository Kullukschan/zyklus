package de.didi.familie;

/**
 * Auswertung der Messwerte ohne Android-Bezug, dadurch auf dem Computer testbar.
 * Ton: 16 kHz mono in Rahmen zu 50 ms. Bewegung: Beschleunigung in m/s².
 */
final class Analyse {
    static final int RATE = 16000, FRAME = 800, PER_SEC = 20;

    /** Erkennt Schnarchen: wiederkehrende, tieffrequente, 0,3 bis 2,5 s lange Laute im Atemabstand (2 bis 7 s). */
    static final class Snore {
        private double floor = -1, lp1, lp2;
        private int len, silent;
        private double lowSum, allSum;
        private long frames, lastR, gapR;
        private final long[] starts = new long[4];
        double lastDb;
        /** ein Laut, der nicht nach Atem klingt (Rascheln, Husten), ging gerade zu Ende */
        boolean rustle;

        /** true, sobald ein Laut endet, der zusammen mit den vorigen ein Schnarchmuster ergibt */
        boolean frame(short[] b, int n) {
            double all = 0, low = 0;
            for (int i = 0; i < n; i++) {
                double x = b[i];
                lp1 += 0.22 * (x - lp1); lp2 += 0.22 * (lp1 - lp2); // etwa 600 Hz Tiefpass
                all += x * x; low += lp2 * lp2;
            }
            double rms = Math.sqrt(all / Math.max(1, n));
            lastDb = 20 * Math.log10(Math.max(1, rms));
            if (floor < 0) floor = rms;
            // Grundrauschen: fällt schnell, steigt langsam
            floor += (rms < floor ? 0.2 : 0.0015) * (rms - floor);
            boolean loud = rms > Math.max(60, floor * 2.2);
            frames++; rustle = false;
            if (loud) {
                if (len == 0) { lowSum = 0; allSum = 0; }
                len++; silent = 0; lowSum += low; allSum += all;
                return false;
            }
            if (len > 0 && ++silent < 3) return false; // kurze Lücke im Laut
            boolean hit = false;
            if (len > 0) {
                double share = allSum > 0 ? lowSum / allSum : 0;
                boolean breath = len >= PER_SEC * 3 / 10 && len <= PER_SEC * 5 / 2 && share > 0.45;
                if (breath) {
                    long s = frames - len;
                    System.arraycopy(starts, 1, starts, 0, 3); starts[3] = s;
                    hit = starts[1] > 0 && ok(starts[2] - starts[1]) && ok(starts[3] - starts[2]);
                } else if (len >= 2) {
                    // gleichmäßig im Atemabstand ist Atmen, keine Bewegung
                    long g = frames - lastR; boolean even = ok(g) && Math.abs(g - gapR) <= gapR / 4;
                    rustle = !even; gapR = g; lastR = frames;
                }
                len = 0; silent = 0;
            }
            return hit;
        }
        private static boolean ok(long d) { return d >= PER_SEC * 2 && d <= PER_SEC * 7; }
    }

    /** Erkennt, dass es im Zimmer deutlich lauter wird als sonst: mindestens etwa eine halbe Sekunde Lautes innerhalb weniger Sekunden. */
    static final class Loud {
        private double floor = -1, sum;
        boolean frame(double rms) {
            if (floor < 0) floor = rms;
            floor += (rms < floor ? 0.2 : 0.0015) * (rms - floor);
            sum = sum * 0.97 + (rms > Math.max(120, floor * 3.5) ? 1 : 0);
            return sum >= 8;
        }
    }

    /** Verstärkung für eine leise Aufnahme: die lauteste Stelle auf die halbe Aussteuerung, höchstens zwanzigfach, nie leiser. */
    static double gain(short[] pcm, int n) {
        int m = 0; for (int i = 0; i < n; i++) m = Math.max(m, Math.abs((int) pcm[i]));
        return m == 0 ? 1 : Math.max(1, Math.min(20, 16384.0 / m));
    }
    /** 16 Bit auf 8 Bit nach G.711 µ-law: halbe Größe, klingt fast gleich */
    static byte ulaw(short s) {
        int v = s, sign = 0; if (v < 0) { v = -v; sign = 0x80; }
        v = Math.min(v, 32635) + 132; int e = 7; for (int m = 0x4000; (v & m) == 0 && e > 0; m >>= 1) e--;
        return (byte) ~(sign | (e << 4) | ((v >> (e + 3)) & 15));
    }

    /** Zählt Sekunden mit Bewegung; das Eigenrauschen des Sensors wird mitgelernt. */
    static final class Motion {
        private double mx, my, mz, var, noise = -1;
        private int n;
        void add(double x, double y, double z) {
            if (n == 0) { mx = x; my = y; mz = z; }
            double dx = x - mx, dy = y - my, dz = z - mz;
            mx += 0.1 * dx; my += 0.1 * dy; mz += 0.1 * dz; // Schwerkraft herausrechnen
            var += dx * dx + dy * dy + dz * dz; n++;
        }
        /** einmal je Sekunde aufrufen */
        boolean second() {
            if (n == 0) return false;
            double sd = Math.sqrt(var / n); var = 0; n = 1;
            if (noise < 0) noise = sd;
            noise += (sd < noise ? 0.1 : 0.002) * (sd - noise);
            return sd > Math.max(0.02, noise * 2.5);
        }
    }

    /**
     * Früher wecken? mov: Bewegungswerte (0 bis 10) der letzten Minuten, ältester zuerst, je 30 s.
     * Ja, wenn sich die Person gerade regt, also vermutlich leicht schläft oder kurz wach ist.
     */
    static boolean lightNow(double[] mov) {
        int n = mov.length; if (n < 10) return false;
        double last = 0; int active = 0;
        for (int i = n - 4; i < n; i++) last += mov[i];
        for (int i = n - 10; i < n; i++) if (mov[i] >= 0.6) active++;
        return last >= 2.5 || active >= 4;
    }
}
