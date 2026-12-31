package de.didi.schaltzentrale.kern;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/** Wird von test.py gesteuert: eine Zeile hinein, eine Zeile heraus. */
public class KernTest {
    static String gespeichert;

    public static void main(String[] x) throws Exception {
        System.setOut(new java.io.PrintStream(System.out, true, "UTF-8"));
        Zentrale.Speicher sp = new Zentrale.Speicher() {
            public String lesen() { return gespeichert; }
            public void schreiben(String s) { gespeichert = s; }
        };
        Zentrale z = new Zentrale(sp);
        z.start();
        Tuya t = null;
        Fernzugriff f = null;
        String[] handys = {null};
        Sprache sprache = new Sprache();
        BufferedReader r = new BufferedReader(new InputStreamReader(System.in, java.nio.charset.StandardCharsets.UTF_8));
        for (String zeile; (zeile = r.readLine()) != null; ) {
            String[] a = zeile.split(" ");
            String aus = "ok";
            try {
                switch (a[0]) {
                    case "hand": // hand id schluessel ip version
                        z.uebernehmen(Collections.singletonList(new Geraet(a[1], a[1], "", false, a[2], a[3].equals("-") ? null : a[3], a[4].equals("-") ? null : a[4], Collections.<Kanal>emptyList())));
                        break;
                    case "schalte": aus = tue(z, a[1].equals("alle") ? Befehl.allesAus() : Befehl.schalte(a[1], Integer.parseInt(a[2]), a[3].equals("an"))); break;
                    case "stelle": aus = tue(z, Befehl.stelle(a[1], Befehl.Tat.valueOf(a[2]), Integer.parseInt(a[3]))); break;
                    case "raum": z.umbenennen(a[1], a[2].replace('_', ' '), a.length > 3 ? a[3].replace('_', ' ') : ""); break;
                    case "klatsch": sprache.geklatscht(Long.parseLong(a[1])); break;
                    case "sag": { // sag zeit wort wort:sicherheit ...
                        java.util.Map<String, String> ruf = new java.util.HashMap<>();
                        ruf.put("WC", "Toilette");
                        sprache.stelle(z.geraete(), ruf, new java.util.HashSet<>(), new java.util.HashSet<>());
                        java.util.List<Gehoer.Wort> w = new java.util.ArrayList<>();
                        for (int i = 2; i < a.length; i++) { String[] p = a[i].split(":"); w.add(new Gehoer.Wort(p[0], p.length > 1 ? Double.parseDouble(p[1]) : 1)); }
                        Sprache.Ergebnis e = sprache.satz(w, Long.parseLong(a[1]));
                        if (e == null) { aus = "nichts"; break; }
                        if (e.wartet) { aus = "wartet"; break; }
                        for (Befehl b : e.befehle) tue(z, b);
                        aus = e.text + " " + e.befehle.size();
                        break;
                    }
                    case "farbe": aus = tue(z, Befehl.farbe(a[1], Integer.parseInt(a[2]), Integer.parseInt(a[3]))); break;
                    case "weiss": aus = tue(z, Befehl.weiss(a[1])); break;
                    case "farben": {
                        StringBuilder s = new StringBuilder();
                        for (Geraet g : z.geraete()) if (g.farbe() != null) s.append(g.id).append(g.farbig() ? "=" : "~").append(g.farbe().ton).append('/').append(g.farbe().satt).append('/').append(g.farbe().hell).append(' ');
                        aus = s.toString().trim();
                        break;
                    }
                    case "zeige": {
                        StringBuilder s = new StringBuilder();
                        for (Geraet g : z.geraete()) {
                            s.append(g.id).append('=').append(g.zustand).append(':').append(g.raum).append(':');
                            for (Kanal k : g.kanaele) s.append(k.dp).append(k.art.charAt(0)).append(k.art.equals(Kanal.SCHALTER) ? "" + g.an(k) : "" + g.prozent(k)).append(k.name.replace(" ", "")).append(',');
                            s.append(' ');
                        }
                        aus = s + "fremd=" + z.unbekannte();
                        break;
                    }
                    case "entferne": z.entfernen(a[1]); break;
                    case "neustart": z.stopp(); z = new Zentrale(sp); z.start(); break;
                    case "qr": t = new Tuya(a[1], a[2]); aus = t.qrText(); break;
                    case "bestaetigt": aus = "" + t.bestaetigt(); break;
                    case "holen": { Tuya.Ergebnis e = t.geraete(); t.abmelden(); z.uebernehmen(e.geraete); aus = e.geraete.size() + " " + e.ausgelassen; break; }
                    case "fern": // fern adresse des vermittlers
                        if (f != null) f.stopp();
                        f = new Fernzugriff(z, new Zentrale.Speicher() {
                            public String lesen() { return handys[0]; }
                            public void schreiben(String s) { handys[0] = s; }
                        }, a[1], u -> (java.net.HttpURLConnection) u.openConnection());
                        f.start();
                        break;
                    case "code": aus = f.koppeln(); break;
                    case "gekoppelt": aus = "" + f.gekoppelt(a[1]) + " " + f.codeGilt(a[1]); break;
                    case "fernstand": aus = "" + f.stand(); break;
                    case "handys": {
                        StringBuilder s = new StringBuilder();
                        for (Fernzugriff.Handy h : f.handys()) s.append(h.name).append(h.zuletzt > 0 ? "+" : "-").append(' ');
                        aus = s.toString().trim();
                        break;
                    }
                    case "handyweg": f.entfernen(f.handys().get(0).id); break;
                    default: aus = "?";
                }
            } catch (Exception e) {
                aus = "FEHLER " + e.getMessage();
            }
            System.out.println(aus);
            System.out.flush();
        }
    }

    static String tue(Zentrale z, Befehl b) throws Exception {
        CountDownLatch l = new CountDownLatch(1);
        String[] r = {"zeit"};
        z.ausfuehren(b, (List<String> f) -> { r[0] = f.isEmpty() ? "ok" : "nicht " + f; l.countDown(); });
        l.await(15, TimeUnit.SECONDS);
        return r[0];
    }
}
