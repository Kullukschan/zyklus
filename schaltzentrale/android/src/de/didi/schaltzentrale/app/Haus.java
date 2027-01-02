package de.didi.schaltzentrale.app;

import android.content.Context;
import de.didi.schaltzentrale.kern.Eigene;
import de.didi.schaltzentrale.kern.Fernzugriff;
import de.didi.schaltzentrale.kern.Plan;
import de.didi.schaltzentrale.kern.Zentrale;
import java.io.IOException;
import java.security.SecureRandom;

/** Die eine Zentrale samt Fernzugriff, die sich Oberfläche und Dienst teilen. */
final class Haus {
    private static Zentrale zentrale;
    private static Fernzugriff fern;
    private static Ohr ohr;
    private static Plan plan;

    private Haus() {}

    static synchronized Zentrale zentrale(Context c) throws IOException {
        if (zentrale == null) zentrale = new Zentrale(new Tresor(c.getApplicationContext(), "geraete.bin"));
        return zentrale;
    }

    static synchronized Plan plan(Context c) throws IOException {
        if (plan == null) plan = new Plan(zentrale(c), new Tresor(c.getApplicationContext(), "plan.bin"), new SecureRandom());
        return plan;
    }

    static synchronized Ohr ohr(Context c) throws IOException {
        if (ohr == null) ohr = new Ohr(c.getApplicationContext(), zentrale(c), plan(c), new Eigene(new Tresor(c.getApplicationContext(), "befehle.bin")));
        return ohr;
    }

    static synchronized Fernzugriff fern(Context c) throws IOException {
        if (fern == null) fern = new Fernzugriff(zentrale(c), plan(c), new Tresor(c.getApplicationContext(), "handys.bin"), Fernzugriff.VERMITTLER, new Netz(c.getApplicationContext()));
        return fern;
    }
}
