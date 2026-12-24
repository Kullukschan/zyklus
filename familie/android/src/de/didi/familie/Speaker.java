package de.didi.familie;

import android.content.Context;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import org.json.JSONArray;

import java.util.Locale;

/** Liest Sätze auf Deutsch vor. Der Ton nimmt denselben Weg wie Musik, also auch auf Kopfhörer; laufende Musik pausiert so lange. */
final class Speaker {
    /** Meldung, oder null am Ende */
    interface Done { void done(String msg); }
    private static final AudioAttributes ATTR = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
    private final Handler h = new Handler(Looper.getMainLooper()); private final AudioManager am; private final AudioFocusRequest focus; private final Done cb; private final Context c;
    private TextToSpeech tts; private boolean ready; private String wait; private int run;

    Speaker(Context c, Done cb) {
        this.c = c; this.cb = cb; am = c.getSystemService(AudioManager.class);
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT).setAudioAttributes(ATTR).setOnAudioFocusChangeListener(f -> { if (f == AudioManager.AUDIOFOCUS_LOSS || f == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) { stop(); cb.done(null); } }, h).build();
    }
    private void open() { ready = false; tts = new TextToSpeech(c, s -> h.post(() -> init(s))); }
    private void init(int s) {
        if (tts == null) return;
        if (s != TextToSpeech.SUCCESS) { close(); wait = null; cb.done("Auf diesem Handy ist keine Sprachausgabe eingerichtet. Du findest sie in den Einstellungen unter „Text-in-Sprache-Ausgabe“."); return; }
        int l = tts.setLanguage(Locale.GERMANY); if (l == TextToSpeech.LANG_MISSING_DATA || l == TextToSpeech.LANG_NOT_SUPPORTED) { close(); wait = null; cb.done("Es fehlt eine deutsche Stimme. Lade sie in den Einstellungen unter „Text-in-Sprache-Ausgabe“."); return; }
        tts.setAudioAttributes(ATTR);
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { }
            @Override public void onDone(String id) { if (id.endsWith("!")) over(id, null); }
            @Override public void onError(String id) { over(id, "Das Vorlesen hat nicht geklappt."); }
        });
        ready = true; String w = wait; wait = null; if (w != null) say(w);
    }
    private void over(String id, String msg) { h.post(() -> { if (!id.startsWith(run + ":")) return; stop(); cb.done(msg); }); }
    void say(String json) {
        if (tts == null) open(); if (!ready) { wait = json; return; }
        try {
            JSONArray a = new JSONArray(json); run++; tts.stop(); if (am.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) { cb.done("Gerade läuft ein Anruf oder eine andere Ansage."); return; }
            for (int i = 0; i < a.length(); i++) { String t = a.getString(i); tts.speak(t.length() > 3500 ? t.substring(0, 3500) : t, i == 0 ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, null, run + ":" + i + (i == a.length() - 1 ? "!" : "")); }
        } catch (Exception e) { cb.done("Das Vorlesen hat nicht geklappt."); }
    }
    void stop() { run++; wait = null; if (tts != null && ready) tts.stop(); am.abandonAudioFocusRequest(focus); }
    void close() { stop(); if (tts != null) tts.shutdown(); tts = null; ready = false; }
}
