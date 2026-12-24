package de.didi.familie;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class RemindReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) { if (i.hasExtra("o")) Reminders.later(c, i.getStringExtra("o")); else Reminders.tick(c, false); }
}
