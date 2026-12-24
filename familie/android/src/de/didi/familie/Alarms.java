package de.didi.familie;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

/** Stellt den Wecker beim System. Er klingelt unabhängig davon, ob die Schlafmessung noch läuft. */
final class Alarms {
    static final String CH_ALARM = "wecker", CH_SLEEP = "schlaf";

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("wecker", Context.MODE_PRIVATE); }
    static long wake(Context c) { return prefs(c).getLong("wake", 0); }

    private static PendingIntent fire(Context c) {
        return PendingIntent.getBroadcast(c, 1, new Intent(c, AlarmReceiver.class).setAction("wecken"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    static PendingIntent open(Context c) {
        return PendingIntent.getActivity(c, 2, new Intent(c, MainActivity.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    /** @return false, wenn das System den Wecker nicht annimmt */
    static boolean set(Context c, long at) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (at <= 0) { am.cancel(fire(c)); prefs(c).edit().remove("wake").commit(); return true; }
        if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) return false;
        try { am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, open(c)), fire(c)); } catch (SecurityException e) { return false; }
        prefs(c).edit().putLong("wake", at).commit();
        return true;
    }
    /** nach Neustart oder Aktualisierung neu stellen; knapp Verpasstes sofort nachholen */
    static void restore(Context c) {
        long w = wake(c), now = System.currentTimeMillis();
        if (w <= 0) return;
        if (w > now) set(c, w); else if (now - w < 30 * 60000L) set(c, now + 3000); else set(c, 0);
    }
    static void channels(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel a = new NotificationChannel(CH_ALARM, "Wecker", NotificationManager.IMPORTANCE_HIGH);
        a.setSound(null, null); a.enableVibration(false); a.setBypassDnd(true); a.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        NotificationChannel s = new NotificationChannel(CH_SLEEP, "Schlafmessung", NotificationManager.IMPORTANCE_LOW);
        nm.createNotificationChannel(a); nm.createNotificationChannel(s);
    }
}
