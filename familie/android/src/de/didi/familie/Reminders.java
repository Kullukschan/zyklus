package de.didi.familie;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Iterator;

/** Meldet Termine, To-dos und eigene Erinnerungen, auch bei geschlossener App. Die Zeitpunkte rechnet die Oberfläche aus. */
final class Reminders {
    static final String CH = "erinnern";
    private static final int JOB = 2, JOB_NOW = 3;
    /** So lange darf der Abgleich vor einem To-do dauern, bevor es trotzdem gemeldet wird */
    private static final long WAIT = 150000;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("erinnern", Context.MODE_PRIVATE); }
    private static JSONArray list(Context c, String k) { try { return new JSONArray(prefs(c).getString(k, "[]")); } catch (Exception e) { return new JSONArray(); } }
    private static JSONObject done(Context c) { try { return new JSONObject(prefs(c).getString("done", "{}")); } catch (Exception e) { return new JSONObject(); } }

    /** Neue Liste der Oberfläche: { id, at, to, t, x, go, c }. Ist die App gerade offen, gilt schon Vergangenes als gesehen. */
    static synchronized void set(Context c, String json, boolean seen) {
        try {
            JSONArray a = new JSONArray(json); JSONObject d = done(c); long now = System.currentTimeMillis();
            if (seen) for (int i = 0; i < a.length(); i++) { JSONObject o = a.getJSONObject(i); if (o.getLong("at") < now - 60000) d.put(o.getString("id"), o.getLong("at")); }
            prefs(c).edit().putString("list", json).putString("done", d.toString()).commit();
        } catch (Exception e) { return; }
        tick(c, false); schedule(c);
    }
    /** Fälliges melden und den nächsten Zeitpunkt stellen. sure: nicht erst nachsehen, ob ein To-do inzwischen erledigt ist */
    static synchronized void tick(Context c, boolean sure) {
        long now = System.currentTimeMillis(), next = Long.MAX_VALUE; JSONObject d = done(c); boolean check = false;
        for (String k : new String[]{"list", "later"}) {
            JSONArray a = list(c, k), keep = new JSONArray();
            for (int i = 0; i < a.length(); i++) try {
                JSONObject o = a.getJSONObject(i); long at = o.getLong("at"); String id = o.getString("id"); if (o.getLong("to") > now) keep.put(o); else continue;
                if (at > now) { next = Math.min(next, at); continue; }
                if (d.has(id)) continue;
                if (o.has("c") && !sure && now < at + WAIT) { check = true; next = Math.min(next, at + WAIT); continue; }
                d.put(id, at); show(c, o);
            } catch (Exception ignored) { }
            if ("later".equals(k)) prefs(c).edit().putString(k, keep.toString()).commit();
        }
        for (Iterator<String> i = d.keys(); i.hasNext(); ) if (d.optLong(i.next()) < now - 10 * 86400000L) i.remove();
        prefs(c).edit().putString("done", d.toString()).commit();
        alarm(c, next); if (check) now(c);
    }
    private static PendingIntent fire(Context c) { return PendingIntent.getBroadcast(c, 60, new Intent(c, RemindReceiver.class).setAction("faellig"), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }
    private static void alarm(Context c, long at) {
        AlarmManager am = c.getSystemService(AlarmManager.class); if (at == Long.MAX_VALUE) { am.cancel(fire(c)); return; }
        try { if (Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms()) { am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, fire(c)); return; } } catch (SecurityException ignored) { }
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, fire(c));
    }
    private static void show(Context c, JSONObject o) throws Exception {
        NotificationManager nm = c.getSystemService(NotificationManager.class); nm.createNotificationChannel(new NotificationChannel(CH, "Erinnerungen", NotificationManager.IMPORTANCE_HIGH));
        String id = o.getString("id"), t = o.getString("t"), x = o.optString("x"); int n = id.hashCode();
        Intent open = new Intent(c, MainActivity.class).setAction("go" + id).putExtra("go", o.optString("go")).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent p = PendingIntent.getActivity(c, n, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent s = PendingIntent.getBroadcast(c, n, new Intent(c, RemindReceiver.class).setAction("spaeter" + id).putExtra("o", o.toString()), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        nm.notify(CH, n, new Notification.Builder(c, CH).setSmallIcon(android.R.drawable.ic_popup_reminder).setContentTitle(t).setContentText(x).setStyle(new Notification.BigTextStyle().bigText(x)).setWhen(o.getLong("at")).setShowWhen(true)
                .setCategory(Notification.CATEGORY_REMINDER).setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).setContentIntent(p)
                .addAction(new Notification.Action.Builder(null, "In 1 Stunde noch mal", s).build()).build());
    }
    static synchronized void later(Context c, String json) {
        try {
            JSONObject o = new JSONObject(json); String id = o.getString("id"); long at = System.currentTimeMillis() + 3600000;
            c.getSystemService(NotificationManager.class).cancel(CH, id.hashCode());
            o.put("id", id.split("\\|")[0] + "|" + at).put("at", at).put("to", at + 43200000); o.remove("c");
            prefs(c).edit().putString("later", list(c, "later").put(o).toString()).commit(); tick(c, false);
        } catch (Exception ignored) { }
    }
    static synchronized void test(Context c) {
        try { long at = System.currentTimeMillis() + 10000; prefs(c).edit().putString("later", list(c, "later").put(new JSONObject().put("id", "probe|" + at).put("at", at).put("to", at + 600000).put("t", "Probe").put("x", "So sieht eine Erinnerung aus.").put("go", "mehr:erinnern")).toString()).commit(); tick(c, false); } catch (Exception ignored) { }
    }

    // ---- Neues von den anderen Geräten holen
    private static JobInfo.Builder job(Context c, int id) { return new JobInfo.Builder(id, new ComponentName(c, SyncJob.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY); }
    static void schedule(Context c) {
        if (!prefs(c).contains("list")) return; JobScheduler js = c.getSystemService(JobScheduler.class);
        JobInfo old = js.getPendingJob(JOB); if (old == null || old.getIntervalMillis() != 3600000L) js.schedule(job(c, JOB).setPeriodic(3600000L).setPersisted(true).build());
    }
    private static void now(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class); if (js.getPendingJob(JOB_NOW) != null) return;
        JobInfo.Builder b = job(c, JOB_NOW); if (Build.VERSION.SDK_INT >= 31) b.setExpedited(true); else b.setOverrideDeadline(WAIT / 2); js.schedule(b.build());
    }
}
