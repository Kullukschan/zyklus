import de.didi.schaltzentrale.kern.*;
import de.didi.schaltzentrale.sprache.Worterkenner;
import java.io.*;
import java.nio.*;
import java.nio.file.*;
import java.util.*;

/** Liest Dateinamen (WAV, 16 kHz, mono) und gibt je Datei aus, was Gehoer und Spracherkennung daraus machen. args: Modellordner, Räume mit Komma */
public class SprachTest {
    public static void main(String[] x) throws Exception {
        Worterkenner w = new Worterkenner(x[0]);
        List<Geraet> lampen = new ArrayList<>();
        for (String raum : x[1].split(",")) lampen.add(new Geraet(raum, "Lampe", raum, true, "0123456789abcdef", null, null, Collections.singletonList(new Kanal(20, Kanal.SCHALTER, "", 0, 0))));
        Sprache sprache = new Sprache();
        sprache.stelle(lampen, new HashMap<>(), new HashSet<>(), new HashSet<>());
        w.wortschatz(sprache.saetze());
        BufferedReader r = new BufferedReader(new InputStreamReader(System.in));
        for (String f; (f = r.readLine()) != null; ) {
            StringBuilder aus = new StringBuilder(f);
            Gehoer g = new Gehoer(w, new Gehoer.Horcher() {
                public void satz(List<Gehoer.Wort> s, short[] ton, int n) {
                    aus.append("\t");
                    for (Gehoer.Wort o : s) aus.append(o.text).append(':').append(Math.round(o.sicher * 100)).append(' ');
                }
                public void geklatscht() { aus.append("\tKLATSCH"); }
            });
            byte[] b = Files.readAllBytes(Paths.get(f));
            ShortBuffer s = ByteBuffer.wrap(b, 44, b.length - 44).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer();
            short[] t = new short[Gehoer.STUECK];
            // Vorher hört das Handy schon eine Weile das Rauschen, das auch in der Aufnahme steckt (ihre erste halbe Sekunde)
            short[] ruhe = new short[8000];
            if (s.remaining() > 16000) { s.duplicate().get(ruhe); for (int i = 0; i < 600; i++) { System.arraycopy(ruhe, i % 50 * 160, t, 0, t.length); g.hoere(t); } }
            Random z = new Random(1);
            for (int i = 0; i < 210; i++) { for (int j = 0; j < t.length; j++) t[j] = (short) (z.nextGaussian() * 12); g.hoere(t); }
            while (s.remaining() >= t.length) { s.get(t); g.hoere(t); }
            for (int i = 0; i < 100; i++) { for (int j = 0; j < t.length; j++) t[j] = (short) (z.nextGaussian() * 12); g.hoere(t); }
            System.out.println(aus);
        }
    }
}
