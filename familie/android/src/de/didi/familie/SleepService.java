package de.didi.familie;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import java.io.File;
import java.util.ArrayDeque;

/** Misst nachts Bewegung und Geräusche. Ton wird nur im Arbeitsspeicher ausgewertet; gespeichert werden höchstens 20 kurze Ausschnitte mit Schnarchen und, wenn gewünscht, 20 mit anderen Geräuschen. */
public class SleepService extends Service implements SensorEventListener {
    static volatile String running; static volatile long since;
    private static final int CLIP_SEC = 12, MAX_CLIPS = 20;
    private volatile boolean on; private Thread th; private PowerManager.WakeLock wl; private SensorManager sm;
    private final Analyse.Motion motion = new Analyse.Motion();
    private File dir; private int win; private long planned; // nur der abends gestellte Wecker darf früher klingeln, nicht das Schlummern
    private boolean keepSnore, keepOther;

    static void stop(Context c) { if (running != null) c.startService(new Intent(c, SleepService.class).setAction("ende")); }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        if (i == null || "ende".equals(i.getAction())) { finish(); return START_NOT_STICKY; }
        if (on) return START_NOT_STICKY;
        Alarms.channels(this);
        long wake = planned = Alarms.wake(this);
        String t = wake > 0 ? "Wecker spätestens um " + android.text.format.DateFormat.format("HH:mm", wake) : "Ohne Wecker";
        Notification n = new Notification.Builder(this, Alarms.CH_SLEEP).setSmallIcon(R.drawable.ic_note).setContentTitle("Schlafmessung läuft").setContentText(t).setOngoing(true).setContentIntent(Alarms.open(this))
                .addAction(new Notification.Action.Builder(null, "Messung beenden", android.app.PendingIntent.getService(this, 8, new Intent(this, SleepService.class).setAction("ende"), android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE)).build()).build();
        try { if (Build.VERSION.SDK_INT >= 30) startForeground(8, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE); else startForeground(8, n); }
        catch (Exception e) { stopSelf(); return START_NOT_STICKY; } // der Wecker ist davon unabhängig gestellt
        win = i.getIntExtra("win", 0); keepSnore = i.getBooleanExtra("snore", true); keepOther = i.getBooleanExtra("other", false);
        since = System.currentTimeMillis(); String name = String.valueOf(since); dir = new File(Nights.root(this), name); dir.mkdirs(); running = name; on = true;
        wl = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "familie:schlaf"); wl.acquire(16 * 3600000L);
        sm = (SensorManager) getSystemService(SENSOR_SERVICE); Sensor acc = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        if (acc != null) sm.registerListener(this, acc, 100000);
        th = new Thread(this::loop, "schlaf"); th.start();
        return START_NOT_STICKY;
    }
    @Override public void onSensorChanged(SensorEvent e) { synchronized (motion) { motion.add(e.values[0], e.values[1], e.values[2]); } }
    @Override public void onAccuracyChanged(Sensor s, int a) { }

    private AudioRecord mic() {
        int min = AudioRecord.getMinBufferSize(Analyse.RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        AudioRecord r = null;
        try {
            r = new AudioRecord(MediaRecorder.AudioSource.MIC, Analyse.RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, Math.max(min, Analyse.RATE * 4));
            if (r.getState() != AudioRecord.STATE_INITIALIZED) throw new IllegalStateException();
            r.startRecording(); return r;
        } catch (Exception e) { if (r != null) r.release(); return null; }
    }
    private void loop() {
        AudioRecord rec = mic(); long micTry = System.currentTimeMillis();
        Analyse.Snore sn = new Analyse.Snore(); Analyse.Loud ld = new Analyse.Loud(); boolean keep = keepSnore || keepOther, other = false; int others = 0; long lastOther = 0, lastSnore = 0; short[] b = new short[Analyse.FRAME], ring = new short[Analyse.RATE * CLIP_SEC]; int pos = 0; long filled = 0;
        int frames = 0, moveSec = 0, clips = 0; boolean rustle = false, snore = false; double dbMax = 0; long lastClip = 0, clipAt = 0;
        long next = System.currentTimeMillis() + 1000, epoch = System.currentTimeMillis(); ArrayDeque<Double> mv = new ArrayDeque<>();
        while (on) {
            int n = -1;
            if (rec != null) { n = rec.read(b, 0, b.length); if (n <= 0) { try { rec.release(); } catch (Exception ignored) { } rec = null; } }
            if (rec == null) {
                try { Thread.sleep(50); } catch (InterruptedException e) { break; }
                if (System.currentTimeMillis() - micTry > 60000) { micTry = System.currentTimeMillis(); rec = mic(); } // Mikrofon kurz von anderer App belegt
            } else if (n > 0) {
                boolean hit = sn.frame(b, n); dbMax = Math.max(dbMax, sn.lastDb); if (sn.rustle) rustle = true;
                if (keep) { for (int k = 0; k < n; k++) { ring[pos] = b[k]; pos = (pos + 1) % ring.length; } filled += n; }
                long now = System.currentTimeMillis();
                boolean loud = ld.frame(Math.pow(10, sn.lastDb / 20)); if (hit) { snore = true; lastSnore = now; if (keepSnore && clipAt == 0 && clips < MAX_CLIPS && now - lastClip > 15 * 60000L) { clipAt = now + 4000; other = false; } }
                // andere Geräusche erst nach drei Minuten, sonst wird das Hinlegen aufgenommen
                else if (loud && keepOther && clipAt == 0 && others < MAX_CLIPS && now - since > 3 * 60000L && now - lastOther > 10 * 60000L && now - lastSnore > 60000L) { clipAt = now + 5000; other = true; }
                if (clipAt > 0 && now >= clipAt && filled >= ring.length) {
                    short[] out = new short[ring.length]; for (int k = 0; k < out.length; k++) out[k] = ring[(pos + k) % ring.length];
                    try { Nights.wav(new File(dir, (now - CLIP_SEC * 1000L) + ".wav"), out, out.length); if (other) others++; else clips++; } catch (Exception ignored) { }
                    if (other) lastOther = now; else lastClip = now; clipAt = 0;
                }
            }
            long now = System.currentTimeMillis();
            if (now >= next) {
                boolean m; synchronized (motion) { m = motion.second(); }
                if (m || (rustle && !snore)) moveSec++; rustle = false; next = Math.max(next + 1000, now);
            }
            if (now - epoch >= 30000) {
                double mov = Math.min(10, moveSec / 3.0); Nights.append(dir, epoch, mov, dbMax, snore);
                mv.add(mov); if (mv.size() > 40) mv.poll();
                epoch = now; moveSec = 0; snore = false; dbMax = 0;
                long wake = Alarms.wake(this);
                if (win > 0 && wake > 0 && wake == planned && now < wake && wake - now <= win * 60000L && now - since > 90 * 60000L && !AlarmService.ringing) {
                    double[] a = new double[mv.size()]; int k = 0; for (double x : mv) a[k++] = x;
                    // Der späteste Zeitpunkt wird erst gelöscht, wenn es wirklich klingelt
                    if (Analyse.lightNow(a)) { win = 0; try { AlarmService.ring(this); long end = now + 8000; while (!AlarmService.ringing && System.currentTimeMillis() < end) Thread.sleep(100); if (AlarmService.ringing) Alarms.set(this, 0); } catch (Exception ignored) { } }
                }
                if (now - since > 15 * 3600000L) { stop(this); }
            }
        }
        if (rec != null) try { rec.stop(); rec.release(); } catch (Exception ignored) { }
    }
    private void finish() {
        boolean was = on; on = false;
        if (sm != null) sm.unregisterListener(this);
        if (th != null) try { th.join(1500); } catch (InterruptedException ignored) { }
        if (was && dir != null) Nights.done(dir);
        running = null; if (wl != null && wl.isHeld()) wl.release();
        stopForeground(true); stopSelf();
    }
    @Override public void onDestroy() { if (on) finish(); super.onDestroy(); }
    @Override public IBinder onBind(Intent i) { return null; }
}
