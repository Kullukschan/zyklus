package de.didi.familie;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.location.LocationRequest;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;

/** Zeitachse: misst den Standort im Hintergrund, solange es eingeschaltet ist. Schreibt nur Punkte „Zeit,Breite,Länge,Genauigkeit“ in eine Datei der App. Was davon ein Aufenthalt war, rechnet zeitachse.js aus und löscht die Punkte danach mit drop().
    sparsam: eine Messung alle 15 Minuten, nach einer Bewegung alle 5. genau: dazu läuft unterwegs TrackService. */
final class Track {
    private static final long REST = 15 * 60000L, HOLE = 45 * 60000L, MOVE = 5 * 60000L, WAIT = 25000L, MAX = 6000000L; private static final Object LOCK = new Object();

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("spur", Context.MODE_PRIVATE); }
    static String mode(Context c) { return prefs(c).getString("mode", "aus"); }
    static boolean active(Context c) { return !"aus".equals(mode(c)) && Places.allowed(c); }
    static boolean exact(Context c) { return "genau".equals(mode(c)) && Places.allowed(c); }
    private static File file(Context c) { return new File(c.getFilesDir(), "spur.csv"); }
    static String state(Context c) {
        LocationManager m = c.getSystemService(LocationManager.class); boolean on = m != null && (Build.VERSION.SDK_INT >= 28 ? m.isLocationEnabled() : m.isProviderEnabled(LocationManager.NETWORK_PROVIDER) || m.isProviderEnabled(LocationManager.GPS_PROVIDER));
        try { return new JSONObject().put("mode", mode(c)).put("allowed", Places.allowed(c)).put("off", !on).put("last", prefs(c).getLong("last", 0)).put("sleep", new JSONArray(prefs(c).getString("sleep", "[]"))).toString(); } catch (Exception e) { return "{}"; }
    }
    static void set(Context c, String mode) { prefs(c).edit().putString("mode", "genau".equals(mode) || "sparsam".equals(mode) ? mode : "aus").putBoolean("moved", true).putLong("tried", 0).commit(); start(c); }
    /** Gilt sofort, auch wenn die Oberfläche es gleich danach abfragt */
    static void off(Context c) { prefs(c).edit().putString("mode", "aus").commit(); new Handler(Looper.getMainLooper()).post(() -> start(c)); }
    /** Nach dem Einschalten, dem Öffnen der App und einem Neustart des Handys */
    static void start(Context c) { next(c); TrackService.check(c); }

    static void next(Context c) {
        AlarmManager m = c.getSystemService(AlarmManager.class); if (m == null) return; PendingIntent p = PendingIntent.getBroadcast(c, 71, new Intent(c, TrackReceiver.class).setAction("spur"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        m.cancel(p); if (!active(c)) return; long now = System.currentTimeMillis(), tried = Math.min(now, prefs(c).getLong("tried", 0));
        long at = Math.max(now + 2000, tried + (prefs(c).getBoolean("moved", false) || exact(c) ? MOVE : REST));
        // Nur nach einem genauen Alarm darf TrackService aus dem Hintergrund wieder starten, wenn das Handy ihn beendet hat
        if (exact(c)) try { m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p); return; } catch (SecurityException ignored) { }
        m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
    }
    /** Merkt sich Zeiten, in denen das Handy die App nicht messen ließ (angehalten oder ausgeschaltet), damit die Zeitachse die Lücke erklären kann: [[von, bis], …] */
    private static void slept(Context c) {
        long now = System.currentTimeMillis(), t = prefs(c).getLong("tried", 0); if (t <= 0 || now - t < HOLE) return;
        try { JSONArray a = new JSONArray(prefs(c).getString("sleep", "[]")), b = new JSONArray(); for (int i = Math.max(0, a.length() - 59); i < a.length(); i++) b.put(a.get(i)); b.put(new JSONArray().put(t).put(now)); prefs(c).edit().putString("sleep", b.toString()).commit(); } catch (Exception ignored) { }
    }
    /** Eine Messung. Sparsam fragt es zuerst Netz und Dienste des Handys, GPS nur, wenn es nichts anderes gibt. */
    static void measure(Context c, Runnable end) {
        if (!active(c)) { end.run(); return; } slept(c); prefs(c).edit().putLong("tried", System.currentTimeMillis()).commit(); next(c);
        LocationManager m = c.getSystemService(LocationManager.class); Handler h = new Handler(Looper.getMainLooper()); boolean[] done = {false}; Location[] best = {null}; LocationListener[] me = {null};
        Runnable stop = () -> { if (done[0]) return; done[0] = true; try { m.removeUpdates(me[0]); } catch (Exception ignored) { } try { if (best[0] != null) point(c, best[0]); } finally { TrackService.check(c); end.run(); } };
        LocationListener l = me[0] = new LocationListener() {
            @Override public void onLocationChanged(Location x) { if (age(x) > 120000 || !x.hasAccuracy()) return; if (best[0] == null || x.getAccuracy() < best[0].getAccuracy()) best[0] = x; if (x.getAccuracy() <= 60) stop.run(); }
            @Override public void onStatusChanged(String p, int s, Bundle b) { }
            @Override public void onProviderEnabled(String p) { }
            @Override public void onProviderDisabled(String p) { }
        };
        boolean any = false;
        try {
            List<String> on = m.getProviders(true); boolean fused = Build.VERSION.SDK_INT >= 31 && on.contains(LocationManager.FUSED_PROVIDER);
            if (fused) { m.requestLocationUpdates(LocationManager.FUSED_PROVIDER, new LocationRequest.Builder(1000).setQuality(exact(c) ? LocationRequest.QUALITY_HIGH_ACCURACY : LocationRequest.QUALITY_BALANCED_POWER_ACCURACY).setDurationMillis(WAIT).build(), c.getMainExecutor(), l); any = true; }
            if (on.contains(LocationManager.NETWORK_PROVIDER)) { m.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 0, 0, l, Looper.getMainLooper()); any = true; }
            if (on.contains(LocationManager.GPS_PROVIDER) && (!any || exact(c))) { m.requestLocationUpdates(LocationManager.GPS_PROVIDER, 0, 0, l, Looper.getMainLooper()); any = true; }
        } catch (SecurityException | IllegalArgumentException ignored) { }
        h.postDelayed(stop, any ? WAIT : 0);
    }
    static long age(Location l) { return Math.max(0, (SystemClock.elapsedRealtimeNanos() - l.getElapsedRealtimeNanos()) / 1000000); }

    /** Punkt anhängen und merken, ob sich das Handy bewegt hat. @return true bei Bewegung */
    static boolean point(Context c, Location l) {
        if (!active(c) || !l.hasAccuracy() || l.getAccuracy() > 500) return false; long at = System.currentTimeMillis() - age(l); SharedPreferences p = prefs(c); boolean moved = false;
        synchronized (LOCK) {
            if (at <= p.getLong("last", 0) && System.currentTimeMillis() >= p.getLong("last", 0)) return false;
            if (p.contains("la")) { float[] d = new float[1]; Location.distanceBetween(Double.longBitsToDouble(p.getLong("la", 0)), Double.longBitsToDouble(p.getLong("lo", 0)), l.getLatitude(), l.getLongitude(), d); moved = d[0] > 100 + Math.min(300, l.getAccuracy()); }
            SharedPreferences.Editor e = p.edit().putLong("last", at).putBoolean("moved", moved);
            if (moved || !p.contains("la")) e.putLong("la", Double.doubleToLongBits(l.getLatitude())).putLong("lo", Double.doubleToLongBits(l.getLongitude())).putLong("movedAt", System.currentTimeMillis()); e.commit();
            File f = file(c); if (f.length() > MAX) return moved;
            try (FileOutputStream o = new FileOutputStream(f, true)) { o.write(String.format(Locale.US, "%d,%.6f,%.6f,%.0f\n", at, l.getLatitude(), l.getLongitude(), l.getAccuracy()).getBytes(StandardCharsets.UTF_8)); } catch (Exception ignored) { }
        }
        return moved;
    }
    static String data(Context c) {
        synchronized (LOCK) { StringBuilder b = new StringBuilder(); File f = file(c); if (!f.exists()) return ""; try (BufferedReader r = new BufferedReader(new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8))) { String l; while ((l = r.readLine()) != null) b.append(l).append('\n'); } catch (Exception e) { return ""; } return b.toString(); }
    }
    /** Punkte vor diesem Zeitpunkt löschen. Erst daneben schreiben, dann tauschen, damit ein Abbruch nichts zerstört. */
    static void drop(Context c, long before) {
        synchronized (LOCK) {
            File f = file(c), n = new File(c.getFilesDir(), "spur.neu"); if (!f.exists()) return;
            try (BufferedReader r = new BufferedReader(new InputStreamReader(new FileInputStream(f), StandardCharsets.UTF_8)); FileOutputStream o = new FileOutputStream(n)) { String l; while ((l = r.readLine()) != null) { int i = l.indexOf(','); long at; try { at = Long.parseLong(l.substring(0, Math.max(0, i))); } catch (NumberFormatException e) { continue; } if (at >= before) o.write((l + "\n").getBytes(StandardCharsets.UTF_8)); } } catch (Exception e) { n.delete(); return; }
            if (!n.renameTo(f)) n.delete();
        }
    }
}
