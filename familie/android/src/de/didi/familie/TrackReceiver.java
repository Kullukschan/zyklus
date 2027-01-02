package de.didi.familie;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class TrackReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) { PendingResult r = goAsync(); TrackService.check(c); /* sofort, die Erlaubnis dazu gilt nach dem Alarm nur Sekunden */ Track.measure(c.getApplicationContext(), r::finish); }
}
