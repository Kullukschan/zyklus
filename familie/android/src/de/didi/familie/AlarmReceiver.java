package de.didi.familie;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class AlarmReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        Alarms.prefs(c).edit().remove("wake").commit();
        AlarmService.ring(c);
    }
}
