import com.android.apksig.*;
import java.io.*; import java.security.*; import java.security.cert.X509Certificate; import java.util.*;
/** Signiert die APK (v1 + v2) mit apksig und prüft das Ergebnis. */
public class Sign {
  public static void main(String[] a) throws Exception {
    KeyStore ks = KeyStore.getInstance("PKCS12");
    try (FileInputStream f = new FileInputStream(a[2])) { ks.load(f, "zyklus".toCharArray()); }
    PrivateKey key = (PrivateKey) ks.getKey("zyklus", "zyklus".toCharArray());
    X509Certificate cert = (X509Certificate) ks.getCertificate("zyklus");
    ApkSigner.SignerConfig sc = new ApkSigner.SignerConfig.Builder("zyklus", key, Collections.singletonList(cert)).build();
    new ApkSigner.Builder(Collections.singletonList(sc)).setInputApk(new File(a[0])).setOutputApk(new File(a[1]))
        .setMinSdkVersion(24).setV1SigningEnabled(false).setV2SigningEnabled(true).build().sign();
    ApkVerifier.Result r = new ApkVerifier.Builder(new File(a[1])).build().verify();
    System.out.println("verified=" + r.isVerified() + " v1=" + r.isVerifiedUsingV1Scheme() + " v2=" + r.isVerifiedUsingV2Scheme());
    for (Object e : r.getErrors()) System.out.println("ERR " + e);
  }
}
