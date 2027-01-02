package de.didi.familie;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;

/** Dateien, die eine andere App über „Teilen“ schickt. Sie liegen nur so lange im Zwischenspeicher, bis die Oberfläche sie gelesen hat. */
final class Shared {
    private static final int MAX = 100; private static final long BYTES = 30_000_000L;
    private static File dir(Context c) { return new File(c.getCacheDir(), "geteilt"); }

    @SuppressWarnings("deprecation")
    static boolean take(Context c, Intent i) {
        if (i == null) return false; String a = i.getAction(); if (!Intent.ACTION_SEND.equals(a) && !Intent.ACTION_SEND_MULTIPLE.equals(a)) return false;
        List<Uri> l = new ArrayList<>();
        try {
            if (Intent.ACTION_SEND.equals(a)) { Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM); if (u != null) l.add(u); }
            else { ArrayList<Uri> x = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if (x != null) l.addAll(x); }
        } catch (Exception ignored) { }
        i.setAction(Intent.ACTION_MAIN); i.removeExtra(Intent.EXTRA_STREAM); if ((i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return false;
        String text = l.isEmpty() && a.equals(Intent.ACTION_SEND) ? i.getStringExtra(Intent.EXTRA_TEXT) : null; i.removeExtra(Intent.EXTRA_TEXT);
        clear(c); File d = dir(c); if (!d.mkdirs() && !d.isDirectory()) return false; JSONArray out = new JSONArray(); ContentResolver r = c.getContentResolver();
        for (Uri u : l) {
            if (out.length() >= MAX) break; if (u == null || !"content".equals(u.getScheme()) || (c.getPackageName() + ".foto").equals(u.getAuthority())) continue; // keine Dateipfade und nichts Eigenes annehmen
            File f = new File(d, String.valueOf(out.length()));
            try (InputStream in = r.openInputStream(u); OutputStream o = new FileOutputStream(f)) {
                byte[] b = new byte[1 << 16]; long n = 0; int k; while (in != null && (k = in.read(b)) > 0) { n += k; if (n > BYTES) throw new java.io.IOException(); o.write(b, 0, k); } if (n == 0) throw new java.io.IOException();
                String t = r.getType(u), name = ""; try (Cursor q = r.query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) { if (q != null && q.moveToFirst() && q.getString(0) != null) name = q.getString(0); } catch (Exception ignored) { }
                out.put(new JSONObject().put("i", out.length()).put("n", name).put("t", t == null ? "" : t));
            } catch (Exception e) { f.delete(); }
        }
        // Geteilter Text statt einer Datei, zum Beispiel Claudes Antwort mit dem Essensplan
        if (text != null && !text.trim().isEmpty() && text.length() < 5_000_000) try (OutputStream o = new FileOutputStream(new File(d, "0"))) { o.write(text.getBytes(java.nio.charset.StandardCharsets.UTF_8)); out.put(new JSONObject().put("i", 0).put("n", "Text.txt").put("t", "text/plain")); } catch (Exception ignored) { }
        try (OutputStream o = new FileOutputStream(new File(d, "liste"))) { o.write(out.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8)); } catch (Exception e) { return false; }
        return true;
    }
    static String list(Context c) {
        File f = new File(dir(c), "liste"); if (!f.exists()) return "[]";
        try (InputStream in = new java.io.FileInputStream(f)) { java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream(); byte[] b = new byte[8192]; int k; while ((k = in.read(b)) > 0) o.write(b, 0, k); return o.toString("UTF-8"); } catch (Exception e) { return "[]"; }
    }
    static File file(Context c, String n) { if (!n.matches("\\d{1,3}")) return null; File f = new File(dir(c), n); return f.exists() ? f : null; }
    static void clear(Context c) { File[] l = dir(c).listFiles(); if (l != null) for (File f : l) f.delete(); }
}
