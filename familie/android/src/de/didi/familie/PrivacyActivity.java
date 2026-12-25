package de.didi.familie;

import android.app.Activity;
import android.os.Bundle;
import android.widget.TextView;

public class PrivacyActivity extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); TextView t = new TextView(this); int d = (int) (24 * getResources().getDisplayMetrics().density); t.setPadding(d, d * 2, d, d); t.setTextSize(17);
        t.setText("Die Familien-App liest deine täglichen Schritte und, wenn du es unter „Sport“ einschaltest, deine Aktivitäten mit Strecke und Kalorien sowie dein Gewicht. Sie zeigt sie dir an und schätzt damit deinen Kalorienverbrauch. Alles bleibt auf diesem Handy. Nur wenn du unter „Schritte“ oder „Sicherung“ selbst etwas freigibst, wird genau das verschlüsselt übertragen. Die App schreibt nichts in Health Connect."); setContentView(t);
    }
}
