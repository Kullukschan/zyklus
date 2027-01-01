package de.didi.schaltzentrale.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Startet die Zentrale nach einem Neustart des Handys oder einem Update von selbst. */
public final class Autostart extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        Dienst.start(c, false);
    }
}
