import CoreLocation
import UIKit
import UserNotifications

/// Vergleicht den Fahrplan mit dem Standort. Android misst zu geplanten Zeiten alle 20 Minuten, das lässt iOS im Hintergrund nicht zu.
/// Dafür meldet iOS Aufenthalte und Ortswechsel von selbst und weckt die App kurz. Daraus entstehen dieselben Einträge wie auf Android.
/// Koordinaten merkt sich die App nur bei unbekannten Orten und nur zu geplanten Zeiten, alles bleibt auf dem iPhone und verfällt nach 14 Tagen.
final class Watch: NSObject, CLLocationManagerDelegate {
    static let shared = Watch()
    struct Place: Codable { let id: String, lat: Double, lon: Double, r: Double? }
    struct Stop: Codable { let k: String, p: String, n: String, a: Double, b: Double }
    struct Plan: Codable { var pl: [Place] = [], st: [Stop] = [], win: [[Double]] = [] }
    struct Sample: Codable, Equatable { let at: Double; var acc: Double?, p: String?, lat: Double?, lon: Double? }
    /// Aufenthalt, der noch andauert. `done`: bis hierhin ist er schon in Einträge umgewandelt
    struct Stay: Codable, Equatable { let lat: Double, lon: Double, acc: Double, from: Double; var done: Double? }
    struct Note: Codable, Equatable { let id: String, at: Double, t: String, x: String }

    private static let min = 60000.0, step = 20 * min, keep = 14 * 864e5
    private let m = CLLocationManager(), store = UserDefaults.standard, center = UNUserNotificationCenter.current()
    private static var now: Double { (Date().timeIntervalSince1970 * 1000).rounded() }

    private func get<T: Codable>(_ k: String) -> T? { store.data(forKey: k).flatMap { try? JSONDecoder().decode(T.self, from: $0) } }
    private func put<T: Codable>(_ k: String, _ v: T?) { store.set(v.flatMap { try? JSONEncoder().encode($0) }, forKey: k) }
    private var plan: Plan { (try? JSONDecoder().decode(Plan.self, from: Data((store.string(forKey: "watchPlan") ?? "").utf8))) ?? Plan() }
    private var samples: [Sample] { get { get("watchData") ?? [] } set { put("watchData", newValue) } }
    private var stay: Stay? { get { get("watchStay") } set { put("watchStay", newValue) } }
    private var wanted: Bool { get { store.bool(forKey: "watchOn") } set { store.set(newValue, forKey: "watchOn") } }
    var on: Bool { wanted && m.authorizationStatus == .authorizedAlways && m.accuracyAuthorization == .fullAccuracy }

    /// Gleich beim Start der App, sonst gehen Meldungen verloren, für die iOS sie im Hintergrund geöffnet hat
    func start() {
        m.delegate = self
        listen()
    }
    private func listen() {
        guard on else { return }
        m.startMonitoringVisits()
        m.startMonitoringSignificantLocationChanges()
    }
    func set(_ json: String) {
        if json == store.string(forKey: "watchPlan") { return }
        update() // noch nach dem alten Plan, denn der neue kennt vergangene Zeiten nicht mehr
        store.set(json, forKey: "watchPlan")
        update()
    }
    func request() {
        Places.shared.request { [self] in
            wanted = true
            listen()
            m.requestLocation()
        }
    }
    func off() {
        wanted = false
        m.stopMonitoringVisits()
        m.stopMonitoringSignificantLocationChanges()
        center.removePendingNotificationRequests(withIdentifiers: (get("watchNotes") ?? [Note]()).map(\.id))
        for k in ["watchData", "watchStay", "watchNotes", "watchTold"] { store.removeObject(forKey: k) }
    }
    var data: [[String: Any]] {
        update()
        return samples.map { s in
            var o: [String: Any] = ["at": s.at]
            if let a = s.acc { o["acc"] = a }
            if let p = s.p { o["p"] = p }
            if let y = s.lat, let x = s.lon { o["lat"] = y; o["lon"] = x }
            return o
        }
    }

    // MARK: Meldungen von iOS

    func locationManager(_ x: CLLocationManager, didVisit v: CLVisit) {
        guard on, v.horizontalAccuracy >= 0, v.horizontalAccuracy <= 400 else { return }
        let from = v.arrivalDate == .distantPast ? Self.now : v.arrivalDate.timeIntervalSince1970 * 1000
        if v.departureDate == .distantFuture {
            leave(from)
            stay = Stay(lat: v.coordinate.latitude, lon: v.coordinate.longitude, acc: v.horizontalAccuracy, from: from)
            update()
        } else {
            // Die Ankunft kann gefehlt haben, der ganze Aufenthalt steht aber in der Meldung
            let old = stay
            if old == nil || abs(old!.from - from) > 10 * Self.min, v.arrivalDate != .distantPast {
                stay = Stay(lat: v.coordinate.latitude, lon: v.coordinate.longitude, acc: v.horizontalAccuracy, from: from, done: samples.last?.at)
            }
            leave(v.departureDate.timeIntervalSince1970 * 1000)
        }
    }
    func locationManager(_ x: CLLocationManager, didUpdateLocations l: [CLLocation]) {
        guard on, let p = l.last, p.horizontalAccuracy >= 0, p.horizontalAccuracy <= 400, abs(p.timestamp.timeIntervalSinceNow) < 300 else { return }
        let at = (p.timestamp.timeIntervalSince1970 * 1000).rounded()
        if let s = stay, p.distance(from: CLLocation(latitude: s.lat, longitude: s.lon)) > 300 + s.acc + p.horizontalAccuracy { leave(at - Self.step) }
        if stay == nil { add([Self.sample(p.coordinate.latitude, p.coordinate.longitude, p.horizontalAccuracy, at, plan)].filter { Self.inside($0.at, plan.win) }) }
        update()
    }
    func locationManager(_ x: CLLocationManager, didFailWithError e: Error) { }
    func locationManagerDidChangeAuthorization(_ x: CLLocationManager) { listen() }

    private func leave(_ at: Double) {
        if let s = stay { add(Self.fill(s, at, plan)) }
        stay = nil
        update()
    }
    private func add(_ n: [Sample]) {
        guard !n.isEmpty else { return }
        samples = (samples + n).sorted { $0.at < $1.at }.filter { Self.now - $0.at < Self.keep }
    }
    /// Einträge und Mitteilungen auf den Stand von jetzt bringen
    private func update() {
        guard on else { return }
        let now = Self.now, p = plan
        // Ein Aufbruch wird ein paar Minuten später gemeldet, deshalb gilt der Aufenthalt nur bis kurz vor jetzt als sicher
        if var s = stay {
            let n = Self.fill(s, now - 5 * Self.min, p)
            if let l = n.last { add(n); s.done = l.at; stay = s }
        }
        note(Self.notes(stay, samples, p, now), now)
    }
    private func note(_ want: [Note], _ now: Double) {
        let old: [Note] = get("watchNotes") ?? []
        let before: [String: Double] = get("watchTold") ?? [:]
        var told = before.filter { now - $0.value < Self.keep }
        for o in old where o.at <= now { told[o.id] = o.at }
        let new = want.filter { told[$0.id] == nil }
        let same = old.filter { o in o.at > now && new.contains { $0.id == o.id } }
        center.removePendingNotificationRequests(withIdentifiers: old.filter { o in o.at > now && !new.contains { $0.id == o.id } }.map(\.id))
        for n in new where !same.contains(where: { $0.id == n.id }) {
            let c = UNMutableNotificationContent()
            c.title = n.t; c.body = n.x; c.sound = .default; c.userInfo = ["go": "mehr:arbeit"]
            center.add(UNNotificationRequest(identifier: n.id, content: c, trigger: UNTimeIntervalNotificationTrigger(timeInterval: max(1, (n.at - now) / 1000), repeats: false)))
        }
        put("watchNotes", same + new.filter { n in !same.contains { $0.id == n.id } })
        put("watchTold", told)
    }

    // MARK: Rechnen

    static func inside(_ t: Double, _ win: [[Double]]) -> Bool { win.contains { $0.count == 2 && t >= $0[0] && t <= $0[1] } }
    static func place(_ lat: Double, _ lon: Double, _ acc: Double, _ pl: [Place]) -> String? {
        let l = CLLocation(latitude: lat, longitude: lon)
        return pl.map { ($0, l.distance(from: CLLocation(latitude: $0.lat, longitude: $0.lon))) }.filter { $0.1 <= ($0.0.r ?? 200) + Swift.min(acc, 150) }.min { $0.1 < $1.1 }?.0.id
    }
    static func sample(_ lat: Double, _ lon: Double, _ acc: Double, _ at: Double, _ p: Plan) -> Sample {
        if let id = place(lat, lon, acc, p.pl) { return Sample(at: at, acc: acc.rounded(), p: id) }
        return Sample(at: at, acc: acc.rounded(), lat: lat, lon: lon)
    }
    /// Aufenthalt bis `to` als Einträge im Abstand von 20 Minuten, nur zu geplanten Zeiten
    static func fill(_ s: Stay, _ to: Double, _ p: Plan) -> [Sample] {
        var out: [Sample] = [], last = s.done
        for w in p.win.filter({ $0.count == 2 }).sorted(by: { $0[0] < $1[0] }) {
            let end = Swift.min(to, w[1])
            var t = max(s.from, w[0], last.map { $0 + step } ?? 0)
            while t <= end { out.append(sample(s.lat, s.lon, s.acc, t, p)); last = t; t += step }
        }
        return out
    }
    /// Was demnächst zu fragen ist, falls sich bis dahin nichts bewegt. Bei jedem Ortswechsel wird neu gerechnet.
    static func notes(_ s: Stay?, _ a: [Sample], _ p: Plan, _ now: Double) -> [Note] {
        guard let s else { return [] }
        let here = place(s.lat, s.lon, s.acc, p.pl)
        var out: [Note] = []
        // der nächste geplante Halt, zu dem man noch nicht aufgebrochen ist
        let due = p.st.filter { $0.b - 5 * min > now && $0.a < now + 20 * 60 * min && $0.b - $0.a > 20 * min }.min { $0.a < $1.a }
        if let d = due, d.p != here, !a.contains(where: { $0.p == d.p && $0.at >= d.a }) {
            let at = max(now + 5000, d.a + 15 * min)
            if at < d.b - 5 * min { out.append(Note(id: "plan:" + d.k, at: at, t: "Nicht bei \(d.n)?", x: "Laut Fahrplan wärst du jetzt dort, dein iPhone ist aber woanders. Tippe, um den Tag zu berichtigen.")) }
        }
        if here == nil {
            let at = max(now + 5000, s.from + 20 * min)
            if inside(at, p.win) { out.append(Note(id: "ort:\(Int(now / 864e5))|\(Int((s.lat * 200).rounded()))|\(Int((s.lon * 200).rounded()))", at: at, t: "Arbeitest du gerade woanders?", x: "Dieser Ort ist keine eingetragene Tätigkeitsstätte. Tippe, um ihn einzutragen.")) }
        }
        return out
    }
}
