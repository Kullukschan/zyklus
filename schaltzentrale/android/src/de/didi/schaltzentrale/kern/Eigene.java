package de.didi.schaltzentrale.kern;

import java.io.IOException;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Selbst ausgedachte Befehle: eine Formulierung, von jeder Person ein paar Mal eingesprochen, und was sie tun soll. */
public final class Eigene {
    public static final int MAX = 40, MAX_PROBEN = 12;
    /**
     * Wie ähnlich ein Ruf einem Beispiel sein muss, je kleiner, desto genauer. Nach dem Signal genügt OFFEN.
     * Ohne Signal muss es viel genauer passen: Von 3247 Schnipseln aus vorgelesenem Deutsch kam keiner unter .8, bei mindestens 0,75 s keiner unter .85.
     * ABSTAND: Der zweitbeste Befehl muss deutlich schlechter passen.
     */
    static final double FREI_KURZ = .8, FREI_LANG = .85, SICHER = .85, OFFEN = .94, ABSTAND = .03, ZU_AEHNLICH = .8, ANDERS = 1;
    /** Hundertstelsekunden. Kürzeres wie „warm“ kommt im Gespräch zu oft vor, um ohne Signal zu schalten. */
    private static final int ZU_KURZ = 35, LANG = 75;
    private static final float STUFE = 24;

    public static final class Eintrag {
        public final String id, name, tat;
        /** Kennungen der Geräte. Leer: was zuletzt gerufen wurde oder gerade leuchtet */
        public final List<String> ziele;
        /** Hört auch ohne Klatschen und ohne „Licht“ */
        public final boolean frei;
        final List<float[][]> proben;

        Eintrag(String id, String name, String tat, Collection<String> ziele, boolean frei, List<float[][]> proben) {
            this.id = id;
            this.name = name;
            this.tat = tat;
            this.ziele = new ArrayList<>(new LinkedHashSet<>(ziele));
            this.frei = frei;
            this.proben = proben;
        }

        public int proben() {
            return proben.size();
        }
    }

    private final Zentrale.Speicher speicher;
    private List<Eintrag> alle = new ArrayList<>();

    public Eigene(Zentrale.Speicher speicher) throws IOException {
        this.speicher = speicher;
        String s = speicher.lesen();
        if (s == null) return;
        try {
            JSONArray a = new JSONArray(s);
            for (int i = 0; i < a.length(); i++) {
                JSONObject o = a.getJSONObject(i);
                List<float[][]> p = new ArrayList<>();
                JSONArray b = o.getJSONArray("proben");
                for (int j = 0; j < b.length(); j++) p.add(aus(Krypto.base64(b.getString(j))));
                alle.add(new Eintrag(o.getString("id"), o.getString("name"), o.getString("tat"), Plan.liste(o.getJSONArray("ziele")), o.getBoolean("frei"), p));
            }
        } catch (JSONException | GeneralSecurityException | IllegalArgumentException e) {
            throw new IOException("Eigene Befehle sind unlesbar", e);
        }
    }

    private void sichern(List<Eintrag> neu) throws IOException {
        try {
            JSONArray a = new JSONArray();
            for (Eintrag e : neu) {
                JSONArray p = new JSONArray();
                for (float[][] x : e.proben) p.put(Krypto.base64(zu(x)));
                a.put(new JSONObject().put("id", e.id).put("name", e.name).put("tat", e.tat).put("ziele", new JSONArray(e.ziele)).put("frei", e.frei).put("proben", p));
            }
            speicher.schreiben(a.toString());
        } catch (JSONException e) {
            throw new IOException(e);
        }
        alle = neu;
    }

    private static byte[] zu(float[][] x) {
        byte[] r = new byte[x.length * Muster.BREITE];
        for (int i = 0; i < r.length; i++) r[i] = (byte) Math.max(-127, Math.min(127, Math.round(x[i / Muster.BREITE][i % Muster.BREITE] * STUFE)));
        return r;
    }

    private static float[][] aus(byte[] b) {
        float[][] r = new float[b.length / Muster.BREITE][Muster.BREITE];
        for (int i = 0; i < r.length * Muster.BREITE; i++) r[i / Muster.BREITE][i % Muster.BREITE] = b[i] / STUFE;
        return r;
    }

    public synchronized List<Eintrag> alle() {
        return new ArrayList<>(alle);
    }

    public synchronized Eintrag einer(String id) {
        for (Eintrag e : alle) if (e.id.equals(id)) return e;
        return null;
    }

    /** id null: neu. Liefert die Kennung. */
    public synchronized String setze(String id, String name, String tat, Collection<String> ziele, boolean frei) throws IOException {
        name = name.trim();
        if (name.isEmpty()) throw new IllegalArgumentException("Schreib auf, was ihr sagen wollt.");
        boolean gibt = false;
        for (String[] x : Sprache.AUSWAHL) gibt |= x[0].equals(tat);
        if (!gibt) throw new IllegalArgumentException("Wähle aus, was geschehen soll.");
        if (ziele.isEmpty() && (tat.equals("um") || tat.equals("an"))) throw new IllegalArgumentException("Wähle mindestens ein Gerät aus.");
        List<Eintrag> neu = new ArrayList<>(alle);
        Eintrag alt = einer(id);
        for (Eintrag e : alle) if (e != alt && e.name.equalsIgnoreCase(name)) throw new IllegalArgumentException("„" + name + "“ gibt es schon.");
        if (alt == null && alle.size() >= MAX) throw new IllegalArgumentException("Mehr eigene Befehle gehen nicht.");
        Eintrag e = new Eintrag(alt == null ? Krypto.hex(Krypto.zufall(4)) : id, name, tat, ziele, frei, alt == null || !alt.name.equalsIgnoreCase(name) ? new ArrayList<>() : alt.proben);
        if (alt == null) neu.add(e); else neu.set(alle.indexOf(alt), e);
        sichern(neu);
        return e.id;
    }

    public synchronized void weg(String id) throws IOException {
        List<Eintrag> neu = new ArrayList<>(alle);
        neu.remove(einer(id));
        sichern(neu);
    }

    private void proben(String id, List<float[][]> p) throws IOException {
        List<Eintrag> neu = new ArrayList<>(alle);
        Eintrag e = einer(id);
        if (e == null) return;
        neu.set(neu.indexOf(e), new Eintrag(e.id, e.name, e.tat, e.ziele, e.frei, p));
        sichern(neu);
    }

    public synchronized void probenWeg(String id) throws IOException {
        proben(id, new ArrayList<>());
    }

    /** Dreimal hintereinander einsprechen, am besten jede Person für sich */
    public static final class Aufnahme {
        public static final int MAL = 3;
        public final String id;
        final List<float[][]> teil = new ArrayList<>();

        public Aufnahme(String id) {
            this.id = id;
        }

        public synchronized int da() {
            return teil.size();
        }
    }

    /** Nimmt ein Beispiel auf und speichert, sobald alle da sind. Liefert einen Hinweis, falls etwas nicht passt, sonst null. */
    public synchronized String lerne(Aufnahme a, short[] ton, int n) throws IOException {
        Eintrag e = einer(a.id);
        if (e == null) return "Diesen Befehl gibt es nicht mehr.";
        if (e.proben.size() + Aufnahme.MAL > MAX_PROBEN) return "Mehr Beispiele braucht es nicht.";
        float[][] x = Muster.aus(ton, n);
        if (x == null) return "Das war zu kurz oder zu leise. Bitte noch einmal.";
        x = aus(zu(x));
        for (Eintrag b : alle) if (b != e && naehe(x, b.proben) < ZU_AEHNLICH) return "Das klingt fast wie „" + b.name + "“. Nimm lieber eine andere Formulierung.";
        synchronized (a) {
            if (!a.teil.isEmpty() && naehe(x, a.teil) > ANDERS) {
                // Eins von beiden war etwas anderes, vielleicht Gerede. Das letzte zählt.
                a.teil.clear();
                a.teil.add(x);
                return "Das klang anders als vorher. Es zählt wieder ab eins.";
            }
            a.teil.add(x);
            if (a.teil.size() < Aufnahme.MAL) return null;
            List<float[][]> p = new ArrayList<>(e.proben);
            p.addAll(a.teil);
            proben(a.id, p);
        }
        return null;
    }

    private static double naehe(float[][] x, List<float[][]> proben) {
        double r = 99;
        for (float[][] y : proben) r = Math.min(r, Muster.abstand(x, y));
        return r;
    }

    public static final class Treffer {
        public final Eintrag eintrag;
        /** sicher: passt sehr genau. frei: darf auch ohne Signal schalten */
        public final boolean sicher, frei;

        Treffer(Eintrag e, boolean sicher, boolean frei) {
            eintrag = e;
            this.sicher = sicher;
            this.frei = frei;
        }
    }

    /** Am Klang erkannt. null: keiner passt oder zwei fast gleich gut */
    public synchronized Treffer klang(short[] ton, int n) {
        boolean da = false;
        for (Eintrag e : alle) da |= !e.proben.isEmpty();
        float[][] x = da ? Muster.aus(ton, n) : null;
        if (x == null) return null;
        Eintrag beste = null;
        double eins = 99, zwei = 99;
        for (Eintrag e : alle) {
            double d = naehe(x, e.proben);
            if (d < eins) {
                zwei = eins;
                eins = d;
                beste = e;
            } else zwei = Math.min(zwei, d);
        }
        if (beste == null || eins >= OFFEN || zwei - eins < ABSTAND) return null;
        return new Treffer(beste, eins < SICHER, beste.frei && x.length >= ZU_KURZ && eins < (x.length < LANG ? FREI_KURZ : FREI_LANG));
    }

    /** Am Wortlaut erkannt, auch ohne Beispiele. Geht nur, wenn die Spracherkennung alle Wörter kennt. */
    public synchronized Eintrag wortlaut(List<Gehoer.Wort> satz, boolean offen) {
        List<String> w = new ArrayList<>();
        double sicher = 1;
        for (Gehoer.Wort x : satz) {
            w.add(x.text);
            sicher = Math.min(sicher, x.sicher);
        }
        // „Licht“ vorneweg ist das Signal
        List<String> ohne = w.size() > 1 && w.get(0).equals(Sprache.SIGNAL) ? w.subList(1, w.size()) : null;
        for (Eintrag e : alle) {
            List<String> soll = worte(e.name);
            if (soll.isEmpty()) continue;
            if (w.equals(soll) && (offen ? sicher >= Sprache.SICHER_OFFEN : e.frei && soll.size() > 1 && sicher >= .8)) return e;
            if (soll.equals(ohne) && sicher >= Sprache.SICHER) return e;
        }
        return null;
    }

    private static List<String> worte(String name) {
        List<String> r = new ArrayList<>();
        for (String x : name.toLowerCase(java.util.Locale.GERMAN).split("[^\\p{L}]+")) if (!x.isEmpty()) r.add(x);
        return r;
    }

    public synchronized String namen() {
        StringBuilder s = new StringBuilder();
        for (Eintrag e : alle) s.append('/').append(e.name);
        return s.toString();
    }

    /** Für die Spracherkennung, wie {@link Sprache#saetze()} */
    public synchronized List<String> saetze() {
        List<String> r = new ArrayList<>();
        for (Eintrag e : alle) for (int i = 0; i < 12; i++) r.add(String.join(" ", worte(e.name)));
        r.removeAll(java.util.Collections.singleton(""));
        return r;
    }
}
