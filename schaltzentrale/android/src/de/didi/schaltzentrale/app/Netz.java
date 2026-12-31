package de.didi.schaltzentrale.app;

import android.content.Context;
import android.os.Build;
import android.util.Log;
import de.didi.schaltzentrale.R;
import de.didi.schaltzentrale.kern.Fernzugriff;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.security.cert.Certificate;
import java.security.cert.CertificateFactory;
import java.util.Collections;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManagerFactory;

/** Verbindungen ins Internet. Android vor 7.1.1 kennt die Wurzelzertifikate von Let's Encrypt noch nicht, die bringt die App dafür mit. */
final class Netz implements Fernzugriff.Netz {
    private final SSLSocketFactory fabrik;

    Netz(Context c) {
        fabrik = Build.VERSION.SDK_INT < 26 ? mitWurzeln(c) : null;
    }

    private static SSLSocketFactory mitWurzeln(Context c) {
        try {
            KeyStore alle = KeyStore.getInstance(KeyStore.getDefaultType());
            alle.load(null, null);
            KeyStore system = KeyStore.getInstance("AndroidCAStore");
            system.load(null, null);
            for (String a : Collections.list(system.aliases())) if (a.startsWith("system:")) alle.setCertificateEntry(a, system.getCertificate(a));
            int n = 0;
            try (InputStream i = c.getResources().openRawResource(R.raw.wurzeln)) {
                for (Certificate z : CertificateFactory.getInstance("X.509").generateCertificates(i)) alle.setCertificateEntry("app" + n++, z);
            }
            TrustManagerFactory t = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
            t.init(alle);
            SSLContext s = SSLContext.getInstance("TLS");
            s.init(null, t.getTrustManagers(), null);
            return s.getSocketFactory();
        } catch (GeneralSecurityException | IOException e) {
            Log.w("Schaltzentrale", "Wurzelzertifikate", e);
            return null;
        }
    }

    @Override
    public HttpURLConnection oeffne(URL u) throws IOException {
        HttpURLConnection c = (HttpURLConnection) u.openConnection();
        if (fabrik != null && c instanceof HttpsURLConnection) ((HttpsURLConnection) c).setSSLSocketFactory(fabrik);
        return c;
    }
}
