package de.didi.schaltzentrale.kern;

import org.json.JSONException;
import org.json.JSONObject;

/** Etwas, das sich an einem Gerät schalten oder einstellen lässt. Tuya nennt das „Data Point“ (dp). */
public final class Kanal {
    public static final String SCHALTER = "schalter", HELLIGKEIT = "helligkeit", WAERME = "waerme", FARBE = "farbe";

    public final int dp;
    public final String art;
    /** Nur bei Mehrfachsteckdosen gefüllt, zum Beispiel „Dose 2“. */
    public final String name;
    public final int min, max;

    public Kanal(int dp, String art, String name, int min, int max) {
        this.dp = dp;
        this.art = art;
        this.name = name;
        this.min = min;
        this.max = max;
    }

    public int prozent(int wert) {
        return max <= min ? 0 : Math.max(0, Math.min(100, Math.round((wert - min) * 100f / (max - min))));
    }

    public int wert(int prozent) {
        return min + Math.round((max - min) * Math.max(0, Math.min(100, prozent)) / 100f);
    }

    JSONObject json() throws JSONException {
        return new JSONObject().put("dp", dp).put("art", art).put("name", name).put("min", min).put("max", max);
    }

    static Kanal aus(JSONObject o) throws JSONException {
        return new Kanal(o.getInt("dp"), o.getString("art"), o.optString("name"), o.optInt("min"), o.optInt("max"));
    }
}
