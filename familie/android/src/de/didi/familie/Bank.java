package de.didi.familie;

import android.app.Notification;
import android.app.NotificationManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Liest Umsatzmeldungen der ING-App mit. Android zeigt diesem Dienst die Meldungen aller Apps;
 * alles, was nicht von der ING-App stammt, wird in der ersten Zeile verworfen, ohne hineinzusehen.
 * Gespeichert wird nur auf diesem Handy und nur, solange die Funktion in der App eingeschaltet ist.
 */
public final class Bank extends NotificationListenerService {
    static final String PKG = "de.ingdiba.bankingapp";
    private static final int KEEP = 200, SEEN = 300;
    private static volatile boolean bound;

    @Override public void onNotificationPosted(StatusBarNotification n) { if (n == null || !PKG.equals(n.getPackageName())) return; if (store(this, n)) tell(); }
    @Override public void onListenerDisconnected() { bound = false; }
    @Override public void onDestroy() { bound = false; super.onDestroy(); }
    /** Nach einem Neustart: was noch in der Leiste steht, nachholen */
    @Override public void onListenerConnected() {
        bound = true; if (!prefs(this).getBoolean("on", false)) return; boolean any = false;
        try { StatusBarNotification[] l = getActiveNotifications(); if (l != null) for (StatusBarNotification n : l) if (PKG.equals(n.getPackageName())) any |= store(this, n); } catch (Exception ignored) { }
        if (any) tell();
    }
    private static void tell() { MainActivity a = MainActivity.live; if (a != null) a.bankNews(); }

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("bank", MODE_PRIVATE); }
    private static JSONArray arr(SharedPreferences p, String k) { try { return new JSONArray(p.getString(k, "[]")); } catch (Exception e) { return new JSONArray(); } }
    private static String str(Bundle b, String k) { CharSequence s = b.getCharSequence(k); return s == null ? "" : s.toString(); }

    private static synchronized boolean store(Context c, StatusBarNotification n) {
        SharedPreferences p = prefs(c); Notification f = n.getNotification(); if (!p.getBoolean("on", false) || f == null || f.extras == null) return false;
        if ((f.flags & (Notification.FLAG_GROUP_SUMMARY | Notification.FLAG_ONGOING_EVENT)) != 0) return false; // die Sammelzeile wiederholt nur, was einzeln kommt
        String title = str(f.extras, Notification.EXTRA_TITLE), text = str(f.extras, Notification.EXTRA_BIG_TEXT);
        if (text.isEmpty()) text = str(f.extras, Notification.EXTRA_TEXT);
        if (text.isEmpty()) { CharSequence[] l = f.extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES); if (l != null) text = android.text.TextUtils.join(" ", l); }
        long at = n.getPostTime(); String s = BankText.clean(title, text), key = Integer.toHexString((n.getKey() + "\n" + title + "\n" + text).hashCode()); SharedPreferences.Editor e = p.edit();
        try {
            // Android schickt dieselbe Meldung manchmal mehrmals
            JSONArray seen = arr(p, "seen"), s2 = new JSONArray(); for (int i = 0; i < seen.length(); i++) { JSONObject x = seen.getJSONObject(i); if (key.equals(x.getString("k")) && Math.abs(x.getLong("a") - at) < 60000) return false; }
            for (int i = Math.max(0, seen.length() - SEEN + 1); i < seen.length(); i++) s2.put(seen.get(i)); s2.put(new JSONObject().put("k", key).put("a", at)); e.putString("seen", s2.toString()).putLong("last", at);
            if (s == null) { e.putInt("skip", p.getInt("skip", 0) + 1).putLong("lastSkip", at).commit(); return false; }
            JSONArray l = arr(p, "list"), l2 = new JSONArray(); for (int i = Math.max(0, l.length() - KEEP + 1); i < l.length(); i++) l2.put(l.get(i));
            l2.put(new JSONObject().put("i", Long.toString(at, 36) + "-" + key).put("at", at).put("x", s)); return e.putString("list", l2.toString()).commit();
        } catch (Exception x) { return false; }
    }

    private static ComponentName me(Context c) { return new ComponentName(c, Bank.class); }
    static boolean allowed(Context c) {
        if (Build.VERSION.SDK_INT >= 27) return c.getSystemService(NotificationManager.class).isNotificationListenerAccessGranted(me(c));
        String s = android.provider.Settings.Secure.getString(c.getContentResolver(), "enabled_notification_listeners"); return s != null && (":" + s + ":").contains(":" + me(c).flattenToString() + ":");
    }
    static String state(Context c) {
        SharedPreferences p = prefs(c); boolean on = p.getBoolean("on", false), ok = allowed(c), app;
        try { c.getPackageManager().getPackageInfo(PKG, 0); app = true; } catch (Exception e) { app = false; }
        if (on && ok && !bound) try { requestRebind(me(c)); } catch (Exception ignored) { } // Xiaomi trennt den Dienst gern
        try { return new JSONObject().put("on", on).put("ok", ok).put("app", app).put("run", bound).put("last", p.getLong("last", 0)).put("skip", p.getInt("skip", 0)).put("lastSkip", p.getLong("lastSkip", 0)).put("list", arr(p, "list")).toString(); } catch (Exception e) { return "{}"; }
    }
    static synchronized void drop(Context c, String id) {
        SharedPreferences p = prefs(c); JSONArray l = arr(p, "list"), o = new JSONArray(); for (int i = 0; i < l.length(); i++) { JSONObject x = l.optJSONObject(i); if (x != null && !id.equals(x.optString("i"))) o.put(x); } p.edit().putString("list", o.toString()).commit();
    }
    static synchronized void set(Context c, boolean on) { if (on) prefs(c).edit().putBoolean("on", true).commit(); else prefs(c).edit().clear().commit(); }
}
