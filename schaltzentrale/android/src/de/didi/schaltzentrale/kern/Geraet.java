package de.didi.schaltzentrale.kern;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Eine Lampe oder Steckdose mit allem, was zum Schalten im WLAN nötig ist. */
public final class Geraet {
    public enum Zustand { SUCHE, VERBINDE, BEREIT, SCHLUESSEL_FALSCH, NICHT_ERREICHBAR }

    public final String id;
    public volatile String name, raum;
    public final boolean lampe;
    /** Geheim. Steht nur im verschlüsselten Speicher und darf nie angezeigt oder protokolliert werden. */
    final String schluessel;
    public volatile List<Kanal> kanaele;
    volatile String ip, version;

    public volatile Zustand zustand = Zustand.SUCHE;
    /** Letzte bekannte Werte, dp-Nummer als Text. Nur unter dem Schloss „werte“ benutzen. */
    private final JSONObject werte = new JSONObject();

    public Geraet(String id, String name, String raum, boolean lampe, String schluessel, String ip, String version, List<Kanal> kanaele) {
        this.id = id;
        this.name = name;
        this.raum = raum;
        this.lampe = lampe;
        this.schluessel = schluessel;
        this.ip = ip;
        this.version = version;
        this.kanaele = kanaele;
    }

    public List<Kanal> kanaele(String art) {
        List<Kanal> r = new ArrayList<>();
        for (Kanal k : kanaele) if (k.art.equals(art)) r.add(k);
        return r;
    }

    Kanal kanal(int dp) {
        for (Kanal k : kanaele) if (k.dp == dp) return k;
        return null;
    }

    public boolean an(Kanal k) {
        synchronized (werte) {
            return werte.optBoolean("" + k.dp);
        }
    }

    public boolean an() {
        for (Kanal k : kanaele(Kanal.SCHALTER)) if (an(k)) return true;
        return false;
    }

    /** null, solange das Gerät den Wert noch nicht gemeldet hat. */
    public Integer prozent(Kanal k) {
        if (k.art.equals(Kanal.FARBE)) return null;
        synchronized (werte) {
            // Im Farbmodus steckt die Helligkeit in der Farbe
            Kanal f = k.art.equals(Kanal.HELLIGKEIT) && farbig() ? farbkanal() : null;
            if (f != null) return farbe().hell;
            return werte.has("" + k.dp) ? k.prozent(werte.optInt("" + k.dp)) : null;
        }
    }

    public Kanal farbkanal() {
        List<Kanal> k = kanaele(Kanal.FARBE);
        return k.isEmpty() ? null : k.get(0);
    }

    /** Eingestellte Farbe, auch wenn die Lampe gerade weiß leuchtet. null: kann keine Farbe. */
    public Farbe farbe() {
        Kanal k = farbkanal();
        if (k == null) return null;
        Farbe f = Farbe.aus(wert(k.dp));
        return f == null ? new Farbe(0, 100, 100) : f;
    }

    /** Leuchtet gerade im Farbmodus */
    public boolean farbig() {
        Kanal k = farbkanal();
        return k != null && "colour".equals(wert(Farbe.modus(k.dp)));
    }

    Object wert(int dp) {
        synchronized (werte) {
            return werte.opt("" + dp);
        }
    }

    void merke(JSONObject dps) {
        synchronized (werte) {
            JSONArray namen = dps.names();
            for (int i = 0; namen != null && i < namen.length(); i++) {
                String n = namen.optString(i);
                try {
                    werte.put(n, dps.get(n));
                } catch (JSONException e) {
                    throw new IllegalStateException(e);
                }
            }
        }
    }

    boolean hat(int dp) {
        synchronized (werte) {
            return werte.has("" + dp);
        }
    }

    /** Schalter melden wahr oder falsch, alles andere sind Zahlen oder Texte. */
    boolean hatSchalter(int dp) {
        synchronized (werte) {
            return werte.opt("" + dp) instanceof Boolean;
        }
    }

    JSONObject json() throws JSONException {
        JSONArray k = new JSONArray();
        for (Kanal x : kanaele) k.put(x.json());
        return new JSONObject().put("id", id).put("name", name).put("raum", raum).put("lampe", lampe).put("schluessel", schluessel)
                .put("ip", ip == null ? "" : ip).put("version", version == null ? "" : version).put("kanaele", k);
    }

    static Geraet aus(JSONObject o) throws JSONException {
        List<Kanal> k = new ArrayList<>();
        JSONArray a = o.getJSONArray("kanaele");
        for (int i = 0; i < a.length(); i++) k.add(Kanal.aus(a.getJSONObject(i)));
        return new Geraet(o.getString("id"), o.getString("name"), o.optString("raum"), o.optBoolean("lampe"), o.getString("schluessel"),
                leerZuNull(o.optString("ip")), leerZuNull(o.optString("version")), k);
    }

    private static String leerZuNull(String s) {
        return s.isEmpty() ? null : s;
    }

    @Override
    public String toString() {
        return name + " (" + zustand + ")";
    }
}
