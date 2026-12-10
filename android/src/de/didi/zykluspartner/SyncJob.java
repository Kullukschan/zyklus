package de.didi.zykluspartner;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Holt etwa stündlich die (verschlüsselten) Nachrichten aus dem Briefkasten und legt sie ab.
 * Entschlüsselt wird erst in der App-Oberfläche; der Schlüssel liegt nur dort.
 */
public class SyncJob extends JobService {
    static final int ID = 4711;

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("sync", Context.MODE_PRIVATE);
    }

    static void schedule(Context c) {
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        String url = prefs(c).getString("url", "");
        if (url.isEmpty()) { js.cancel(ID); return; }
        for (JobInfo j : js.getAllPendingJobs()) if (j.getId() == ID) return;
        js.schedule(new JobInfo.Builder(ID, new ComponentName(c, SyncJob.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                .setPeriodic(60L * 60L * 1000L)
                .build());
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        new Thread(new Runnable() {
            @Override
            public void run() {
                try {
                    String url = prefs(SyncJob.this).getString("url", "");
                    if (!url.isEmpty() && url.startsWith("https://")) {
                        HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
                        con.setConnectTimeout(15000);
                        con.setReadTimeout(20000);
                        if (con.getResponseCode() == 200) {
                            InputStream in = con.getInputStream();
                            ByteArrayOutputStream bo = new ByteArrayOutputStream();
                            byte[] buf = new byte[8192];
                            int n;
                            while ((n = in.read(buf)) > 0 && bo.size() < 200000) bo.write(buf, 0, n);
                            in.close();
                            String body = bo.toString("UTF-8");
                            if (body.contains("\"event\":\"message\"")) {
                                prefs(SyncJob.this).edit().putString("cache", body).putLong("cacheTime", System.currentTimeMillis()).apply();
                            }
                        }
                        con.disconnect();
                    }
                } catch (Exception ignored) {
                }
                jobFinished(params, false);
            }
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }
}
