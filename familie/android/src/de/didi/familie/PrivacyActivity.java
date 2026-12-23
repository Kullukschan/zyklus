package de.didi.familie;

import android.app.Activity;
import android.os.Bundle;
import android.widget.TextView;

public class PrivacyActivity extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b); TextView t = new TextView(this); int d = (int) (24 * getResources().getDisplayMetrics().density); t.setPadding(d, d * 2, d, d); t.setTextSize(17);
        t.setText("Die Familien-App liest deine täglichen Schritte, um sie dir anzuzeigen. Sie bleiben auf diesem Handy. Nur wenn du unter „Schritte“ die Freigabe einschaltest, werden die Zahlen der letzten sieben Tage verschlüsselt mit deiner Familie geteilt."); setContentView(t);
    }
}
