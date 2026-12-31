package de.didi.familie;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/**
 * Nächte im privaten App-Speicher: nights/&lt;id&gt;/epochs.csv (eine Zeile je 30 s), done, clips *.wav.
 * Zeilenweise angehängt, damit bei einem Abbruch nur die letzte halbe Minute fehlt.
 */
final class Nights {
    static File root(Context c) { File f = new File(c.getFilesDir(), "nights"); f.mkdirs(); return f; }
    static File dir(Context c, String id) { return id != null && id.matches("\\d{8,16}") ? new File(root(c), id) : null; }

    static void append(File dir, long t, double mov, double db, boolean snore) {
        try (FileOutputStream o = new FileOutputStream(new File(dir, "epochs.csv"), true)) {
            o.write((t + ";" + Math.round(mov * 10) / 10.0 + ";" + Math.round(db) + ";" + (snore ? 1 : 0) + "\n").getBytes(StandardCharsets.US_ASCII));
        } catch (Exception ignored) { }
    }
    static void done(File dir) { try { new File(dir, "done").createNewFile(); } catch (Exception ignored) { } }

    static JSONArray epochs(File dir) {
        JSONArray a = new JSONArray();
        File f = dir == null ? null : new File(dir, "epochs.csv");
        if (f == null || !f.exists()) return a;
        try (BufferedReader r = new BufferedReader(new InputStreamReader(new FileInputStream(f), StandardCharsets.US_ASCII))) {
            String l;
            while ((l = r.readLine()) != null) {
                String[] p = l.split(";"); if (p.length != 4) continue; // halbe Zeile nach Abbruch
                try { a.put(new JSONArray().put(Long.parseLong(p[0])).put(Double.parseDouble(p[1])).put(Double.parseDouble(p[2])).put(Integer.parseInt(p[3]))); } catch (Exception ignored) { }
            }
        } catch (Exception ignored) { }
        return a;
    }

    static JSONArray list(Context c, String running) {
        JSONArray out = new JSONArray(); File[] ds = root(c).listFiles(); if (ds == null) return out;
        java.util.Arrays.sort(ds);
        for (File d : ds) {
            try {
                boolean run = d.getName().equals(running);
                if (!run) done(d); // Dienst wurde beendet: Nacht mit dem auswerten, was da ist
                JSONArray clips = new JSONArray(); File[] fs = d.listFiles(); if (fs == null) continue;
                java.util.Arrays.sort(fs);
                for (File f : fs) if (f.getName().matches("\\d+\\.wav")) clips.put(new JSONObject().put("f", f.getName()).put("t", Long.parseLong(f.getName().replace(".wav", ""))).put("b", f.length()));
                out.put(new JSONObject().put("id", d.getName()).put("done", !run).put("n", new File(d, "epochs.csv").length()).put("clips", clips));
            } catch (Exception ignored) { }
        }
        return out;
    }
    static void delete(File d) { if (d == null) return; File[] fs = d.listFiles(); if (fs != null) for (File f : fs) f.delete(); d.delete(); }
    static void wav(File f, short[] pcm, int n) throws Exception {
        java.nio.charset.Charset a = StandardCharsets.US_ASCII; java.nio.ByteBuffer b = java.nio.ByteBuffer.allocate(58 + n).order(java.nio.ByteOrder.LITTLE_ENDIAN);
        b.put("RIFF".getBytes(a)).putInt(50 + n).put("WAVEfmt ".getBytes(a)).putInt(18).putShort((short) 7).putShort((short) 1)
                .putInt(Analyse.RATE).putInt(Analyse.RATE).putShort((short) 1).putShort((short) 8).putShort((short) 0).put("fact".getBytes(a)).putInt(4).putInt(n).put("data".getBytes(a)).putInt(n);
        double g = Analyse.gain(pcm, n); // vor dem Umwandeln, sonst werden leise Töne zu Stille
        for (int i = 0; i < n; i++) b.put(Analyse.ulaw((short) Math.round(pcm[i] * g)));
        try (FileOutputStream o = new FileOutputStream(f)) { o.write(b.array()); }
    }
    static void deleteClip(File d, String f) { if (d != null && f != null && f.matches("\\d+\\.wav")) new File(d, f).delete(); }
}
