package de.didi.familie;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.AlarmClock;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/** Zeigt die gemeinsame Oberfläche (assets/web) und stellt ihr Wecker, Schlafmessung und Schritte bereit. */
public class MainActivity extends Activity {
    /** Reservierte Adresse für App-eigene Dateien; Anfragen dorthin verlassen das Handy nie. */
    static final String HOST = "appassets.androidplatform.net";
    static final int REQ_SLEEP = 1, REQ_STEPS = 2, REQ_FILE = 3, REQ_ANY = 4, REQ_PHOTO = 5, REQ_LOC = 6, REQ_GEO = 7, REQ_BG = 8, REQ_SAVE = 9, REQ_CAM = 10, REQ_SHOT = 11, REQ_ZIP = 12, REQ_RIDE = 13, REQ_HC = 14, REQ_VOICE = 15, REQ_WATCH = 16, REQ_WBG = 17, REQ_TRACK = 18, REQ_TBG = 19;
    private WebView web; private ValueCallback<Uri[]> chooser; private JSONObject pending; private android.webkit.GeolocationPermissions.Callback geo; private String geoFrom, csv, clips; private android.webkit.PermissionRequest cam; private String ride, track;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Alarms.channels(this); Alarms.restore(this); Places.register(this); Track.start(this); if (b == null) PhotoProvider.file(this).delete(); if (Steps.has(this, Steps.AR)) Steps.schedule(this);
        live = this; SyncJob.quit(); Reminders.tick(this, true); Reminders.schedule(this); take(getIntent());
        web = new WebView(this); WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setMediaPlaybackRequiresUserGesture(false); // sonst bliebe das Kamerabild stehen
        web.setWebViewClient(new WebViewClient() {
            // Android beendet die Anzeige bei knappem Speicher. Ohne diese Behandlung würde die ganze App samt Schlafmessung enden.
            @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
                if (v == web) { drop(); long now = android.os.SystemClock.elapsedRealtime(); if (visible && now - gone > 10000) { gone = now; recreate(); } else finish(); }
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return HOST.equals(r.getUrl().getHost()) ? local(MainActivity.this, r) : null; }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { if (HOST.equals(r.getUrl().getHost())) return false; view(r.getUrl()); return true; }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onGeolocationPermissionsShowPrompt(String from, android.webkit.GeolocationPermissions.Callback cb) {
                if (!HOST.equals(Uri.parse(from).getHost())) { cb.invoke(from, false, false); return; }
                if (Steps.has(MainActivity.this, Manifest.permission.ACCESS_COARSE_LOCATION)) { cb.invoke(from, true, false); return; }
                geo = cb; geoFrom = from; ask(REQ_LOC, Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION);
            }
            // Kamera nur für die eigene Oberfläche, das Mikrofon nie
            @Override public void onPermissionRequest(android.webkit.PermissionRequest r) {
                if (!HOST.equals(r.getOrigin().getHost()) || r.getResources().length != 1 || !android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r.getResources()[0])) { r.deny(); return; }
                if (Steps.has(MainActivity.this, Manifest.permission.CAMERA)) { r.grant(r.getResources()); return; }
                cam = r; ask(REQ_CAM, Manifest.permission.CAMERA);
            }
            @Override public void onPermissionRequestCanceled(android.webkit.PermissionRequest r) { if (cam == r) cam = null; }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (chooser != null) chooser.onReceiveValue(null); chooser = cb;
                String[] t = p.getAcceptTypes(); boolean img = t != null && t.length > 0 && t[0] != null && t[0].startsWith("image/");
                if (img && p.isCaptureEnabled()) { if (!ask(REQ_SHOT, Manifest.permission.CAMERA)) shot(); return true; }
                try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(img ? "image/*" : "*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE), REQ_FILE); } catch (Exception e) { chooser = null; return false; } return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "FamNative");
        web.setOnApplyWindowInsetsListener((v, in) -> { // ab Android 15 zeichnen Apps unter die Systemleisten
            if (Build.VERSION.SDK_INT >= 30) { android.graphics.Insets i = in.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.ime()); v.setPadding(0, 0, 0, 0); ((android.view.View) v.getParent()).setPadding(i.left, i.top, i.right, i.bottom); return android.view.WindowInsets.CONSUMED; } return in; });
        android.widget.FrameLayout f = new android.widget.FrameLayout(this); f.setBackgroundColor(android.graphics.Color.parseColor("#14423f")); f.addView(web); setContentView(f);
        web.loadUrl("https://" + HOST + "/familie/index.html");
    }

    /** Foto mit der Kamera-App. Ohne Kamera-App oder Erlaubnis wählt man ein vorhandenes Bild. */
    private void shot() {
        if (chooser == null) return;
        try { startActivityForResult(PhotoProvider.camera(this), REQ_PHOTO); return; } catch (Exception ignored) { }
        try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"), REQ_FILE); } catch (Exception e) { chooser.onReceiveValue(null); chooser = null; }
    }

    static WebResourceResponse local(android.content.Context c, WebResourceRequest r) {
        String p = r.getUrl().getPath(); if (p == null || p.contains("..")) return miss();
        try {
            if (p.startsWith("/native/clip/")) {
                String[] a = p.split("/"); File d = a.length == 5 ? Nights.dir(c, a[3]) : null; if (d == null || !a[4].matches("\\d+\\.wav")) return miss();
                File f = new File(d, a[4]); if (!f.exists()) return miss();
                long len = f.length(), from = 0; String range = r.getRequestHeaders().get("Range"); InputStream in = new FileInputStream(f); Map<String, String> h = new HashMap<>(); h.put("Accept-Ranges", "bytes");
                if (range != null && range.matches("bytes=\\d+-\\d*")) { from = Math.min(len - 1, Long.parseLong(range.substring(6, range.indexOf('-')))); long k = from; while (k > 0) { long x = in.skip(k); if (x <= 0) break; k -= x; } h.put("Content-Range", "bytes " + from + "-" + (len - 1) + "/" + len); }
                h.put("Content-Length", String.valueOf(len - from));
                return new WebResourceResponse("audio/wav", null, range == null ? 200 : 206, range == null ? "OK" : "Partial Content", h, in);
            }
            if (p.startsWith("/native/shared/")) { File f = Shared.file(c, p.substring(15)); return f == null ? miss() : new WebResourceResponse("application/octet-stream", null, new FileInputStream(f)); }
            String m = p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "application/javascript" : p.endsWith(".css") ? "text/css" : p.endsWith(".png") ? "image/png" : p.endsWith(".wasm") ? "application/wasm" : "application/json";
            return new WebResourceResponse(m, "utf-8", c.getAssets().open("web" + p));
        } catch (Exception e) { return miss(); }
    }
    private static WebResourceResponse miss() { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), new ByteArrayInputStream(new byte[0])); }
    private boolean view(Uri u) { try { if ("https".equals(u.getScheme())) { startActivity(new Intent(Intent.ACTION_VIEW, u)); return true; } } catch (Exception ignored) { } return false; }
    private void js(String what, JSONObject o) { runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.__onNative&&window.__onNative(" + JSONObject.quote(what) + "," + (o == null ? "null" : o.toString().replace("\u2028", "").replace("\u2029", "")) + ")", null); }); }
    private void msg(String what, String t) { try { js(what, new JSONObject().put("msg", t)); } catch (Exception ignored) { } }

    /** Laufende Oberfläche; liegt sie im Hintergrund, holt sie Neues selbst, statt dass eine zweite startet */
    static MainActivity live; private String go = ""; private Speaker speaker; private Listener ears; private String how;
    boolean background() { if (web == null || visible) return false; web.evaluateJavascript("window.__bg&&window.__bg()", null); return true; }
    boolean shown() { return visible; }
    private void take(Intent i) { String g = i == null ? null : i.getStringExtra("go"); if (g != null) { go = g; i.removeExtra("go"); } if (Shared.take(this, i)) go = "mehr:bons"; }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); take(i); }
    private boolean visible; private static long gone = -10000;
    private void drop() { WebView w = web; web = null; if (w == null) return; ((android.view.ViewGroup) w.getParent()).removeView(w); w.destroy(); }
    @Override protected void onResume() { super.onResume(); visible = true; if (web == null) return; web.onResume(); web.evaluateJavascript("window.__onResume&&window.__onResume()", null); }
    @Override protected void onPause() { visible = false; if (ears != null) ears.stop(); if (web != null) web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { if (live == this) live = null; if (speaker != null) speaker.close(); if (ears != null) ears.stop(); drop(); super.onDestroy(); }
    @Override public void onBackPressed() { if (web == null) { finish(); return; } web.evaluateJavascript("(window.__onBack&&window.__onBack())?'1':'0'", v -> { if (!"\"1\"".equals(v)) moveTaskToBack(true); }); }
    @Override protected void onActivityResult(int q, int r, Intent d) { super.onActivityResult(q, r, d); if (q == REQ_SAVE) { store(r == RESULT_OK && d != null ? d.getData() : null); return; } if (q == REQ_ZIP) { zip(r == RESULT_OK && d != null ? d.getData() : null); return; } if ((q != REQ_FILE && q != REQ_PHOTO) || chooser == null) return;
        Uri[] u = null;
        if (r == RESULT_OK && q == REQ_PHOTO) { if (PhotoProvider.file(this).length() > 0) u = new Uri[]{PhotoProvider.URI}; }
        else if (r == RESULT_OK && d != null && d.getClipData() != null) { android.content.ClipData c = d.getClipData(); u = new Uri[c.getItemCount()]; for (int i = 0; i < u.length; i++) u[i] = c.getItemAt(i).getUri(); }
        else if (r == RESULT_OK && d != null && d.getData() != null) u = new Uri[]{d.getData()};
        chooser.onReceiveValue(u); chooser = null;
    }

    private boolean ask(int code, String... ps) { List<String> l = new ArrayList<>(); for (String p : ps) if (!Steps.has(this, p)) l.add(p); if (l.isEmpty()) return false; requestPermissions(l.toArray(new String[0]), code); return true; }
    @Override public void onRequestPermissionsResult(int code, String[] ps, int[] g) {
        super.onRequestPermissionsResult(code, ps, g);
        if (code == REQ_SLEEP) begin(); else if (code == REQ_STEPS) steps2();
        else if (code == REQ_CAM) { android.webkit.PermissionRequest r = cam; cam = null; if (r != null) { if (Steps.has(this, Manifest.permission.CAMERA)) r.grant(r.getResources()); else r.deny(); } }
        else if (code == REQ_SHOT) shot(); else if (code == REQ_RIDE) ride(); else if (code == REQ_HC) workouts(true); else if (code == REQ_VOICE) hear();
        else if (code == REQ_LOC) { if (geo != null) geo.invoke(geoFrom, Steps.has(this, Manifest.permission.ACCESS_COARSE_LOCATION), false); geo = null; }
        else if (code == REQ_GEO) geo2(true); else if (code == REQ_BG) geo2(false); else if (code == REQ_WATCH) watch2(true); else if (code == REQ_WBG) watch2(false); else if (code == REQ_TRACK) track2(true); else if (code == REQ_TBG) track2(false); else js("sleep", null);
    }
    /** Standort im Hintergrund: Android verlangt dafür eine zweite, eigene Erlaubnis. */
    private void geo2(boolean more) {
        if (!Steps.has(this, Manifest.permission.ACCESS_FINE_LOCATION)) { msg("geo", "Dafür braucht die App den genauen Standort. Du kannst ihn in den App-Einstellungen erlauben."); return; }
        if (Build.VERSION.SDK_INT >= 29 && !Steps.has(this, Places.BG)) { if (more) requestPermissions(new String[]{Places.BG}, REQ_BG); else msg("geo", "Wähle in den App-Einstellungen unter Standort „Immer zulassen“ und schalte es hier noch einmal ein."); return; }
        Places.prefs(this).edit().putBoolean("on", true).apply(); Places.register(this); msg("geo", "Eingeschaltet. Das Handy merkt sich ab jetzt, wann du ankommst und gehst.");
    }
    private void watch2(boolean more) {
        if (!Steps.has(this, Manifest.permission.ACCESS_FINE_LOCATION)) { msg("geo", "Dafür braucht die App den genauen Standort. Du kannst ihn in den App-Einstellungen erlauben."); return; }
        if (Build.VERSION.SDK_INT >= 29 && !Steps.has(this, Places.BG)) { if (more) requestPermissions(new String[]{Places.BG}, REQ_WBG); else msg("geo", "Wähle in den App-Einstellungen unter Standort „Immer zulassen“ und schalte es hier noch einmal ein."); return; }
        Watch.on(this); msg("geo", "Eingeschaltet. Zu geplanten Zeiten sieht das Handy nach, ob du dort bist.");
    }
    private void track2(boolean more) {
        String m = track; if (m == null) return;
        if (!Steps.has(this, Manifest.permission.ACCESS_FINE_LOCATION)) { msg("geo", "Dafür braucht die App den genauen Standort. Du kannst ihn in den App-Einstellungen erlauben."); return; }
        if (Build.VERSION.SDK_INT >= 29 && !Steps.has(this, Places.BG)) { if (more) requestPermissions(new String[]{Places.BG}, REQ_TBG); else msg("geo", "Wähle in den App-Einstellungen unter Standort „Immer zulassen“ und schalte es hier noch einmal ein."); return; }
        track = null; Track.set(this, m); msg("geo", "Eingeschaltet. Das Handy merkt sich ab jetzt, wann du wo bist.");
    }
    private void ride() {
        String k = ride; ride = null; if (k == null || RideService.running()) return;
        if (!Steps.has(this, Manifest.permission.ACCESS_FINE_LOCATION)) { msg("geo", "Ohne den genauen Standort lässt sich keine Strecke messen. Du kannst ihn in den App-Einstellungen erlauben."); return; }
        android.location.LocationManager m = getSystemService(android.location.LocationManager.class); boolean gps = m != null && m.isProviderEnabled(android.location.LocationManager.GPS_PROVIDER);
        try { if (k.isEmpty()) RideService.go(this, "nochmal"); else RideService.begin(this, k); } catch (Exception e) { msg("geo", "Die Aufzeichnung konnte nicht starten."); return; }
        if (!gps) { msg("geo", "Schalte am Handy noch den Standort ein."); try { startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)); } catch (Exception ignored) { } }
    }
    private void workouts(boolean ask) {
        if (!Steps.has(this, Workouts.EX) && !Steps.has(this, Workouts.W)) { if (ask) try { js("hc", new JSONObject().put("ok", false).put("msg", "Ohne Erlaubnis kann die App dort nichts lesen. Du findest sie in den App-Einstellungen.")); } catch (Exception ignored) { } return; }
        Workouts.read(this, ask, o -> { try { o.put("ask", ask); if (!ask) o.remove("msg"); } catch (Exception ignored) { } js("hc", o); });
    }
    private void store(Uri u) {
        String t = csv; csv = null; if (u == null) return;
        try (java.io.OutputStream o = getContentResolver().openOutputStream(u)) { if (t == null) throw new java.io.IOException(); o.write(t.getBytes(java.nio.charset.StandardCharsets.UTF_8)); msg("file", "Gespeichert"); } catch (Exception e) { msg("file", "Die Datei ließ sich nicht speichern. Versuch es bitte noch einmal."); }
    }
    /** Tonaufnahmen als ZIP an den gewählten Ort schreiben, damit sie sich zum Beispiel in OneDrive ablegen lassen. Im Hintergrund, weil es viele sein können. */
    private void zip(Uri u) {
        String t = clips; clips = null; if (u == null) return; if (t == null) { msg("file", "Das Speichern wurde unterbrochen. Versuch es bitte noch einmal."); return; }
        js("clips", null); android.content.Context c = getApplicationContext();
        new Thread(() -> {
            int n = 0; long last = 0; boolean ok = false;
            try (java.util.zip.ZipOutputStream z = new java.util.zip.ZipOutputStream(new java.io.BufferedOutputStream(c.getContentResolver().openOutputStream(u), 1 << 16))) {
                z.setLevel(1); org.json.JSONArray a = new org.json.JSONArray(t); byte[] b = new byte[1 << 16]; java.util.Set<String> used = new java.util.HashSet<>();
                for (int i = 0; i < a.length(); i++) {
                    JSONObject x = a.getJSONObject(i); File d = Nights.dir(c, x.optString("id")); String f = x.optString("f"); if (d == null || !f.matches("\\d+\\.wav")) continue;
                    File w = new File(d, f); if (!w.exists()) continue; String name = x.optString("n").replaceAll("[^\\p{L}\\p{N} ._()/-]", "").replace("..", ""); if (name.isEmpty() || !used.add(name)) name = d.getName() + "/" + f;
                    z.putNextEntry(new java.util.zip.ZipEntry(name)); try (InputStream in = new FileInputStream(w)) { int k; while ((k = in.read(b)) > 0) z.write(b, 0, k); } z.closeEntry(); n++; last = Math.max(last, Long.parseLong(f.replace(".wav", "")));
                }
                ok = n > 0;
            } catch (Exception e) { ok = false; }
            if (!ok) try { android.provider.DocumentsContract.deleteDocument(c.getContentResolver(), u); } catch (Exception ignored) { }
            try { js("clips", new JSONObject().put("ok", ok).put("n", n).put("last", last)); } catch (Exception ignored) { }
        }).start();
    }
    /** Spracheingabe: zuhören, nachdem die Erlaubnis geklärt ist. Während der Schlafmessung gehört das Mikrofon der Messung. */
    private void hear() {
        String h = how; how = null; if (h == null) return;
        if (SleepService.running != null) { voice("sleep"); return; } if (!Steps.has(this, Manifest.permission.RECORD_AUDIO)) { voice("mic"); return; }
        if (speaker != null) speaker.stop(); ears().start(h);
    }
    private Listener ears() { if (ears == null) ears = new Listener(this, o -> js("voice", o)); return ears; }
    private void voice(String e) { try { js("voice", new JSONObject().put("err", e)); } catch (Exception ignored) { } }
    private void begin() {
        JSONObject o = pending; pending = null; if (o == null) return;
        long wake = o.optLong("wake"); boolean ok = Alarms.set(this, wake > System.currentTimeMillis() ? wake : 0);
        if (!ok) { msg("sleep", "Der Wecker konnte nicht gestellt werden. Erlaube „Wecker und Erinnerungen“ in den App-Einstellungen."); return; }
        if (!Steps.has(this, Manifest.permission.RECORD_AUDIO)) { msg("sleep", wake > 0 ? "Ohne Mikrofon läuft keine Messung. Der Wecker ist aber gestellt." : "Ohne Mikrofon läuft keine Messung."); return; }
        try { startForegroundService(new Intent(this, SleepService.class).setAction("start").putExtra("win", o.optInt("win")).putExtra("snore", o.optBoolean("snore", true)).putExtra("other", o.optBoolean("other"))); } catch (Exception e) { msg("sleep", "Die Messung konnte nicht starten." + (wake > 0 ? " Der Wecker ist gestellt." : "")); return; }
        getWindow().getDecorView().postDelayed(() -> { if (SleepService.running == null) msg("sleep", "Die Messung konnte nicht starten."); else msg("sleep", "Gute Nacht"); }, 900);
    }
    private void steps2() {
        // erst Health Connect, danach der Sensor als Ersatz
        if (Build.VERSION.SDK_INT >= 29 && !Steps.has(this, Steps.AR) && !getPreferences(0).getBoolean("ar", false)) { getPreferences(0).edit().putBoolean("ar", true).apply(); if (ask(REQ_STEPS, Steps.AR)) return; }
        Steps.schedule(this);
        Steps.read(this, 30, o -> { try { if (o.optJSONObject("days") == null || o.getJSONObject("days").length() == 0) o.put("msg", Steps.has(this, Steps.AR) || Steps.has(this, Steps.HC) ? "Zugriff erlaubt. Die Zählung beginnt jetzt." : "Ohne Erlaubnis kann die App keine Schritte lesen. Du findest sie in den App-Einstellungen."); } catch (Exception ignored) { } js("steps", o); });
    }

    final class Bridge {
        @JavascriptInterface public void open(String u) { runOnUiThread(() -> view(Uri.parse(u))); }
        @JavascriptInterface public String sleepState() { try { long w = Alarms.wake(MainActivity.this); return new JSONObject().put("running", SleepService.running != null).put("since", SleepService.since).put("wake", w).toString(); } catch (Exception e) { return "{}"; } }
        @JavascriptInterface public void sleepStart(String j) { runOnUiThread(() -> { try { pending = new JSONObject(j); } catch (Exception e) { return; } boolean a = Build.VERSION.SDK_INT >= 33 ? ask(REQ_SLEEP, Manifest.permission.RECORD_AUDIO, Manifest.permission.POST_NOTIFICATIONS) : ask(REQ_SLEEP, Manifest.permission.RECORD_AUDIO); if (!a) begin(); }); }
        @JavascriptInterface public void sleepStop() { SleepService.stop(MainActivity.this); }
        @JavascriptInterface public String nights() { return Nights.list(MainActivity.this, SleepService.running).toString(); }
        @JavascriptInterface public String night(String id) { return Nights.epochs(Nights.dir(MainActivity.this, id)).toString(); }
        @JavascriptInterface public void deleteNight(String id) { if (!id.equals(SleepService.running)) Nights.delete(Nights.dir(MainActivity.this, id)); }
        /** Album für die Sicherung über OneDrive, siehe Album.java. Vor Android 10 liefert albumCan false. */
        @JavascriptInterface public boolean albumCan() { return Album.can(); }
        @JavascriptInterface public String albumList() { return Album.list(MainActivity.this); }
        @JavascriptInterface public boolean albumDelete(String name) { return Album.delete(MainActivity.this, name); }
        @JavascriptInterface public boolean albumClip(String name, String id, String f) { File d = Nights.dir(MainActivity.this, id); return d != null && f != null && f.matches("\\d+\\.wav") && Album.clip(MainActivity.this, name, new File(d, f)); }
        @JavascriptInterface public boolean albumData(String name, String b64) { try { return Album.data(MainActivity.this, name, android.util.Base64.decode(b64, android.util.Base64.DEFAULT)); } catch (Exception e) { return false; } }
        @JavascriptInterface public void deleteClip(String id, String f) { Nights.deleteClip(Nights.dir(MainActivity.this, id), f); }
        /** Fertiges PDF drucken; über den Druckdialog lässt es sich auch als Datei speichern. Maße in Millimetern. */
        @JavascriptInterface public void print(String pdf, String name, double w, double h) { byte[] b; try { b = android.util.Base64.decode(pdf, android.util.Base64.DEFAULT); } catch (IllegalArgumentException e) { return; } runOnUiThread(() -> { if (!Printer.print(MainActivity.this, b, name, w, h)) msg("file", "Drucken ist auf diesem Handy nicht möglich."); }); }
        @JavascriptInterface public boolean alarm(double at, int win) { return Alarms.set(MainActivity.this, (long) at); }
        @JavascriptInterface public void testAlarm() { AlarmManager am = (AlarmManager) getSystemService(ALARM_SERVICE);
            android.app.PendingIntent pi = android.app.PendingIntent.getForegroundService(MainActivity.this, 9, new Intent(MainActivity.this, AlarmService.class).setAction("klingeln"), android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE);
            try { am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + 10000, pi); } catch (SecurityException e) { msg("sleep", "Wecker sind für diese App nicht erlaubt."); } }
        @JavascriptInterface public void clockAlarm(int h, int m) { runOnUiThread(() -> { try { startActivity(new Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, h).putExtra(AlarmClock.EXTRA_MINUTES, m).putExtra(AlarmClock.EXTRA_MESSAGE, "Ersatzwecker Familie").putExtra(AlarmClock.EXTRA_SKIP_UI, false)); } catch (Exception e) { msg("sleep", "Die Uhr-App ließ sich nicht öffnen."); } }); }
        @JavascriptInterface public String setup() {
            try {
                NotificationManager nm = getSystemService(NotificationManager.class);
                return new JSONObject().put("notif", nm.areNotificationsEnabled()).put("mic", Steps.has(MainActivity.this, Manifest.permission.RECORD_AUDIO)).put("battery", ((PowerManager) getSystemService(POWER_SERVICE)).isIgnoringBatteryOptimizations(getPackageName())).put("loc", Steps.has(MainActivity.this, Manifest.permission.ACCESS_FINE_LOCATION))
                        .put("full", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent()).toString();
            } catch (Exception e) { return "{}"; }
        }
        @JavascriptInterface public void fix(String k) { runOnUiThread(() -> {
            Uri pkg = Uri.parse("package:" + getPackageName()); List<Intent> l = new ArrayList<>();
            if ("mic".equals(k) && ask(REQ_ANY, Manifest.permission.RECORD_AUDIO) && shouldAsk(Manifest.permission.RECORD_AUDIO)) return;
            if ("loc".equals(k) && ask(REQ_ANY, Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION) && shouldAsk(Manifest.permission.ACCESS_FINE_LOCATION)) return;
            if ("notif".equals(k)) { if (Build.VERSION.SDK_INT >= 33 && ask(REQ_ANY, Manifest.permission.POST_NOTIFICATIONS) && shouldAsk(Manifest.permission.POST_NOTIFICATIONS)) return; l.add(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())); }
            if ("full".equals(k)) { l.add(new Intent("miui.intent.action.APP_PERM_EDITOR").setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.PermissionsEditorActivity").putExtra("extra_pkgname", getPackageName())); if (Build.VERSION.SDK_INT >= 34) l.add(0, new Intent("android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT", pkg)); }
            if ("battery".equals(k)) { l.add(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg)); }
            if ("auto".equals(k)) l.add(new Intent().setComponent(new ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")));
            l.add(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg));
            for (Intent i : l) try { startActivity(i); return; } catch (Exception ignored) { }
        }); }
        private boolean shouldAsk(String p) { boolean first = !getPreferences(0).getBoolean(p, false); getPreferences(0).edit().putBoolean(p, true).apply(); return first || shouldShowRequestPermissionRationale(p); }
        @JavascriptInterface public void remind(String list) { Reminders.set(MainActivity.this, list, visible); }
        @JavascriptInterface public void remindTest() { Reminders.test(MainActivity.this); }
        @JavascriptInterface public String takeGo() { String g = go; go = ""; return g; }
        @JavascriptInterface public void speak(String list) { runOnUiThread(() -> { if (speaker == null) speaker = new Speaker(MainActivity.this, (e) -> { if (e == null) js("speech", null); else msg("speech", e); }); speaker.say(list); }); }
        @JavascriptInterface public void speakStop() { runOnUiThread(() -> { if (speaker != null) speaker.stop(); }); }
        @JavascriptInterface public String sharedList() { return Shared.list(MainActivity.this); }
        @JavascriptInterface public void sharedClear() { Shared.clear(MainActivity.this); }
        @JavascriptInterface public String listenInfo() { return Listener.info(MainActivity.this); }
        @JavascriptInterface public void listen(String h) { runOnUiThread(() -> { how = h; if (!ask(REQ_VOICE, Manifest.permission.RECORD_AUDIO)) hear(); }); }
        @JavascriptInterface public void listenStop() { runOnUiThread(() -> { how = null; if (ears != null) ears.stop(); }); }
        @JavascriptInterface public void listenLoad() { runOnUiThread(() -> ears().load()); }
        @JavascriptInterface public String geoState() { return Places.state(MainActivity.this); }
        @JavascriptInterface public void geoSet(String list) { Places.set(MainActivity.this, list); }
        @JavascriptInterface public String geoEvents() { return Places.events(MainActivity.this).toString(); }
        /** Zeitachse: mode ist aus, sparsam oder genau */
        @JavascriptInterface public String trackState() { return Track.state(MainActivity.this); }
        @JavascriptInterface public String trackData() { return Track.data(MainActivity.this); }
        @JavascriptInterface public void trackDrop(double before) { Track.drop(MainActivity.this, (long) before); }
        @JavascriptInterface public void trackSet(String mode) { if ("aus".equals(mode)) { track = null; Track.off(getApplicationContext()); return; } runOnUiThread(() -> { track = mode; List<String> l = new ArrayList<>(); l.add(Manifest.permission.ACCESS_FINE_LOCATION); l.add(Manifest.permission.ACCESS_COARSE_LOCATION); if (Build.VERSION.SDK_INT >= 33) l.add(Manifest.permission.POST_NOTIFICATIONS); if (!ask(REQ_TRACK, l.toArray(new String[0]))) track2(true); }); }
        @JavascriptInterface public String watchState() { return Watch.state(MainActivity.this); }
        @JavascriptInterface public String watchData() { return Watch.data(MainActivity.this); }
        @JavascriptInterface public void watchSet(String json) { Watch.set(MainActivity.this, json); }
        @JavascriptInterface public void watchOff() { Watch.off(MainActivity.this); }
        @JavascriptInterface public void watchRequest() { runOnUiThread(() -> { List<String> l = new ArrayList<>(); l.add(Manifest.permission.ACCESS_FINE_LOCATION); l.add(Manifest.permission.ACCESS_COARSE_LOCATION); if (Build.VERSION.SDK_INT >= 33) l.add(Manifest.permission.POST_NOTIFICATIONS); if (!ask(REQ_WATCH, l.toArray(new String[0]))) watch2(true); }); }
        @JavascriptInterface public void geoOff() { Places.off(MainActivity.this); }
        @JavascriptInterface public void geoRequest() { runOnUiThread(() -> { List<String> l = new ArrayList<>(); l.add(Manifest.permission.ACCESS_FINE_LOCATION); l.add(Manifest.permission.ACCESS_COARSE_LOCATION); if (Build.VERSION.SDK_INT >= 33) l.add(Manifest.permission.POST_NOTIFICATIONS); if (!ask(REQ_GEO, l.toArray(new String[0]))) geo2(true); }); }
        @JavascriptInterface public void saveFile(String name, String text) { runOnUiThread(() -> { csv = text; try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(name.endsWith(".json") ? "application/json" : name.endsWith(".gpx") ? "application/gpx+xml" : "text/csv").putExtra(Intent.EXTRA_TITLE, name), REQ_SAVE); } catch (Exception e) { csv = null; msg("file", "Auf diesem Handy lässt sich keine Datei speichern."); } }); }
        @JavascriptInterface public void saveClips(String name, String list) { runOnUiThread(() -> { clips = list; try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/zip").putExtra(Intent.EXTRA_TITLE, name), REQ_ZIP); } catch (Exception e) { clips = null; msg("file", "Auf diesem Handy lässt sich keine Datei speichern."); } }); }
        /** Sport: k ist die Sportart; leer setzt eine unterbrochene Aufzeichnung fort */
        @JavascriptInterface public void sportStart(String k) { runOnUiThread(() -> { ride = k; List<String> l = new ArrayList<>(); l.add(Manifest.permission.ACCESS_FINE_LOCATION); l.add(Manifest.permission.ACCESS_COARSE_LOCATION); if (Build.VERSION.SDK_INT >= 33) l.add(Manifest.permission.POST_NOTIFICATIONS); if (!ask(REQ_RIDE, l.toArray(new String[0]))) ride(); }); }
        @JavascriptInterface public void sportAgain() { sportStart(""); }
        @JavascriptInterface public String sportState() { return RideService.state(MainActivity.this); }
        @JavascriptInterface public String sportPoints(String id, int from) { return RideService.points(MainActivity.this, id, from); }
        @JavascriptInterface public void sportPause(boolean p) { if (RideService.running()) RideService.go(MainActivity.this, p ? "pause" : "nochmal"); }
        @JavascriptInterface public void sportStop() { if (RideService.running()) RideService.go(MainActivity.this, "ende"); else RideService.prefs(MainActivity.this).edit().putBoolean("end", true).commit(); }
        @JavascriptInterface public void sportClear() { if (!RideService.running()) RideService.prefs(MainActivity.this).edit().clear().commit(); }
        @JavascriptInterface public void sportDelete(String id) { File f = RideService.file(MainActivity.this, id); if (f != null && !(RideService.running() && id.equals(RideService.prefs(MainActivity.this).getString("id", "")))) f.delete(); }
        @JavascriptInterface public void keepOn(boolean y) { runOnUiThread(() -> { if (y) getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }); }
        /** Aktivitäten und Gewicht aus Health Connect; ask: von Hand angetippt, dann darf nach der Erlaubnis gefragt werden */
        @JavascriptInterface public void hcSport(boolean ask) { runOnUiThread(() -> { if (Build.VERSION.SDK_INT < 34) { if (ask) try { js("hc", new JSONObject().put("ok", false).put("msg", "Dafür braucht das Handy mindestens Android 14.")); } catch (Exception ignored) { } return; } if (!(ask && ask(REQ_HC, Workouts.ALL))) workouts(ask); }); }
        /** Meldungen der ING-App, gesammelt vom Zusatz */
        @JavascriptInterface public String bankState() { return Ing.state(MainActivity.this); }
        @JavascriptInterface public void bankDrop(String id) { Ing.drop(MainActivity.this, id); }
        @JavascriptInterface public void bankOpen() { runOnUiThread(() -> { try { startActivity(new Intent().setClassName(Ing.PKG, Ing.PKG + ".Main")); } catch (Exception e) { msg("file", "Der Zusatz ließ sich nicht öffnen."); } }); }
        @JavascriptInterface public boolean scanReady() { return Scans.installed(MainActivity.this); }
        @JavascriptInterface public boolean scanOpen() { return Scans.open(MainActivity.this); }
        @JavascriptInterface public boolean lens(String jpg) { try { return PhotoProvider.lens(MainActivity.this, android.util.Base64.decode(jpg, android.util.Base64.DEFAULT)); } catch (IllegalArgumentException e) { return false; } }
        @JavascriptInterface public void scanFetch() { Scans.fetch(o -> js("scan", o)); }
        @JavascriptInterface public void plant(String id, String key, String jpg) { byte[] b; try { b = android.util.Base64.decode(jpg, android.util.Base64.DEFAULT); } catch (IllegalArgumentException e) { return; } Scans.plant(id, key, b, o -> js("plant", o)); }
        /** Verschlüsseltes Päckchen an die Schaltzentrale */
        @JavascriptInterface public void fernSend(String id, String fach, String text) { Vermittler.send(id, fach, text, o -> js("fern", o)); }
        @JavascriptInterface public void lookup(String id, String url) { Scans.lookup(id, url, o -> js("lookup", o)); }
        @JavascriptInterface public void steps(int days) { if (Steps.has(MainActivity.this, Steps.AR) || Steps.has(MainActivity.this, Steps.HC)) Steps.read(MainActivity.this, Math.min(30, days), o -> js("steps", o)); }
        @JavascriptInterface public void stepsRequest() { runOnUiThread(() -> { if (!(Build.VERSION.SDK_INT >= 34 && ask(REQ_STEPS, Steps.HC))) steps2(); }); }
    }
}
