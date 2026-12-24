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
                for (File f : fs) if (f.getName().matches("\\d+\\.wav")) clips.put(new JSONObject().put("f", f.getName()).put("t", Long.parseLong(f.getName().replace(".wav", ""))));
                out.put(new JSONObject().put("id", d.getName()).put("done", !run).put("n", new File(d, "epochs.csv").length()).put("clips", clips));
            } catch (Exception ignored) { }
        }
        return out;
    }
    static void delete(File d) { if (d == null) return; File[] fs = d.listFiles(); if (fs != null) for (File f : fs) f.delete(); d.delete(); }
    /** Tonaufnahmen nach 14 Tagen, ganze Nächte nach 400 Tagen löschen */
    static void cleanup(Context c) {
        long now = System.currentTimeMillis(); File[] ds = root(c).listFiles(); if (ds == null) return;
        for (File d : ds) {
            long t; try { t = Long.parseLong(d.getName()); } catch (Exception e) { continue; }
            if (now - t > 400L * 86400000L) { delete(d); continue; }
            if (now - t > 14L * 86400000L) { File[] fs = d.listFiles(); if (fs != null) for (File f : fs) if (f.getName().endsWith(".wav")) f.delete(); }
        }
    }
    static void wav(File f, short[] pcm, int n) throws Exception {
        java.nio.ByteBuffer b = java.nio.ByteBuffer.allocate(44 + n * 2).order(java.nio.ByteOrder.LITTLE_ENDIAN);
        b.put("RIFF".getBytes(StandardCharsets.US_ASCII)).putInt(36 + n * 2).put("WAVEfmt ".getBytes(StandardCharsets.US_ASCII)).putInt(16).putShort((short) 1).putShort((short) 1)
                .putInt(Analyse.RATE).putInt(Analyse.RATE * 2).putShort((short) 2).putShort((short) 16).put("data".getBytes(StandardCharsets.US_ASCII)).putInt(n * 2);
        for (int i = 0; i < n; i++) b.putShort(pcm[i]);
        try (FileOutputStream o = new FileOutputStream(f)) { o.write(b.array()); }
    }
}
