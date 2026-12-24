package de.didi.familie;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.location.LocationManager;

public class PlaceReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        String id = i.getStringExtra("id"); if (id == null || id.isEmpty() || !i.hasExtra(LocationManager.KEY_PROXIMITY_ENTERING) || !Places.prefs(c).getBoolean("on", false)) return;
        boolean in = i.getBooleanExtra(LocationManager.KEY_PROXIMITY_ENTERING, false);
        if (Places.record(c, id, in, System.currentTimeMillis())) Places.tell(c, i.getStringExtra("n"), in);
    }
}
