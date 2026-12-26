import UserNotifications
import WebKit
import XCTest
@testable import Familie

/// Prüft die gemeinsame Oberfläche in der echten App: Was in Safari geht, muss auch mit der eigenen Adresse der App gehen.
@MainActor final class WebTests: XCTestCase {
    private var web: WKWebView { WebScreen.shared.web }

    private func js(_ s: String, _ a: [String: Any] = [:]) async throws -> Any? { try await web.callAsyncJavaScript(s, arguments: a, in: nil, contentWorld: .page) }

    override func setUp() async throws {
        // Auf langsamen Macs startet iOS den Grafikprozess manchmal neu. Bis er wieder da ist, bleiben Zeichenflächen leer.
        let ready = """
            if (document.readyState !== "complete" || !window.HEALTH) return false;
            const c = document.createElement("canvas"); c.width = c.height = 8; c.getContext("2d").fillRect(0, 0, 8, 8); return await new Promise(r => c.toBlob(b => r(!!b)));
            """
        for _ in 0..<450 {
            if WebScreen.shared.isViewLoaded, let ok = try? await js(ready) as? Bool, ok { return }
            try await Task.sleep(for: .milliseconds(200))
        }
        XCTFail("Die Oberfläche wurde nicht geladen")
    }

    func testGrundlagen() async throws {
        let r = try await js("""
            const out = { secure: isSecureContext, os: FamNative.os, standalone: navigator.standalone };
            const k = await crypto.subtle.importKey("raw", crypto.getRandomValues(new Uint8Array(32)), "AES-GCM", false, ["encrypt", "decrypt"]);
            const iv = crypto.getRandomValues(new Uint8Array(12));
            const c = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode("geheim"));
            out.crypto = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, k, c));
            localStorage.setItem("probe", "1"); out.store = localStorage.getItem("probe"); localStorage.removeItem("probe");
            return out;
            """) as? [String: Any] ?? [:]
        XCTAssertEqual(r["secure"] as? Bool, true)
        XCTAssertEqual(r["os"] as? String, "ios")
        XCTAssertEqual(r["standalone"] as? Bool, true)
        XCTAssertEqual(r["crypto"] as? String, "geheim")
        XCTAssertEqual(r["store"] as? String, "1")
    }

    /// Bon filmen: Die Kamera ist für die Seite erreichbar (der Simulator hat keine, das muss sie auch so melden), Bonfotos lassen sich speichern
    func testBonFilmen() async throws {
        let r = try await js("""
            const out = { film: canFilm() };
            try { const s = await Promise.race([navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "environment" } }), new Promise(r => setTimeout(r, 20000))]); out.cam = s ? "Bild" : "keine Antwort"; if (s) s.getTracks().forEach(t => t.stop()); } catch (e) { out.cam = e.name; }
            await BONPIC.save("probe", ["data:,x"]); out.pic = (await BONPIC.load("probe")).join(); await BONPIC.drop("probe"); out.left = (await BONPIC.load("probe")).length;
            return out;
            """) as? [String: Any] ?? [:]
        print("GEPRÜFT: Kamera im Simulator: \(r["cam"] ?? "nichts")")
        XCTAssertEqual(r["film"] as? Bool, true)
        XCTAssertNotEqual(r["cam"] as? String, "NotAllowedError")
        XCTAssertEqual(r["pic"] as? String, "data:,x")
        XCTAssertEqual(r["left"] as? Int, 0)
    }

    func testBruecke() async throws {
        let r = try await js("""
            const p = f => JSON.parse(f());
            return { setup: Object.keys(p(FamNative.setup)).sort().join(), sleep: p(FamNative.sleepState).running, nights: Array.isArray(p(FamNative.nights)),
                     night: p(() => FamNative.night("12345678")).length, geo: p(FamNative.geoState).on, events: p(FamNative.geoEvents).length, off: FamNative.alarm(0, 0), leer: FamNative.night("../../x") };
            """) as? [String: Any] ?? [:]
        XCTAssertEqual(r["setup"] as? String, "alarm,loc,mic,notif")
        XCTAssertEqual(r["sleep"] as? Bool, false)
        XCTAssertEqual(r["nights"] as? Bool, true)
        XCTAssertEqual(r["night"] as? Int, 0)
        XCTAssertEqual(r["geo"] as? Bool, false)
        XCTAssertEqual(r["events"] as? Int, 0)
        XCTAssertEqual(r["off"] as? Bool, true)
        XCTAssertEqual(r["leer"] as? String, "[]")
    }

    /// Jede Seite einmal mit Beispieldaten öffnen: keine Fehler, nichts von der Sicherheitsregel der Seite blockiert
    func testAlleSeiten() async throws {
        let r = try await js("""
            const err = []; const f = e => err.push(e.violatedDirective ? "CSP " + e.violatedDirective + " " + e.blockedURI : e.message);
            addEventListener("error", f); document.addEventListener("securitypolicyviolation", f);
            startDemo(); let n = 0;
            for (const [t, s] of [["heute", ""]].concat(Object.keys(PAGES).map(k => ["mehr", k]))) {
                try { go(t, s); await new Promise(r => setTimeout(r, 60)); if (document.getElementById("view").textContent.trim().length < 20) err.push("leer: " + t + "/" + s);
                    document.querySelectorAll("#view input, #view select, #view button").forEach(e => { if (e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1 && !e.closest(".chips")) err.push("ragt hinaus: " + s + " " + (e.name || e.id || e.className)); }); n++; } catch (e) { err.push(t + "/" + s + ": " + e.message); }
            }
            return { err: err.join(" | "), n };
            """) as? [String: Any] ?? [:]
        XCTAssertEqual(r["err"] as? String, "")
        XCTAssertGreaterThan(r["n"] as? Int ?? 0, 8)
    }

    func testBonLesen() async throws {
        let t = try await js("""
            const c = document.createElement("canvas"); c.width = 1000; c.height = 500; const x = c.getContext("2d");
            x.fillStyle = "#fff"; x.fillRect(0, 0, 1000, 500); x.fillStyle = "#000"; x.font = "56px Courier"; x.fillText("MILCH        1,29", 60, 140); x.fillText("BUTTER       2,49", 60, 260);
            const f = await new Promise(r => c.toBlob(r, "image/png"));
            return await OCR.read([f]);
            """) as? String ?? ""
        XCTAssertTrue(t.contains("MILCH") && t.contains("2,49"), t)
    }

    func testBarcode() async throws {
        // Beim ersten Mal fragt das Fenster nach Kamera oder externem Tool, die Kamera öffnet dann den Scanner der App
        let wahl = try await js("""
            startDemo(); localStorage.setItem("familie-scan", "aus"); localStorage.removeItem("familie-scan-weg"); SCAN.open("stock");
            const b = [...document.querySelectorAll("#sy [data-w]")]; b.find(x => x.dataset.w === "hier")?.click();
            return b.map(x => x.dataset.w).join();
            """) as? String
        XCTAssertEqual(wahl, "hier,extern")
        func offen() -> Bool { (WebScreen.shared.presentedViewController as? Familie.Scanner).map { !$0.isBeingPresented } ?? false }
        for _ in 0..<100 where !offen() { try await Task.sleep(for: .milliseconds(100)) }
        XCTAssertTrue(offen(), "Der Scanner öffnet sich nicht")
        WebScreen.shared.dismiss(animated: false)
        let r = try await js("""
            const knopf = !!document.getElementById("sk");
            window.__onNative("scan", { code: "4006381333931", format: "EAN_13" }); window.__onNative("scan", { code: "4006381333931", format: "EAN_13" }); window.__onNative("scan", { code: "", format: "" });
            const zeilen = document.querySelectorAll("#sl2 [data-i]").length, menge = document.querySelector("#sl2 [data-f=q]").value;
            localStorage.removeItem("familie-scan"); localStorage.removeItem("familie-scan-weg");
            await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "scan/zxing.js"; s.onload = ok; s.onerror = no; document.head.append(s); });
            ZXingWASM.prepareZXingModule({ overrides: { locateFile: p => new URL("scan/" + p, location.href).href } });
            const foto = await ZXingWASM.readBarcodes(new ImageData(50, 50), { formats: ["EAN13"] });
            return { knopf, zeilen, menge, foto: foto.length };
            """) as? [String: Any] ?? [:]
        XCTAssertEqual(r["knopf"] as? Bool, true)
        XCTAssertEqual(r["zeilen"] as? Int, 1)
        XCTAssertEqual(r["menge"] as? String, "2")
        XCTAssertEqual(r["foto"] as? Int, 0)
    }

    /// Bilderkennung im Hintergrundprozess, mit dem App-Symbol als Foto
    func testBildErkennen() async throws {
        let r = try await js("""
            const i = new Image(); i.src = "icon-512.png"; await i.decode();
            const c = document.createElement("canvas"); c.width = c.height = 512; c.getContext("2d").drawImage(i, 0, 0);
            const d = await BILD.read(c);
            return { n: d.list.length, text: d.list.map(x => x.n + " " + x.p.toFixed(3)).join(", "), none: d.none, lens: FamNative.lens("") };
            """) as? [String: Any] ?? [:]
        print("GEPRÜFT: Das App-Symbol sieht aus wie: \(r["text"] ?? "")")
        XCTAssertEqual(r["n"] as? Int, 5)
        XCTAssertLessThanOrEqual(r["none"] as? Double ?? 2, 1)
        XCTAssertEqual(r["lens"] as? Bool, false)
    }

    /// Die Liste der Oberfläche wird zu geplanten Mitteilungen, eine neue Liste ersetzt die alte
    func testErinnerungen() async throws {
        let c = UNUserNotificationCenter.current()
        // „provisional“ erlaubt iOS ohne Rückfrage, so läuft der Test ohne Tippen
        _ = try await c.requestAuthorization(options: [.alert, .sound, .provisional])
        let start = Date().timeIntervalSince1970 * 1000, at = (start / 1000).rounded() * 1000 + 36e5
        let call = "FamNative.remind(JSON.stringify(list))"
        let a: [String: Any] = ["id": "a|1", "at": at, "to": at + 6e4, "t": "Zahnarzt", "x": "heute, 10:00 Uhr", "go": "kal:2026-12-24"]
        let b: [String: Any] = ["id": "b|1", "at": start - 6e4, "to": at, "t": "vorbei", "x": "", "go": ""]
        let d: [String: Any] = ["id": "c|1", "at": at + 1000, "to": at + 6e4, "t": "Müll", "x": "", "go": "listen:todo", "c": 1]
        _ = try await js(call, ["list": [a, b, d]])
        func planned(_ n: Int) async throws -> [UNNotificationRequest] {
            var r: [UNNotificationRequest] = []
            for _ in 0..<50 { r = await c.pendingNotificationRequests().filter { $0.identifier.hasPrefix("r:") }.sorted { $0.identifier < $1.identifier }; if r.count == n { break }; try await Task.sleep(for: .milliseconds(100)) }
            return r
        }
        let r = try await planned(2)
        XCTAssertEqual(r.map(\.identifier), ["r:a|1", "r:c|1"])
        XCTAssertEqual(r.first?.content.title, "Zahnarzt")
        XCTAssertEqual((r.first?.trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate()?.timeIntervalSince1970 ?? 0, at / 1000, accuracy: 1)
        _ = try await js(call, ["list": [d]])
        let s = try await planned(1)
        XCTAssertEqual(s.map(\.identifier), ["r:c|1"])
        _ = try await js("FamNative.remind('[]')")
        let e = try await planned(0)
        XCTAssertEqual(e.count, 0)

        // Tipp auf die Mitteilung: Die laufende Oberfläche bekommt das Ziel genau einmal
        let go = try await js("""
            const g0 = window.__go, b0 = window.__bg, got = []; window.__go = g => got.push(g); window.__bg = window.__bg || (() => Promise.resolve());
            window.__probe = () => { window.__go = g0; window.__bg = b0; delete window.__probe; return got.join() + "/" + FamNative.takeGo(); }; return FamNative.takeGo();
            """) as? String
        XCTAssertEqual(go, "")
        Reminders.shared.tapped("mehr:woche")
        try await Task.sleep(for: .seconds(1))
        let taken = try await js("return window.__probe()") as? String
        XCTAssertEqual(taken, "mehr:woche/")
    }

    /// Der Druckdialog öffnet sich mit einem PDF, bei anderem Inhalt nicht
    func testDrucken() async throws {
        XCTAssertFalse(Printer.show(Data("kein PDF".utf8), "x", 210, 297))
        let pdf = UIGraphicsPDFRenderer(bounds: CGRect(origin: .zero, size: Printer.points(40, 20))).pdfData { c in c.beginPage(); "FAM-222222".draw(at: .zero, withAttributes: nil) }
        XCTAssertTrue(UIPrintInteractionController.canPrint(pdf))
        _ = try await js("FamNative.print(pdf, 'Etiketten', 40, 20)", ["pdf": pdf.base64EncodedString()])
        try await Task.sleep(for: .seconds(2))
        XCTAssertEqual(UIPrintInteractionController.shared.printInfo?.jobName, "Etiketten")
        UIPrintInteractionController.shared.dismiss(animated: false)
        // ohne gültigen Schlüssel geht nichts ins Netz, die Oberfläche bekommt trotzdem eine Antwort
        let p = try await js("""
            return await new Promise(ok => { const f = window.__onNative; window.__onNative = (w, d) => { if (w !== "plant") return f(w, d); window.__onNative = f; ok(d.id + "/" + d.err); }; FamNative.plant("p1", "kurz", "AAAA"); setTimeout(() => ok("nichts"), 10000); });
            """) as? String
        XCTAssertEqual(p, "p1/true")
    }

    /// Geräusch erkennen mit einer Aufnahme, wie sie nachts entsteht: speichern, lesen, im Hintergrundprozess einordnen
    func testGeraeuschErkennen() async throws {
        let id = "1700000000002"
        try FileManager.default.createDirectory(at: Nights.dir(id)!, withIntermediateDirectories: true)
        defer { Nights.delete(id) }
        // piepst wie ein Wecker: viermal kurz, dann Pause
        try Nights.wav((0..<(16000 * 6)).map { i in let t = Double(i) / 16000, x = t.truncatingRemainder(dividingBy: 1); return x < 0.5 && x.truncatingRemainder(dividingBy: 0.125) < 0.07 ? Int16(12000 * sin(2 * .pi * 2048 * t)) : 0 }).write(to: Nights.clip(id, "1700000001000.wav")!)
        let r = try await js("""
            const x = TB.wav(await (await fetch("/native/clip/" + id + "/1700000001000.wav")).arrayBuffer());
            const l = await TON(TB.louder(x)); return { n: x.length, text: l.map(q => q.k + " " + q.p).join(", "), k: l[0].k };
            """, ["id": id]) as? [String: Any] ?? [:]
        print("GEPRÜFT: Das Piepsen klingt nach: \(r["text"] ?? "")")
        XCTAssertEqual(r["n"] as? Int, 96000)
        XCTAssertEqual(r["k"] as? String, "wecker")
    }

    /// Vorlesen mit der Stimme des iPhones: Die Oberfläche erfährt das Ende
    func testVorlesen() async throws {
        let r = try await js("""
            const f = window.__onNative; const ende = new Promise(ok => { window.__onNative = (w, d) => { if (w !== "speech") return f(w, d); ok(d && d.msg || "Ende"); }; setTimeout(() => ok("keine Antwort"), 40000); });
            FamNative.speak(JSON.stringify(["Hallo.", "Tschüss."])); const r = await ende; window.__onNative = f; FamNative.speakStop(); return r;
            """) as? String ?? "Fehler"
        print("GEPRÜFT: Vorlesen im Simulator: \(r)")
        XCTAssertEqual(r, "Ende")
    }

    /// Aufnahmen sichern: eine ZIP-Datei mit den Namen aus der Oberfläche, ohne Wege aus dem Ordner hinaus
    func testAufnahmenSichern() throws {
        let id = "1700000000002", fm = FileManager.default
        try fm.createDirectory(at: Nights.dir(id)!, withIntermediateDirectories: true)
        defer { Nights.delete(id) }
        for f in ["1700000001000.wav", "1700000002000.wav"] { try Nights.wav([1, 2, 3]).write(to: Nights.clip(id, f)!) }
        let z = try XCTUnwrap(Clips.pack("Tonaufnahmen_Test.zip", """
            [{"id":"\(id)","f":"1700000001000.wav","n":"2026-12-24/Geräusch 03.12.wav"},{"id":"\(id)","f":"1700000002000.wav","n":"../../böse.wav"},{"id":"\(id)","f":"../epochs.csv","n":"x.wav"}]
            """))
        defer { try? fm.removeItem(at: z.file.deletingLastPathComponent()) }
        XCTAssertEqual(z.n, 2)
        XCTAssertEqual(z.last, 1700000002000)
        XCTAssertEqual(z.file.lastPathComponent, "Tonaufnahmen_Test.zip")
        let d = try Data(contentsOf: z.file)
        XCTAssertEqual(d.prefix(2), Data("PK".utf8))
        XCTAssertNotNil(d.range(of: Data("2026-12-24/".utf8)))
        XCTAssertNil(d.range(of: Data("..".utf8)))
        XCTAssertTrue(fm.fileExists(atPath: Nights.clip(id, "1700000001000.wav")!.path), "Die Aufnahme selbst bleibt")
        XCTAssertNil(Clips.pack("Leer.zip", "[]"))
    }

    /// Sport über die Schnittstelle der Oberfläche aufzeichnen: Der Simulator fährt dabei eine Strecke ab
    func testSport() async throws {
        try XCTSkipUnless(Ride.shared.precise, "Der Simulator hat den Standort nicht erlaubt")
        let r = try await js("""
            const p = f => JSON.parse(f()), st = () => p(FamNative.sportState), rest = ms => new Promise(r => setTimeout(r, ms)), out = {};
            FamNative.sportStop(); FamNative.sportClear(); out.leer = JSON.stringify(st());
            FamNative.sportStart("rad"); const id = st().id, L = i => p(() => FamNative.sportPoints(id, i));
            for (let i = 0; i < 60 && L(0).length < 3; i++) await rest(500);
            out.kind = st().kind; out.running = st().running; out.n = L(0).length; out.line = L(0)[0] || ""; out.teil = L(1).length < L(0).length || L(0).length === 0;
            FamNative.sportPause(true); out.paused = st().paused; const n = L(0).length; await rest(2500); out.still = L(0).length === n; out.p = L(0).pop();
            FamNative.sportPause(false); out.r = L(n)[0]; FamNative.sportStop(); out.ended = st().ended && !st().running;
            FamNative.sportClear(); FamNative.sportDelete(id); out.weg = L(0).length; return out;
            """) as? [String: Any] ?? [:]
        print("GEPRÜFT: Sport, \(r["n"] ?? 0) Punkte, der erste: \(r["line"] ?? "")")
        XCTAssertEqual(r["leer"] as? String, "{}")
        XCTAssertEqual(r["kind"] as? String, "rad")
        for k in ["running", "teil", "paused", "still", "ended"] { XCTAssertEqual(r[k] as? Bool, true, k) }
        XCTAssertGreaterThanOrEqual(r["n"] as? Int ?? 0, 3)
        XCTAssertEqual((r["p"] as? String)?.hasPrefix("P,"), true)
        XCTAssertEqual((r["r"] as? String)?.hasPrefix("R,"), true)
        XCTAssertEqual(r["weg"] as? Int, 0)
    }

    /// Geteilte Dateien: annehmen, über die Oberfläche lesen, wegräumen
    func testGeteilt() async throws {
        Shared.clear()
        let u = FileManager.default.temporaryDirectory.appendingPathComponent("Bon.txt")
        try Data("Milch 1,29".utf8).write(to: u)
        defer { try? FileManager.default.removeItem(at: u); Shared.clear() }
        let l = try await js("return JSON.parse(FamNative.sharedList()).length") as? Int
        XCTAssertEqual(l, 0)
        Shared.take(u)
        // Hat die Oberfläche die Datei schon selbst abgeholt, ist die Liste wieder leer
        let r = try await js("""
            const a = JSON.parse(FamNative.sharedList()); if (!a.length) return "abgeholt";
            const t = await (await fetch("/native/shared/" + a[0].i)).text(); FamNative.sharedClear(); return [a[0].n, a[0].t, t, JSON.parse(FamNative.sharedList()).length].join("|");
            """) as? String ?? ""
        print("GEPRÜFT: Geteilte Datei: \(r)")
        XCTAssertTrue(["abgeholt", "Bon.txt|text/plain|Milch 1,29|0"].contains(r), r)
        XCTAssertNil(Shared.file("../x"))
    }

    /// Der Simulator kann nicht sprechen. Geprüft wird, was die Oberfläche zur Auswahl braucht.
    func testZuhoeren() async throws {
        let r = try await js("const i = JSON.parse(FamNative.listenInfo()); FamNative.listenStop(); return [i.who, typeof i.local, typeof i.net, i.load].join()") as? String
        XCTAssertEqual(r, "Apple,boolean,boolean,false")
    }

    func testAufnahmeAbspielen() async throws {
        let id = "1700000000001"
        try FileManager.default.createDirectory(at: Nights.dir(id)!, withIntermediateDirectories: true)
        defer { Nights.delete(id) }
        try Nights.wav((0..<32000).map { Int16(8000 * sin(Double($0) / 12)) }).write(to: Nights.clip(id, "1700000001000.wav")!)
        let d = try await js("""
            return await new Promise(r => { const a = new Audio("/native/clip/" + id + "/1700000001000.wav"); a.preload = "auto"; a.onloadedmetadata = () => r(a.duration); a.onerror = () => r(-1); a.load(); setTimeout(() => r(-2), 15000); });
            """, ["id": id]) as? Double ?? -3
        XCTAssertEqual(d, 2, accuracy: 0.05)
    }
}
