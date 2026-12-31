package de.didi.familie;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Schickt die verschlüsselten Päckchen an die Schaltzentrale ab. ntfy.sh nimmt keine Nachrichten von Webseiten an, von Apps schon:
 * https://docs.ntfy.sh/publish/#publishing-from-a-website
 * Ziel ist immer ntfy.sh und dort nur ein Fach der Schaltzentrale. Verschlüsselt wird vorher in fern.js, hier kommt kein Schlüssel vorbei.
 */
final class Vermittler {
    static final String SERVER = "https://ntfy.sh";
    private static final int MAX = 20000;
    private static final ExecutorService POOL = Executors.newFixedThreadPool(3);

    interface Done { void done(JSONObject o); }

    static boolean ok(String fach, String text) { return fach != null && text != null && fach.matches("sz[0-9a-f]{40}") && text.length() <= 4000 && text.matches("[A-Za-z0-9+/]+={0,2}"); }

    /** Antwort: status und body, oder err, wenn der Vermittler nicht zu erreichen ist */
    static void send(String id, String fach, String text, Done d) {
        POOL.execute(() -> {
            JSONObject o = new JSONObject();
            try {
                o.put("id", id);
                if (!ok(fach, text)) throw new IOException();
                HttpURLConnection c = (HttpURLConnection) new URL(SERVER + "/" + fach + "?cache=no&firebase=no").openConnection();
                try {
                    byte[] b = text.getBytes(StandardCharsets.US_ASCII);
                    c.setInstanceFollowRedirects(false); c.setConnectTimeout(10000); c.setReadTimeout(12000); c.setUseCaches(false); c.setDoOutput(true); c.setRequestMethod("POST"); c.setFixedLengthStreamingMode(b.length);
                    c.setRequestProperty("User-Agent", "FamilienApp (Android; private use)"); c.setRequestProperty("Content-Type", "text/plain");
                    try (OutputStream w = c.getOutputStream()) { w.write(b); }
                    int r = c.getResponseCode(); InputStream in = r < 400 ? c.getInputStream() : c.getErrorStream(); o.put("body", in == null ? "" : read(in)).put("status", r);
                } finally { c.disconnect(); }
            } catch (Exception e) { try { o.put("err", true); } catch (Exception ignored) { } }
            d.done(o);
        });
    }
    private static String read(InputStream in) throws IOException {
        try (InputStream i = in) { ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] a = new byte[4096]; for (int n; (n = i.read(a)) > 0; ) { b.write(a, 0, n); if (b.size() > MAX) throw new IOException(); } return new String(b.toByteArray(), StandardCharsets.UTF_8); }
    }
    private Vermittler() { }
}
