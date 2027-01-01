package de.didi.schaltzentrale.kern;

/**
 * Ein Schaltwunsch. Alles, was schaltet, geht über dieses eine Format: heute die Knöpfe in der App,
 * später der Zugriff von unterwegs und das gesprochene Wort. Neue Wege brauchen so keinen eigenen Zugang zu den Geräten.
 */
public final class Befehl {
    public enum Tat { AN, AUS, HELLIGKEIT, WAERME, FARBE, WEISS }

    /** Kennung eines Geräts oder null für alle. */
    public final String geraet;
    /** Nummer der Dose oder 0 für das ganze Gerät. */
    public final int dp;
    public final Tat tat;
    /** Helligkeit, Wärme oder Sättigung der Farbe, 0 bis 100. */
    public final int prozent;
    /** Nur bei Farbe, 0 bis 360. */
    public final int ton;

    private Befehl(String geraet, int dp, Tat tat, int prozent, int ton) {
        this.ton = ton;
        this.geraet = geraet;
        this.dp = dp;
        this.tat = tat;
        this.prozent = prozent;
    }

    public static Befehl schalte(String geraet, int dp, boolean an) {
        return new Befehl(geraet, dp, an ? Tat.AN : Tat.AUS, 0, 0);
    }

    public static Befehl allesAus() {
        return new Befehl(null, 0, Tat.AUS, 0, 0);
    }

    public static Befehl stelle(String geraet, Tat tat, int prozent) {
        return new Befehl(geraet, 0, tat, prozent, 0);
    }

    /** Schaltet die Lampe an und in den Farbmodus. */
    public static Befehl farbe(String geraet, int ton, int satt) {
        return new Befehl(geraet, 0, Tat.FARBE, satt, ton);
    }

    /** Schaltet die Lampe an und zurück auf weißes Licht. */
    public static Befehl weiss(String geraet) {
        return new Befehl(geraet, 0, Tat.WEISS, 0, 0);
    }
}
