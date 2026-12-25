package de.didi.familie;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** Zeichnet Sport mit GPS und Luftdruck auf, auch bei ausgeschaltetem Bildschirm. Schreibt jeden Punkt sofort in eine Datei der App; ausgewertet wird in sport.js. */
public class RideService extends Service implements LocationListener, SensorEventListener {
    private static final String CH = "sport"; private static final int NOTE = 11;
    private static volatile boolean on; private static volatile boolean paused;
    private File file; private PowerManager.WakeLock wl; private LocationManager lm; private SensorManager sm;
    private double alt; private int alts; private Location anchor; private double dist; private float speed; private long told; private String name = "Sport";

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("sport", Context.MODE_PRIVATE); }
    static File file(Context c, String id) { return id != null && id.matches("\\d{10,14}") ? new File(new File(c.getFilesDir(), "sport"), id + ".csv") : null; }
    static String name(String k) { return "rad".equals(k) ? "Radfahren" : "ebike".equals(k) ? "E-Bike" : "lauf".equals(k) ? "Laufen" : "geh".equals(k) ? "Gehen" : "wander".equals(k) ? "Wandern" : "Sport"; }

    static String state(Context c) {
        SharedPreferences p = prefs(c); String id = p.getString("id", null); JSONObject o = new JSONObject(); if (id == null) return "{}";
        LocationManager m = c.getSystemService(LocationManager.class);
        try { o.put("id", id).put("kind", p.getString("kind", "rad")).put("running", on).put("paused", paused).put("ended", p.getBoolean("end", false)).put("off", m == null || !m.isProviderEnabled(LocationManager.GPS_PROVIDER)); } catch (Exception ignored) { }
        return o.toString();
    }
    static void begin(Context c, String kind) { prefs(c).edit().putString("id", String.valueOf(System.currentTimeMillis())).putString("kind", kind).putBoolean("end", false).putBoolean("pause", false).commit(); go(c, "los"); }
    static void go(Context c, String what) { c.startForegroundService(new Intent(c, RideService.class).setAction(what)); }
    static boolean running() { return on; }
    /** höchstens 4000 Zeilen ab der angegebenen, damit auch lange Touren in Stücken gelesen werden können */
    static String points(Context c, String id, int from) {
        JSONArray a = new JSONArray(); File f = file(c, id); if (f == null || !f.exists()) return "[]";
        try (BufferedReader r = new BufferedReader(new InputStreamReader(new java.io.FileInputStream(f), StandardCharsets.UTF_8))) { String l; int i = 0; while ((l = r.readLine()) != null && a.length() < 4000) { if (i++ >= from) a.put(l); } } catch (Exception ignored) { }
        return a.toString();
    }

    @Override public int onStartCommand(Intent i, int flags, int sid) {
        String id = prefs(this).getString("id", null), what = i == null ? "weiter" : String.valueOf(i.getAction());
        if (!on) {
            NotificationManager nm = getSystemService(NotificationManager.class); nm.createNotificationChannel(new NotificationChannel(CH, "Sport aufzeichnen", NotificationManager.IMPORTANCE_LOW));
            name = name(prefs(this).getString("kind", ""));
            // Nach einem Neustart im Hintergrund kann Android den Standort verweigern. Dann bietet die App das Fortsetzen an.
            try { if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE, note(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION); else startForeground(NOTE, note()); } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
            if (id == null || prefs(this).getBoolean("end", false) || "ende".equals(what)) { if (id != null) prefs(this).edit().putBoolean("end", true).commit(); quit(); return START_NOT_STICKY; }
            file = file(this, id); file.getParentFile().mkdirs(); boolean old = file.length() > 0; on = true; paused = prefs(this).getBoolean("pause", false) && !"nochmal".equals(what);
            wl = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "familie:sport"); wl.acquire(24 * 3600000L);
            lm = getSystemService(LocationManager.class); sm = (SensorManager) getSystemService(SENSOR_SERVICE);
            if (old && !paused) { long t = System.currentTimeMillis(); if (prefs(this).getBoolean("pause", false)) write("R," + t); else { write("P," + (t - 1)); write("R," + t); } prefs(this).edit().putBoolean("pause", false).commit(); }
            if (!paused) listen(); tell(true); return START_STICKY;
        }
        if ("ende".equals(what)) { prefs(this).edit().putBoolean("end", true).commit(); quit(); return START_NOT_STICKY; }
        if ("pause".equals(what) && !paused) { paused = true; prefs(this).edit().putBoolean("pause", true).commit(); deaf(); write("P," + System.currentTimeMillis()); }
        if ("nochmal".equals(what) && paused) { paused = false; prefs(this).edit().putBoolean("pause", false).commit(); write("R," + System.currentTimeMillis()); listen(); }
        tell(true); return START_STICKY;
    }
    private void listen() {
        anchor = null; alts = 0; alt = 0;
        try { lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000, 0, this, Looper.getMainLooper()); } catch (SecurityException | IllegalArgumentException ignored) { }
        Sensor p = sm.getDefaultSensor(Sensor.TYPE_PRESSURE); if (p != null) sm.registerListener(this, p, 200000);
    }
    private void deaf() { if (lm != null) lm.removeUpdates(this); if (sm != null) sm.unregisterListener(this); speed = 0; }

    @Override public void onSensorChanged(SensorEvent e) { float p = e.values[0]; if (p > 300 && p < 1200) { alt += SensorManager.getAltitude(SensorManager.PRESSURE_STANDARD_ATMOSPHERE, p); alts++; } }
    @Override public void onAccuracyChanged(Sensor s, int a) { }
    @Override public void onLocationChanged(Location l) {
        if (!on || paused) return; boolean v = Build.VERSION.SDK_INT >= 26 && l.hasVerticalAccuracy();
        String baro = alts > 0 ? n(alt / alts, 2) : ""; alt = 0; alts = 0;
        long at = System.currentTimeMillis() - Math.max(0, (android.os.SystemClock.elapsedRealtimeNanos() - l.getElapsedRealtimeNanos()) / 1000000);
        write(at + "," + n(l.getLatitude(), 6) + "," + n(l.getLongitude(), 6) + "," + (l.hasAccuracy() ? n(l.getAccuracy(), 1) : "") + "," + (l.hasAltitude() ? n(l.getAltitude(), 1) : "") + "," + (l.hasSpeed() ? n(l.getSpeed(), 2) : "") + "," + baro + "," + (v ? n(l.getVerticalAccuracyMeters(), 1) : ""));
        // Nur für die Anzeige in der Benachrichtigung; das genaue Ergebnis rechnet die App
        if (l.hasAccuracy() && l.getAccuracy() <= 35) { speed = l.hasSpeed() ? l.getSpeed() : 0; if (anchor == null) anchor = l; else { float d = anchor.distanceTo(l); if (d >= 5 && (speed >= .6 || !l.hasSpeed() || d > 25)) { dist += d; anchor = l; } } }
        tell(false);
    }
    @Override public void onStatusChanged(String p, int s, Bundle b) { }
    @Override public void onProviderEnabled(String p) { }
    @Override public void onProviderDisabled(String p) { }
    private static String n(double x, int d) { return String.format(Locale.US, "%." + d + "f", x); }
    private synchronized void write(String l) { try (FileOutputStream o = new FileOutputStream(file, true)) { o.write((l + "\n").getBytes(StandardCharsets.UTF_8)); } catch (Exception ignored) { } }

    private void tell(boolean now) { long t = System.currentTimeMillis(); if (!now && t - told < 5000) return; told = t; getSystemService(NotificationManager.class).notify(NOTE, note()); }
    private PendingIntent act(int n, String a) { return PendingIntent.getForegroundService(this, n, new Intent(this, RideService.class).setAction(a), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }
    private Notification note() {
        PendingIntent open = PendingIntent.getActivity(this, 30, new Intent(this, MainActivity.class).putExtra("go", "mehr:sport"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CH).setSmallIcon(R.drawable.ic_note).setContentTitle(name + (paused ? ", Pause" : "")).setContentText(paused ? "Angehalten" : "Etwa " + String.format(Locale.GERMANY, "%.1f km, %.0f km/h", dist / 1000, speed * 3.6)).setOngoing(true).setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_PUBLIC).setContentIntent(open)
                .addAction(new Notification.Action.Builder(null, paused ? "Weiter" : "Pause", paused ? act(31, "nochmal") : act(32, "pause")).build()).addAction(new Notification.Action.Builder(null, "Beenden", act(33, "ende")).build()).build();
    }
    private void quit() { deaf(); on = false; paused = false; if (wl != null && wl.isHeld()) wl.release(); stopForeground(true); stopSelf(); }
    @Override public void onDestroy() { if (on) { deaf(); on = false; if (wl != null && wl.isHeld()) wl.release(); } super.onDestroy(); }
    @Override public IBinder onBind(Intent i) { return null; }
}
