package de.didi.familie;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** liest etwa alle 15 Minuten den Schrittzähler ab und räumt alte Aufnahmen weg */
public class StepJob extends JobService {
    @Override public boolean onStartJob(JobParameters p) { Steps.sensor(this, () -> jobFinished(p, false)); return true; }
    @Override public boolean onStopJob(JobParameters p) { return true; }
}
