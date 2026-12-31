package de.didi.schaltzentrale.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;
import de.didi.schaltzentrale.R;
import de.didi.schaltzentrale.kern.Befehl;
import de.didi.schaltzentrale.kern.Fernzugriff;
import de.didi.schaltzentrale.kern.Geraet;
import de.didi.schaltzentrale.kern.Kanal;
import de.didi.schaltzentrale.kern.Tuya;
import de.didi.schaltzentrale.kern.Zentrale;
import io.nayuki.qrcodegen.QrCode;
import java.io.IOException;
import java.text.DateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Locale;

/** Die Oberfläche: Übersicht mit Schaltern, und der Weg zum Verbinden neuer Geräte. */
public final class MainActivity extends Activity {
    private static final int WARTE_AUF_SCAN_MS = 170000, FRAGE_ALLE_MS = 2500;
    private final Handler haupt = new Handler(Looper.getMainLooper());
    private final Runnable zeichnen = this::auffrischen;
    private final List<Runnable> frisch = new ArrayList<>();
    private Zentrale zentrale;
    /** null, wenn die Liste der Handys nicht zu lesen ist. */
    private Fernzugriff fern;
    private Ohr ohr;
    private LinearLayout inhalt;
    private ScrollView rolle;
    private String seite = "";
    private String aufbau = "";
    private boolean uebersicht;
    /** Zählt hoch, sobald ein Verbinden-Vorgang nicht mehr gilt, etwa nach „Zurück“. */
    private volatile int vorgang;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        ScrollView s = rolle = new ScrollView(this);
        s.setFillViewport(true);
        FrameLayout mitte = new FrameLayout(this);
        inhalt = new LinearLayout(this);
        inhalt.setOrientation(LinearLayout.VERTICAL);
        inhalt.setPadding(dp(16), dp(20), dp(16), dp(32));
        // Auf dem Tablet nicht über die ganze Breite ziehen
        int breite = Math.min(getResources().getDisplayMetrics().widthPixels, dp(640));
        mitte.addView(inhalt, new FrameLayout.LayoutParams(breite, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER_HORIZONTAL));
        s.addView(mitte);
        setContentView(s);
        try {
            zentrale = Haus.zentrale(this);
        } catch (IOException e) {
            defekt();
            return;
        }
        try {
            fern = Haus.fern(this);
        } catch (IOException e) {
            fern = null;
        }
        try {
            ohr = Haus.ohr(this);
        } catch (IOException e) {
            defekt();
            return;
        }
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        zeigeUebersicht();
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (zentrale == null) return;
        Zentrale.Beobachter b = () -> {
            haupt.removeCallbacks(zeichnen);
            haupt.postDelayed(zeichnen, 50);
        };
        zentrale.beobachte(b);
        if (fern != null) fern.beobachte(b);
        ohr.beobachte(() -> haupt.post(this::ohrGeaendert));
        Dienst.start(this, true);
        auffrischen();
    }

    @Override
    protected void onStop() {
        if (zentrale != null) zentrale.beobachte(null);
        if (fern != null) fern.beobachte(null);
        if (ohr != null) ohr.beobachte(null);
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        vorgang++;
        if (fern != null) fern.koppelnBeenden();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (fern != null) fern.koppelnBeenden();
        if (uebersicht || zentrale == null) super.onBackPressed(); else zeigeUebersicht();
    }

    private void defekt() {
        inhalt.addView(titel("Geräteliste unlesbar"));
        inhalt.addView(text("Die gespeicherten Geräte lassen sich nicht mehr entschlüsseln. Lösche in den Android-Einstellungen die Daten dieser App und verbinde die Geräte neu.", 16, R.color.text));
    }

    // Übersicht

    private void zeigeUebersicht() {
        hoerStand = null;
        vorgang++;
        uebersicht = true;
        seite = "";
        aufbau = "";
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        auffrischen();
    }

    /** Baut nur neu auf, wenn sich an den Geräten selbst etwas ändert. Sonst springt ein Regler unter dem Finger weg. */
    private void auffrischen() {
        if (!uebersicht) return;
        List<Geraet> alle = zentrale.geraete();
        StringBuilder neu = new StringBuilder("x");
        for (Geraet g : alle) neu.append(g.id).append(g.name).append('/').append(g.raum).append('/').append(g.kanaele.size()).append(System.identityHashCode(g)).append(';');
        if (!neu.toString().equals(aufbau)) {
            aufbau = neu.toString();
            baue(alle);
        }
        for (Runnable r : frisch) r.run();
    }

    private void baue(List<Geraet> alle) {
        inhalt.removeAllViews();
        frisch.clear();
        inhalt.addView(titel("Schaltzentrale"));
        TextView stand = text("", 15, R.color.leise);
        inhalt.addView(stand);
        frisch.add(() -> stand.setText(stand(zentrale.geraete())));
        if (alle.isEmpty()) {
            LinearLayout k = karte();
            k.addView(text("Noch keine Geräte", 19, R.color.text));
            k.addView(abstand(text("Hole einmal die Schlüssel deiner Lampen und Steckdosen aus Smart Life oder Tuya Smart. Danach schaltet dieses Handy sie direkt im WLAN.", 16, R.color.leise), 6));
            inhalt.addView(k);
        }
        String raum = null;
        for (Geraet g : alle) {
            if (!g.raum.equals(raum)) {
                raum = g.raum;
                TextView r = text(raum.isEmpty() ? "Ohne Raum" : raum, 15, R.color.leise);
                r.setTypeface(Typeface.DEFAULT_BOLD);
                r.setPadding(dp(4), dp(22), 0, 0);
                inhalt.addView(r);
            }
            inhalt.addView(geraet(g));
        }
        if (!alle.isEmpty()) inhalt.addView(abstand(knopf("Alles aus", true, v -> sende(Befehl.allesAus())), 24));
        inhalt.addView(abstand(knopf("Geräte aus Smart Life holen", alle.isEmpty(), v -> zeigeVerbinden()), alle.isEmpty() ? 24 : 10));
        inhalt.addView(abstand(knopf("Gerät von Hand eintragen", false, v -> vonHand()), 10));
        if (!alle.isEmpty()) {
            TextView familie = knopf("", false, v -> zeigeHandys());
            inhalt.addView(abstand(familie, 10));
            frisch.add(() -> familie.setText(fern != null && fern.handys().isEmpty() ? "Familie-App koppeln" : "Familie-App: " + leitung()));
        }
        if (!alle.isEmpty()) {
            TextView hoeren = knopf("", false, v -> zeigeMithoeren());
            inhalt.addView(abstand(hoeren, 10));
            frisch.add(() -> hoeren.setText("Mithören: " + (ohr.stand() == Ohr.Stand.HOERT ? "an" : ohr.an() ? "eingeschaltet, hört gerade nicht" : "aus")));
        }
        View akku = abstand(knopf("Dauerbetrieb erlauben", false, v -> akku()), 10);
        inhalt.addView(akku);
        frisch.add(() -> akku.setVisibility(((PowerManager) getSystemService(POWER_SERVICE)).isIgnoringBatteryOptimizations(getPackageName()) ? View.GONE : View.VISIBLE));
    }

    private String stand(List<Geraet> alle) {
        if (!Dienst.wlan) return "Kein WLAN. Zum Schalten muss dieses Handy im WLAN sein.";
        int bereit = 0;
        for (Geraet g : alle) if (g.zustand == Geraet.Zustand.BEREIT) bereit++;
        String s = alle.isEmpty() ? "Bereit im WLAN" : bereit + " von " + alle.size() + " Geräten verbunden";
        int n = zentrale.unbekannte();
        if (n > 0) s += ". " + (n == 1 ? "Ein weiteres Gerät" : n + " weitere Geräte") + " im WLAN gefunden, Schlüssel " + (n == 1 ? "fehlt" : "fehlen") + " noch.";
        return s;
    }

    private View geraet(Geraet g) {
        LinearLayout k = karte();
        List<Kanal> schalter = g.kanaele(Kanal.SCHALTER);
        LinearLayout kopf = zeile();
        LinearLayout links = new LinearLayout(this);
        links.setOrientation(LinearLayout.VERTICAL);
        links.addView(text(g.name, 18, R.color.text));
        TextView zustand = text("", 14, R.color.leise);
        links.addView(zustand);
        links.setOnClickListener(v -> bearbeiten(g));
        links.setContentDescription(g.name + " bearbeiten");
        links.setMinimumHeight(dp(48));
        links.setGravity(Gravity.CENTER_VERTICAL);
        kopf.addView(links, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        if (!schalter.isEmpty()) kopf.addView(schalter(g, 0, g.name, () -> g.an()));
        k.addView(kopf);
        frisch.add(() -> {
            zustand.setText(zustand(g));
            boolean warnen = g.zustand == Geraet.Zustand.SCHLUESSEL_FALSCH || g.zustand == Geraet.Zustand.NICHT_ERREICHBAR;
            zustand.setTextColor(getColor(warnen ? R.color.warnung : R.color.leise));
        });
        if (schalter.size() > 1) {
            for (Kanal s : schalter) {
                LinearLayout z = zeile();
                z.addView(text(s.name, 16, R.color.text), new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
                z.addView(schalter(g, s.dp, g.name + " " + s.name, () -> g.an(s)));
                k.addView(z);
            }
        }
        for (Kanal s : g.kanaele(Kanal.HELLIGKEIT)) k.addView(regler(g, s, "Helligkeit", Befehl.Tat.HELLIGKEIT));
        for (Kanal s : g.kanaele(Kanal.WAERME)) k.addView(regler(g, s, "Warm bis kalt", Befehl.Tat.WAERME));
        if (g.farbkanal() != null) k.addView(farben(g));
        return k;
    }

    private static String zustand(Geraet g) {
        switch (g.zustand) {
            case BEREIT: return g.kanaele(Kanal.SCHALTER).isEmpty() ? "Verbunden, aber kein Schalter gefunden" : g.an() ? "An" : "Aus";
            case SCHLUESSEL_FALSCH: return "Schlüssel passt nicht mehr. Bitte Geräte neu holen.";
            case NICHT_ERREICHBAR: return "Nicht erreichbar. Ohne Strom oder von einer anderen App belegt?";
            case VERBINDE: return "Verbinde …";
            default: return "Suche im WLAN …";
        }
    }

    private interface Wert {
        boolean an();
    }

    private Switch schalter(Geraet g, int dp, String name, Wert w) {
        @SuppressLint("UseSwitchCompatOrMaterialCode") Switch s = new Switch(this);
        s.setContentDescription(name);
        s.setMinHeight(dp(48));
        s.setMinWidth(dp(64));
        // Ein Klick schickt nur den Befehl. Die Stellung folgt dem, was das Gerät danach meldet.
        s.setOnClickListener(v -> sende(Befehl.schalte(g.id, dp, s.isChecked())));
        frisch.add(() -> {
            s.setChecked(w.an());
            s.setEnabled(g.zustand == Geraet.Zustand.BEREIT);
        });
        return s;
    }

    private View regler(Geraet g, Kanal k, String name, Befehl.Tat tat) {
        LinearLayout z = zeile();
        z.addView(text(name, 14, R.color.leise), new LinearLayout.LayoutParams(dp(104), ViewGroup.LayoutParams.WRAP_CONTENT));
        SeekBar r = new SeekBar(this);
        r.setMax(100);
        r.setContentDescription(g.name + " " + name);
        boolean[] finger = {false};
        r.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar b, int p, boolean vonHand) {
                // Bedienung ohne Finger, etwa mit Tasten oder Vorlesefunktion
                if (vonHand && !finger[0]) sende(Befehl.stelle(g.id, tat, p));
            }

            @Override
            public void onStartTrackingTouch(SeekBar b) {
                finger[0] = true;
            }

            @Override
            public void onStopTrackingTouch(SeekBar b) {
                finger[0] = false;
                sende(Befehl.stelle(g.id, tat, b.getProgress()));
            }
        });
        z.addView(r, new LinearLayout.LayoutParams(0, dp(48), 1));
        frisch.add(() -> {
            Integer p = g.prozent(k);
            if (p != null && !finger[0]) r.setProgress(p);
            r.setEnabled(p != null && g.zustand == Geraet.Zustand.BEREIT);
        });
        return z;
    }

    private static final String[] FARBEN = {"Rot", "Orange", "Gelb", "Grün", "Türkis", "Blau", "Lila", "Rosa"};
    private static final int[] TOENE = {0, 25, 50, 120, 175, 235, 275, 325};

    /** Weiß, acht feste Farben und ein Regler für alles dazwischen */
    private View farben(Geraet g) {
        LinearLayout alles = new LinearLayout(this);
        alles.setOrientation(LinearLayout.VERTICAL);
        LinearLayout reihe = zeile();
        for (int i = -1; i < FARBEN.length; i++) {
            int ton = i < 0 ? -1 : TOENE[i];
            String name = i < 0 ? "Weiß" : FARBEN[i];
            View feld = new View(this);
            GradientDrawable kreis = new GradientDrawable();
            kreis.setShape(GradientDrawable.OVAL);
            kreis.setColor(ton < 0 ? Color.WHITE : Color.HSVToColor(new float[]{ton, .85f, .95f}));
            feld.setBackground(new android.graphics.drawable.InsetDrawable(kreis, dp(4)));
            feld.setContentDescription(g.name + " " + name);
            feld.setOnClickListener(v -> sende(ton < 0 ? Befehl.weiss(g.id) : Befehl.farbe(g.id, ton, 100)));
            reihe.addView(feld, new LinearLayout.LayoutParams(dp(48), dp(48)));
            frisch.add(() -> {
                boolean hier = ton < 0 ? !g.farbig() : g.farbig() && Math.abs(g.farbe().ton - ton) < 8;
                kreis.setStroke(dp(hier ? 4 : 1), getColor(hier ? R.color.text : R.color.leise));
                feld.setSelected(hier);
                feld.setEnabled(g.zustand == Geraet.Zustand.BEREIT);
                feld.setAlpha(feld.isEnabled() ? 1 : .4f);
            });
        }
        android.widget.HorizontalScrollView roll = new android.widget.HorizontalScrollView(this);
        roll.setHorizontalScrollBarEnabled(false);
        roll.addView(reihe);
        alles.addView(roll);
        LinearLayout z = zeile();
        z.addView(text("Farbton", 14, R.color.leise), new LinearLayout.LayoutParams(dp(104), ViewGroup.LayoutParams.WRAP_CONTENT));
        SeekBar r = new SeekBar(this);
        r.setMax(359);
        r.setContentDescription(g.name + " Farbton");
        boolean[] finger = {false};
        r.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar b, int p, boolean vonHand) {
                b.setThumbTintList(ColorStateList.valueOf(Color.HSVToColor(new float[]{p, .85f, .95f})));
                if (vonHand && !finger[0]) sende(Befehl.farbe(g.id, p, 100));
            }

            @Override
            public void onStartTrackingTouch(SeekBar b) {
                finger[0] = true;
            }

            @Override
            public void onStopTrackingTouch(SeekBar b) {
                finger[0] = false;
                sende(Befehl.farbe(g.id, b.getProgress(), 100));
            }
        });
        z.addView(r, new LinearLayout.LayoutParams(0, dp(48), 1));
        frisch.add(() -> {
            if (!finger[0]) r.setProgress(g.farbe().ton % 360);
            r.setEnabled(g.zustand == Geraet.Zustand.BEREIT);
        });
        alles.addView(z);
        return alles;
    }

    private void sende(Befehl b) {
        zentrale.ausfuehren(b, fehler -> haupt.post(() -> {
            if (!fehler.isEmpty()) hinweis("Hat nicht reagiert: " + android.text.TextUtils.join(", ", fehler));
            auffrischen();
        }));
    }

    private void bearbeiten(Geraet g) {
        LinearLayout f = formular();
        EditText name = feld(f, "Name", g.name, InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        EditText raum = feld(f, "Raum", g.raum, InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        new AlertDialog.Builder(this).setTitle(g.name).setView(f)
                .setPositiveButton("Speichern", (d, w) -> {
                    String n = name.getText().toString().trim();
                    sicher(() -> zentrale.umbenennen(g.id, n.isEmpty() ? g.name : n, raum.getText().toString().trim()));
                })
                .setNegativeButton("Abbrechen", null)
                .setNeutralButton("Entfernen", (d, w) -> new AlertDialog.Builder(this).setTitle(g.name + " entfernen?")
                        .setMessage("In Smart Life bleibt das Gerät erhalten. Hier musst du es danach neu holen.")
                        .setPositiveButton("Entfernen", (d2, w2) -> sicher(() -> zentrale.entfernen(g.id)))
                        .setNegativeButton("Abbrechen", null).show())
                .show();
    }

    private void vonHand() {
        LinearLayout f = formular();
        EditText name = feld(f, "Name", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        EditText id = feld(f, "Geräte-ID", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        EditText key = feld(f, "Schlüssel (Local Key, 16 Zeichen)", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD);
        AlertDialog d = new AlertDialog.Builder(this).setTitle("Gerät eintragen").setView(f)
                .setPositiveButton("Speichern", null).setNegativeButton("Abbrechen", null).show();
        d.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String i = id.getText().toString().trim(), k = key.getText().toString().trim(), n = name.getText().toString().trim();
            if (i.isEmpty()) {
                id.setError("Bitte ausfüllen");
            } else if (k.length() != 16) {
                key.setError("Der Schlüssel hat 16 Zeichen");
            } else {
                sicher(() -> zentrale.uebernehmen(Collections.singletonList(new Geraet(i, n.isEmpty() ? i : n, "", false, k, null, null, Collections.<Kanal>emptyList()))));
                d.dismiss();
            }
        });
    }

    @SuppressLint("BatteryLife")
    private void akku() {
        startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
    }

    // Mithören

    /** Nicht null, solange die Seite „Mithören“ offen ist */
    private TextView hoerStand;

    private void ohrGeaendert() {
        if (hoerStand != null) {
            hoerStand.setText(hoerText());
            // Fertig geladen oder erst jetzt sind die unbekannten Namen zu sehen: neu aufbauen
            if (ohr.stand() != gezeigt && ohr.stand() != Ohr.Stand.BEREITET_VOR) zeigeMithoeren();
        }
        auffrischen();
    }

    private Ohr.Stand gezeigt;

    private String hoerText() {
        switch (ohr.stand()) {
            case HOERT: return "Hört mit." + (ohr.zuletzt().isEmpty() ? "" : " Zuletzt: " + ohr.zuletzt() + ", " + DateFormat.getTimeInstance(DateFormat.SHORT, Locale.GERMANY).format(new Date(ohr.zuletztUm())) + " Uhr.");
            case BEREITET_VOR: return "Wird vorbereitet …";
            case LAEDT: return "Sprachmodell wird geladen, " + ohr.prozent() + " %";
            case KEINE_ERLAUBNIS: return "Android erlaubt dieser App das Mikrofon noch nicht.";
            case MODELL_FEHLT: return ohr.fehler().isEmpty() ? "Das Sprachmodell fehlt noch." : ohr.fehler();
            case STOERUNG: return ohr.fehler();
            case OEFFNEN: return "Wird gleich wieder gestartet …";
            default: return "Aus. Das Mikrofon wird nicht benutzt.";
        }
    }

    private void zeigeMithoeren() {
        uebersicht = false;
        vorgang++;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        leer("Mithören");
        gezeigt = ohr.stand();
        inhalt.addView(text("Klatsche zweimal oder sag „Licht“. Nach dem Ton hast du sieben Sekunden für den Raum, zum Beispiel „Schlafzimmer“. Ist dort Licht an, geht es aus, sonst an. Es geht auch in einem Satz: „Licht Küche aus“.", 16, R.color.text));
        LinearLayout k = karte();
        k.addView(wahl("Mithören", ohr.an(), an -> {
            ohr.an(an);
            if (an && !ohr.erlaubt()) requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 2);
            else hoerWechsel();
        }));
        hoerStand = text(hoerText(), 15, R.color.leise);
        k.addView(hoerStand);
        if (ohr.an() && ohr.stand() == Ohr.Stand.MODELL_FEHLT) k.addView(abstand(knopf("Sprachmodell laden (" + Ohr.MODELL_MB + " MB)", true, v -> ohr.modellHolen()), 12));
        if (ohr.an() && ohr.stand() == Ohr.Stand.KEINE_ERLAUBNIS) k.addView(abstand(knopf("Mikrofon in den Einstellungen erlauben", true, v -> startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())))), 12));
        k.addView(wahl("Auf Klatschen hören", ohr.klatschen(), an -> ohr.setze("klatschen", an)));
        k.addView(wahl("Töne zur Bestätigung", ohr.toene(), an -> ohr.setze("toene", an)));
        inhalt.addView(k);
        inhalt.addView(abstand(text("Ausgewertet wird alles auf diesem Handy. Nichts davon wird gespeichert oder verschickt. Beim ersten Einschalten lädt die App einmal ein Sprachmodell (" + Ohr.MODELL_MB + " MB).", 15, R.color.leise), 10));

        List<Geraet> alle = zentrale.geraete();
        java.util.LinkedHashSet<String> raeume = new java.util.LinkedHashSet<>();
        for (Geraet g : alle) if (!g.raum.isEmpty()) raeume.add(g.raum);
        ueberschrift("Räume");
        for (String raum : raeume) {
            LinearLayout r = karte();
            String ruf = ohr.rufname(raum).isEmpty() ? raum : ohr.rufname(raum);
            r.addView(text(raum, 18, R.color.text));
            List<String> fremd = ohr.unbekannt(ruf);
            if (!fremd.isEmpty()) r.addView(text("„" + android.text.TextUtils.join(" ", fremd) + "“ kennt die Spracherkennung nicht. Tippe hier und gib einen anderen Rufnamen ein.", 14, R.color.warnung));
            else r.addView(text("Hört auf „" + ruf + "“", 14, R.color.leise));
            r.setOnClickListener(v -> {
                LinearLayout f = formular();
                EditText e = feld(f, "Rufname", ruf, InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
                new AlertDialog.Builder(this).setTitle(raum).setView(f).setPositiveButton("Speichern", (d, w) -> {
                    String n = e.getText().toString().trim();
                    ohr.rufname(raum, n.equals(raum) ? "" : n);
                    zeigeMithoeren();
                }).setNegativeButton("Abbrechen", null).show();
            });
            inhalt.addView(r);
        }
        if (raeume.isEmpty()) inhalt.addView(text("Noch hat kein Gerät einen Raum. Tippe in der Übersicht auf einen Namen, um einen einzutragen.", 15, R.color.leise));
        ueberschrift("Was schaltet mit dem Raum?");
        LinearLayout m = karte();
        for (Geraet g : alle) if (!g.raum.isEmpty()) m.addView(wahl(g.name + " (" + g.raum + ")", ohr.hoert(g), an -> ohr.hoert(g, an)));
        m.addView(text("Steckdosen sind anfangs aus, damit ein Ruf nichts abschaltet, was laufen soll. Jedes Gerät hört außerdem auf seinen eigenen Namen, wenn die Spracherkennung ihn kennt.", 14, R.color.leise));
        inhalt.addView(m);
        inhalt.addView(abstand(knopf("Zurück", false, x -> zeigeUebersicht()), 16));
    }

    private void hoerWechsel() {
        Dienst.start(this, true);
        if (ohr.an() && ohr.erlaubt() && !ohr.modellDa()) ohr.modellHolen();
        haupt.postDelayed(() -> {
            if (hoerStand != null) zeigeMithoeren();
        }, 300);
    }

    @Override
    public void onRequestPermissionsResult(int frage, String[] was, int[] antwort) {
        if (frage == 2) hoerWechsel();
    }

    private interface Wahl {
        void geaendert(boolean an);
    }

    private View wahl(String name, boolean an, Wahl w) {
        @SuppressLint("UseSwitchCompatOrMaterialCode") Switch s = new Switch(this);
        s.setText(name);
        s.setTextSize(16);
        s.setTextColor(getColor(R.color.text));
        s.setMinHeight(dp(48));
        s.setChecked(an);
        s.setOnCheckedChangeListener((b, x) -> w.geaendert(x));
        return s;
    }

    private void ueberschrift(String s) {
        TextView r = text(s, 15, R.color.leise);
        r.setTypeface(Typeface.DEFAULT_BOLD);
        r.setPadding(dp(4), dp(22), 0, 0);
        inhalt.addView(r);
    }

    // Familie-App

    private String leitung() {
        if (fern == null) return "Handys neu koppeln";
        if (fern.voll()) return "Tagesgrenze erreicht";
        switch (fern.stand()) {
            case VERBUNDEN: return "verbunden";
            case VERBINDE: return "verbinde …";
            case GETRENNT: return "kein Internet";
            default: return "nicht gekoppelt";
        }
    }

    private void zeigeHandys() {
        uebersicht = false;
        vorgang++;
        getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        leer("Familie-App");
        if (fern == null) {
            LinearLayout k = karte();
            k.addView(text("Die Liste der gekoppelten Handys lässt sich nicht mehr entschlüsseln. Lösche in den Android-Einstellungen die Daten dieser App und richte sie neu ein.", 16, R.color.text));
            inhalt.addView(k);
            inhalt.addView(abstand(knopf("Zurück", false, x -> zeigeUebersicht()), 16));
            return;
        }
        inhalt.addView(text("Gekoppelte Handys schalten aus der Familie-App, auch von unterwegs. Jedes hat einen eigenen Schlüssel.", 16, R.color.leise));
        List<Fernzugriff.Handy> alle = fern.handys();
        for (Fernzugriff.Handy h : alle) {
            LinearLayout k = karte();
            LinearLayout z = zeile();
            LinearLayout links = new LinearLayout(this);
            links.setOrientation(LinearLayout.VERTICAL);
            links.addView(text(h.name, 18, R.color.text));
            links.addView(text(h.zuletzt == 0 ? "Noch nicht benutzt" : "Zuletzt " + DateFormat.getDateTimeInstance(DateFormat.SHORT, DateFormat.SHORT, Locale.GERMANY).format(new Date(h.zuletzt)), 14, R.color.leise));
            z.addView(links, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
            TextView weg = text("Entfernen", 16, R.color.warnung);
            weg.setGravity(Gravity.CENTER);
            weg.setMinHeight(dp(48));
            weg.setPadding(dp(12), 0, dp(12), 0);
            weg.setContentDescription(h.name + " entfernen");
            weg.setOnClickListener(v -> new AlertDialog.Builder(this).setTitle(h.name + " entfernen?")
                    .setMessage("Dieses Handy kann danach nicht mehr schalten. Du kannst es jederzeit neu koppeln.")
                    .setPositiveButton("Entfernen", (d, w) -> {
                        sicher(() -> fern.entfernen(h.id));
                        zeigeHandys();
                    }).setNegativeButton("Abbrechen", null).show());
            z.addView(weg);
            k.addView(z);
            inhalt.addView(k);
        }
        inhalt.addView(abstand(knopf("Handy koppeln", true, x -> koppeln()), 24));
        inhalt.addView(abstand(knopf("Zurück", false, x -> zeigeUebersicht()), 10));
    }

    private void koppeln() {
        int v = ++vorgang;
        String code = fern.koppeln();
        leer("Handy koppeln");
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        inhalt.addView(qrBild("SCHALTZENTRALE1|" + code, "QR-Code zum Koppeln mit der Familie-App"));
        StringBuilder lesbar = new StringBuilder();
        for (int i = 0; i < code.length(); i++) lesbar.append(i > 0 && i % 4 == 0 ? " " : "").append(code.charAt(i));
        TextView c = text(lesbar.toString(), 20, R.color.text);
        c.setTypeface(Typeface.MONOSPACE);
        c.setGravity(Gravity.CENTER);
        inhalt.addView(abstand(c, 12));
        LinearLayout k = karte();
        k.addView(text("Öffne auf deinem Handy die Familie-App. Tippe auf Mehr, dann auf Lampen und Steckdosen, und scanne diesen Code. Du kannst ihn auch abtippen.\n\nEr gilt zehn Minuten und nur für ein Handy.", 16, R.color.text));
        inhalt.addView(k);
        TextView warte = text("Warte auf dein Handy …", 16, R.color.leise);
        inhalt.addView(abstand(warte, 16));
        inhalt.addView(abstand(knopf("Abbrechen", false, x -> {
            fern.koppelnBeenden();
            zeigeHandys();
        }), 16));
        haupt.post(new Runnable() {
            @Override
            public void run() {
                if (v != vorgang) return;
                String name = fern.gekoppelt(code);
                if (name != null) {
                    zeigeHandys();
                    hinweis(name + " ist gekoppelt.");
                } else if (!fern.codeGilt(code)) {
                    zeigeHandys();
                    hinweis("Der Code ist abgelaufen.");
                } else {
                    warte.setText(fern.stand() == Fernzugriff.Stand.GETRENNT ? "Kein Internet. Prüfe das WLAN dieses Handys." : fern.stand() == Fernzugriff.Stand.VERBUNDEN ? "Warte auf dein Handy …" : "Verbinde …");
                    haupt.postDelayed(this, 500);
                }
            }
        });
    }

    // Verbinden

    private void zeigeVerbinden() {
        uebersicht = false;
        int v = ++vorgang;
        leer("Geräte holen");
        inhalt.addView(text("Das machst du einmal. Danach nur noch, wenn du ein Gerät neu dazunimmst oder neu koppelst.", 16, R.color.leise));
        LinearLayout k = karte();
        k.addView(text("1. Öffne auf deinem anderen Handy Smart Life oder Tuya Smart.\n\n2. Tippe auf Ich, dann auf das Zahnrad, dann auf Konto und Sicherheit.\n\n3. Ganz unten steht der Nutzer-Code (User Code). Trage ihn hier ein.", 16, R.color.text));
        EditText code = new EditText(this);
        code.setHint("Nutzer-Code");
        code.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD);
        k.addView(abstand(code, 12));
        k.addView(text("Groß- und Kleinschreibung zählt.", 14, R.color.leise));
        inhalt.addView(k);
        inhalt.addView(abstand(knopf("Weiter", true, x -> {
            String c = code.getText().toString().trim();
            if (c.isEmpty()) code.setError("Bitte ausfüllen"); else holeQr(v, c);
        }), 16));
        inhalt.addView(abstand(knopf("Zurück", false, x -> zeigeUebersicht()), 10));
    }

    private interface Arbeit {
        void tue() throws IOException;
    }

    /** Netzzugriffe im Hintergrund. Ist der Vorgang inzwischen abgebrochen, wird ein Fehler nicht mehr gezeigt. */
    private void imHintergrund(int v, Arbeit a) {
        new Thread(() -> {
            try {
                a.tue();
            } catch (IOException e) {
                String s = e instanceof Tuya.Fehler ? e.getMessage() : "Tuya ist nicht erreichbar. Hat dieses Handy Internet?";
                zeig(v, () -> gescheitert(s));
            }
        }, "tuya").start();
    }

    private void zeig(int v, Runnable r) {
        haupt.post(() -> {
            if (v == vorgang) r.run();
        });
    }

    private void holeQr(int v, String code) {
        leer("Einen Moment …");
        Tuya t = new Tuya(Tuya.ANMELDUNG, code);
        imHintergrund(v, () -> {
            String qr = t.qrText();
            zeig(v, () -> zeigeQr(qr));
            long bis = System.currentTimeMillis() + WARTE_AUF_SCAN_MS;
            while (!t.bestaetigt()) {
                if (v != vorgang) return;
                if (System.currentTimeMillis() > bis) throw new Tuya.Fehler("Der QR-Code ist abgelaufen. Bitte noch einmal versuchen.");
                try {
                    Thread.sleep(FRAGE_ALLE_MS);
                } catch (InterruptedException e) {
                    return;
                }
            }
            try {
                zeig(v, () -> leer("Hole Geräte …"));
                Tuya.Ergebnis e = t.geraete();
                if (v != vorgang) return;
                zentrale.uebernehmen(e.geraete);
                zeig(v, () -> zeigeErgebnis(e));
            } finally {
                t.abmelden();
            }
        });
    }

    private void zeigeQr(String s) {
        leer("Code scannen");
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        inhalt.addView(qrBild(s, "QR-Code zum Scannen mit Smart Life"));
        LinearLayout k = karte();
        k.addView(text("Tippe in Smart Life oben rechts auf Plus, dann auf Scannen, und halte das Handy vor diesen Code. Bestätige danach die Anmeldung.\n\nDort steht „Home Assistant“. Das ist richtig: Diese App nutzt den Zugang, den Tuya dafür anbietet.", 16, R.color.text));
        inhalt.addView(k);
        inhalt.addView(abstand(text("Warte auf deine Bestätigung …", 16, R.color.leise), 16));
        inhalt.addView(abstand(knopf("Abbrechen", false, x -> zeigeUebersicht()), 16));
    }

    private void zeigeErgebnis(Tuya.Ergebnis e) {
        int n = e.geraete.size();
        leer(n == 0 ? "Nichts gefunden" : n == 1 ? "Ein Gerät geholt" : n + " Geräte geholt");
        LinearLayout k = karte();
        k.addView(text(n == 0 ? "In deinem Konto ist keine Lampe oder Steckdose, die sich im WLAN schalten lässt."
                : "Die Schlüssel liegen jetzt verschlüsselt auf diesem Handy. Von Tuya hat sich die App wieder abgemeldet.", 16, R.color.text));
        inhalt.addView(k);
        if (!e.ausgelassen.isEmpty()) {
            LinearLayout a = karte();
            a.addView(text("Nicht übernommen", 16, R.color.text));
            for (String s : e.ausgelassen) a.addView(abstand(text(s, 15, R.color.leise), 6));
            inhalt.addView(a);
        }
        inhalt.addView(abstand(knopf("Zur Übersicht", true, x -> zeigeUebersicht()), 16));
    }

    private void gescheitert(String s) {
        leer("Das hat nicht geklappt");
        LinearLayout k = karte();
        k.addView(text(s, 16, R.color.text));
        inhalt.addView(k);
        inhalt.addView(abstand(knopf("Noch einmal", true, x -> zeigeVerbinden()), 16));
        inhalt.addView(abstand(knopf("Zurück", false, x -> zeigeUebersicht()), 10));
    }

    // Bausteine

    private View qrBild(String s, String beschreibung) {
        QrCode q = QrCode.encodeText(s, QrCode.Ecc.QUARTILE);
        int rand = 4, n = q.size + 2 * rand;
        Bitmap b = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888);
        for (int y = 0; y < n; y++) for (int x = 0; x < n; x++) b.setPixel(x, y, q.getModule(x - rand, y - rand) ? Color.BLACK : Color.WHITE);
        BitmapDrawable d = new BitmapDrawable(getResources(), b);
        d.setFilterBitmap(false);
        ImageView i = new ImageView(this);
        i.setImageDrawable(d);
        i.setScaleType(ImageView.ScaleType.FIT_CENTER);
        i.setContentDescription(beschreibung);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(dp(280), dp(280));
        p.gravity = Gravity.CENTER_HORIZONTAL;
        p.topMargin = dp(16);
        i.setLayoutParams(p);
        return i;
    }

    private void sicher(Arbeit a) {
        try {
            a.tue();
        } catch (IOException e) {
            hinweis("Speichern hat nicht geklappt.");
        }
    }

    private void hinweis(String s) {
        Toast.makeText(this, s, Toast.LENGTH_LONG).show();
    }

    private void leer(String titel) {
        ((InputMethodManager) getSystemService(INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(inhalt.getWindowToken(), 0);
        inhalt.removeAllViews();
        frisch.clear();
        inhalt.addView(titel(titel));
        // Eine neue Seite beginnt oben, dieselbe bleibt beim Auffrischen, wo sie ist
        if (!titel.equals(seite)) rolle.scrollTo(0, 0);
        seite = titel;
    }

    private int dp(int n) {
        return Math.round(n * getResources().getDisplayMetrics().density);
    }

    private TextView text(String s, int sp, int farbe) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(getColor(farbe));
        t.setLineSpacing(dp(2), 1);
        return t;
    }

    private TextView titel(String s) {
        TextView t = text(s, 28, R.color.text);
        t.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        t.setPadding(0, 0, 0, dp(4));
        return t;
    }

    private LinearLayout zeile() {
        LinearLayout z = new LinearLayout(this);
        z.setGravity(Gravity.CENTER_VERTICAL);
        z.setMinimumHeight(dp(48));
        return z;
    }

    private GradientDrawable flaeche(int farbe, int rand) {
        GradientDrawable d = new GradientDrawable();
        d.setCornerRadius(dp(14));
        d.setColor(getColor(farbe));
        d.setStroke(dp(1), getColor(rand));
        return d;
    }

    private LinearLayout karte() {
        LinearLayout k = new LinearLayout(this);
        k.setOrientation(LinearLayout.VERTICAL);
        k.setBackground(flaeche(R.color.karte, R.color.linie));
        k.setPadding(dp(16), dp(12), dp(12), dp(12));
        return (LinearLayout) abstand(k, 10);
    }

    private View abstand(View v, int oben) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(oben);
        v.setLayoutParams(p);
        return v;
    }

    private TextView knopf(String s, boolean stark, View.OnClickListener l) {
        TextView t = text(s, 16, stark ? R.color.aufAkzent : R.color.akzent);
        t.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        t.setGravity(Gravity.CENTER);
        t.setMinHeight(dp(52));
        t.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33808080), flaeche(stark ? R.color.akzent : R.color.grund, stark ? R.color.akzent : R.color.linie), null));
        t.setOnClickListener(l);
        t.setFocusable(true);
        return t;
    }

    private LinearLayout formular() {
        LinearLayout f = new LinearLayout(this);
        f.setOrientation(LinearLayout.VERTICAL);
        f.setPadding(dp(24), dp(8), dp(24), 0);
        return f;
    }

    private EditText feld(LinearLayout f, String name, String wert, int art) {
        f.addView(abstand(text(name, 14, R.color.leise), 10));
        EditText e = new EditText(this);
        e.setText(wert);
        e.setInputType(art);
        e.setContentDescription(name);
        f.addView(e);
        return e;
    }
}
