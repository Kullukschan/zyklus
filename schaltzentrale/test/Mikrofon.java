package de.didi.schaltzentrale.app;

import android.content.Context;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;

/** Ersetzt im Test das Mikrofon: spielt files/ton.raw (16 kHz, 16 Bit) in Echtzeit ab und löscht die Datei, sonst Stille. */
final class Mikrofon implements AutoCloseable {
    private final File datei;
    private FileInputStream f;
    private long naechste = System.nanoTime();
    private final java.util.Random r = new java.util.Random();

    Mikrofon(Context c) {
        datei = new File(c.getFilesDir(), "ton.raw");
    }

    void lies(short[] ton) throws IOException {
        naechste += 10000000;
        long rest = naechste - System.nanoTime();
        if (rest > 0) try { Thread.sleep(rest / 1000000); } catch (InterruptedException e) { throw new IOException(e); }
        if (f == null && datei.exists()) { f = new FileInputStream(datei); datei.delete(); }
        byte[] b = new byte[ton.length * 2];
        if (f != null && f.read(b) < b.length) { f.close(); f = null; }
        for (int i = 0; i < ton.length; i++) ton[i] = f == null ? (short) (r.nextGaussian() * 12) : (short) (b[2 * i] & 255 | b[2 * i + 1] << 8);
    }

    @Override
    public void close() {}
}
