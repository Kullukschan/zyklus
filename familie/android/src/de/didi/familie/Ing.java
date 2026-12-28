package de.didi.familie;

import android.content.Context;
import android.net.Uri;
import android.os.Bundle;

import org.json.JSONObject;

/** Holt Umsatzmeldungen aus dem Zusatz „Familie: ING-Meldungen“ (android-ing). Diese App selbst liest keine Benachrichtigungen, sonst sperrt Play Protect ihre Installation. */
final class Ing {
    static final String PKG = "de.didi.familie.ing"; private static final Uri U = Uri.parse("content://" + PKG);
    private static boolean there(Context c) { try { c.getPackageManager().getPackageInfo(PKG, 0); return true; } catch (Exception e) { return false; } }
    static String state(Context c) {
        try {
            if (!there(c)) return "{\"add\":false}"; JSONObject o;
            try { Bundle b = c.getContentResolver().call(U, "state", null, null); o = new JSONObject(b.getString("json")); } catch (Exception e) { o = new JSONObject().put("err", true); } // vom System beendet und nicht wieder gestartet
            return o.put("add", true).toString();
        } catch (Exception e) { return "{}"; }
    }
    static void drop(Context c, String id) { try { c.getContentResolver().call(U, "drop", id, null); } catch (Exception ignored) { } }
}
