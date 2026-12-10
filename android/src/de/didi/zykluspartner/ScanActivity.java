package de.didi.zykluspartner;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.hardware.Camera;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.PlanarYUVLuminanceSource;
import com.google.zxing.Result;
import com.google.zxing.common.HybridBinarizer;

import java.util.Collections;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

/** Einfacher QR-Code-Scanner (Rückkamera + ZXing). Gibt den Text als Extra "text" zurück. */
public class ScanActivity extends Activity implements SurfaceHolder.Callback, Camera.PreviewCallback {
    private SurfaceView surface;
    private FrameLayout box;
    private TextView info;
    private Camera camera;
    private boolean surfaceReady, decoding, done;
    private int previewW, previewH, orientation;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private HandlerThread thread;
    private Handler worker;
    private final MultiFormatReader reader = new MultiFormatReader();

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Map<DecodeHintType, Object> hints = new EnumMap<DecodeHintType, Object>(DecodeHintType.class);
        hints.put(DecodeHintType.POSSIBLE_FORMATS, Collections.singletonList(BarcodeFormat.QR_CODE));
        hints.put(DecodeHintType.TRY_HARDER, Boolean.TRUE);
        reader.setHints(hints);

        box = new FrameLayout(this);
        box.setBackgroundColor(Color.BLACK);
        surface = new SurfaceView(this);
        surface.getHolder().addCallback(this);
        box.addView(surface, new FrameLayout.LayoutParams(-1, -1, Gravity.CENTER));

        LinearLayout bottom = new LinearLayout(this);
        bottom.setOrientation(LinearLayout.VERTICAL);
        bottom.setBackgroundColor(0xCC000000);
        int pad = dp(16);
        bottom.setPadding(pad, pad, pad, pad + dp(16));
        info = new TextView(this);
        info.setTextColor(Color.WHITE);
        info.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        info.setText("QR-Code vom iPhone in die Bildmitte halten");
        info.setGravity(Gravity.CENTER);
        bottom.addView(info);
        Button cancel = new Button(this);
        cancel.setText("Abbrechen");
        cancel.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) { setResult(RESULT_CANCELED); finish(); }
        });
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
        lp.topMargin = dp(12);
        bottom.addView(cancel, lp);
        box.addView(bottom, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));
        box.addOnLayoutChangeListener(new View.OnLayoutChangeListener() {
            @Override
            public void onLayoutChange(View v, int l, int t, int r, int bt, int ol, int ot, int or, int ob) { fit(); }
        });
        setContentView(box);
    }

    private int dp(int v) { return (int) (v * getResources().getDisplayMetrics().density + 0.5f); }

    @Override
    protected void onResume() {
        super.onResume();
        thread = new HandlerThread("qr");
        thread.start();
        worker = new Handler(thread.getLooper());
        if (Build.VERSION.SDK_INT >= 23 && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.CAMERA}, 1);
        } else {
            open();
        }
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] p, int[] res) {
        if (res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED) open();
        else info.setText("Ohne Kamera-Erlaubnis kann nicht gescannt werden. Alternativ den Code als Text eingeben.");
    }

    @Override
    protected void onPause() {
        super.onPause();
        close();
        if (thread != null) thread.quitSafely();
        thread = null;
        worker = null;
    }

    private void open() {
        if (camera != null) return;
        try {
            int id = 0;
            Camera.CameraInfo ci = new Camera.CameraInfo();
            for (int i = 0; i < Camera.getNumberOfCameras(); i++) {
                Camera.getCameraInfo(i, ci);
                if (ci.facing == Camera.CameraInfo.CAMERA_FACING_BACK) { id = i; break; }
            }
            Camera.getCameraInfo(id, ci);
            camera = Camera.open(id);
            orientation = ci.orientation % 360;
            camera.setDisplayOrientation(orientation);
            Camera.Parameters p = camera.getParameters();
            Camera.Size best = null;
            long target = 1280L * 720L;
            for (Camera.Size s : p.getSupportedPreviewSizes()) {
                if (s.width > 1920) continue;
                if (best == null || Math.abs((long) s.width * s.height - target) < Math.abs((long) best.width * best.height - target)) best = s;
            }
            if (best != null) p.setPreviewSize(best.width, best.height);
            List<String> modes = p.getSupportedFocusModes();
            if (modes != null && modes.contains(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE)) p.setFocusMode(Camera.Parameters.FOCUS_MODE_CONTINUOUS_PICTURE);
            else if (modes != null && modes.contains(Camera.Parameters.FOCUS_MODE_AUTO)) p.setFocusMode(Camera.Parameters.FOCUS_MODE_AUTO);
            camera.setParameters(p);
            Camera.Size ps = camera.getParameters().getPreviewSize();
            previewW = ps.width;
            previewH = ps.height;
            fit();
            if (surfaceReady) start();
        } catch (RuntimeException e) {
            camera = null;
            info.setText("Kamera nicht verfügbar: " + e.getMessage());
        }
    }

    private void fit() {
        if (previewW == 0 || box.getWidth() == 0) return;
        int bw = box.getWidth(), bh = box.getHeight();
        boolean rot = orientation == 90 || orientation == 270;
        float pw = rot ? previewH : previewW, ph = rot ? previewW : previewH;
        float sc = Math.max(bw / pw, bh / ph);
        surface.setLayoutParams(new FrameLayout.LayoutParams((int) (pw * sc), (int) (ph * sc), Gravity.CENTER));
    }

    private void start() {
        if (camera == null) return;
        try {
            camera.setPreviewDisplay(surface.getHolder());
            int size = previewW * previewH * 3 / 2;
            camera.addCallbackBuffer(new byte[size]);
            camera.addCallbackBuffer(new byte[size]);
            camera.setPreviewCallbackWithBuffer(this);
            camera.startPreview();
        } catch (Exception e) {
            info.setText("Vorschau-Fehler: " + e.getMessage());
        }
    }

    private void close() {
        if (camera != null) {
            try {
                camera.setPreviewCallbackWithBuffer(null);
                camera.stopPreview();
            } catch (RuntimeException ignored) {
            }
            camera.release();
            camera = null;
        }
    }

    @Override
    public void surfaceCreated(SurfaceHolder h) { surfaceReady = true; start(); }

    @Override
    public void surfaceChanged(SurfaceHolder h, int f, int w, int hh) { }

    @Override
    public void surfaceDestroyed(SurfaceHolder h) { surfaceReady = false; }

    @Override
    public void onPreviewFrame(final byte[] data, final Camera cam) {
        if (done || decoding || worker == null) { cam.addCallbackBuffer(data); return; }
        decoding = true;
        final int w = previewW, h = previewH;
        worker.post(new Runnable() {
            @Override
            public void run() {
                Result r = null;
                try {
                    // QR-Codes sind drehunabhängig: das ganze Bild auswerten
                    PlanarYUVLuminanceSource src = new PlanarYUVLuminanceSource(data, w, h, 0, 0, w, h, false);
                    r = reader.decodeWithState(new BinaryBitmap(new HybridBinarizer(src)));
                } catch (Exception ignored) {
                } finally {
                    reader.reset();
                }
                final Result res = r;
                ui.post(new Runnable() {
                    @Override
                    public void run() {
                        decoding = false;
                        if (camera == cam) {
                            try { cam.addCallbackBuffer(data); } catch (RuntimeException ignored) { }
                        }
                        if (res != null && !done) {
                            done = true;
                            Intent i = new Intent();
                            i.putExtra("text", res.getText());
                            setResult(RESULT_OK, i);
                            finish();
                        }
                    }
                });
            }
        });
    }
}
