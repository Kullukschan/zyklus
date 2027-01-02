package de.didi.schaltzentrale.kern;

import java.util.Arrays;

/**
 * Vergleicht einen Ruf mit eingesprochenen Beispielen. Gespeichert wird nicht die Aufnahme, sondern nur ihr Klangverlauf:
 * je Hundertstelsekunde ein paar Zahlen. Das Wort selbst ist egal, es muss in keinem Wörterbuch stehen.
 */
public final class Muster {
    private static final int FENSTER = 400, SCHRITT = 160, FFT = 512, BAENDER = 24, KENN = 12;
    static final int BREITE = 2 * KENN + 1;
    private static final double[] HAMMING = new double[FENSTER];
    private static final double[][] MEL = new double[BAENDER][FFT / 2 + 1], KOSINUS = new double[KENN][BAENDER];

    static {
        for (int i = 0; i < FENSTER; i++) HAMMING[i] = .54 - .46 * Math.cos(2 * Math.PI * i / (FENSTER - 1));
        double von = mel(150), bis = mel(6500);
        for (int b = 0; b < BAENDER; b++) {
            double l = hz(von + (bis - von) * b / (BAENDER + 1)), m = hz(von + (bis - von) * (b + 1) / (BAENDER + 1)), r = hz(von + (bis - von) * (b + 2) / (BAENDER + 1));
            for (int i = 0; i <= FFT / 2; i++) {
                double f = i * 16000.0 / FFT;
                MEL[b][i] = f > l && f <= m ? (f - l) / (m - l) : f > m && f < r ? (r - f) / (r - m) : 0;
            }
        }
        for (int k = 0; k < KENN; k++) for (int b = 0; b < BAENDER; b++) KOSINUS[k][b] = Math.cos(Math.PI * (k + 1) * (b + .5) / BAENDER) * (1 + 11 * Math.sin(Math.PI * (k + 1) / 22)) * .1;
    }

    private Muster() {}

    private static double mel(double f) {
        return 2595 * Math.log10(1 + f / 700);
    }

    private static double hz(double m) {
        return 700 * (Math.pow(10, m / 2595) - 1);
    }

    /** Klangverlauf des gesprochenen Teils oder null, wenn zu wenig zu hören ist */
    public static float[][] aus(short[] ton, int n) {
        int t = (n - FENSTER) / SCHRITT + 1;
        if (t < 30) return null;
        double[][] band = new double[t][BAENDER];
        double[] laut = new double[t], re = new double[FFT], im = new double[FFT];
        for (int z = 0; z < t; z++) {
            Arrays.fill(re, 0);
            Arrays.fill(im, 0);
            int o = z * SCHRITT;
            for (int i = 0; i < FENSTER; i++) re[i] = (ton[o + i] - .97 * (o + i > 0 ? ton[o + i - 1] : ton[0])) * HAMMING[i];
            fft(re, im);
            for (int b = 0; b < BAENDER; b++) {
                double s = 0;
                for (int i = 1; i <= FFT / 2; i++) if (MEL[b][i] > 0) s += MEL[b][i] * (re[i] * re[i] + im[i] * im[i]);
                band[z][b] = s + 1;
            }
        }
        // Grundrauschen je Band: die leisesten Stellen der Aufnahme
        double[] ruhe = new double[BAENDER];
        for (int b = 0; b < BAENDER; b++) {
            double[] x = new double[t];
            for (int z = 0; z < t; z++) x[z] = band[z][b];
            Arrays.sort(x);
            int k = Math.max(5, t / 6);
            for (int z = 0; z < k; z++) ruhe[b] += x[z] / k;
        }
        double oben = 0;
        for (int z = 0; z < t; z++) {
            double s = 0, r = 0;
            for (int b = 0; b < BAENDER; b++) {
                s += band[z][b];
                r += ruhe[b];
                band[z][b] = Math.log(Math.max(band[z][b] - 1.5 * ruhe[b], .3 * ruhe[b]));
            }
            laut[z] = 10 * Math.log10(s / r);
            oben = Math.max(oben, laut[z]);
        }
        // Anfang und Ende: wo es deutlich lauter ist als das Rauschen und nicht nur nachhallt
        double grenze = Math.max(4, oben - 22);
        int a = 0, e = t - 1;
        while (a < t - 2 && !(laut[a] > grenze && laut[a + 1] > grenze && laut[a + 2] > grenze)) a++;
        while (e > 2 && !(laut[e] > grenze && laut[e - 1] > grenze && laut[e - 2] > grenze)) e--;
        int l = e - a + 1;
        if (l < 20) return null;
        double[][] c = new double[l][KENN + 1];
        for (int z = 0; z < l; z++) {
            for (int k = 0; k < KENN; k++) for (int b = 0; b < BAENDER; b++) c[z][k] += KOSINUS[k][b] * band[a + z][b];
            c[z][KENN] = Math.max(laut[a + z] - oben, -25) * .1;
        }
        // Raum und Abstand färben alles gleich: Mittelwert abziehen, Streuung angleichen
        for (int k = 0; k < KENN; k++) {
            double m = 0, v = 0;
            for (double[] x : c) m += x[k] / l;
            for (double[] x : c) v += (x[k] - m) * (x[k] - m) / l;
            double f = 1 / Math.sqrt(v + 1e-3);
            for (double[] x : c) x[k] = (x[k] - m) * f;
        }
        float[][] r = new float[l][BREITE];
        for (int z = 0; z < l; z++) {
            for (int k = 0; k <= KENN; k++) r[z][k] = (float) c[z][k];
            for (int k = 0; k < KENN; k++) {
                double d = 0;
                for (int i = 1; i <= 3; i++) d += i * (c[Math.min(l - 1, z + i)][k] - c[Math.max(0, z - i)][k]);
                r[z][KENN + 1 + k] = (float) (d / 28 * 3);
            }
        }
        return r;
    }

    private static void fft(double[] re, double[] im) {
        int n = re.length;
        for (int i = 1, j = 0; i < n; i++) {
            int bit = n >> 1;
            for (; (j & bit) != 0; bit >>= 1) j ^= bit;
            j ^= bit;
            if (i < j) {
                double x = re[i];
                re[i] = re[j];
                re[j] = x;
            }
        }
        for (int len = 2; len <= n; len <<= 1) {
            double w = -2 * Math.PI / len;
            for (int k = 0; k < len / 2; k++) {
                double wr = Math.cos(w * k), wi = Math.sin(w * k);
                for (int i = k; i < n; i += len) {
                    int j = i + len / 2;
                    double xr = re[j] * wr - im[j] * wi, xi = re[j] * wi + im[j] * wr;
                    re[j] = re[i] - xr;
                    im[j] = im[i] - xi;
                    re[i] += xr;
                    im[i] += xi;
                }
            }
        }
    }

    /** Unähnlichkeit zweier Verläufe, auch wenn einer schneller gesprochen ist. Unter 1 klingen sie fast gleich. */
    public static double abstand(float[][] a, float[][] b) {
        int n = a.length, m = b.length;
        if (n > m * 1.8 || m > n * 1.8) return 99;
        int rand = Math.max(12, Math.max(n, m) / 5);
        double[][] d = new double[3][m + 1];
        for (double[] x : d) Arrays.fill(x, 1e9);
        d[0][0] = 0;
        for (int i = 1; i <= n; i++) {
            double[] jetzt = d[i % 3], vor = d[(i + 2) % 3], vorvor = d[(i + 1) % 3];
            Arrays.fill(jetzt, 1e9);
            int mitte = (int) ((long) i * m / n);
            for (int j = Math.max(1, mitte - rand); j <= Math.min(m, mitte + rand); j++) {
                double k = weit(a[i - 1], b[j - 1]), w = vor[j - 1] + 2 * k;
                if (j > 1) w = Math.min(w, vor[j - 2] + 3 * k);
                if (i > 1) w = Math.min(w, vorvor[j - 1] + 3 * k);
                jetzt[j] = w;
            }
        }
        return d[n % 3][m] / (n + m);
    }

    private static double weit(float[] a, float[] b) {
        double s = 0;
        for (int i = 0; i < a.length; i++) {
            double x = a[i] - b[i];
            s += x * x;
        }
        return Math.sqrt(s / a.length);
    }
}
