package de.didi.familie;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.health.connect.AggregateRecordsGroupedByDurationResponse;
import android.health.connect.AggregateRecordsRequest;
import android.health.connect.AggregateRecordsResponse;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.LocalTimeRangeFilter;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.StepsRecord;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.OutcomeReceiver;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/** Schritte aus Health Connect (ab Android 14 im System), sonst vom Schrittzähler-Sensor des Handys. Dazu je Tag Abschnitte [Beginn, Ende, Schritte] in Minuten seit Mitternacht, damit sich mehrere Geräte ergänzen können. */
final class Steps {
    static final String HC = "android.permission.health.READ_STEPS", AR = "android.permission.ACTIVITY_RECOGNITION";
    interface Done { void done(JSONObject o); }
    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("schritte", Context.MODE_PRIVATE); }
    static boolean has(Context c, String p) { return c.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    static void read(Context c, int days, Done cb) {
        sensor(c, () -> {
            if (Build.VERSION.SDK_INT >= 34 && has(c, HC)) health(c, days, cb); else cb.done(own(c, days));
        });
    }
    private static JSONObject own(Context c, int days) {
        JSONObject d = new JSONObject(), g = new JSONObject(), o = new JSONObject();
        try { SharedPreferences p = prefs(c); for (int i = 0; i < days; i++) { String k = LocalDate.now().minusDays(i).toString(); if (p.contains("d" + k)) { d.put(k, p.getInt("d" + k, 0)); if (p.contains("s" + k)) g.put(k, new JSONArray(p.getString("s" + k, "[]"))); } } o.put("days", d).put("seg", g); if (d.length() > 0) o.put("src", "sensor"); } catch (Exception ignored) { }
        return o;
    }
    private static final java.util.concurrent.ExecutorService EX = Executors.newSingleThreadExecutor();
    private static void health(Context c, int days, Done cb) {
        JSONObject mine = own(c, days), d = new JSONObject(); AtomicInteger left = new AtomicInteger(days);
        HealthConnectManager m = c.getSystemService(HealthConnectManager.class);
        if (m == null) { cb.done(mine); return; }
        Runnable end = () -> { if (d.length() == 0) cb.done(mine); else parts(m, days, g -> cb.done(better(mine, d, g))); };
        for (int i = 0; i < days; i++) {
            LocalDate k = LocalDate.now().minusDays(i);
            try {
                m.aggregate(new AggregateRecordsRequest.Builder<Long>(new LocalTimeRangeFilter.Builder().setStartTime(k.atStartOfDay()).setEndTime(k.plusDays(1).atStartOfDay()).build()).addAggregationType(StepsRecord.STEPS_COUNT_TOTAL).build(),
                        EX, new OutcomeReceiver<AggregateRecordsResponse<Long>, HealthConnectException>() {
                            @Override public void onResult(AggregateRecordsResponse<Long> r) { Long v = r.get(StepsRecord.STEPS_COUNT_TOTAL); synchronized (d) { try { if (v != null && v > 0) d.put(k.toString(), v.longValue()); } catch (Exception ignored) { } } if (left.decrementAndGet() == 0) end.run(); }
                            @Override public void onError(HealthConnectException e) { if (left.decrementAndGet() == 0) end.run(); }
                        });
            } catch (Exception e) { if (left.decrementAndGet() == 0) end.run(); }
        }
    }
    /** Je Tag gilt die Quelle mit mehr Schritten: Manche Handys schreiben nichts oder nur Altes in Health Connect */
    private static JSONObject better(JSONObject mine, JSONObject d, JSONObject g) {
        try {
            JSONObject md = mine.optJSONObject("days"), mg = mine.optJSONObject("seg");
            if (md != null) for (java.util.Iterator<String> i = md.keys(); i.hasNext(); ) { String k = i.next(); if (md.getInt(k) > d.optInt(k)) { d.put(k, md.getInt(k)); g.remove(k); if (mg != null && mg.has(k)) g.put(k, mg.get(k)); } }
            return new JSONObject().put("src", "hc").put("days", d).put("seg", g);
        } catch (Exception e) { return mine; }
    }
    /** Schritte aus Health Connect in Viertelstunden */
    private static void parts(HealthConnectManager m, int days, Done cb) {
        ZoneId z = ZoneId.systemDefault(); JSONObject g = new JSONObject();
        try {
            m.aggregateGroupByDuration(new AggregateRecordsRequest.Builder<Long>(new TimeInstantRangeFilter.Builder().setStartTime(LocalDate.now().minusDays(days - 1).atStartOfDay(z).toInstant()).setEndTime(Instant.now()).build()).addAggregationType(StepsRecord.STEPS_COUNT_TOTAL).build(), Duration.ofMinutes(15), EX,
                    new OutcomeReceiver<List<AggregateRecordsGroupedByDurationResponse<Long>>, HealthConnectException>() {
                        @Override public void onResult(List<AggregateRecordsGroupedByDurationResponse<Long>> l) {
                            try { for (AggregateRecordsGroupedByDurationResponse<Long> r : l) { Long v = r.get(StepsRecord.STEPS_COUNT_TOTAL); if (v != null && v > 0) piece(g, r.getStartTime().atZone(z).toLocalDate(), r.getStartTime().toEpochMilli(), r.getEndTime().toEpochMilli(), v.intValue()); } } catch (Exception ignored) { }
                            cb.done(g);
                        }
                        @Override public void onError(HealthConnectException e) { cb.done(g); }
                    });
        } catch (Exception e) { cb.done(g); }
    }
    private static void piece(JSONObject g, LocalDate day, long a, long b, int n) throws Exception {
        long t = day.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli(); String k = day.toString(); JSONArray s = g.optJSONArray(k); if (s == null) g.put(k, s = new JSONArray());
        s.put(new JSONArray().put((a - t) / 60000).put(Math.max((a - t) / 60000 + 1, (b - t) / 60000)).put(n));
    }
    /** Der Sensor zählt seit dem Einschalten; gespeichert wird der Zuwachs seit dem letzten Ablesen. */
    static void sensor(Context c, Runnable then) {
        SensorManager sm = (SensorManager) c.getSystemService(Context.SENSOR_SERVICE); Sensor s = sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (s == null || (Build.VERSION.SDK_INT >= 29 && !has(c, AR))) { then.run(); return; }
        Handler h = new Handler(Looper.getMainLooper()); boolean[] over = {false};
        SensorEventListener l = new SensorEventListener() {
            @Override public void onSensorChanged(SensorEvent e) { if (over[0]) return; over[0] = true; sm.unregisterListener(this); add(prefs(c), (long) e.values[0], LocalDate.now(), System.currentTimeMillis()); then.run(); }
            @Override public void onAccuracyChanged(Sensor x, int a) { }
        };
        h.post(() -> { if (!sm.registerListener(l, s, SensorManager.SENSOR_DELAY_FASTEST)) { over[0] = true; then.run(); return; } h.postDelayed(() -> { if (over[0]) return; over[0] = true; sm.unregisterListener(l); then.run(); }, 2500); });
    }
    static synchronized void add(SharedPreferences p, long total, LocalDate date, long now) {
        String day = date.toString(); long last = p.getLong("last", -1), at = p.getLong("at", 0); int plus = last < 0 ? 0 : (int) (total >= last ? total - last : total); // kleiner = Handy wurde neu gestartet
        SharedPreferences.Editor e = p.edit().putLong("last", total).putLong("at", now).putInt("d" + day, p.getInt("d" + day, 0) + plus);
        if (plus > 0) try {
            JSONObject g = new JSONObject(); String old = p.getString("s" + day, null); if (old != null) g.put(day, new JSONArray(old)); long t = date.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli(); piece(g, date, Math.max(t, at > now ? t : at), now, plus);
            JSONArray s = g.getJSONArray(day); int n = s.length(); if (n > 1) { JSONArray x = s.getJSONArray(n - 2), y = s.getJSONArray(n - 1); if (y.getInt(1) - x.getInt(0) <= 15 && y.getInt(0) - x.getInt(1) <= 1) { s.remove(n - 1); x.put(1, Math.max(x.getInt(1), y.getInt(1))).put(2, x.getInt(2) + plus); } } // oft hintereinander abgelesen: zusammenfassen
            e.putString("s" + day, s.toString()); if (old == null) for (String k : p.getAll().keySet()) if (k.startsWith("s2") && k.substring(1).compareTo(date.minusDays(35).toString()) < 0) e.remove(k);
        } catch (Exception ignored) { }
        e.apply();
    }
    static void schedule(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        JobInfo old = js.getPendingJob(1); if (old == null || old.getIntervalMillis() != 900000L) js.schedule(new JobInfo.Builder(1, new ComponentName(c, StepJob.class)).setPeriodic(900000L).setPersisted(true).build());
    }
}
