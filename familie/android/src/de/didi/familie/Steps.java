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
import android.health.connect.AggregateRecordsRequest;
import android.health.connect.AggregateRecordsResponse;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.LocalTimeRangeFilter;
import android.health.connect.datatypes.StepsRecord;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.OutcomeReceiver;

import org.json.JSONObject;

import java.time.LocalDate;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

/** Schritte aus Health Connect (ab Android 14 im System), sonst vom Schrittzähler-Sensor des Handys. */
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
        JSONObject d = new JSONObject(), o = new JSONObject();
        try { SharedPreferences p = prefs(c); for (int i = 0; i < days; i++) { String k = LocalDate.now().minusDays(i).toString(); if (p.contains("d" + k)) d.put(k, p.getInt("d" + k, 0)); } o.put("days", d); if (d.length() > 0) o.put("src", "sensor"); } catch (Exception ignored) { }
        return o;
    }
    private static final java.util.concurrent.ExecutorService EX = Executors.newSingleThreadExecutor();
    private static void health(Context c, int days, Done cb) {
        JSONObject mine = own(c, days), d = new JSONObject(); AtomicInteger left = new AtomicInteger(days);
        HealthConnectManager m = c.getSystemService(HealthConnectManager.class);
        if (m == null) { cb.done(mine); return; }
        Runnable end = () -> { try { if (d.length() == 0) { cb.done(mine); return; } cb.done(new JSONObject().put("src", "hc").put("days", d)); } catch (Exception e) { cb.done(mine); } };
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
    /** Der Sensor zählt seit dem Einschalten; gespeichert wird der Zuwachs seit dem letzten Ablesen. */
    static void sensor(Context c, Runnable then) {
        SensorManager sm = (SensorManager) c.getSystemService(Context.SENSOR_SERVICE); Sensor s = sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (s == null || (Build.VERSION.SDK_INT >= 29 && !has(c, AR))) { then.run(); return; }
        Handler h = new Handler(Looper.getMainLooper()); boolean[] over = {false};
        SensorEventListener l = new SensorEventListener() {
            @Override public void onSensorChanged(SensorEvent e) { if (over[0]) return; over[0] = true; sm.unregisterListener(this); add(prefs(c), (long) e.values[0], LocalDate.now().toString()); then.run(); }
            @Override public void onAccuracyChanged(Sensor x, int a) { }
        };
        h.post(() -> { if (!sm.registerListener(l, s, SensorManager.SENSOR_DELAY_FASTEST)) { over[0] = true; then.run(); return; } h.postDelayed(() -> { if (over[0]) return; over[0] = true; sm.unregisterListener(l); then.run(); }, 2500); });
    }
    static synchronized void add(SharedPreferences p, long total, String day) {
        long last = p.getLong("last", -1); int plus = last < 0 ? 0 : (int) (total >= last ? total - last : total); // kleiner = Handy wurde neu gestartet
        p.edit().putLong("last", total).putInt("d" + day, p.getInt("d" + day, 0) + plus).apply();
    }
    static void schedule(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js.getPendingJob(1) == null) js.schedule(new JobInfo.Builder(1, new ComponentName(c, StepJob.class)).setPeriodic(3600000L).setPersisted(true).build());
    }
}
