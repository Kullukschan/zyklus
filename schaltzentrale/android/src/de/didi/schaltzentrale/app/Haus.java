package de.didi.schaltzentrale.app;

import android.content.Context;
import de.didi.schaltzentrale.kern.Zentrale;
import java.io.IOException;

/** Die eine Zentrale, die sich Oberfläche und Dienst teilen. */
final class Haus {
    private static Zentrale zentrale;

    private Haus() {}

    static synchronized Zentrale zentrale(Context c) throws IOException {
        if (zentrale == null) zentrale = new Zentrale(new Tresor(c.getApplicationContext()));
        return zentrale;
    }
}
