package de.didi.schaltzentrale.sprache;

import com.sun.jna.Native;
import com.sun.jna.Pointer;
import de.didi.schaltzentrale.kern.Gehoer;
import de.didi.schaltzentrale.kern.Sprache;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.vosk.LibVosk;
import org.vosk.LogLevel;
import org.vosk.Model;
import org.vosk.Recognizer;

/** Vosk: erkennt nur Wörter aus einer festen Liste, ohne Internet. Alles andere wird zu „unbekannt“. */
public final class Worterkenner implements Gehoer.Erkenner, AutoCloseable {
    /** Fehlt in der Java-Seite von Vosk */
    static final class Suche {
        static native int vosk_model_find_word(Pointer modell, String wort);
    }

    static {
        // Umlaute: Vosk erwartet UTF-8, egal was das System sonst benutzt
        System.setProperty("jna.encoding", "UTF-8");
        LibVosk.setLogLevel(LogLevel.WARNINGS);
        Native.register(Suche.class, "vosk");
    }

    private final Model modell;
    private Recognizer r;

    public Worterkenner(String ordner) throws IOException {
        modell = new Model(ordner);
    }

    public boolean kennt(String wort) {
        return Suche.vosk_model_find_word(modell.getPointer(), wort) >= 0;
    }

    /** saetze: einzelne Wörter oder übliche Sätze. Die Erkennung bevorzugt Wörter, die darin aufeinander folgen. */
    public synchronized void wortschatz(Collection<String> saetze) throws IOException {
        JSONArray a = new JSONArray();
        java.util.Map<String, Boolean> bekannt = new java.util.HashMap<>();
        for (String s : saetze) {
            boolean alle = true;
            for (String w : s.split(" ")) {
                if (!bekannt.containsKey(w)) bekannt.put(w, kennt(w));
                alle &= bekannt.get(w);
            }
            if (alle) a.put(s);
        }
        a.put(Sprache.FREMD);
        if (r != null) r.close();
        r = new Recognizer(modell, Gehoer.RATE, a.toString());
        r.setWords(true);
    }

    @Override
    public synchronized void hoere(short[] ton, int n) {
        // Pausen erkennt schon Gehoer. Teilergebnisse gehen nicht verloren, weil jeder Satz kurz ist.
        System.arraycopy(ton, 0, puffer, voll, n);
        if ((voll += n) >= puffer.length - n) schiebe();
    }

    private final short[] puffer = new short[Gehoer.STUECK * 11];
    private int voll;

    private void schiebe() {
        if (r != null && voll > 0 && r.acceptWaveForm(puffer, voll)) sammle(r.getResult());
        voll = 0;
    }

    private final List<Gehoer.Wort> bisher = new ArrayList<>();

    private void sammle(String s) {
        try {
            JSONArray a = new JSONObject(s).optJSONArray("result");
            for (int i = 0; a != null && i < a.length(); i++) bisher.add(new Gehoer.Wort(a.getJSONObject(i).getString("word"), a.getJSONObject(i).optDouble("conf", 0)));
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    @Override
    public synchronized List<Gehoer.Wort> ende() {
        schiebe();
        if (r != null) {
            sammle(r.getFinalResult());
            r.reset();
        }
        List<Gehoer.Wort> w = new ArrayList<>(bisher);
        bisher.clear();
        return w;
    }

    @Override
    public synchronized void close() {
        if (r != null) r.close();
        r = null;
        modell.close();
    }
}
