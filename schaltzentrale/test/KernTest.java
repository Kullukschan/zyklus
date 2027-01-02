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
        String[] planText = {null};
        Zentrale.Speicher ps = new Zentrale.Speicher() {
            public String lesen() { return planText[0]; }
            public void schreiben(String s) { planText[0] = s; }
        };
        Plan plan = new Plan(z, ps, new java.util.Random(1));
        Tuya t = null;
        Fernzugriff f = null;
        String[] handys = {null};
        Sprache sprache = new Sprache();
        String[] eigenText = {null};
        Zentrale.Speicher es = new Zentrale.Speicher() {
            public String lesen() { return eigenText[0]; }
            public void schreiben(String s) { eigenText[0] = s; }
        };
        Eigene eigene = new Eigene(es);
        short[] klang = null;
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
                        Sprache.Ergebnis e = klang == null ? sprache.hoere(w, new short[0], 0, eigene, z.geraete(), Long.parseLong(a[1])) : sprache.hoere(w, klang, klang.length, eigene, z.geraete(), Long.parseLong(a[1]));
                        klang = null;
                        if (e == null) { aus = "nichts"; break; }
                        if (e.verfehlt) { aus = "verfehlt"; break; }
                        if (e.timer != 0) {
                            if (e.timer > 0) plan.timer(e.timerZiele, e.timer, e.timerAn, e.timerAnlassen); else plan.timerWeg(e.timerZiele);
                            aus = e.text + " " + e.timerZiele.size();
                            break;
                        }
                        if (e.wartet) { aus = "wartet"; break; }
                        for (Befehl b : e.befehle) tue(z, b);
                        aus = e.text + " " + e.befehle.size();
                        break;
                    }
                    case "eigen": aus = eigene.setze(a[1].equals("-") ? null : a[1], a[2].replace('_', ' '), a[3], a[4].equals("-") ? new java.util.ArrayList<>() : java.util.Arrays.asList(a[4].split(",")), a[5].equals("frei")); break; // eigen id name tat ziele frei|nur
                    case "eigenneu": eigene = new Eigene(es); break;
                    case "eigenzeige": {
                        StringBuilder s = new StringBuilder();
                        for (Eigene.Eintrag e : eigene.alle()) s.append(e.name).append("/").append(e.tat).append(e.ziele).append(e.proben()).append(e.frei ? "frei " : "nur ");
                        aus = s.toString().trim();
                        break;
                    }
                    case "lerne": { // lerne id datei datei datei, rohe 16-Bit-Werte
                        Eigene.Aufnahme b = new Eigene.Aufnahme(a[1]);
                        for (int i = 2; i < a.length; i++) { short[] t1 = lies(a[i]); String h = eigene.lerne(b, t1, t1.length); if (h != null) aus = h; }
                        break;
                    }
                    case "klang": klang = lies(a[1]); break; // gehört zum nächsten sag
                    case "timer": plan.timer(java.util.Arrays.asList(a[2].split(",")), Integer.parseInt(a[1]), a[3].equals("an"), true); break; // timer minuten ziele an|aus
                    case "zeit": { // zeit minuten-ab-jetzt tage-ab-heute|einmal|täglich ziele an|aus
                        java.util.Calendar c = java.util.Calendar.getInstance();
                        c.add(java.util.Calendar.MINUTE, Integer.parseInt(a[1]));
                        int heute = (c.get(java.util.Calendar.DAY_OF_WEEK) + 5) % 7;
                        plan.zeit(null, java.util.Arrays.asList(a[3].split(",")), c.get(java.util.Calendar.HOUR_OF_DAY) * 60 + c.get(java.util.Calendar.MINUTE), a[2].equals("einmal") ? 0 : a[2].equals("immer") ? 127 : 1 << (heute + Integer.parseInt(a[2])) % 7, a[4].equals("an"), true);
                        break;
                    }
                    case "zeitweg": plan.zeitWeg(plan.zeiten().get(0).id); break;
                    case "schritt": plan.schritt(System.currentTimeMillis() + Math.round(Double.parseDouble(a[1]) * 60000)); break; // so tun, als wäre es so viele Minuten später
                    case "planneu": plan = new Plan(z, ps, new java.util.Random(2)); break;
                    case "vonhand": plan.vonHand(a[1]); break;
                    case "planzeige": {
                        StringBuilder s = new StringBuilder();
                        for (Plan.Timer t1 : plan.timer()) s.append("T").append(Math.round((t1.um - System.currentTimeMillis()) / 60000.0)).append(t1.an ? "an" : "aus").append(t1.ziele).append(' ');
                        for (Plan.Zeit t1 : plan.zeiten()) s.append("Z").append(t1.aktiv ? "+" : "-").append(t1.an ? "an" : "aus").append(t1.ziele).append(' ');
                        aus = s.toString().trim();
                        break;
                    }
                    case "zufall": aus = zufall(Integer.parseInt(a[1]), Integer.parseInt(a[2]), Integer.parseInt(a[3]), Integer.parseInt(a[4])); break;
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
                        f = new Fernzugriff(z, plan, new Zentrale.Speicher() {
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

    static short[] lies(String datei) throws Exception {
        java.nio.ShortBuffer b = java.nio.ByteBuffer.wrap(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get(datei))).order(java.nio.ByteOrder.LITTLE_ENDIAN).asShortBuffer();
        short[] t = new short[b.remaining()];
        b.get(t);
        return t;
    }

    /** Viele Tage im Zeitraffer, ohne echte Geräte. Liefert Kennzahlen. */
    static String zufall(int lampen, int von, int bis, int tage) throws Exception {
        String[] t = {null, null};
        Zentrale z = new Zentrale(new Zentrale.Speicher() { public String lesen() { return null; } public void schreiben(String s) { } });
        List<String> ids = new java.util.ArrayList<>();
        for (int i = 0; i < lampen; i++) { ids.add("l" + i); z.uebernehmen(Collections.singletonList(new Geraet("l" + i, "L" + i, "", true, "0123456789abcdef", "127.0.0.1", "3.3", Collections.singletonList(new Kanal(20, Kanal.SCHALTER, "", 0, 0))))); }
        Plan p = new Plan(z, new Zentrale.Speicher() { public String lesen() { return null; } public void schreiben(String s) { } }, new java.util.Random(7));
        p.zufall(new Plan.Zufall(true, von, bis, ids));
        java.util.Calendar c = java.util.Calendar.getInstance();
        c.add(java.util.Calendar.DAY_OF_MONTH, 1); c.set(java.util.Calendar.HOUR_OF_DAY, 12); c.set(java.util.Calendar.MINUTE, 0);
        long start = c.getTimeInMillis();
        int lang = (bis - von + 1440) % 1440, aussen = 0, innen = 0, hell = 0, wechsel = 0;
        java.util.Set<String> vorher = new java.util.HashSet<>(), anfang = new java.util.HashSet<>(), benutzt = new java.util.HashSet<>();
        boolean heute = false;
        for (int m = 0; m < tage * 1440; m++) {
            long jetzt = start + m * 60000L;
            p.schritt(jetzt);
            c.setTimeInMillis(jetzt);
            int seit = (c.get(java.util.Calendar.HOUR_OF_DAY) * 60 + c.get(java.util.Calendar.MINUTE) - von + 1440) % 1440;
            boolean drin = seit < lang;
            if (!drin) { if (!p.leuchtet.isEmpty()) aussen++; heute = false; }
            else { innen++; if (!p.leuchtet.isEmpty()) { hell++; if (!heute) { heute = true; anfang.add("" + seit); } } }
            if (!p.leuchtet.equals(vorher)) { wechsel++; vorher = new java.util.HashSet<>(p.leuchtet); }
            benutzt.addAll(p.leuchtet);
        }
        return aussen + " " + hell * 100 / innen + " " + wechsel / tage + " " + anfang.size() + " " + benutzt.size();
    }

    static String tue(Zentrale z, Befehl b) throws Exception {
        CountDownLatch l = new CountDownLatch(1);
        String[] r = {"zeit"};
        z.ausfuehren(b, (List<String> f) -> { r[0] = f.isEmpty() ? "ok" : "nicht " + f; l.countDown(); });
        l.await(15, TimeUnit.SECONDS);
        return r[0];
    }
}
