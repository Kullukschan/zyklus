package de.didi.familie;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.List;

/** Vergleicht den Fahrplan mit dem Standort. Gemessen wird nur zu geplanten Zeiten, etwa alle 20 Minuten. Koordinaten merkt sich die App nur bei unbekannten Orten, alles bleibt auf dem Handy und verfällt nach 14 Tagen. */
final class Watch {
    private static final long STEP = 20 * 60000L, KEEP = 14 * 86400000L, WAIT = 25000L;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("fahrplan", Context.MODE_PRIVATE); }
    private static boolean active(Context c) { return prefs(c).getBoolean("on", false) && Places.allowed(c); }
    static String state(Context c) { return "{\"on\":" + active(c) + "}"; }
    static String data(Context c) { return prefs(c).getString("m", "[]"); }
    static void on(Context c) { prefs(c).edit().putBoolean("on", true).commit(); next(c); }
    static void off(Context c) { prefs(c).edit().putBoolean("on", false).remove("m").remove("told").commit(); next(c); }
    static void set(Context c, String json) { if (json.equals(prefs(c).getString("plan", ""))) return; prefs(c).edit().putString("plan", json).commit(); next(c); }
    private static JSONObject plan(Context c) { try { return new JSONObject(prefs(c).getString("plan", "{}")); } catch (Exception e) { return new JSONObject(); } }

    /** Nächste Messung stellen: gleich im Anschluss oder zu Beginn der nächsten geplanten Zeit */
    static void next(Context c) {
        AlarmManager m = c.getSystemService(AlarmManager.class); PendingIntent p = PendingIntent.getBroadcast(c, 70, new Intent(c, WatchReceiver.class).setAction("messen"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (m == null) return; m.cancel(p); if (!active(c)) return; long now = System.currentTimeMillis(), at = Long.MAX_VALUE, last = prefs(c).getLong("last", 0); JSONArray w = plan(c).optJSONArray("win"); if (w == null) return;
        for (int i = 0; i < w.length(); i++) { JSONArray x = w.optJSONArray(i); if (x == null) continue; long a = x.optLong(0), b = x.optLong(1); if (b <= now) continue; long t = Math.max(Math.max(a, now + 5000), Math.min(last, now) + STEP); if (t <= b) at = Math.min(at, t); }
        if (at < Long.MAX_VALUE) m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
    }
    static void measure(Context c, Runnable end) {
        if (!active(c)) { end.run(); return; } prefs(c).edit().putLong("last", System.currentTimeMillis()).commit(); next(c);
        LocationManager m = c.getSystemService(LocationManager.class); Handler h = new Handler(Looper.getMainLooper()); boolean[] done = {false}; Location[] best = {null};
        LocationListener l = new LocationListener() {
            @Override public void onLocationChanged(Location x) { if (best[0] == null || x.getAccuracy() < best[0].getAccuracy()) best[0] = x; if (x.getAccuracy() <= 100) finish(); }
            @Override public void onStatusChanged(String p, int s, Bundle b) { }
            @Override public void onProviderEnabled(String p) { }
            @Override public void onProviderDisabled(String p) { }
            void finish() { if (done[0]) return; done[0] = true; try { m.removeUpdates(this); } catch (Exception ignored) { } try { store(c, best[0]); } finally { end.run(); } }
        };
        Runnable stop = () -> { if (done[0]) return; done[0] = true; try { m.removeUpdates(l); } catch (Exception ignored) { } try { store(c, best[0]); } finally { end.run(); } };
        boolean any = false;
        try { List<String> on = m.getProviders(true); for (String p : new String[]{Build.VERSION.SDK_INT >= 31 ? LocationManager.FUSED_PROVIDER : "", LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER}) if (on.contains(p)) { m.requestLocationUpdates(p, 0, 0, l, Looper.getMainLooper()); any = true; } } catch (SecurityException | IllegalArgumentException ignored) { }
        h.postDelayed(stop, any ? WAIT : 0);
    }
    private static synchronized void store(Context c, Location x) {
        try {
            long now = System.currentTimeMillis(); JSONObject e = new JSONObject().put("at", now), pl = plan(c); boolean good = x != null && x.getAccuracy() <= 400 && now - x.getTime() < 5 * 60000L;
            if (!good) e.put("x", 1); else {
                e.put("acc", Math.round(x.getAccuracy())); JSONArray P = pl.optJSONArray("pl"); double min = Double.MAX_VALUE; String id = null; float[] d = new float[1];
                for (int i = 0; P != null && i < P.length(); i++) { JSONObject p = P.getJSONObject(i); Location.distanceBetween(p.getDouble("lat"), p.getDouble("lon"), x.getLatitude(), x.getLongitude(), d); if (d[0] < min && d[0] <= p.optDouble("r", 200) + Math.min(x.getAccuracy(), 150)) { min = d[0]; id = p.getString("id"); } }
                if (id != null) e.put("p", id); else e.put("lat", x.getLatitude()).put("lon", x.getLongitude());
            }
            JSONArray a = new JSONArray(data(c)), n = new JSONArray(); for (int i = 0; i < a.length(); i++) if (now - a.getJSONObject(i).getLong("at") < KEEP) n.put(a.getJSONObject(i)); n.put(e);
            prefs(c).edit().putString("m", n.toString()).commit(); if (good) judge(c, pl, n, e, now);
        } catch (Exception ignored) { }
    }
    /** Nachfragen, wenn zwei Messungen hintereinander nicht zum Plan passen. Je geplantem Halt und je unbekanntem Ort nur einmal. */
    private static void judge(Context c, JSONObject pl, JSONArray n, JSONObject e, long now) throws Exception {
        JSONObject old = null; for (int i = n.length() - 2; i >= 0 && old == null; i--) { JSONObject o = n.getJSONObject(i); if (now - o.getLong("at") > 50 * 60000L) break; if (!o.has("x")) old = o; } if (old == null) return;
        JSONArray S = pl.optJSONArray("st");
        for (int i = 0; S != null && i < S.length(); i++) {
            JSONObject s = S.getJSONObject(i); long a = s.getLong("a") + 10 * 60000L, b = s.getLong("b") - 5 * 60000L; if (now < a || now > b || old.getLong("at") < a) continue; String p = s.getString("p"); boolean was = false;
            for (int j = 0; j < n.length(); j++) { JSONObject o = n.getJSONObject(j); if (o.getLong("at") >= a && p.equals(o.optString("p"))) was = true; }
            if (!was) { tell(c, "s" + s.getString("k"), "Nicht bei " + s.getString("n") + "?", "Laut Fahrplan wärst du jetzt dort, dein Handy ist aber woanders. Tippe, um den Tag zu berichtigen.", now); return; }
        }
        if (e.has("lat") && old.has("lat") && now - old.getLong("at") >= 14 * 60000L) { float[] d = new float[1]; Location.distanceBetween(e.getDouble("lat"), e.getDouble("lon"), old.getDouble("lat"), old.getDouble("lon"), d); if (d[0] < 300) tell(c, "o" + now / 86400000L + "|" + Math.round(e.getDouble("lat") * 200) + "|" + Math.round(e.getDouble("lon") * 200), "Arbeitest du gerade woanders?", "Dieser Ort ist keine eingetragene Tätigkeitsstätte. Tippe, um ihn einzutragen.", now); }
    }
    private static void tell(Context c, String key, String title, String text, long now) throws Exception {
        JSONObject t = new JSONObject(prefs(c).getString("told", "{}")), k = new JSONObject(); if (t.has(key)) return; for (java.util.Iterator<String> i = t.keys(); i.hasNext(); ) { String x = i.next(); if (now - t.getLong(x) < KEEP) k.put(x, t.getLong(x)); } prefs(c).edit().putString("told", k.put(key, now).toString()).commit();
        NotificationManager m = c.getSystemService(NotificationManager.class); m.createNotificationChannel(new NotificationChannel(Places.CH, "Arbeitszeit", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent open = PendingIntent.getActivity(c, 41, new Intent(c, MainActivity.class).setAction("fahrplan").putExtra("go", "mehr:arbeit").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        m.notify(41, new Notification.Builder(c, Places.CH).setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text)).setContentIntent(open).setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).build());
    }
}
