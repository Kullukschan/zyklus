package de.didi.schaltzentrale.kern;

import java.io.IOException;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.security.GeneralSecurityException;
import java.util.Arrays;
import java.util.Collections;
import org.json.JSONException;
import org.json.JSONObject;

/** Hört, welche Geräte sich im WLAN melden. Sie rufen alle paar Sekunden ihre Kennung, Adresse und Version ins Netz. */
final class Suche {
    interface Fund {
        void gefunden(String id, String ip, String version);
    }

    private static final int[] PORTS = {6666, 6667, 7000};
    private static final int NACHFRAGE_MS = 15000;
    private final Fund fund;
    private volatile boolean laeuft;
    private final DatagramSocket[] sockets = new DatagramSocket[PORTS.length];

    Suche(Fund fund) {
        this.fund = fund;
    }

    synchronized void start() {
        if (laeuft) return;
        laeuft = true;
        for (int i = 0; i < PORTS.length; i++) {
            final int n = i;
            Zentrale.thread("suche-" + PORTS[i], () -> hoere(n));
        }
        Zentrale.thread("suche-frage", this::frageDauernd);
    }

    synchronized void stopp() {
        laeuft = false;
        for (DatagramSocket s : sockets) if (s != null) s.close();
    }

    private void hoere(int n) {
        while (laeuft) {
            try (DatagramSocket s = new DatagramSocket(null)) {
                synchronized (this) {
                    if (!laeuft) return;
                    sockets[n] = s;
                }
                s.setReuseAddress(true);
                s.setBroadcast(true);
                s.bind(new InetSocketAddress(PORTS[n]));
                byte[] puffer = new byte[4096];
                while (laeuft) {
                    DatagramPacket p = new DatagramPacket(puffer, puffer.length);
                    s.receive(p);
                    lies(Arrays.copyOf(p.getData(), p.getLength()));
                }
            } catch (IOException e) {
                if (laeuft) schlaf(5000);
            }
        }
    }

    private void lies(byte[] p) {
        try {
            byte[] key = udpKey(), inhalt = p;
            if (p.length >= 4 && p[0] == 0 && p[1] == 0) {
                boolean neu = (p[2] & 255) == 0x66;
                inhalt = Rahmen.lesen(p, neu ? key : null).inhalt;
                if (!neu && !(inhalt.length > 0 && inhalt[0] == '{')) inhalt = Krypto.ecb(false, key, inhalt, true);
            } else {
                inhalt = Krypto.ecb(false, key, p, true);
            }
            JSONObject o = new JSONObject(Krypto.text(inhalt).trim());
            String id = o.optString("gwId"), ip = o.optString("ip"), version = o.optString("version");
            if (!id.isEmpty() && !ip.isEmpty() && !version.isEmpty()) fund.gefunden(id, ip, version);
        } catch (IOException | GeneralSecurityException | JSONException | IllegalArgumentException e) {
            // Fremde oder kaputte Pakete gehören zum Alltag im WLAN
        }
    }

    /** Geräte mit 3.5 melden sich oft erst, wenn man sie fragt. */
    private void frageDauernd() {
        while (laeuft) {
            try {
                for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                    if (!n.isUp() || n.isLoopback()) continue;
                    for (InterfaceAddress a : n.getInterfaceAddresses()) frage(a.getAddress(), a.getBroadcast());
                }
            } catch (IOException | GeneralSecurityException | JSONException e) {
                // nächste Runde
            }
            schlaf(NACHFRAGE_MS);
        }
    }

    private static void frage(InetAddress ich, InetAddress alle) throws GeneralSecurityException, JSONException {
        if (!(ich instanceof Inet4Address) || alle == null) return;
        byte[] p = Rahmen.packen6699(0, 0x25, Krypto.utf8(new JSONObject().put("from", "app").put("ip", ich.getHostAddress()).toString()), udpKey());
        try (DatagramSocket s = new DatagramSocket(new InetSocketAddress(ich, 0))) {
            s.setBroadcast(true);
            s.send(new DatagramPacket(p, p.length, alle, 7000));
        } catch (IOException e) {
            // dieses Netz kann keine Rundrufe, zum Beispiel Mobilfunk
        }
    }

    /** Fester, öffentlich bekannter Schlüssel, mit dem alle Tuya-Geräte ihre Rundrufe verpacken. */
    static byte[] udpKey() throws GeneralSecurityException {
        return Krypto.md5(Krypto.utf8("yGAdlopoPVldABfn"));
    }

    private static void schlaf(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
