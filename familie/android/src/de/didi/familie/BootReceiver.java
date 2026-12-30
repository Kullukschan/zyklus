package de.didi.familie;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) { Alarms.restore(c); Reminders.tick(c, true); Reminders.schedule(c); Places.register(c); Watch.next(c); Track.start(c); Steps.schedule(c); }
}
