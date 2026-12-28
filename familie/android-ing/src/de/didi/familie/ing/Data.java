package de.didi.familie.ing;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.Process;

/** Übergabe an die Familien-App. Jede andere App wird abgewiesen, auch wenn sie die Adresse kennt. */
public final class Data extends ContentProvider {
    @Override public Bundle call(String method, String arg, Bundle extras) {
        if (getContext().getPackageManager().checkSignatures(Binder.getCallingUid(), Process.myUid()) != PackageManager.SIGNATURE_MATCH) throw new SecurityException("Nur für die Familien-App");
        Bundle b = new Bundle();
        if ("state".equals(method)) b.putString("json", Bank.state(getContext())); else if ("drop".equals(method) && arg != null) Bank.drop(getContext(), arg);
        return b;
    }
    @Override public boolean onCreate() { return true; }
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String o) { return null; }
    @Override public String getType(Uri u) { return null; }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
