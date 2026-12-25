import CoreLocation
import UIKit
import UserNotifications

/// Meldet Ankommen und Gehen an den gemerkten Arbeitsorten. Orte und Zeiten bleiben im Speicher der App.
/// iOS überwacht die Orte selbst und startet die App dafür kurz im Hintergrund.
final class Places: NSObject, CLLocationManagerDelegate {
    static let shared = Places()
    struct Place: Codable { let id: String, n: String, lat: Double, lon: Double, r: Double? }
    struct Event: Codable, Equatable { let p: String, `in`: Bool, at: Double; var dict: [String: Any] { ["p": p, "in": self.in, "at": at] } }

    private let m = CLLocationManager(), store = UserDefaults.standard
    private enum Ask { case no, first, always }
    private var ask = Ask.no
    /// Wer nach dem Standort gefragt hat. Leer heißt: Ankommen und Gehen
    private var then: (() -> Void)?

    func start() {
        m.delegate = self
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in
            // Bei „Nur beim Verwenden behalten“ meldet iOS nichts. Nach dem Schließen der Frage selbst nachsehen.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.8) { if self?.ask == .always { self?.finish() } }
        }
    }
    private var list: [Place] { (try? JSONDecoder().decode([Place].self, from: Data((store.string(forKey: "places") ?? "[]").utf8))) ?? [] }
    private(set) var events: [Event] {
        get { store.data(forKey: "visits").flatMap { try? JSONDecoder().decode([Event].self, from: $0) } ?? [] }
        set { store.set(try? JSONEncoder().encode(newValue), forKey: "visits") }
    }
    private var wanted: Bool { get { store.bool(forKey: "placesOn") } set { store.set(newValue, forKey: "placesOn") } }
    private var allowed: Bool { m.authorizationStatus == .authorizedAlways && m.accuracyAuthorization == .fullAccuracy }
    var on: Bool { wanted && allowed }

    func set(_ json: String) {
        if json == store.string(forKey: "places") { return }
        store.set(json, forKey: "places")
        register()
    }
    func off() {
        wanted = false
        store.removeObject(forKey: "visits")
        m.monitoredRegions.forEach(m.stopMonitoring)
    }
    private func register() {
        m.monitoredRegions.forEach(m.stopMonitoring)
        guard on, CLLocationManager.isMonitoringAvailable(for: CLCircularRegion.self) else { return }
        for p in list.prefix(20) { // mehr überwacht iOS je App nicht
            let r = CLCircularRegion(center: .init(latitude: p.lat, longitude: p.lon), radius: min(m.maximumRegionMonitoringDistance, max(100, p.r ?? 200)), identifier: p.id)
            m.startMonitoring(for: r)
        }
    }

    // MARK: Erlaubnis

    func request(_ done: (() -> Void)? = nil) {
        then = done
        switch m.authorizationStatus {
        case .notDetermined: ask = .first; m.requestWhenInUseAuthorization()
        case .authorizedWhenInUse: always()
        default: finish()
        }
    }
    private func always() {
        ask = .always
        m.requestAlwaysAuthorization()
        // iOS stellt diese Frage nur einmal. Kommt sie nicht mehr, hilft nur der Weg über die Einstellungen.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { if self.ask == .always, UIApplication.shared.applicationState == .active { self.finish() } }
    }
    private func finish() {
        ask = .no
        guard m.authorizationStatus == .authorizedAlways else {
            return WebScreen.shared.tell("geo", "Wähle in den iPhone-Einstellungen bei „Familie“ unter Standort „Immer“ und schalte es hier noch einmal ein.")
        }
        guard m.accuracyAuthorization == .fullAccuracy else {
            return WebScreen.shared.tell("geo", "Schalte in den iPhone-Einstellungen bei „Familie“ unter Standort „Genauer Standort“ ein und versuch es noch einmal.")
        }
        let other = then; then = nil
        if let other { other() } else { wanted = true; register() }
        Task { @MainActor in
            let ok = await Reminders.ask()
            if other != nil { return WebScreen.shared.tell("geo", ok ? "Eingeschaltet. Zu geplanten Zeiten sieht das iPhone nach, ob du dort bist." : "Eingeschaltet, aber ohne Mitteilungen. Hinweise siehst du nur in der App.") }
            WebScreen.shared.tell("geo", ok ? "Eingeschaltet. Das iPhone merkt sich ab jetzt, wann du ankommst und gehst." : "Eingeschaltet, aber ohne Mitteilungen. Du siehst Ankommen und Gehen nur in der App.")
        }
    }

    // MARK: Meldungen von iOS

    func locationManagerDidChangeAuthorization(_ x: CLLocationManager) {
        switch (ask, m.authorizationStatus) {
        case (.first, .authorizedWhenInUse): always()
        case (.first, .denied), (.first, .restricted), (.always, .authorizedAlways), (.always, .denied): finish()
        default: break
        }
    }
    func locationManager(_ x: CLLocationManager, didStartMonitoringFor r: CLRegion) { x.requestState(for: r) }
    func locationManager(_ x: CLLocationManager, didDetermineState s: CLRegionState, for r: CLRegion) { if s != .unknown { event(r.identifier, s == .inside) } }
    func locationManager(_ x: CLLocationManager, didEnterRegion r: CLRegion) { event(r.identifier, true) }
    func locationManager(_ x: CLLocationManager, didExitRegion r: CLRegion) { event(r.identifier, false) }
    func locationManager(_ x: CLLocationManager, didFailWithError e: Error) { }

    private func event(_ id: String, _ inside: Bool) {
        guard wanted, let p = list.first(where: { $0.id == id }), let n = Self.record(events, id, inside, (Date().timeIntervalSince1970 * 1000).rounded()) else { return }
        events = n
        let c = UNMutableNotificationContent()
        c.title = (inside ? "Angekommen: " : "Gegangen: ") + p.n
        c.body = inside ? "Tippe, um die Arbeitszeit zu beginnen." : "Tippe, um die Arbeitszeit einzutragen."
        c.sound = .default
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "arbeit", content: c, trigger: nil))
    }
    /// Neue Liste, oder nil, wenn sich gegenüber der letzten Meldung dieses Orts nichts geändert hat
    static func record(_ a: [Event], _ id: String, _ inside: Bool, _ at: Double) -> [Event]? {
        if let last = a.last(where: { $0.p == id }) {
            if last.in == inside && (!inside || at - last.at < 12 * 3600000) { return nil }
        } else if !inside { return nil }
        return a.suffix(200).filter { at - $0.at < 60 * 864e5 } + [Event(p: id, in: inside, at: at)]
    }
}

/// Fragt den Standort einmal ab, zum Beispiel für „Ich bin gerade hier“.
@MainActor final class Locator: NSObject, @preconcurrency CLLocationManagerDelegate {
    enum Problem: Error { case denied, failed }
    private let m = CLLocationManager()
    private var k: CheckedContinuation<Result<CLLocation, Problem>, Never>?
    private var keep: Locator?

    func once() async -> Result<CLLocation, Problem> {
        await withCheckedContinuation { k in
            self.k = k; keep = self
            m.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
            m.delegate = self // iOS meldet daraufhin den Stand der Erlaubnis
        }
    }
    private func end(_ r: Result<CLLocation, Problem>) { k?.resume(returning: r); k = nil; m.delegate = nil; keep = nil }

    func locationManagerDidChangeAuthorization(_ x: CLLocationManager) {
        switch x.authorizationStatus {
        case .notDetermined: x.requestWhenInUseAuthorization()
        case .authorizedAlways, .authorizedWhenInUse:
            x.requestLocation()
            DispatchQueue.main.asyncAfter(deadline: .now() + 15) { [weak self] in self?.end(.failure(.failed)) }
        default: end(.failure(.denied))
        }
    }
    func locationManager(_ x: CLLocationManager, didUpdateLocations l: [CLLocation]) { if let p = l.last { end(.success(p)) } }
    func locationManager(_ x: CLLocationManager, didFailWithError e: Error) { end(.failure((e as? CLError)?.code == .denied ? .denied : .failed)) }
}
