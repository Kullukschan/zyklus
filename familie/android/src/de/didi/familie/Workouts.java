package de.didi.familie;

import android.annotation.TargetApi;
import android.content.Context;
import android.health.connect.AggregateRecordsRequest;
import android.health.connect.AggregateRecordsResponse;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.DistanceRecord;
import android.health.connect.datatypes.ExerciseSessionRecord;
import android.health.connect.datatypes.Record;
import android.health.connect.datatypes.TotalCaloriesBurnedRecord;
import android.health.connect.datatypes.WeightRecord;
import android.health.connect.datatypes.units.Energy;
import android.health.connect.datatypes.units.Length;
import android.os.Build;
import android.os.OutcomeReceiver;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;

/** Aktivitäten und Gewicht aus Health Connect. Dorthin schreibt zum Beispiel Google Fit, wenn der Abgleich dort eingeschaltet ist. Die App liest nur. */
final class Workouts {
    private static final String P = "android.permission.health.";
    static final String EX = P + "READ_EXERCISE", W = P + "READ_WEIGHT", OLD = P + "READ_HEALTH_DATA_HISTORY";
    static final String[] ALL = {EX, P + "READ_DISTANCE", P + "READ_TOTAL_CALORIES_BURNED", W, OLD};
    /** Antworten kommen auf einem eigenen Faden, weil der andere auf sie wartet */
    private static final ExecutorService WORK = Executors.newSingleThreadExecutor(), ANS = Executors.newSingleThreadExecutor();
    interface Done { void done(JSONObject o); }

    /** Art der Übung → Sportart der App (sport.js) */
    static String kind(int t) {
        switch (t) {
            case 4: return "rad"; case 5: return "heimrad"; case 33: case 34: return "lauf"; case 53: return "geh"; case 21: case 40: return "wander"; case 48: case 49: return "schwimm"; case 45: case 55: return "kraft";
            case 6: case 8: case 11: case 20: return "zirkel"; case 60: return "cross"; case 31: case 61: return "rudern"; case 27: case 46: case 57: return "yoga"; case 3: case 19: case 41: case 52: return "ball"; case 1: case 43: case 50: case 51: return "tennis";
            case 10: return "tanz"; case 29: return "kletter"; case 23: case 37: return "skate"; case 38: case 39: return "ski"; case 17: return ""; default: return "sonst";
        }
    }
    static void read(Context c, boolean old, Done cb) {
        if (Build.VERSION.SDK_INT < 34) return;
        WORK.execute(() -> { JSONObject o = new JSONObject(); try { o = all(c.getApplicationContext(), old); } catch (Exception e) { try { o.put("ok", false).put("msg", "Health Connect hat nicht geantwortet. Versuch es später noch einmal."); } catch (Exception ignored) { } } cb.done(o); });
    }
    @TargetApi(34) private static <T extends Record> List<T> list(HealthConnectManager m, Class<T> k, Instant a, Instant b) throws Exception {
        List<T> out = new ArrayList<>(); long page = -1;
        for (int i = 0; i < 20; i++) {
            ReadRecordsRequestUsingFilters.Builder<T> q = new ReadRecordsRequestUsingFilters.Builder<>(k).setTimeRangeFilter(new TimeInstantRangeFilter.Builder().setStartTime(a).setEndTime(b).build()).setPageSize(1000); if (page != -1) q.setPageToken(page);
            CompletableFuture<ReadRecordsResponse<T>> f = new CompletableFuture<>();
            m.readRecords(q.build(), ANS, new OutcomeReceiver<ReadRecordsResponse<T>, HealthConnectException>() { @Override public void onResult(ReadRecordsResponse<T> r) { f.complete(r); } @Override public void onError(HealthConnectException e) { f.completeExceptionally(e); } });
            ReadRecordsResponse<T> r = f.get(30, TimeUnit.SECONDS); out.addAll(r.getRecords()); page = r.getNextPageToken(); if (page == -1) break;
        }
        return out;
    }
    @TargetApi(34) private static JSONObject all(Context c, boolean old) throws Exception {
        HealthConnectManager m = c.getSystemService(HealthConnectManager.class); JSONObject o = new JSONObject(); JSONArray s = new JSONArray(), w = new JSONArray(); if (m == null) return o.put("ok", false).put("msg", "Auf diesem Handy gibt es Health Connect nicht.");
        // Ohne die Erlaubnis für ältere Daten liefert Android nur, was ab 30 Tagen vor der ersten Freigabe liegt
        Instant b = Instant.now(), a = b.minusSeconds((old && Steps.has(c, OLD) ? 1100L : 30L) * 86400);
        if (Steps.has(c, EX)) for (ExerciseSessionRecord r : list(m, ExerciseSessionRecord.class, a, b)) {
            String k = kind(r.getExerciseType()); if (k.isEmpty() || r.getEndTime().toEpochMilli() - r.getStartTime().toEpochMilli() < 300000) continue; JSONObject x = new JSONObject().put("k", k).put("a", r.getStartTime().toEpochMilli()).put("b", r.getEndTime().toEpochMilli());
            // Strecke und Kalorien nur aus der App, die auch die Aktivität eingetragen hat; ohne deren Erlaubnis fehlen sie
            Double d = Steps.has(c, ALL[1]) ? sum(m, r, true) : null, e = Steps.has(c, ALL[2]) ? sum(m, r, false) : null; if (d != null && d > 0) x.put("km", d); if (e != null && e > 0) x.put("kc", e); s.put(x);
        }
        if (Steps.has(c, W)) for (WeightRecord r : list(m, WeightRecord.class, a, b)) w.put(new JSONArray().put(r.getTime().toEpochMilli()).put(r.getWeight().getInGrams() / 1000));
        return o.put("ok", true).put("s", s).put("w", w);
    }
    @TargetApi(34) private static Double sum(HealthConnectManager m, ExerciseSessionRecord r, boolean dist) {
        TimeInstantRangeFilter t = new TimeInstantRangeFilter.Builder().setStartTime(r.getStartTime()).setEndTime(r.getEndTime()).build();
        try {
            if (dist) { CompletableFuture<Double> f = new CompletableFuture<>(); m.aggregate(new AggregateRecordsRequest.Builder<Length>(t).addAggregationType(DistanceRecord.DISTANCE_TOTAL).addDataOriginsFilter(r.getMetadata().getDataOrigin()).build(), ANS, new OutcomeReceiver<AggregateRecordsResponse<Length>, HealthConnectException>() { @Override public void onResult(AggregateRecordsResponse<Length> x) { Length l = x.get(DistanceRecord.DISTANCE_TOTAL); f.complete(l == null ? null : l.getInMeters()); } @Override public void onError(HealthConnectException e) { f.complete(null); } }); return f.get(10, TimeUnit.SECONDS); }
            CompletableFuture<Double> f = new CompletableFuture<>(); m.aggregate(new AggregateRecordsRequest.Builder<Energy>(t).addAggregationType(TotalCaloriesBurnedRecord.ENERGY_TOTAL).addDataOriginsFilter(r.getMetadata().getDataOrigin()).build(), ANS, new OutcomeReceiver<AggregateRecordsResponse<Energy>, HealthConnectException>() { @Override public void onResult(AggregateRecordsResponse<Energy> x) { Energy l = x.get(TotalCaloriesBurnedRecord.ENERGY_TOTAL); f.complete(l == null ? null : l.getInCalories() / 1000); } @Override public void onError(HealthConnectException e) { f.complete(null); } }); return f.get(10, TimeUnit.SECONDS);
        } catch (Exception e) { return null; }
    }
}
