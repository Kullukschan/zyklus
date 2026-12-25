package de.didi.familie;

import android.content.Context;
import android.content.Intent;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.net.ssl.HttpsURLConnection;

/** Verbindung zur Scanner-App ScanBridge auf demselben Handy und Produktsuche zur gescannten Nummer. */
final class Scans {
    static final String APP = "de.didi.scanbridge";
    private static final int PORT = 8080, MAX = 600000;
    /** Nur diese Dienste darf die App nach Produkten fragen. */
    private static final List<String> HOSTS = Arrays.asList("world.openfoodfacts.org", "world.openproductsfacts.org", "world.openbeautyfacts.org", "world.openpetfoodfacts.org", "services.dnb.de", "openlibrary.org");
    private static final ExecutorService POOL = Executors.newSingleThreadExecutor();

    interface Done { void done(JSONObject o); }
    private interface Job { void run(JSONObject o) throws Exception; }

    static boolean installed(Context c) { return c.getPackageManager().getLaunchIntentForPackage(APP) != null; }
    static boolean open(Context c) {
        Intent i = c.getPackageManager().getLaunchIntentForPackage(APP); if (i == null) return false;
        try { c.startActivity(i); return true; } catch (Exception e) { return false; }
    }

    /** Die letzten Scans. ScanBridge antwortet nur über das Handy selbst (127.0.0.1), es geht nichts ins Netz. */
    static void fetch(Done d) {
        run(d, o -> {
            try (Socket s = new Socket()) {
                s.connect(new InetSocketAddress(InetAddress.getByAddress(new byte[]{127, 0, 0, 1}), PORT), 1500); s.setSoTimeout(4000);
                s.getOutputStream().write("GET /api/scans?since=0 HTTP/1.0\r\nHost: localhost\r\nConnection: close\r\n\r\n".getBytes(StandardCharsets.US_ASCII)); s.getOutputStream().flush();
                String t = read(s.getInputStream()); int i = t.indexOf("\r\n\r\n");
                if (i < 0 || !t.startsWith("HTTP/1.") || t.length() < 13 || !t.startsWith("200", 9)) throw new IOException();
                o.put("scans", new JSONObject(t.substring(i + 4)).getJSONArray("scans"));
            }
        });
    }

    static void lookup(String id, String url, Done d) {
        run(x -> { try { x.put("id", id); } catch (Exception ignored) { } d.done(x); }, o -> {
            URL u = new URL(url);
            for (int n = 0; n < 4; n++) {
                if (!"https".equals(u.getProtocol()) || !HOSTS.contains(u.getHost()) || (u.getPort() != -1 && u.getPort() != 443)) throw new IOException();
                HttpsURLConnection c = (HttpsURLConnection) u.openConnection(); c.setInstanceFollowRedirects(false); c.setConnectTimeout(8000); c.setReadTimeout(12000);
                c.setRequestProperty("User-Agent", "FamilienApp/1.23 (Android; private use)"); c.setRequestProperty("Accept", "application/json, application/xml, text/xml");
                try {
                    int r = c.getResponseCode(); String to = c.getHeaderField("Location");
                    if (r >= 300 && r < 400 && to != null) { u = new URL(u, to); continue; }
                    InputStream in = r < 400 ? c.getInputStream() : c.getErrorStream(); o.put("status", r).put("body", in == null ? "" : read(in)); return;
                } finally { c.disconnect(); }
            }
            throw new IOException();
        });
    }

    /** Foto zum Bestimmen an Pl@ntNet, nur nach Antippen. Der Schlüssel gehört der Person und liegt nur auf diesem Handy. */
    static void plant(String id, String key, byte[] jpg, Done d) {
        run(x -> { try { x.put("id", id); } catch (Exception ignored) { } d.done(x); }, o -> {
            if (!key.matches("[A-Za-z0-9]{10,80}")) throw new IOException(); String b = "familie" + System.nanoTime();
            HttpsURLConnection c = (HttpsURLConnection) new URL("https://my-api.plantnet.org/v2/identify/all?include-related-images=true&nb-results=4&lang=de&api-key=" + key).openConnection();
            c.setInstanceFollowRedirects(false); c.setConnectTimeout(10000); c.setReadTimeout(45000); c.setDoOutput(true); c.setRequestMethod("POST"); c.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + b); c.setRequestProperty("User-Agent", "FamilienApp/1.23 (Android; private use)");
            try {
                try (java.io.OutputStream w = c.getOutputStream()) {
                    w.write(("--" + b + "\r\nContent-Disposition: form-data; name=\"organs\"\r\n\r\nauto\r\n--" + b + "\r\nContent-Disposition: form-data; name=\"images\"; filename=\"foto.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n").getBytes(StandardCharsets.US_ASCII));
                    w.write(jpg); w.write(("\r\n--" + b + "--\r\n").getBytes(StandardCharsets.US_ASCII));
                }
                int r = c.getResponseCode(); InputStream in = r < 400 ? c.getInputStream() : c.getErrorStream(); o.put("status", r).put("body", in == null ? "" : read(in));
            } finally { c.disconnect(); }
        });
    }

    private static void run(Done d, Job j) { POOL.execute(() -> { JSONObject o = new JSONObject(); try { j.run(o); } catch (Exception e) { try { o.put("err", true); } catch (Exception ignored) { } } d.done(o); }); }
    private static String read(InputStream in) throws IOException {
        try (InputStream i = in) { ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] a = new byte[8192]; for (int n; (n = i.read(a)) > 0; ) { b.write(a, 0, n); if (b.size() > MAX) throw new IOException(); } return new String(b.toByteArray(), StandardCharsets.UTF_8); }
    }
    private Scans() { }
}
