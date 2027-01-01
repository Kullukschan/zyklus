package de.didi.schaltzentrale.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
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
import de.didi.schaltzentrale.kern.Plan;
import de.didi.schaltzentrale.kern.Zentrale;
import java.io.IOException;
import javax.net.SocketFactory;

/** Hält die Zentrale am Laufen, auch bei ausgeschaltetem Bildschirm. */
public final class Dienst extends Service {
    private static final String KANAL = "laeuft";
    static volatile boolean wlan;
    private Zentrale zentrale;
    private Fernzugriff fern;
    private Ohr ohr;
    private Plan plan;
    private PowerManager.WakeLock wach;
    private WifiManager.WifiLock funk;
    private WifiManager.MulticastLock rundruf;
    private ConnectivityManager.NetworkCallback netz;

    /** sichtbar: Die App ist gerade offen. Nur dann erlaubt Android ab Version 11 das Mikrofon. */
    static void start(Context c, boolean sichtbar) {
        Intent i = new Intent(c, Dienst.class).putExtra("sichtbar", sichtbar);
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
        vordergrund(false);
        try {
            zentrale = Haus.zentrale(this);
            plan = Haus.plan(this);
            ohr = Haus.ohr(this);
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
        plan.start();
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

    private void vordergrund(boolean mikrofon) {
        Notification m = meldung(mikrofon);
        if (Build.VERSION.SDK_INT < 30) {
            startForeground(1, m);
            return;
        }
        int art = ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE;
        try {
            startForeground(1, m, mikrofon ? art | ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE : art);
        } catch (SecurityException e) {
            Log.w("Schaltzentrale", "Mikrofon im Hintergrund", e);
            startForeground(1, m, art);
        }
    }

    private Notification meldung(boolean mikrofon) {
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel k = new NotificationChannel(KANAL, "Zentrale läuft", NotificationManager.IMPORTANCE_LOW);
            k.setShowBadge(false);
            ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).createNotificationChannel(k);
            b = new Notification.Builder(this, KANAL);
        } else {
            b = new Notification.Builder(this).setPriority(Notification.PRIORITY_LOW);
        }
        String text = "Hält die Verbindung zu Lampen und Steckdosen";
        if (mikrofon && ohr.modellDa()) text = "Hört mit und schaltet Lampen und Steckdosen";
        else if (ohr != null && ohr.an() && ohr.stand() == Ohr.Stand.OEFFNEN) text = "Tippe hier, damit das Mithören wieder startet";
        return b.setSmallIcon(R.drawable.meldung).setContentTitle("Schaltzentrale läuft").setContentText(text)
                .setOngoing(true).setShowWhen(false)
                .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE)).build();
    }

    @Override
    public int onStartCommand(Intent i, int flags, int id) {
        if (ohr == null) return START_STICKY;
        boolean darf = Build.VERSION.SDK_INT < 30 || i != null && i.getBooleanExtra("sichtbar", false);
        // Ein laufendes Mithören nicht herabstufen, wenn der Dienst nebenbei noch einmal angestoßen wird
        if (darf) vordergrund(ohr.an() && ohr.erlaubt());
        ohr.anpassen(darf);
        // Nur über startForeground: Ein notify() daneben kann Android vor der älteren Meldung zustellen
        if (!darf && ohr.stand() == Ohr.Stand.OEFFNEN) vordergrund(false);
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        if (netz != null) ((ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE)).unregisterNetworkCallback(netz);
        if (ohr != null) ohr.stopp();
        if (fern != null) fern.stopp();
        if (plan != null) plan.stopp();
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
