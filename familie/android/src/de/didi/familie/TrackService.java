package de.didi.familie;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;

import java.util.List;

/** Zeitachse, Stufe „genau“: misst unterwegs etwa jede Minute. Steht das Handy zehn Minuten still, ruht das GPS, bis Track wieder eine Bewegung bemerkt. */
public class TrackService extends Service implements LocationListener {
    private static final String CH = "spur"; private static final int NOTE = 12; private static final long STILL = 10 * 60000L;
    private static TrackService live; private LocationManager lm; private boolean hearing;

    /** Starten, wecken oder beenden, je nach Einstellung. Verweigert Android den Start im Hintergrund, misst Track trotzdem weiter alle paar Minuten. */
    static void check(Context a) { Context c = a.getApplicationContext();
        if (!Track.exact(c)) { if (live != null) live.quit(); return; }
        if (live != null) { live.listen(); return; }
        try { c.startForegroundService(new Intent(c, TrackService.class)); } catch (Exception ignored) { }
    }
    @Override public int onStartCommand(Intent i, int flags, int id) {
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CH, "Orte aufzeichnen", NotificationManager.IMPORTANCE_LOW));
        try { if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE, note(), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION); else startForeground(NOTE, note()); } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
        if (!Track.exact(this)) { quit(); return START_NOT_STICKY; }
        live = this; if (lm == null) lm = getSystemService(LocationManager.class); listen(); return START_STICKY;
    }
    private boolean still() { return System.currentTimeMillis() - Track.prefs(this).getLong("movedAt", 0) > STILL; }
    private void listen() {
        if (hearing || lm == null || still()) return;
        try { List<String> on = lm.getProviders(true); String p = Build.VERSION.SDK_INT >= 31 && on.contains(LocationManager.FUSED_PROVIDER) ? LocationManager.FUSED_PROVIDER : LocationManager.GPS_PROVIDER; lm.requestLocationUpdates(p, 60000, 0, this, Looper.getMainLooper()); hearing = true; } catch (SecurityException | IllegalArgumentException ignored) { }
    }
    private void deaf() { if (lm != null) lm.removeUpdates(this); hearing = false; }
    @Override public void onLocationChanged(Location l) { if (Track.age(l) < 120000) Track.point(this, l); if (!Track.exact(this)) quit(); else if (still()) deaf(); }
    @Override public void onStatusChanged(String p, int s, Bundle b) { }
    @Override public void onProviderEnabled(String p) { }
    @Override public void onProviderDisabled(String p) { }
    private Notification note() {
        PendingIntent open = PendingIntent.getActivity(this, 34, new Intent(this, MainActivity.class).putExtra("go", "mehr:zeitachse"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CH).setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle("Orte werden aufgezeichnet").setContentText("Ausschalten unter Mehr, Zeitachse").setOngoing(true).setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_PRIVATE).setContentIntent(open).build();
    }
    private void quit() { deaf(); live = null; stopForeground(true); stopSelf(); }
    @Override public void onDestroy() { deaf(); if (live == this) live = null; super.onDestroy(); }
    @Override public IBinder onBind(Intent i) { return null; }
}
