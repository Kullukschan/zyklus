package de.didi.familie;

import android.app.job.JobParameters;
import android.app.job.JobService;

/** liest stündlich den Schrittzähler ab und räumt alte Aufnahmen weg */
public class StepJob extends JobService {
    @Override public boolean onStartJob(JobParameters p) { Nights.cleanup(this); Steps.sensor(this, () -> jobFinished(p, false)); return true; }
    @Override public boolean onStopJob(JobParameters p) { return true; }
}
