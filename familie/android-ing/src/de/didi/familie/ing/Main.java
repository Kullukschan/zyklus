package de.didi.familie.ing;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

import java.text.DateFormat;
import java.util.Date;

/** Einzige Seite: Zustand und die nötigen Einstellungen. Die Buchungen selbst zeigt die Familien-App. */
public final class Main extends Activity {
    private LinearLayout box;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); int d = dp(20); box = new LinearLayout(this); box.setOrientation(LinearLayout.VERTICAL); box.setPadding(d, d, d, d); ScrollView s = new ScrollView(this); s.setFitsSystemWindows(true); s.addView(box); setContentView(s);
    }
    @Override protected void onResume() { super.onResume(); show(); }

    private void show() {
        box.removeAllViews(); JSONObject z; try { z = new JSONObject(Bank.state(this)); } catch (Exception e) { z = new JSONObject(); }
        text("ING-Meldungen für die Familien-App", 22); boolean ok = z.optBoolean("ok"); long last = z.optLong("last");
        if (!z.optBoolean("app")) text("Die ING-App ist auf diesem Gerät nicht installiert. Dieser Zusatz gehört auf das Handy, auf dem sie läuft.", 16);
        if (ok) {
            text("Eingeschaltet. " + (last > 0 ? "Letzte Meldung der ING-App: " + DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(new Date(last)) + "." : "Bisher kam keine Meldung der ING-App."), 16);
            text("Neue Buchungen findest du in der Familien-App unter Mehr, Buchungen von der ING.", 16);
            Intent f = getPackageManager().getLaunchIntentForPackage("de.didi.familie"); if (f != null) button("Familien-App öffnen", f.putExtra("go", "mehr:bank"));
        } else {
            text("1. Tippe auf „Zugriff erlauben“ und schalte dort „Familie: ING-Meldungen“ ein.", 16);
            Intent n = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS); if (Build.VERSION.SDK_INT >= 30) button("Zugriff erlauben", new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, new ComponentName(this, Bank.class).flattenToString()), n); else button("Zugriff erlauben", n);
            text("2. Ist der Schalter gesperrt? Öffne die App-Info, tippe oben rechts auf die drei Punkte und auf „Eingeschränkte Einstellungen zulassen“. Danach noch einmal Schritt 1.", 16); button("App-Info öffnen", info());
        }
        text("Damit Xiaomi das Mitlesen nicht beendet:", 16);
        if (!getSystemService(PowerManager.class).isIgnoringBatteryOptimizations(getPackageName())) button("Akku: keine Einschränkungen", new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())), info());
        button("Autostart einschalten", new Intent().setComponent(new ComponentName("com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity")), info());
        text("Android zeigt diesem Zusatz die Meldungen aller Apps. Er verwirft sofort alles, was nicht von der ING-App kommt. Von der ING behält er nur Umsätze, ohne Kontostand und erkannte Kontonummern, bis du sie in der Familien-App übernimmst oder verwirfst. Er hat keinen Zugang zum Internet. Zum Ausschalten deinstallierst du ihn.", 14);
    }
    private Intent info() { return new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())); }
    private int dp(int n) { return (int) (n * getResources().getDisplayMetrics().density); }
    private void text(String s, int size) { TextView t = new TextView(this); t.setText(s); t.setTextSize(size); t.setPadding(0, dp(10), 0, dp(6)); box.addView(t); }
    private void button(String s, Intent... way) { Button b = new Button(this); b.setText(s); b.setAllCaps(false); b.setOnClickListener(v -> { for (Intent i : way) try { startActivity(i); return; } catch (Exception ignored) { } }); box.addView(b); }
}
