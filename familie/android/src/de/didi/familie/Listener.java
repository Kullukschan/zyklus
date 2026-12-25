package de.didi.familie;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import org.json.JSONObject;

import java.util.ArrayList;

/** Macht aus einem gesprochenen Satz Text. Mit „local“ bleibt der Ton auf dem Handy, mit „net“ bekommt ihn der eingestellte Erkennungsdienst. Aufgenommen oder gespeichert wird hier nichts. Alles läuft auf dem Hauptthread. */
final class Listener implements RecognitionListener {
    interface Out { void out(JSONObject o); }
    private final Context c; private final Out cb; private SpeechRecognizer r; private String part = "";

    Listener(Context c, Out cb) { this.c = c; this.cb = cb; }

    private static boolean local(Context c) { return Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(c); }
    /** Welche Wege es auf diesem Handy gibt, und wer den Ton beim Weg über das Netz bekommt */
    static String info(Context c) {
        try {
            String who = ""; boolean net = SpeechRecognizer.isRecognitionAvailable(c);
            if (net) try {
                String s = Settings.Secure.getString(c.getContentResolver(), "voice_recognition_service"); ComponentName n = s == null ? null : ComponentName.unflattenFromString(s);
                if (n != null) who = n.getPackageName().startsWith("com.google.") ? "Google" : String.valueOf(c.getPackageManager().getApplicationLabel(c.getPackageManager().getApplicationInfo(n.getPackageName(), 0)));
            } catch (Exception ignored) { }
            return new JSONObject().put("local", local(c)).put("net", net).put("who", who).put("load", Build.VERSION.SDK_INT >= 33).toString();
        } catch (Exception e) { return "{}"; }
    }
    private static Intent ask() {
        return new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE, "de-DE").putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true).putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
    }
    void start(String how) {
        stop(); part = ""; boolean own = "local".equals(how);
        try {
            if (own ? !local(c) : !SpeechRecognizer.isRecognitionAvailable(c)) { err(own ? "lang" : "none"); return; }
            r = own && Build.VERSION.SDK_INT >= 31 ? SpeechRecognizer.createOnDeviceSpeechRecognizer(c) : SpeechRecognizer.createSpeechRecognizer(c);
            r.setRecognitionListener(this); r.startListening(ask());
        } catch (Exception e) { stop(); err("other"); }
    }
    /** Deutsches Sprachpaket für die Erkennung auf dem Handy anfordern; Android lädt es selbst */
    void load() {
        if (Build.VERSION.SDK_INT < 33 || !local(c)) { err("load"); return; }
        stop(); try { r = SpeechRecognizer.createOnDeviceSpeechRecognizer(c); r.triggerModelDownload(ask()); send("load", true); } catch (Exception e) { stop(); err("load"); }
    }
    void stop() { SpeechRecognizer x = r; r = null; if (x != null) try { x.cancel(); x.destroy(); } catch (Exception ignored) { } }
    private void send(String k, Object v) { try { cb.out(new JSONObject().put(k, v)); } catch (Exception ignored) { } }
    private void err(String k) { send("err", k); }
    private static String first(Bundle b) { ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION); return l == null || l.isEmpty() || l.get(0) == null ? "" : l.get(0).trim(); }

    @Override public void onReadyForSpeech(Bundle b) { if (r != null) send("on", true); }
    @Override public void onPartialResults(Bundle b) { if (r == null) return; String t = first(b); if (!t.isEmpty()) { part = t; send("part", t); } }
    @Override public void onResults(Bundle b) { if (r == null) return; String t = first(b); if (t.isEmpty()) t = part; stop(); if (t.isEmpty()) err("quiet"); else send("text", t); }
    @Override public void onError(int e) {
        if (r == null) return; stop();
        switch (e) {
            case SpeechRecognizer.ERROR_NO_MATCH: case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: if (part.isEmpty()) err("quiet"); else send("text", part); break;
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: err("mic"); break;
            case SpeechRecognizer.ERROR_NETWORK: case SpeechRecognizer.ERROR_NETWORK_TIMEOUT: case SpeechRecognizer.ERROR_SERVER: case 11: err("net"); break;
            case SpeechRecognizer.ERROR_AUDIO: case SpeechRecognizer.ERROR_RECOGNIZER_BUSY: err("busy"); break;
            case 12: case 13: err("lang"); break; // Sprache nicht unterstützt oder noch nicht geladen
            default: err("other");
        }
    }
    @Override public void onBeginningOfSpeech() { }
    @Override public void onRmsChanged(float v) { }
    @Override public void onBufferReceived(byte[] b) { }
    @Override public void onEndOfSpeech() { }
    @Override public void onEvent(int t, Bundle b) { }
}
