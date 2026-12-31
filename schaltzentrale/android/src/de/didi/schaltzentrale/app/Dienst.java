package de.didi.schaltzentrale.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;
import de.didi.schaltzentrale.R;
import de.didi.schaltzentrale.kern.Fernzugriff;
import de.didi.schaltzentrale.kern.Zentrale;
import java.io.IOException;
import javax.net.SocketFactory;

/** Hält die Zentrale am Laufen, auch bei ausgeschaltetem Bildschirm. */
public final class Dienst extends Service {
    private static final String KANAL = "laeuft";
    static volatile boolean wlan;
    private Zentrale zentrale;
    private Fernzugriff fern;
    private PowerManager.WakeLock wach;
    private WifiManager.WifiLock funk;
    private WifiManager.MulticastLock rundruf;
    private ConnectivityManager.NetworkCallback netz;

    static void start(Context c) {
        Intent i = new Intent(c, Dienst.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (IllegalStateException e) {
            // Android verbietet den Start gerade. Beim nächsten Öffnen der App klappt er.
            Log.w("Schaltzentrale", "Dienst startet nicht", e);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        startForeground(1, meldung());
        try {
            zentrale = Haus.zentrale(this);
        } catch (IOException e) {
            Log.e("Schaltzentrale", "Geräteliste", e);
            stopSelf();
            return;
        }
        // Das Handy hängt am Strom, darum darf es wach bleiben
        wach = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "schaltzentrale:dienst");
        wach.acquire();
        WifiManager w = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
        funk = w.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "schaltzentrale");
        funk.acquire();
        rundruf = w.createMulticastLock("schaltzentrale");
        rundruf.acquire();
        zentrale.start();
        try {
            fern = Haus.fern(this);
            fern.start();
        } catch (IOException e) {
            // Zu Hause schalten geht auch ohne
            Log.e("Schaltzentrale", "Liste der Handys", e);
        }
        netz = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(Network n) {
                wlan = true;
                zentrale.netz(n.getSocketFactory());
                if (fern != null) fern.neuVerbinden();
            }

            @Override
            public void onLost(Network n) {
                wlan = false;
                zentrale.netz(SocketFactory.getDefault());
            }
        };
        ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).registerNetworkCallback(
                new NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                        .removeCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET).build(), netz);
    }

    private Notification meldung() {
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel k = new NotificationChannel(KANAL, "Zentrale läuft", NotificationManager.IMPORTANCE_LOW);
            k.setShowBadge(false);
            ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(k);
            b = new Notification.Builder(this, KANAL);
        } else {
            b = new Notification.Builder(this).setPriority(Notification.PRIORITY_LOW);
        }
        return b.setSmallIcon(R.drawable.meldung).setContentTitle("Schaltzentrale läuft").setContentText("Hält die Verbindung zu Lampen und Steckdosen")
                .setOngoing(true).setShowWhen(false)
                .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE)).build();
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (netz != null) ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(netz);
        if (fern != null) fern.stopp();
        if (zentrale != null) zentrale.stopp();
        if (rundruf != null) rundruf.release();
        if (funk != null) funk.release();
        if (wach != null) wach.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent i) {
        return null;
    }
}
