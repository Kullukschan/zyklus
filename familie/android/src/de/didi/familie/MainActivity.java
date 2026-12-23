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
    static final int REQ_SLEEP = 1, REQ_STEPS = 2, REQ_FILE = 3, REQ_ANY = 4, REQ_PHOTO = 5;
    private WebView web; private ValueCallback<Uri[]> chooser; private JSONObject pending;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        Alarms.channels(this); Alarms.restore(this); Nights.cleanup(this); if (b == null) PhotoProvider.file(this).delete(); if (Steps.has(this, Steps.AR)) Steps.schedule(this);
        web = new WebView(this); WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setMediaPlaybackRequiresUserGesture(true);
        web.setWebViewClient(new WebViewClient() {
            // Android beendet die Anzeige bei knappem Speicher. Ohne diese Behandlung würde die ganze App samt Schlafmessung enden.
            @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) {
                if (v == web) { drop(); long now = android.os.SystemClock.elapsedRealtime(); if (visible && now - gone > 10000) { gone = now; recreate(); } else finish(); }
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return HOST.equals(r.getUrl().getHost()) ? local(r) : null; }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { if (HOST.equals(r.getUrl().getHost())) return false; view(r.getUrl()); return true; }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (chooser != null) chooser.onReceiveValue(null); chooser = cb;
                String[] t = p.getAcceptTypes(); boolean img = t != null && t.length > 0 && t[0] != null && t[0].startsWith("image/");
                if (img && p.isCaptureEnabled()) try { startActivityForResult(PhotoProvider.camera(MainActivity.this), REQ_PHOTO); return true; } catch (Exception ignored) { } // keine Kamera-App: Datei wählen
                try { startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(img ? "image/*" : "*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE), REQ_FILE); } catch (Exception e) { chooser = null; return false; } return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "FamNative");
        web.setOnApplyWindowInsetsListener((v, in) -> { // ab Android 15 zeichnen Apps unter die Systemleisten
            if (Build.VERSION.SDK_INT >= 30) { android.graphics.Insets i = in.getInsets(android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.ime()); v.setPadding(0, 0, 0, 0); ((android.view.View) v.getParent()).setPadding(i.left, i.top, i.right, i.bottom); return android.view.WindowInsets.CONSUMED; } return in; });
        android.widget.FrameLayout f = new android.widget.FrameLayout(this); f.setBackgroundColor(android.graphics.Color.parseColor("#14423f")); f.addView(web); setContentView(f);
        web.loadUrl("https://" + HOST + "/familie/index.html");
    }

    private WebResourceResponse local(WebResourceRequest r) {
        String p = r.getUrl().getPath(); if (p == null || p.contains("..")) return miss();
        try {
            if (p.startsWith("/native/clip/")) {
                String[] a = p.split("/"); File d = a.length == 5 ? Nights.dir(this, a[3]) : null; if (d == null || !a[4].matches("\\d+\\.wav")) return miss();
                File f = new File(d, a[4]); if (!f.exists()) return miss();
                long len = f.length(), from = 0; String range = r.getRequestHeaders().get("Range"); InputStream in = new FileInputStream(f); Map<String, String> h = new HashMap<>(); h.put("Accept-Ranges", "bytes");
                if (range != null && range.matches("bytes=\\d+-\\d*")) { from = Math.min(len - 1, Long.parseLong(range.substring(6, range.indexOf('-')))); long k = from; while (k > 0) { long x = in.skip(k); if (x <= 0) break; k -= x; } h.put("Content-Range", "bytes " + from + "-" + (len - 1) + "/" + len); }
                h.put("Content-Length", String.valueOf(len - from));
                return new WebResourceResponse("audio/wav", null, range == null ? 200 : 206, range == null ? "OK" : "Partial Content", h, in);
            }
            String m = p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "application/javascript" : p.endsWith(".css") ? "text/css" : p.endsWith(".png") ? "image/png" : "application/json";
            return new WebResourceResponse(m, "utf-8", getAssets().open("web" + p));
        } catch (Exception e) { return miss(); }
    }
    private static WebResourceResponse miss() { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), new ByteArrayInputStream(new byte[0])); }
    private boolean view(Uri u) { try { if ("https".equals(u.getScheme())) { startActivity(new Intent(Intent.ACTION_VIEW, u)); return true; } } catch (Exception ignored) { } return false; }
    private void js(String what, JSONObject o) { runOnUiThread(() -> { if (web != null) web.evaluateJavascript("window.__onNative&&window.__onNative(" + JSONObject.quote(what) + "," + (o == null ? "null" : o.toString().replace("\u2028", "").replace("\u2029", "")) + ")", null); }); }
    private void msg(String what, String t) { try { js(what, new JSONObject().put("msg", t)); } catch (Exception ignored) { } }

    private boolean visible; private static long gone = -10000;
    private void drop() { WebView w = web; web = null; if (w == null) return; ((android.view.ViewGroup) w.getParent()).removeView(w); w.destroy(); }
    @Override protected void onResume() { super.onResume(); visible = true; if (web == null) return; web.onResume(); web.evaluateJavascript("window.__onResume&&window.__onResume()", null); }
    @Override protected void onPause() { visible = false; if (web != null) web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { drop(); super.onDestroy(); }
    @Override public void onBackPressed() { if (web == null) { finish(); return; } web.evaluateJavascript("(window.__onBack&&window.__onBack())?'1':'0'", v -> { if (!"\"1\"".equals(v)) moveTaskToBack(true); }); }
    @Override protected void onActivityResult(int q, int r, Intent d) { super.onActivityResult(q, r, d); if ((q != REQ_FILE && q != REQ_PHOTO) || chooser == null) return;
        Uri[] u = null;
        if (r == RESULT_OK && q == REQ_PHOTO) { if (PhotoProvider.file(this).length() > 0) u = new Uri[]{PhotoProvider.URI}; }
        else if (r == RESULT_OK && d != null && d.getClipData() != null) { android.content.ClipData c = d.getClipData(); u = new Uri[c.getItemCount()]; for (int i = 0; i < u.length; i++) u[i] = c.getItemAt(i).getUri(); }
        else if (r == RESULT_OK && d != null && d.getData() != null) u = new Uri[]{d.getData()};
        chooser.onReceiveValue(u); chooser = null;
    }

    private boolean ask(int code, String... ps) { List<String> l = new ArrayList<>(); for (String p : ps) if (!Steps.has(this, p)) l.add(p); if (l.isEmpty()) return false; requestPermissions(l.toArray(new String[0]), code); return true; }
    @Override public void onRequestPermissionsResult(int code, String[] ps, int[] g) {
        super.onRequestPermissionsResult(code, ps, g);
        if (code == REQ_SLEEP) begin(); else if (code == REQ_STEPS) steps2(); else js("sleep", null);
    }
    private void begin() {
        JSONObject o = pending; pending = null; if (o == null) return;
        long wake = o.optLong("wake"); boolean ok = Alarms.set(this, wake > System.currentTimeMillis() ? wake : 0);
        if (!ok) { msg("sleep", "Der Wecker konnte nicht gestellt werden. Erlaube „Wecker und Erinnerungen“ in den App-Einstellungen."); return; }
        if (!Steps.has(this, Manifest.permission.RECORD_AUDIO)) { msg("sleep", wake > 0 ? "Ohne Mikrofon läuft keine Messung. Der Wecker ist aber gestellt." : "Ohne Mikrofon läuft keine Messung."); return; }
        try { startForegroundService(new Intent(this, SleepService.class).setAction("start").putExtra("win", o.optInt("win")).putExtra("snore", o.optBoolean("snore", true))); } catch (Exception e) { msg("sleep", "Die Messung konnte nicht starten." + (wake > 0 ? " Der Wecker ist gestellt." : "")); return; }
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
        @JavascriptInterface public boolean alarm(double at, int win) { return Alarms.set(MainActivity.this, (long) at); }
        @JavascriptInterface public void testAlarm() { AlarmManager am = (AlarmManager) getSystemService(ALARM_SERVICE);
            android.app.PendingIntent pi = android.app.PendingIntent.getForegroundService(MainActivity.this, 9, new Intent(MainActivity.this, AlarmService.class).setAction("klingeln"), android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE);
            try { am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + 10000, pi); } catch (SecurityException e) { msg("sleep", "Wecker sind für diese App nicht erlaubt."); } }
        @JavascriptInterface public void clockAlarm(int h, int m) { runOnUiThread(() -> { try { startActivity(new Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, h).putExtra(AlarmClock.EXTRA_MINUTES, m).putExtra(AlarmClock.EXTRA_MESSAGE, "Ersatzwecker Familie").putExtra(AlarmClock.EXTRA_SKIP_UI, false)); } catch (Exception e) { msg("sleep", "Die Uhr-App ließ sich nicht öffnen."); } }); }
        @JavascriptInterface public String setup() {
            try {
                NotificationManager nm = getSystemService(NotificationManager.class);
                return new JSONObject().put("notif", nm.areNotificationsEnabled()).put("mic", Steps.has(MainActivity.this, Manifest.permission.RECORD_AUDIO)).put("battery", ((PowerManager) getSystemService(POWER_SERVICE)).isIgnoringBatteryOptimizations(getPackageName()))
                        .put("full", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent()).toString();
            } catch (Exception e) { return "{}"; }
        }
        @JavascriptInterface public void fix(String k) { runOnUiThread(() -> {
            Uri pkg = Uri.parse("package:" + getPackageName()); List<Intent> l = new ArrayList<>();
            if ("mic".equals(k) && ask(REQ_ANY, Manifest.permission.RECORD_AUDIO) && shouldAsk(Manifest.permission.RECORD_AUDIO)) return;
            if ("notif".equals(k)) { if (Build.VERSION.SDK_INT >= 33 && ask(REQ_ANY, Manifest.permission.POST_NOTIFICATIONS) && shouldAsk(Manifest.permission.POST_NOTIFICATIONS)) return; l.add(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())); }
            if ("full".equals(k)) { l.add(new Intent("miui.intent.action.APP_PERM_EDITOR").setClassName("com.miui.securitycenter", "com.miui.permcenter.permissions.PermissionsEditorActivity").putExtra("extra_pkgname", getPackageName())); if (Build.VERSION.SDK_INT >= 34) l.add(0, new Intent("android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT", pkg)); }
            if ("battery".equals(k)) { l.add(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg)); }
            if ("auto".equals(k)) l.add(new Intent().setComponent(new ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")));
            l.add(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg));
            for (Intent i : l) try { startActivity(i); return; } catch (Exception ignored) { }
        }); }
        private boolean shouldAsk(String p) { boolean first = !getPreferences(0).getBoolean(p, false); getPreferences(0).edit().putBoolean(p, true).apply(); return first || shouldShowRequestPermissionRationale(p); }
        @JavascriptInterface public void steps(int days) { if (Steps.has(MainActivity.this, Steps.AR) || Steps.has(MainActivity.this, Steps.HC)) Steps.read(MainActivity.this, Math.min(30, days), o -> js("steps", o)); }
        @JavascriptInterface public void stepsRequest() { runOnUiThread(() -> { if (!(Build.VERSION.SDK_INT >= 34 && ask(REQ_STEPS, Steps.HC))) steps2(); }); }
    }
}
