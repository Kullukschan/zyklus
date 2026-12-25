package de.didi.familie;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class WatchReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) { PendingResult r = goAsync(); Watch.measure(c.getApplicationContext(), r::finish); }
}
