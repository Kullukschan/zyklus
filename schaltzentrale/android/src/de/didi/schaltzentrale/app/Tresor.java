package de.didi.schaltzentrale.app;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import de.didi.schaltzentrale.kern.Zentrale;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.Arrays;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Verschlüsselter Speicher. Der Schlüssel dazu liegt im Android-Keystore und verlässt das Handy nicht. */
final class Tresor implements Zentrale.Speicher {
    private static final String NAME = "geraete";
    private final AtomicFile datei;

    Tresor(Context c, String name) {
        datei = new AtomicFile(new File(c.getFilesDir(), name));
    }

    private static SecretKey schluessel() throws GeneralSecurityException, IOException {
        KeyStore k = KeyStore.getInstance("AndroidKeyStore");
        k.load(null);
        SecretKey s = (SecretKey) k.getKey(NAME, null);
        if (s != null) return s;
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(NAME, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build());
        return g.generateKey();
    }

    @Override
    public synchronized String lesen() throws IOException {
        if (!datei.getBaseFile().exists()) return null;
        byte[] b = datei.readFully();
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, schluessel(), new GCMParameterSpec(128, Arrays.copyOf(b, 12)));
            return new String(c.doFinal(b, 12, b.length - 12), StandardCharsets.UTF_8);
        } catch (GeneralSecurityException | RuntimeException e) {
            throw new IOException("Gespeichertes lässt sich nicht entschlüsseln", e);
        }
    }

    @Override
    public synchronized void schreiben(String s) throws IOException {
        byte[] iv, inhalt;
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, schluessel());
            iv = c.getIV();
            inhalt = c.doFinal(s.getBytes(StandardCharsets.UTF_8));
        } catch (GeneralSecurityException | RuntimeException e) {
            throw new IOException("Speichern lässt sich nicht verschlüsseln", e);
        }
        FileOutputStream f = datei.startWrite();
        try {
            f.write(iv);
            f.write(inhalt);
            datei.finishWrite(f);
        } catch (IOException e) {
            datei.failWrite(f);
            throw e;
        }
    }
}
