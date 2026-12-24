import BackgroundTasks
import UIKit
import UserNotifications

/// Meldet Termine, To-dos und eigene Erinnerungen, auch bei geschlossener App. Die Zeitpunkte rechnet die Oberfläche aus.
final class Reminders: NSObject, UNUserNotificationCenterDelegate {
    static let shared = Reminders()
    /// Name der Hintergrundaufgabe, steht auch in der Info.plist
    static let task = "de.didi.familie.abgleich"
    /// iOS behält je App höchstens 64 geplante Mitteilungen. Der Rest bleibt frei für „In 1 Stunde noch mal“ und die Probe.
    static let limit = 56
    struct Item: Codable, Equatable { let id: String, at: Double, t: String; var to: Double?, x: String?, go: String? }

    private let center = UNUserNotificationCenter.current(), store = UserDefaults.standard
    private var go = "", waiting: CheckedContinuation<Void, Never>?

    func start() {
        center.delegate = self
        center.setNotificationCategories([UNNotificationCategory(identifier: "erinnern", actions: [UNNotificationAction(identifier: "spaeter", title: "In 1 Stunde noch mal")], intentIdentifiers: [])])
        // Direkt statt über SwiftUIs backgroundTask: Das meldet sich zu spät an, wenn iOS die App über einen Knopf am Wecker startet, und stürzt dann ab
        BGTaskScheduler.shared.register(forTaskWithIdentifier: Self.task, using: .main) { t in
            t.expirationHandler = { Task { @MainActor in Reminders.shared.endSync() } }
            Task { @MainActor in await Reminders.shared.sync(); t.setTaskCompleted(success: true) }
        }
        // Beim Öffnen rücken die nächsten Erinnerungen nach, auch wenn sich an der Liste nichts geändert hat
        NotificationCenter.default.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.plan() }
        NotificationCenter.default.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in self?.nextSync() }
    }

    // MARK: Planen

    /// Neue Liste der Oberfläche, sie ersetzt die alte
    func set(_ json: String) {
        guard (try? JSONDecoder().decode([Item].self, from: Data(json.utf8))) != nil else { return }
        store.set(json, forKey: "remind")
        plan()
    }
    private var list: [Item] { (try? JSONDecoder().decode([Item].self, from: Data((store.string(forKey: "remind") ?? "[]").utf8))) ?? [] }
    static func upcoming(_ a: [Item], _ now: Double) -> [Item] { Array(a.filter { $0.at > now + 1000 }.sorted { $0.at < $1.at }.prefix(limit)) }

    func plan() {
        let next = Self.upcoming(list, Date().timeIntervalSince1970 * 1000), ids = next.map { "r:" + $0.id }, old = store.stringArray(forKey: "remindPlanned") ?? []
        center.removePendingNotificationRequests(withIdentifiers: Array(Set(old).subtracting(ids)))
        store.set(ids, forKey: "remindPlanned")
        var utc = Calendar(identifier: .gregorian); utc.timeZone = TimeZone(identifier: "UTC")!
        for i in next {
            // Mit fester Zeitzone, damit der Zeitpunkt auch auf Reisen stimmt
            var d = utc.dateComponents([.year, .month, .day, .hour, .minute, .second], from: Date(timeIntervalSince1970: i.at / 1000))
            d.calendar = utc; d.timeZone = utc.timeZone
            center.add(UNNotificationRequest(identifier: "r:" + i.id, content: Self.content(i.t, i.x ?? "", i.go ?? ""), trigger: UNCalendarNotificationTrigger(dateMatching: d, repeats: false)))
        }
    }
    private static func content(_ t: String, _ x: String, _ go: String) -> UNNotificationContent {
        let c = UNMutableNotificationContent()
        c.title = t; c.body = x; c.sound = .default; c.categoryIdentifier = "erinnern"; c.userInfo = ["go": go]
        return c
    }
    private func add(_ id: String, _ c: UNNotificationContent, in s: TimeInterval) {
        center.add(UNNotificationRequest(identifier: id, content: c, trigger: UNTimeIntervalNotificationTrigger(timeInterval: s, repeats: false)))
    }
    func test() { add("probe", Self.content("Probe", "So sieht eine Erinnerung aus.", "mehr:erinnern"), in: 10) }

    /// Fragt beim ersten Mal nach der Erlaubnis. Vorher nimmt iOS keine Mitteilungen an, deshalb wird danach neu geplant.
    @discardableResult static func ask() async -> Bool {
        let ok = (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) ?? false
        await MainActor.run { shared.plan() }
        return ok
    }

    // MARK: Antippen

    /// Ziel der angetippten Mitteilung, nur einmal
    func takeGo() -> String { defer { go = "" }; return go }
    func tapped(_ g: String) {
        go = g
        // Läuft die Oberfläche noch nicht, holt sie sich das Ziel beim Start selbst
        WebScreen.shared.run("if (window.__go && window.__bg) { const g = FamNative.takeGo(); if (g) window.__go(g); }")
    }
    func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) { done([.banner, .list, .sound]) }
    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        let q = r.notification.request
        if r.actionIdentifier == "spaeter" { add("s:" + q.identifier, q.content, in: 3600) }
        else if r.actionIdentifier == UNNotificationDefaultActionIdentifier, let g = q.content.userInfo["go"] as? String, !g.isEmpty { tapped(g) }
        done()
    }

    // MARK: Neues von den anderen Geräten holen

    /// Wann genau, entscheidet iOS, frühestens nach drei Stunden
    private func nextSync() {
        let r = BGAppRefreshTaskRequest(identifier: Self.task)
        r.earliestBeginDate = Date(timeIntervalSinceNow: 3 * 3600)
        try? BGTaskScheduler.shared.submit(r)
    }
    /// iOS gibt dafür etwa 30 Sekunden. Nach 20 ist auf jeden Fall Schluss, sonst beendet iOS die App und mit ihr eine laufende Schlafmessung.
    @MainActor func sync() async {
        nextSync()
        await withCheckedContinuation { k in
            waiting = k
            Task { @MainActor in await WebScreen.shared.refresh(); endSync() }
            Task { @MainActor in try? await Task.sleep(for: .seconds(20)); endSync() }
        }
        plan()
    }
    @MainActor private func endSync() { waiting?.resume(); waiting = nil }
}
