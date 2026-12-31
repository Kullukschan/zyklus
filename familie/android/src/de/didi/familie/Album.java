package de.didi.familie;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import org.json.JSONArray;

/**
 * Eigenes Album „Familien-App“ in der Galerie. Die OneDrive-App lädt es hoch, siehe album.js.
 * Ab Android 10 darf eine App eigene Dateien dort ohne Berechtigung anlegen, sehen und löschen. Fremde Bilder erreicht sie so nicht.
 */
final class Album {
    private static final String DIR = "Pictures/Familien-App/";
    private static final String NAME = "(TON|BON|DAT)_[\\p{L}\\p{N} ._-]{10,150}\\.jpg";
    private static final Uri ALL = MediaStore.Images.Media.EXTERNAL_CONTENT_URI;

    static boolean can() { return Build.VERSION.SDK_INT >= 29; }
    static boolean clip(Context c, String name, File f) { try (InputStream in = new FileInputStream(f)) { return put(c, name, in, f.length()); } catch (Exception e) { return false; } }
    static boolean data(Context c, String name, byte[] b) { return put(c, name, new ByteArrayInputStream(b), b.length); }

    /** Legt die Datei an und prüft Name und Größe. Klappt etwas nicht, bleibt nichts Halbes liegen. */
    private static synchronized boolean put(Context c, String name, InputStream in, long size) {
        if (!can() || name == null || !name.matches(NAME) || size <= 0) return false;
        ContentResolver r = c.getContentResolver(); Uri u = null;
        try {
            Uri old = find(r, name); if (old != null && r.delete(old, null, null) < 1) return false;
            ContentValues v = new ContentValues(); v.put(MediaStore.MediaColumns.DISPLAY_NAME, name); v.put(MediaStore.MediaColumns.MIME_TYPE, "image/jpeg");
            v.put(MediaStore.MediaColumns.RELATIVE_PATH, DIR); v.put(MediaStore.MediaColumns.IS_PENDING, 1);
            u = r.insert(ALL, v); if (u == null) return false;
            try (OutputStream o = r.openOutputStream(u, "w")) { byte[] b = new byte[1 << 16]; int k; while ((k = in.read(b)) > 0) o.write(b, 0, k); }
            long n; try (ParcelFileDescriptor d = r.openFileDescriptor(u, "r")) { n = d.getStatSize(); }
            if (n != size) throw new java.io.IOException();
            v.clear(); v.put(MediaStore.MediaColumns.IS_PENDING, 0); r.update(u, v, null, null);
            if (find(r, name) == null) throw new java.io.IOException(); // das System hat sie umbenannt
            return true;
        } catch (Exception e) {
            if (u != null) try { r.delete(u, null, null); } catch (Exception ignored) { }
            return false;
        }
    }
    private static Uri find(ContentResolver r, String name) {
        try (Cursor q = r.query(ALL, new String[] { MediaStore.MediaColumns._ID }, MediaStore.MediaColumns.RELATIVE_PATH + "=? AND " + MediaStore.MediaColumns.DISPLAY_NAME + "=?", new String[] { DIR, name }, null)) {
            return q != null && q.moveToFirst() ? ContentUris.withAppendedId(ALL, q.getLong(0)) : null;
        }
    }
    /** Namen der Dateien, die von dieser App im Album liegen, als JSON. Leer heißt: nicht zu ermitteln. */
    static String list(Context c) {
        if (!can()) return "";
        try (Cursor q = c.getContentResolver().query(ALL, new String[] { MediaStore.MediaColumns.DISPLAY_NAME }, MediaStore.MediaColumns.RELATIVE_PATH + "=?", new String[] { DIR }, null)) {
            if (q == null) return ""; JSONArray a = new JSONArray(); while (q.moveToNext()) { String n = q.getString(0); if (n != null && n.matches(NAME)) a.put(n); } return a.toString();
        } catch (Exception e) { return ""; }
    }
    /** true, wenn die Datei danach nicht mehr da ist */
    static boolean delete(Context c, String name) {
        if (!can() || name == null || !name.matches(NAME)) return false;
        try { Uri u = find(c.getContentResolver(), name); return u == null || c.getContentResolver().delete(u, null, null) > 0; } catch (Exception e) { return false; }
    }
}
