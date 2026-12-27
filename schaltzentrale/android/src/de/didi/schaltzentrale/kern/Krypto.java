package de.didi.schaltzentrale.kern;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/** Kleine Helfer rund um AES, HMAC und Base64. Läuft auf Android 6 und im normalen Java. */
final class Krypto {
    private static final SecureRandom ZUFALL = new SecureRandom();
    private static final String B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

    private Krypto() {}

    static byte[] zufall(int n) {
        byte[] b = new byte[n];
        ZUFALL.nextBytes(b);
        return b;
    }

    static byte[] ecb(boolean verschluesseln, byte[] key, byte[] daten, boolean auffuellen) throws GeneralSecurityException {
        Cipher c = Cipher.getInstance(auffuellen ? "AES/ECB/PKCS5Padding" : "AES/ECB/NoPadding");
        c.init(verschluesseln ? Cipher.ENCRYPT_MODE : Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"));
        return c.doFinal(daten);
    }

    /** Beim Verschlüsseln hängt die 16 Byte lange Prüfmarke hinten an, beim Entschlüsseln wird sie dort erwartet. */
    static byte[] gcm(boolean verschluesseln, byte[] key, byte[] iv, byte[] kopf, byte[] daten) throws GeneralSecurityException {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(verschluesseln ? Cipher.ENCRYPT_MODE : Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, iv));
        if (kopf != null) c.updateAAD(kopf);
        return c.doFinal(daten);
    }

    static byte[] hmac(byte[] key, byte[] daten) throws GeneralSecurityException {
        Mac m = Mac.getInstance("HmacSHA256");
        m.init(new SecretKeySpec(key, "HmacSHA256"));
        return m.doFinal(daten);
    }

    static byte[] md5(byte[] daten) throws GeneralSecurityException {
        return MessageDigest.getInstance("MD5").digest(daten);
    }

    static String hex(byte[] b) {
        StringBuilder s = new StringBuilder(b.length * 2);
        for (byte x : b) s.append(Character.forDigit((x >> 4) & 15, 16)).append(Character.forDigit(x & 15, 16));
        return s.toString();
    }

    static byte[] utf8(String s) {
        return s.getBytes(StandardCharsets.UTF_8);
    }

    static String text(byte[] b) {
        return new String(b, StandardCharsets.UTF_8);
    }

    static byte[] zusammen(byte[]... teile) {
        int n = 0;
        for (byte[] t : teile) n += t.length;
        byte[] r = new byte[n];
        int p = 0;
        for (byte[] t : teile) {
            System.arraycopy(t, 0, r, p, t.length);
            p += t.length;
        }
        return r;
    }

    static byte[] ab(byte[] b, int von) {
        return Arrays.copyOfRange(b, von, b.length);
    }

    static boolean beginntMit(byte[] b, byte[] anfang) {
        if (b.length < anfang.length) return false;
        for (int i = 0; i < anfang.length; i++) if (b[i] != anfang[i]) return false;
        return true;
    }

    // java.util.Base64 gibt es auf Android erst ab Version 8
    static String base64(byte[] b) {
        StringBuilder s = new StringBuilder((b.length + 2) / 3 * 4);
        for (int i = 0; i < b.length; i += 3) {
            int n = (b[i] & 255) << 16 | (i + 1 < b.length ? (b[i + 1] & 255) << 8 : 0) | (i + 2 < b.length ? b[i + 2] & 255 : 0);
            s.append(B64.charAt(n >> 18)).append(B64.charAt(n >> 12 & 63));
            s.append(i + 1 < b.length ? B64.charAt(n >> 6 & 63) : '=');
            s.append(i + 2 < b.length ? B64.charAt(n & 63) : '=');
        }
        return s.toString();
    }

    static byte[] base64(String s) throws GeneralSecurityException {
        int n = 0;
        for (int i = 0; i < s.length(); i++) if (B64.indexOf(s.charAt(i)) >= 0) n++;
        byte[] r = new byte[n * 6 / 8];
        int puffer = 0, bits = 0, p = 0;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '=' || c == '\n' || c == '\r') continue;
            int w = B64.indexOf(c);
            if (w < 0) throw new GeneralSecurityException("kein Base64");
            puffer = puffer << 6 | w;
            bits += 6;
            if (bits >= 8) {
                bits -= 8;
                if (p < r.length) r[p++] = (byte) (puffer >> bits);
            }
        }
        return r;
    }
}
