package de.didi.familie;

import android.content.ClipData;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.MediaStore;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/** Gibt anderen Apps genau zwei Dateien im Zwischenspeicher frei: bon.jpg beschreibt die Kamera-App, foto.jpg liest Google Lens, wenn man dort suchen möchte. */
public class PhotoProvider extends ContentProvider {
    static final Uri URI = Uri.parse("content://de.didi.familie.foto/bon.jpg"), LENS = Uri.parse("content://de.didi.familie.foto/foto.jpg");

    static File file(Context c) { return new File(c.getCacheDir(), "bon.jpg"); }
    private static File file(Context c, Uri u) throws FileNotFoundException { if (URI.equals(u)) return file(c); if (LENS.equals(u)) return new File(c.getCacheDir(), "foto.jpg"); throw new FileNotFoundException(); }
    /** Foto an die Google-App geben, die damit Lens öffnet. Fehlt sie, kann man eine andere App wählen. */
    static boolean lens(android.app.Activity a, byte[] jpg) {
        try (java.io.OutputStream o = new java.io.FileOutputStream(file(a, LENS))) { o.write(jpg); } catch (java.io.IOException e) { return false; }
        Intent i = new Intent(Intent.ACTION_SEND).setType("image/jpeg").putExtra(Intent.EXTRA_STREAM, LENS).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); i.setClipData(ClipData.newRawUri("", LENS));
        try { a.startActivity(new Intent(i).setPackage("com.google.android.googlequicksearchbox")); return true; } catch (Exception ignored) { }
        try { a.startActivity(Intent.createChooser(i, null)); return true; } catch (Exception e) { return false; }
    }
    static Intent camera(Context c) {
        file(c).delete();
        Intent i = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, URI).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        i.setClipData(ClipData.newRawUri("", URI));
        return i;
    }
    @Override public boolean onCreate() { return true; }
    @Override public String getType(Uri u) { return "image/jpeg"; }
    @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(file(getContext(), u), ParcelFileDescriptor.parseMode(LENS.equals(u) ? "r" : mode));
    }
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) {
        File f; try { f = file(getContext(), u); } catch (FileNotFoundException e) { return null; }
        String[] cols = p != null ? p : new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
        MatrixCursor c = new MatrixCursor(cols); Object[] row = new Object[cols.length];
        for (int i = 0; i < cols.length; i++) row[i] = OpenableColumns.DISPLAY_NAME.equals(cols[i]) ? f.getName() : OpenableColumns.SIZE.equals(cols[i]) ? (Object) f.length() : null;
        c.addRow(row); return c;
    }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
