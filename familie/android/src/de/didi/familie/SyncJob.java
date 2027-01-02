package de.didi.familie;

import android.app.job.JobParameters;
import android.app.job.JobService;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Gleicht im Hintergrund mit dem Google-Teil ab, mit derselben Oberfläche wie sonst, nur unsichtbar. So kennt das Handy auch Erinnerungen, die ein anderes Gerät eingetragen hat. */
public class SyncJob extends JobService {
    private final Handler h = new Handler(Looper.getMainLooper()); private WebView web; private JobParameters job; private static SyncJob live;
    /** Die App wird geöffnet: Sonst schrieben zwei Oberflächen in denselben Speicher */
    static void quit() { if (live != null) live.end(); }

    @Override public boolean onStartJob(JobParameters p) {
        if (job != null) return false; // der andere Abgleich läuft noch
        Track.start(this); job = p; MainActivity a = MainActivity.live;
        if (a != null) { if (!a.background()) { job = null; Reminders.tick(this, true); return false; } h.postDelayed(this::end, 25000); return true; }
        live = this;
        try {
            web = new WebView(getApplicationContext()); web.getSettings().setJavaScriptEnabled(true); web.getSettings().setDomStorageEnabled(true); web.getSettings().setAllowFileAccess(false); web.getSettings().setAllowContentAccess(false);
            web.setWebViewClient(new WebViewClient() {
                @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return MainActivity.HOST.equals(r.getUrl().getHost()) ? MainActivity.local(SyncJob.this, r) : null; }
                @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
                @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { end(); return true; }
            });
            web.addJavascriptInterface(new Bridge(), "FamNative"); web.loadUrl("https://" + MainActivity.HOST + "/familie/index.html#bg");
        } catch (Exception e) { end(); return false; }
        h.postDelayed(this::end, 60000); return true;
    }
    @Override public boolean onStopJob(JobParameters p) { if (p.getJobId() == (job == null ? -1 : job.getJobId())) { job = null; close(); } return false; }
    private void close() { if (live == this) live = null; h.removeCallbacksAndMessages(null); WebView w = web; web = null; if (w != null) w.destroy(); }
    /** Danach steht fest, was noch offen ist */
    private void end() { JobParameters p = job; job = null; close(); if (p == null) return; Reminders.tick(this, true); jobFinished(p, false); }

    final class Bridge {
        @JavascriptInterface public void remind(String list) { Reminders.set(SyncJob.this, list, false); }
        @JavascriptInterface public String nights() { return Nights.list(SyncJob.this, SleepService.running).toString(); }
        @JavascriptInterface public String night(String id) { return Nights.epochs(Nights.dir(SyncJob.this, id)).toString(); }
        @JavascriptInterface public String trackState() { return Track.state(SyncJob.this); }
        @JavascriptInterface public String trackData() { return Track.data(SyncJob.this); }
        @JavascriptInterface public void trackDrop(double before) { Track.drop(SyncJob.this, (long) before); }
        @JavascriptInterface public void trackSet(String mode) { if ("aus".equals(mode)) Track.off(getApplicationContext()); } // einschalten geht nur bei geöffneter App
        @JavascriptInterface public String watchState() { return Watch.state(SyncJob.this); }
        @JavascriptInterface public String watchData() { return Watch.data(SyncJob.this); }
        @JavascriptInterface public void steps(int days) { if (Steps.has(SyncJob.this, Steps.AR) || Steps.has(SyncJob.this, Steps.HC)) Steps.read(SyncJob.this, Math.min(30, days), o -> h.post(() -> { if (web != null) web.evaluateJavascript("window.__onNative&&window.__onNative(\"steps\"," + o + ")", null); })); }
        /** Album für die Sicherung über OneDrive, siehe Album.java. Vor Android 10 liefert albumCan false. */
        @JavascriptInterface public boolean albumCan() { return Album.can(); }
        @JavascriptInterface public String albumList() { return Album.list(SyncJob.this); }
        @JavascriptInterface public boolean albumDelete(String name) { return Album.delete(SyncJob.this, name); }
        @JavascriptInterface public boolean albumClip(String name, String id, String f) { java.io.File d = Nights.dir(SyncJob.this, id); return d != null && f != null && f.matches("\\d+\\.wav") && Album.clip(SyncJob.this, name, new java.io.File(d, f)); }
        @JavascriptInterface public boolean albumData(String name, String b64) { try { return Album.data(SyncJob.this, name, android.util.Base64.decode(b64, android.util.Base64.DEFAULT)); } catch (Exception e) { return false; } }
        @JavascriptInterface public void bgDone() { h.post(SyncJob.this::end); }
    }
}
