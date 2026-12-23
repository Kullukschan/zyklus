package de.didi.familie;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextClock;
import android.widget.TextView;

/** Vollbild auf dem Sperrbildschirm mit zwei großen Knöpfen. */
public class AlarmActivity extends Activity {
    private final BroadcastReceiver off = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { finish(); } };
    private boolean reg;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if (Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true); }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        int d = (int) getResources().getDisplayMetrics().density;
        LinearLayout l = new LinearLayout(this); l.setOrientation(LinearLayout.VERTICAL); l.setGravity(Gravity.CENTER); l.setBackgroundColor(Color.parseColor("#14423f")); l.setPadding(28 * d, 40 * d, 28 * d, 40 * d);
        TextView t = new TextView(this); t.setText("Guten Morgen"); t.setTextColor(Color.parseColor("#f1fbf7")); t.setTextSize(28); t.setGravity(Gravity.CENTER); l.addView(t);
        TextClock k = new TextClock(this); k.setFormat24Hour("HH:mm"); k.setFormat12Hour("HH:mm"); k.setTextColor(Color.WHITE); k.setTextSize(84); k.setGravity(Gravity.CENTER); l.addView(k);
        l.addView(button("Ausschalten", "#ff6a3d", "#2a0d03", "aus", 84, d)); l.addView(button("9 Minuten schlummern", "#23625c", "#f1fbf7", "schlummern", 68, d));
        setContentView(l);
        IntentFilter f = new IntentFilter("de.didi.familie.WECKER_AUS");
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(off, f, Context.RECEIVER_NOT_EXPORTED); else registerReceiver(off, f);
        reg = true;
    }
    private Button button(String text, String bg, String fg, String action, int h, int d) {
        Button b = new Button(this); b.setText(text); b.setAllCaps(false); b.setTextSize(20); b.setTextColor(Color.parseColor(fg));
        GradientDrawable g = new GradientDrawable(); g.setColor(Color.parseColor(bg)); g.setCornerRadius(20 * d); b.setBackground(g);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, h * d); p.topMargin = 24 * d; b.setLayoutParams(p);
        b.setOnClickListener(v -> { startService(new Intent(this, AlarmService.class).setAction(action)); finish(); });
        return b;
    }
    @Override protected void onResume() { super.onResume(); if (!AlarmService.ringing) finish(); }
    @Override public void onBackPressed() { }
    @Override protected void onDestroy() { if (reg) unregisterReceiver(off); super.onDestroy(); }
}
