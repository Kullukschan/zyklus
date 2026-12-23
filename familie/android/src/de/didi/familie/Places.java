package de.didi.familie;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.location.LocationManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/** Meldet Ankommen und Gehen an den gemerkten Arbeitsorten. Orte und Zeiten bleiben im Speicher der App. */
final class Places {
    static final String BG = Manifest.permission.ACCESS_BACKGROUND_LOCATION, CH = "arbeit";
    private static final int MAX = 20;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("orte", Context.MODE_PRIVATE); }
    private static JSONArray array(Context c, String k) { try { return new JSONArray(prefs(c).getString(k, "[]")); } catch (Exception e) { return new JSONArray(); } }
    static boolean allowed(Context c) { return Steps.has(c, Manifest.permission.ACCESS_FINE_LOCATION) && (Build.VERSION.SDK_INT < 29 || Steps.has(c, BG)); }
    static String state(Context c) { try { return new JSONObject().put("on", prefs(c).getBoolean("on", false) && allowed(c)).toString(); } catch (Exception e) { return "{}"; } }
    static JSONArray events(Context c) { return array(c, "ev"); }

    /** Das System ergänzt den Auftrag um „angekommen“ oder „gegangen“, deshalb muss er veränderbar sein. */
    private static PendingIntent fire(Context c, int i, String id, String name) {
        Intent n = new Intent(c, PlaceReceiver.class).setAction("ort" + i).putExtra("id", id).putExtra("n", name);
        return PendingIntent.getBroadcast(c, 100 + i, n, PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0));
    }
    static void set(Context c, String list) {
        if (list.equals(prefs(c).getString("list", "[]"))) return;
        prefs(c).edit().putString("list", list).apply(); register(c);
    }
    static void off(Context c) { prefs(c).edit().putBoolean("on", false).remove("ev").apply(); clear(c); }
    private static void clear(Context c) { LocationManager m = c.getSystemService(LocationManager.class); if (m == null) return; for (int i = 0; i < MAX; i++) try { m.removeProximityAlert(fire(c, i, "", "")); } catch (Exception ignored) { } }

    static void register(Context c) {
        LocationManager m = c.getSystemService(LocationManager.class); if (m == null || !prefs(c).getBoolean("on", false)) return;
        clear(c); if (!allowed(c)) return;
        JSONArray a = array(c, "list");
        for (int i = 0; i < Math.min(MAX, a.length()); i++) try {
            JSONObject p = a.getJSONObject(i); m.addProximityAlert(p.getDouble("lat"), p.getDouble("lon"), (float) Math.max(100, p.optDouble("r", 200)), -1, fire(c, i, p.getString("id"), p.getString("n")));
        } catch (Exception ignored) { }
    }
    /** @return true, wenn sich gegenüber der letzten Meldung dieses Orts etwas geändert hat */
    static synchronized boolean record(Context c, String id, boolean in, long at) {
        JSONArray a = events(c), n = new JSONArray(); JSONObject last = null;
        try {
            for (int i = 0; i < a.length(); i++) { JSONObject e = a.getJSONObject(i); if (id.equals(e.getString("p"))) last = e; if (i >= a.length() - 200 && at - e.getLong("at") < 60 * 86400000L) n.put(e); }
            if (last == null ? !in : last.getBoolean("in") == in && (!in || at - last.getLong("at") < 12 * 3600000L)) return false;
            n.put(new JSONObject().put("p", id).put("in", in).put("at", at)); prefs(c).edit().putString("ev", n.toString()).commit(); return true;
        } catch (Exception e) { return false; }
    }
    static void tell(Context c, String name, boolean in) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CH, "Arbeitszeit", NotificationManager.IMPORTANCE_DEFAULT));
        nm.notify(40, new Notification.Builder(c, CH).setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle(in ? "Angekommen: " + name : "Gegangen: " + name).setContentText(in ? "Tippe, um die Arbeitszeit zu beginnen." : "Tippe, um die Arbeitszeit einzutragen.").setContentIntent(Alarms.open(c)).setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).build());
    }
}
