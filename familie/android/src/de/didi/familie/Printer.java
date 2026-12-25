package de.didi.familie;

import android.app.Activity;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;

import java.io.FileOutputStream;
import java.io.OutputStream;

/** Reicht ein fertiges PDF unverändert an den Druckdialog von Android weiter, damit die Maße der Etiketten stimmen. */
final class Printer {
    static boolean print(Activity a, byte[] pdf, String name, double wMm, double hMm) {
        PrintManager m = a.getSystemService(PrintManager.class); if (m == null) return false;
        int w = (int) Math.round(wMm / 25.4 * 1000), h = (int) Math.round(hMm / 25.4 * 1000);
        PrintAttributes.MediaSize s = Math.abs(wMm - 210) < 1 && Math.abs(hMm - 297) < 1 ? PrintAttributes.MediaSize.ISO_A4 : new PrintAttributes.MediaSize("etikett", "Etikett", w, h);
        try {
            m.print(name, new PrintDocumentAdapter() {
                @Override public void onLayout(PrintAttributes o, PrintAttributes n, CancellationSignal c, LayoutResultCallback cb, Bundle x) {
                    if (c.isCanceled()) { cb.onLayoutCancelled(); return; }
                    cb.onLayoutFinished(new PrintDocumentInfo.Builder(name + ".pdf").setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(), !n.equals(o));
                }
                @Override public void onWrite(PageRange[] p, ParcelFileDescriptor f, CancellationSignal c, WriteResultCallback cb) {
                    try (OutputStream o = new FileOutputStream(f.getFileDescriptor())) { o.write(pdf); cb.onWriteFinished(new PageRange[]{PageRange.ALL_PAGES}); } catch (Exception e) { cb.onWriteFailed("Die Seite ließ sich nicht übergeben."); }
                }
            }, new PrintAttributes.Builder().setMediaSize(s).setMinMargins(PrintAttributes.Margins.NO_MARGINS).build());
            return true;
        } catch (Exception e) { return false; }
    }
}
