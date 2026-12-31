package de.didi.schaltzentrale.kern;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.zip.CRC32;

/**
 * Ein Datenpaket des lokalen Tuya-Protokolls. Es gibt zwei Bauformen: 55AA (bis 3.4) und 6699 (ab 3.5).
 * Aufbau nachgebaut nach TinyTuya (MIT-Lizenz, Copyright Jason Cox).
 */
final class Rahmen {
    static final int KOPF_55AA = 16, KOPF_6699 = 18;
    static final int MARKE_55AA = 0x55AA, MARKE_6699 = 0x6699;
    private static final int ENDE_55AA = 0xAA55, ENDE_6699 = 0x9966;
    private static final int MAX = 65536;

    final int befehl;
    /** Rückgabewert des Geräts, 0 heißt in Ordnung. */
    final int code;
    final byte[] inhalt;

    private Rahmen(int befehl, int code, byte[] inhalt) {
        this.befehl = befehl;
        this.code = code;
        this.inhalt = inhalt;
    }

    /** hmacKey nur ab 3.4, sonst null. */
    static byte[] packen55aa(int nr, int befehl, byte[] inhalt, byte[] hmacKey) throws GeneralSecurityException {
        int pruef = hmacKey == null ? 4 : 32;
        ByteBuffer b = ByteBuffer.allocate(KOPF_55AA + inhalt.length + pruef + 4);
        b.putInt(MARKE_55AA).putInt(nr).putInt(befehl).putInt(inhalt.length + pruef + 4).put(inhalt);
        byte[] bisher = Arrays.copyOf(b.array(), b.position());
        if (hmacKey == null) b.putInt(crc(bisher)); else b.put(Krypto.hmac(hmacKey, bisher));
        b.putInt(ENDE_55AA);
        return b.array();
    }

    static byte[] packen6699(int nr, int befehl, byte[] inhalt, byte[] key) throws GeneralSecurityException {
        ByteBuffer b = ByteBuffer.allocate(KOPF_6699 + 12 + inhalt.length + 16 + 4);
        b.putInt(MARKE_6699).putShort((short) 0).putInt(nr).putInt(befehl).putInt(12 + inhalt.length + 16);
        byte[] kopf = Arrays.copyOfRange(b.array(), 4, KOPF_6699);
        byte[] iv = Krypto.zufall(12);
        b.put(iv).put(Krypto.gcm(true, key, iv, kopf, inhalt)).putInt(ENDE_6699);
        return b.array();
    }

    static int kopfLaenge(int marke) throws IOException {
        if (marke == MARKE_55AA) return KOPF_55AA;
        if (marke == MARKE_6699) return KOPF_6699;
        throw new IOException("Unbekannter Paketanfang");
    }

    /** Wie viele Bytes nach dem Kopf noch kommen. */
    static int restLaenge(byte[] kopf) throws IOException {
        ByteBuffer b = ByteBuffer.wrap(kopf);
        boolean neu = b.getInt(0) == MARKE_6699;
        int n = b.getInt(neu ? 14 : 12);
        if (n < 8 || n > MAX) throw new IOException("Unsinnige Paketlänge " + n);
        return neu ? n + 4 : n;
    }

    /** key: bei 55AA der HMAC-Schlüssel (oder null für CRC), bei 6699 der AES-Schlüssel. */
    static Rahmen lesen(byte[] p, byte[] key) throws IOException, GeneralSecurityException {
        if (p.length < KOPF_55AA) throw new IOException("Paket zu kurz");
        ByteBuffer b = ByteBuffer.wrap(p);
        int marke = b.getInt(0), kopf = kopfLaenge(marke);
        if (p.length < kopf || p.length < kopf + restLaenge(p)) throw new IOException("Paket zu kurz");
        int ende = kopf + restLaenge(p);
        if (marke == MARKE_6699) {
            if (ende - 4 - 16 < kopf + 12) throw new IOException("Paket zu kurz");
            byte[] klar = Krypto.gcm(false, key, Arrays.copyOfRange(p, kopf, kopf + 12), Arrays.copyOfRange(p, 4, kopf),
                    Arrays.copyOfRange(p, kopf + 12, ende - 4));
            return mitCode(b.getInt(10), klar);
        }
        int pruef = key == null ? 4 : 32, bis = ende - 4 - pruef;
        if (bis < kopf) throw new IOException("Paket zu kurz");
        byte[] davor = Arrays.copyOf(p, bis);
        boolean gut = key == null ? b.getInt(bis) == crc(davor)
                : MessageDigest.isEqual(Krypto.hmac(key, davor), Arrays.copyOfRange(p, bis, bis + 32));
        if (!gut) throw new GeneralSecurityException("Prüfsumme falsch");
        return mitCode(b.getInt(8), Arrays.copyOfRange(p, kopf, bis));
    }

    /** Geräte stellen dem Inhalt meist einen 4 Byte langen Rückgabewert voran, aber nicht immer. */
    private static Rahmen mitCode(int befehl, byte[] inhalt) {
        if (inhalt.length >= 4 && inhalt[0] == 0 && inhalt[1] == 0 && inhalt[2] == 0)
            return new Rahmen(befehl, inhalt[3] & 255, Krypto.ab(inhalt, 4));
        return new Rahmen(befehl, 0, inhalt);
    }

    private static int crc(byte[] b) {
        CRC32 c = new CRC32();
        c.update(b, 0, b.length);
        return (int) c.getValue();
    }
}
