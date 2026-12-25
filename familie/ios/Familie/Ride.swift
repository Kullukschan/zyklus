import CoreLocation
import CoreMotion
import UIKit

/// Zeichnet Sport mit GPS und Luftdruck auf, auch bei gesperrtem Bildschirm. Schreibt jeden Punkt sofort in eine Datei der App, ausgewertet wird in sport.js.
/// Zeilen wie in der Android-App: „Zeit,Breite,Länge,Genauigkeit,Höhe,Tempo,Druckhöhe,Höhengenauigkeit“, dazu „P,Zeit“ für Pause und „R,Zeit“ für Weiter.
@MainActor final class Ride: NSObject, @preconcurrency CLLocationManagerDelegate {
    static let shared = Ride()
    nonisolated static let root = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("sport")
    private let m = CLLocationManager(), alti = CMAltimeter(), store = UserDefaults.standard
    private var on = false, paused = false, since = Date.distantPast
    private var heights: [Double] = []
    /// Gewünschte Sportart, solange iOS nach dem Standort fragt. Leer setzt eine unterbrochene Aufzeichnung fort.
    private var want: String?
    private var asked = false
    /// Zuletzt gelesene Aufzeichnung. Die Oberfläche fragt jede Sekunde nach neuen Zeilen, dafür soll nicht jedes Mal die ganze Datei gelesen werden.
    private var cache: (id: String, lines: [String])?

    private var id: String? { get { store.string(forKey: "sportId") } set { store.set(newValue, forKey: "sportId") } }
    private var ended: Bool { get { store.bool(forKey: "sportEnd") } set { store.set(newValue, forKey: "sportEnd") } }
    private var held: Bool { get { store.bool(forKey: "sportPause") } set { store.set(newValue, forKey: "sportPause") } }
    private static var now: Int { Int((Date().timeIntervalSince1970 * 1000).rounded()) }

    private override init() {
        super.init()
        m.delegate = self
        m.desiredAccuracy = kCLLocationAccuracyBestForNavigation
        m.activityType = .fitness
        m.pausesLocationUpdatesAutomatically = false
    }

    // MARK: Schnittstelle für die Oberfläche

    var state: [String: Any] {
        guard let id else { return [:] }
        return ["id": id, "kind": store.string(forKey: "sportKind") ?? "rad", "running": on, "paused": paused, "ended": ended, "off": [.denied, .restricted].contains(m.authorizationStatus)]
    }
    /// Höchstens 4000 Zeilen ab der angegebenen, damit auch lange Touren in Stücken gelesen werden können
    func points(_ id: String, _ from: Int) -> [String] { Array(lines(id).dropFirst(max(0, from)).prefix(4000)) }

    func start(_ kind: String) {
        guard !on else { return }
        want = kind
        if m.authorizationStatus == .notDetermined { m.requestWhenInUseAuthorization() } else { allowed() }
    }
    func pause(_ p: Bool) {
        guard on, p != paused else { return }
        paused = p; held = p
        if p { deaf(); write("P,\(Self.now)") } else { write("R,\(Self.now)"); listen() }
    }
    func stop() {
        ended = true
        deaf()
        on = false; paused = false
    }
    func clear() {
        guard !on else { return }
        for k in ["sportId", "sportKind", "sportEnd", "sportPause"] { store.removeObject(forKey: k) }
    }
    func delete(_ id: String) {
        guard let u = Self.file(id), !(on && id == self.id) else { return }
        try? FileManager.default.removeItem(at: u)
        if cache?.id == id { cache = nil }
    }

    // MARK: Erlaubnis

    var precise: Bool { [.authorizedAlways, .authorizedWhenInUse].contains(m.authorizationStatus) && m.accuracyAuthorization == .fullAccuracy }
    /// Für „Genauen Standort erlauben“. false, wenn iOS nicht mehr fragt und nur der Weg über die Einstellungen bleibt
    func ask() -> Bool {
        guard m.authorizationStatus == .notDetermined else { return false }
        asked = true
        m.requestWhenInUseAuthorization()
        return true
    }
    func locationManagerDidChangeAuthorization(_ x: CLLocationManager) {
        guard m.authorizationStatus != .notDetermined else { return }
        if want != nil { allowed() } else if asked { WebScreen.shared.send("sleep") } // „sleep“ ohne Text zeichnet die Seite neu
        asked = false
    }
    private func allowed() {
        guard want != nil else { return }
        guard [.authorizedAlways, .authorizedWhenInUse].contains(m.authorizationStatus) else { return refuse() }
        if m.accuracyAuthorization == .fullAccuracy { return go() }
        m.requestTemporaryFullAccuracyAuthorization(withPurposeKey: "Sport") { [weak self] _ in
            DispatchQueue.main.async { guard let self, self.want != nil else { return }; if self.precise { self.go() } else { self.refuse() } }
        }
    }
    private func refuse() {
        want = nil
        WebScreen.shared.tell("geo", "Ohne den genauen Standort lässt sich keine Strecke messen. Du kannst ihn in den iPhone-Einstellungen bei „Familie“ erlauben.")
    }

    // MARK: Aufzeichnen

    private func go() {
        guard let kind = want, !on else { return }
        want = nil
        if kind.isEmpty {
            guard let id, !ended else { return }
            // nach einer Unterbrechung zählt die Zeit dazwischen als Pause
            if !lines(id).isEmpty { let t = Self.now; if !held { write("P,\(t - 1)") }; write("R,\(t)") }
        } else {
            clear()
            id = String(Self.now)
            store.set(kind, forKey: "sportKind")
        }
        held = false; paused = false; on = true
        listen()
        WebScreen.shared.send("sleep")
    }
    private func listen() {
        since = Date(); heights = []
        // Damit läuft die Messung bei gesperrtem Bildschirm weiter. iOS zeigt solange sein blaues Zeichen.
        m.allowsBackgroundLocationUpdates = true
        m.showsBackgroundLocationIndicator = true
        m.startUpdatingLocation()
        if CMAltimeter.isRelativeAltitudeAvailable() {
            alti.startRelativeAltitudeUpdates(to: .main) { [weak self] d, _ in
                guard let h = d.flatMap({ Self.height($0.pressure.doubleValue * 10) }) else { return }
                MainActor.assumeIsolated { self?.heights.append(h) }
            }
        }
    }
    private func deaf() {
        m.stopUpdatingLocation()
        m.allowsBackgroundLocationUpdates = false
        alti.stopRelativeAltitudeUpdates()
    }
    func locationManager(_ x: CLLocationManager, didUpdateLocations l: [CLLocation]) {
        guard on, !paused else { return }
        for p in l where p.timestamp >= since && p.horizontalAccuracy >= 0 { // vorher Gemerktes überspringen
            write(Self.line(p, heights.isEmpty ? nil : heights.reduce(0, +) / Double(heights.count)))
            heights = []
        }
    }
    func locationManager(_ x: CLLocationManager, didFailWithError e: Error) { }

    // MARK: Datei

    nonisolated static func file(_ id: String) -> URL? { (10...14).contains(id.utf8.count) && id.utf8.allSatisfy { (48...57).contains($0) } ? root.appendingPathComponent(id + ".csv") : nil }
    /// Höhe in Metern aus dem Luftdruck in hPa, dieselbe Formel wie in Android
    nonisolated static func height(_ p: Double) -> Double? { p > 300 && p < 1200 ? 44330 * (1 - pow(p / 1013.25, 1 / 5.255)) : nil }
    nonisolated static func line(_ l: CLLocation, _ baro: Double?) -> String {
        func n(_ x: Double, _ d: Int) -> String { String(format: "%.\(d)f", locale: Locale(identifier: "en_US_POSIX"), x) }
        let v = l.verticalAccuracy > 0
        return ["\(Int((l.timestamp.timeIntervalSince1970 * 1000).rounded()))", n(l.coordinate.latitude, 6), n(l.coordinate.longitude, 6), n(l.horizontalAccuracy, 1),
                v ? n(l.altitude, 1) : "", l.speed >= 0 ? n(l.speed, 2) : "", baro.map { n($0, 2) } ?? "", v ? n(l.verticalAccuracy, 1) : ""].joined(separator: ",")
    }
    private func lines(_ id: String) -> [String] {
        if let c = cache, c.id == id { return c.lines }
        guard let u = Self.file(id) else { return [] }
        let l = ((try? String(contentsOf: u, encoding: .utf8)) ?? "").split(separator: "\n").map(String.init)
        cache = (id, l)
        return l
    }
    private func write(_ l: String) {
        guard let id, let u = Self.file(id) else { return }
        _ = lines(id)
        cache?.lines.append(l)
        let d = Data((l + "\n").utf8)
        if let h = try? FileHandle(forWritingTo: u) {
            defer { try? h.close() }
            _ = try? h.seekToEnd()
            try? h.write(contentsOf: d)
        } else {
            try? FileManager.default.createDirectory(at: Self.root, withIntermediateDirectories: true)
            try? d.write(to: u)
        }
    }
}
