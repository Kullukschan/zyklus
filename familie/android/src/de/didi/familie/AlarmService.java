package de.didi.familie;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTrack;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;

/** Klingelt, bis jemand reagiert, höchstens 20 Minuten. */
public class AlarmService extends Service {
    static volatile boolean ringing;
    private final Handler h = new Handler(Looper.getMainLooper());
    private MediaPlayer mp; private AudioTrack tone; private PowerManager.WakeLock wl; private float vol = 0.15f;

    static void ring(Context c) { c.startForegroundService(new Intent(c, AlarmService.class).setAction("klingeln")); }
    static PendingIntent act(Context c, String a, int n) { return PendingIntent.getService(c, n, new Intent(c, AlarmService.class).setAction(a), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        String a = i == null ? "klingeln" : i.getAction();
        if ("aus".equals(a) || "schlummern".equals(a)) {
            if ("schlummern".equals(a)) Alarms.set(this, System.currentTimeMillis() + 9 * 60000L);
            else SleepService.stop(this); // aufgestanden: Nacht abschließen
            quit(); return START_NOT_STICKY;
        }
        Alarms.channels(this);
        PendingIntent full = PendingIntent.getActivity(this, 5, new Intent(this, AlarmActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, Alarms.CH_ALARM).setSmallIcon(R.drawable.ic_note).setContentTitle("Guten Morgen").setContentText("Der Wecker klingelt")
                .setCategory(Notification.CATEGORY_ALARM).setVisibility(Notification.VISIBILITY_PUBLIC).setOngoing(true).setFullScreenIntent(full, true).setContentIntent(full)
                .addAction(new Notification.Action.Builder(null, "Ausschalten", act(this, "aus", 6)).build()).addAction(new Notification.Action.Builder(null, "9 Minuten schlummern", act(this, "schlummern", 7)).build()).build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(7, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK); else startForeground(7, n);
        if (ringing) return START_STICKY;
        ringing = true;
        wl = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "familie:wecker"); wl.acquire(25 * 60000L);
        AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
        // nie stumm: mindestens 40 % Weckerlautstärke
        try { int max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM), min = Math.max(1, max * 2 / 5); if (am.getStreamVolume(AudioManager.STREAM_ALARM) < min) am.setStreamVolume(AudioManager.STREAM_ALARM, min, 0); } catch (SecurityException ignored) { }
        play(); vibrate(); louder();
        h.postDelayed(this::quit, 20 * 60000L);
        return START_STICKY;
    }
    private void play() {
        AudioAttributes aa = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
        for (int t : new int[]{RingtoneManager.TYPE_ALARM, RingtoneManager.TYPE_RINGTONE}) {
            Uri u = RingtoneManager.getActualDefaultRingtoneUri(this, t); if (u == null) u = RingtoneManager.getDefaultUri(t); if (u == null) continue;
            MediaPlayer m = new MediaPlayer();
            try {
                m.setAudioAttributes(aa); m.setDataSource(this, u); m.setLooping(true); m.setVolume(vol, vol);
                m.setOnErrorListener((x, w, e) -> { try { x.release(); } catch (Exception ignored) { } mp = null; beep(aa); return true; });
                m.prepare(); m.start(); mp = m; return;
            } catch (Exception e) { m.release(); }
        }
        beep(aa);
    }
    /** eigener Ton, falls kein Klingelton lesbar ist */
    private void beep(AudioAttributes aa) {
        int r = 22050; short[] s = new short[r];
        for (int i = 0; i < r; i++) { int q = i % (r / 4); if (i < r / 2 && q < r / 8) s[i] = (short) (Math.sin(2 * Math.PI * 880 * i / r) * 24000 * Math.min(1, Math.min(q, r / 8 - q) / 200.0)); }
        try {
            tone = new AudioTrack(aa, new AudioFormat.Builder().setSampleRate(r).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build(), s.length * 2, AudioTrack.MODE_STATIC, AudioManager.AUDIO_SESSION_ID_GENERATE);
            tone.write(s, 0, s.length); tone.setLoopPoints(0, s.length, -1); tone.setVolume(vol); tone.play();
        } catch (Exception ignored) { }
    }
    private void louder() {
        if (!ringing) return; vol = Math.min(1f, vol + 0.05f);
        try { if (mp != null) mp.setVolume(vol, vol); if (tone != null) tone.setVolume(vol); } catch (Exception ignored) { }
        if (vol < 1f) h.postDelayed(this::louder, 2500);
    }
    private void vibrate() {
        try { ((Vibrator) getSystemService(VIBRATOR_SERVICE)).vibrate(VibrationEffect.createWaveform(new long[]{4000, 500, 900}, 1), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build()); } catch (Exception ignored) { }
    }
    private void quit() {
        ringing = false; h.removeCallbacksAndMessages(null);
        try { if (mp != null) mp.release(); } catch (Exception ignored) { } mp = null;
        try { if (tone != null) tone.release(); } catch (Exception ignored) { } tone = null;
        try { ((Vibrator) getSystemService(VIBRATOR_SERVICE)).cancel(); } catch (Exception ignored) { }
        if (wl != null && wl.isHeld()) wl.release();
        sendBroadcast(new Intent("de.didi.familie.WECKER_AUS").setPackage(getPackageName()));
        stopForeground(true); getSystemService(NotificationManager.class).cancel(7); stopSelf();
    }
    @Override public void onDestroy() { ringing = false; h.removeCallbacksAndMessages(null); try { if (mp != null) mp.release(); if (tone != null) tone.release(); } catch (Exception ignored) { } super.onDestroy(); }
    @Override public IBinder onBind(Intent i) { return null; }
}
