package de.didi.schaltzentrale.kern;

import java.util.Locale;

/** Farbton 0 bis 360, Sättigung und Helligkeit 0 bis 100. Tuya kennt zwei Schreibweisen, neuere Lampen nutzen dp 24, ältere dp 5. */
public final class Farbe {
    public final int ton, satt, hell;

    public Farbe(int ton, int satt, int hell) {
        this.ton = Math.max(0, Math.min(360, ton));
        this.satt = Math.max(0, Math.min(100, satt));
        this.hell = Math.max(1, Math.min(100, hell));
    }

    /** dp, an dem die Lampe zwischen Weiß und Farbe wechselt, oder 0, wenn dort keine Farbe liegt */
    static int modus(int dp) {
        return dp == 24 ? 21 : dp == 5 ? 2 : 0;
    }

    /** null, wenn das kein Farbwert ist */
    static Farbe aus(Object wert) {
        if (!(wert instanceof String)) return null;
        String s = (String) wert;
        if (s.matches("[0-9a-fA-F]{12}")) return new Farbe(zahl(s, 0, 4), Math.round(zahl(s, 4, 8) / 10f), Math.round(zahl(s, 8, 12) / 10f));
        if (s.matches("[0-9a-fA-F]{14}")) return new Farbe(zahl(s, 6, 10), Math.round(zahl(s, 10, 12) / 2.55f), Math.round(zahl(s, 12, 14) / 2.55f));
        return null;
    }

    /** In der Schreibweise, die die Lampe selbst benutzt */
    String wie(Object bisher) {
        if (bisher instanceof String && ((String) bisher).length() == 14)
            return String.format(Locale.ROOT, "%06x%04x%02x%02x", rgb() & 0xffffff, ton, Math.round(satt * 2.55f), Math.round(hell * 2.55f));
        return String.format(Locale.ROOT, "%04x%04x%04x", ton, satt * 10, hell * 10);
    }

    Farbe hell(int prozent) {
        return new Farbe(ton, satt, prozent);
    }

    int rgb() {
        float v = hell / 100f, c = v * satt / 100f, h = (ton % 360) / 60f, x = c * (1 - Math.abs(h % 2 - 1)), m = v - c;
        float[][] t = {{c, x, 0}, {x, c, 0}, {0, c, x}, {0, x, c}, {x, 0, c}, {c, 0, x}};
        float[] f = t[(int) h];
        return Math.round((f[0] + m) * 255) << 16 | Math.round((f[1] + m) * 255) << 8 | Math.round((f[2] + m) * 255);
    }

    private static int zahl(String s, int a, int b) {
        return Integer.parseInt(s.substring(a, b), 16);
    }
}
