import CoreLocation
import XCTest
@testable import Familie

final class LogicTests: XCTestCase {
    /// Gleiche Eingaben wie in der Android-Auswertung (`Analyse.java`) müssen dieselben Ergebnisse liefern. Die Sollwerte stammen von dort.
    func testAnalyseWieAndroid() {
        var s: Int64 = 12345
        func rnd() -> Double { s = (s &* 1103515245 &+ 12345) & 0x7fffffff; return Double(s) / Double(0x7fffffff) }
        var sn = Analyse.Snore(), hits = 0, rustles = 0, db = 0.0, t = 0
        for f in 0..<12000 {
            var b = [Int16](repeating: 0, count: 800)
            let sec = Double(f) / 20, snore = sec > 60 && sec < 300 && sec.truncatingRemainder(dividingBy: 4) < 1.2, noise = sec > 330 && f % 137 < 9
            for i in 0..<800 {
                var x = (rnd() - 0.5) * 60
                if snore { x += 6000 * sin(2 * Double.pi * 120 * Double(t) / 16000) }
                if noise { x += (rnd() - 0.5) * 9000 }
                b[i] = Int16(x); t += 1
            }
            if sn.add(b[...]) { hits += 1 }
            if sn.rustle { rustles += 1 }
            db += sn.lastDb
        }
        var m = Analyse.Motion(), moved = 0
        for q in 0..<600 {
            for _ in 0..<10 { let k = q % 50 < 3 ? 0.8 : 0.01; let x = (rnd() - 0.5) * k, y = (rnd() - 0.5) * k, z = 9.81 + (rnd() - 0.5) * k; m.add(x, y, z) }
            if m.second() { moved += 1 }
        }
        XCTAssertEqual(hits, 58)
        XCTAssertEqual(rustles, 2)
        XCTAssertEqual(db, 381091.4396728413, accuracy: 0.01)
        XCTAssertEqual(moved, 49)
    }
    func testFrueherWecken() {
        XCTAssertFalse(Analyse.lightNow([3, 3, 3]))
        XCTAssertFalse(Analyse.lightNow(Array(repeating: 0, count: 20)))
        XCTAssertTrue(Analyse.lightNow(Array(repeating: 0, count: 16) + [0, 1, 1, 1]))
        XCTAssertTrue(Analyse.lightNow(Array(repeating: 0, count: 10) + [0.7, 0, 0.7, 0, 0.7, 0, 0.7, 0, 0, 0]))
    }
    func testNaechte() throws {
        let id = "1700000000000", d = Nights.dir(id)!
        try FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        defer { Nights.delete(id) }
        Nights.append(d, 1700000000000, 1.0 / 3, 41.6, true)
        Nights.append(d, 1700000030000, 0, 30, false)
        let h = try FileHandle(forWritingTo: d.appendingPathComponent("epochs.csv")); _ = try h.seekToEnd(); try h.write(contentsOf: Data("17000".utf8)); try h.close()
        XCTAssertEqual(Nights.epochs(id), [[1700000000000, 0.3, 42, 1], [1700000030000, 0, 30, 0]])
        try Nights.wav([1, 2]).write(to: Nights.clip(id, "1700000001000.wav")!)
        let c = Nights.list(running: nil).first { $0["id"] as? String == id }?["clips"] as? [[String: Any]]
        XCTAssertEqual(c?.count, 1)
        XCTAssertEqual(c?.first?["b"] as? Int, 60)
        Nights.deleteClip(id, "../epochs.csv")
        Nights.deleteClip(id, "1700000001000.wav")
        XCTAssertFalse(FileManager.default.fileExists(atPath: Nights.clip(id, "1700000001000.wav")!.path))
        XCTAssertEqual(Nights.epochs(id).count, 2)
        XCTAssertNil(Nights.dir("../x")); XCTAssertNil(Nights.clip(id, "../epochs.wav"))
    }
    func testDateien() {
        XCTAssertNil(LocalFiles.file("/familie/../../x"))
        XCTAssertTrue(LocalFiles.range("bytes=0-1", 10)! == (0, 1))
        XCTAssertTrue(LocalFiles.range("bytes=4-", 10)! == (4, 9))
        XCTAssertTrue(LocalFiles.range("bytes=-3", 10)! == (7, 9))
        XCTAssertNil(LocalFiles.range("bytes=10-", 10))
    }
    func testGeraeusche() {
        XCTAssertEqual([0, 1, -1, 1000, -1000, 32767, -32768].map(Analyse.ulaw), [255, 255, 127, 206, 78, 128, 0])
        var l = Analyse.Loud(), first = -1
        for i in 0..<400 { if l.add(i >= 200 && i < 230 ? 2000 : 40), first < 0 { first = i } }
        XCTAssertEqual(first, 209)
        var s = Analyse.Loud()
        XCTAssertFalse((0..<400).contains { _ in s.add(400) }) // gleichmäßig laut ist kein Geräusch
    }
    func testPflanze() throws {
        XCTAssertNil(PlantNet.request("kurz", Data())); XCTAssertNil(PlantNet.request("abcdefghij&x=1", Data()))
        let r = try XCTUnwrap(PlantNet.request("abcdefghij12", Data([1, 2, 3])))
        XCTAssertEqual(r.url?.host, "my-api.plantnet.org")
        XCTAssertNotNil(r.httpBody?.range(of: Data([13, 10, 13, 10, 1, 2, 3, 13, 10])))
    }
    func testErinnerungen() throws {
        let a = (1...80).map { Reminders.Item(id: "\($0)", at: Double(100 - $0) * 1e6, t: "x") }, n = Reminders.upcoming(a, 30e6)
        XCTAssertEqual(n.count, Reminders.limit)
        XCTAssertEqual(n.first?.at, 31e6)
        XCTAssertEqual(n.map(\.at), n.map(\.at).sorted())
    }
    func testBesuche() {
        XCTAssertNil(Places.record([], "a", false, 1000))
        let e = Places.record([], "a", true, 1000)!
        XCTAssertNil(Places.record(e, "a", true, 2000))
        let g = Places.record(e, "a", false, 3000)!
        XCTAssertEqual(g.map(\.in), [true, false])
        XCTAssertNil(Places.record(g, "a", false, 9e9))
        XCTAssertNotNil(Places.record(e, "a", true, 1000 + 13 * 36e5))
    }

    /// Zeilen beim Sport wie in der Android-App, fehlende Angaben bleiben leer
    func testSportZeilen() throws {
        let c = CLLocationCoordinate2D(latitude: 52.5, longitude: 13.4), t = Date(timeIntervalSince1970: 1_700_000_000)
        XCTAssertEqual(Ride.line(CLLocation(coordinate: c, altitude: 34.56, horizontalAccuracy: 4.8, verticalAccuracy: 3, course: 0, speed: 5.56, timestamp: t), 40.126), "1700000000000,52.500000,13.400000,4.8,34.6,5.56,40.13,3.0")
        XCTAssertEqual(Ride.line(CLLocation(coordinate: c, altitude: 0, horizontalAccuracy: 4.8, verticalAccuracy: -1, course: -1, speed: -1, timestamp: t), nil), "1700000000000,52.500000,13.400000,4.8,,,,")
        XCTAssertEqual(try XCTUnwrap(Ride.height(1013.25)), 0, accuracy: 0.001)
        XCTAssertEqual(try XCTUnwrap(Ride.height(1000)), 110.9, accuracy: 0.2)
        XCTAssertNil(Ride.height(0))
        XCTAssertNil(Ride.file("../../x"))
    }

    /// Fahrplan: aus Aufenthalten werden Einträge wie auf Android, und nachgefragt wird nur, wenn man wirklich woanders ist
    func testFahrplan() {
        let m = 60000.0, p = Watch.Plan(pl: [.init(id: "s", lat: 52.5, lon: 13.4, r: 200), .init(id: "h", lat: 52.6, lon: 13.4, r: 200)], st: [.init(k: "x", p: "s", n: "Schule", a: 1000 * m, b: 1300 * m)], win: [[940 * m, 1360 * m]])
        // seit der Nacht zu Hause: Einträge erst ab der geplanten Zeit, ohne Koordinaten
        var home = Watch.Stay(lat: 52.6, lon: 13.4, acc: 50, from: 500 * m)
        let a = Watch.fill(home, 1001 * m, p)
        XCTAssertEqual(a.map(\.at), [940, 960, 980, 1000].map { $0 * m })
        XCTAssertEqual(a.first, .init(at: 940 * m, acc: 50, p: "h"))
        home.done = 1000 * m
        XCTAssertEqual(Watch.fill(home, 1001 * m, p), [])
        // noch zu Hause: 15 Minuten nach dem geplanten Beginn fragen, unterwegs oder am Ziel nicht
        XCTAssertEqual(Watch.notes(home, a, p, 900 * m).map(\.at), [1015 * m])
        XCTAssertEqual(Watch.notes(nil, a, p, 900 * m), [])
        XCTAssertEqual(Watch.notes(.init(lat: 52.5, lon: 13.4, acc: 50, from: 990 * m), a, p, 995 * m), [])
        // schon dort gewesen und früher gegangen
        XCTAssertEqual(Watch.notes(home, [.init(at: 1010 * m, acc: 50, p: "s")], p, 1100 * m), [])
        // unbekannter Ort: mit Koordinaten, Frage nach 20 Minuten, außerhalb der geplanten Zeit nichts
        let far = Watch.Stay(lat: 52.7, lon: 13.4, acc: 50, from: 1100 * m)
        XCTAssertEqual(Watch.fill(far, 1130 * m, p).map(\.lat), [52.7, 52.7])
        XCTAssertTrue(Watch.notes(far, [], p, 1105 * m).contains { $0.id.hasPrefix("ort:") && $0.at == 1120 * m })
        XCTAssertEqual(Watch.notes(.init(lat: 52.7, lon: 13.4, acc: 50, from: 1400 * m), [], p, 1405 * m), [])
    }

    /// Schritte in Viertelstunden, leere Abschnitte fallen weg
    func testSchritteAbschnitte() {
        var cal = Calendar(identifier: .gregorian); cal.timeZone = TimeZone(identifier: "Europe/Berlin")!
        let d = cal.date(from: DateComponents(year: 2026, month: 12, day: 24, hour: 23, minute: 45))!
        XCTAssertEqual(Steps.segments([(d, 120), (d.addingTimeInterval(900), 0), (d.addingTimeInterval(1800), 30)], cal), ["2026-12-24": [[1425, 1440, 120]], "2026-12-25": [[15, 30, 30]]])
    }
}
