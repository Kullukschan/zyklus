import ActivityKit
import AlarmKit
import AppIntents
import SwiftUI

/// Stellt den Wecker beim System. Er klingelt auch bei Stummschaltung und wenn die App oder die Schlafmessung beendet wurde.
@MainActor final class Wecker {
    static let shared = Wecker()
    static let denied = "Der Wecker konnte nicht gestellt werden. Erlaube „Wecker“ in den iPhone-Einstellungen bei der App „Familie“."
    struct Info: AlarmMetadata { }

    private let store = UserDefaults.standard, m = AlarmManager.shared

    /// Weckzeit in Millisekunden, 0 ohne Wecker
    var wake: Double { let w = store.double(forKey: "wake"); return w > Date().timeIntervalSince1970 * 1000 ? w : 0 }
    var allowed: Bool { m.authorizationState == .authorized }
    var undecided: Bool { m.authorizationState == .notDetermined }

    func authorize() async -> Bool {
        if undecided { return (try? await m.requestAuthorization()) == .authorized }
        return allowed
    }
    /// false, wenn das System den Wecker nicht annimmt; ein vorher gestellter bleibt dann bestehen
    func set(_ at: Double) async -> Bool {
        let old = store.string(forKey: "wakeId").flatMap(UUID.init)
        if at <= 0 {
            if let old { remove(old) }
            store.removeObject(forKey: "wakeId")
            store.removeObject(forKey: "wake")
            return true
        }
        guard await authorize(), let id = await add(Date(timeIntervalSince1970: at / 1000), title: "Guten Morgen", snooze: "9 Minuten schlummern") else { return false }
        // Erst wenn der neue sicher steht, verschwindet der alte
        store.set(id.uuidString, forKey: "wakeId")
        store.set(at, forKey: "wake")
        if let old { remove(old) }
        return true
    }
    func test() async -> Bool {
        guard await authorize() else { return false }
        var s = 10.0
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-spaet") { s = 45 } // nur für den Test auf langsamen Macs
        #endif
        return await add(Date().addingTimeInterval(s), title: "Probewecker", snooze: "1 Minute schlummern") != nil
    }
    func snooze(_ id: UUID) async {
        if store.string(forKey: "wakeId") == id.uuidString { _ = await set((Date().timeIntervalSince1970 + 9 * 60) * 1000) }
        else { _ = await add(Date().addingTimeInterval(60), title: "Probewecker", snooze: "1 Minute schlummern") } // der gestellte Wecker bleibt
        remove(id)
    }
    func remove(_ id: UUID) {
        try? m.stop(id: id)
        try? m.cancel(id: id)
    }

    private func add(_ date: Date, title: LocalizedStringResource, snooze: LocalizedStringResource) async -> UUID? {
        let id = UUID()
        let alert = AlarmPresentation.Alert(title: title,
            stopButton: AlarmButton(text: "Ausschalten", textColor: .white, systemImageName: "stop.fill"),
            secondaryButton: AlarmButton(text: snooze, textColor: .white, systemImageName: "zzz"),
            secondaryButtonBehavior: .custom)
        let look = AlarmAttributes<Info>(presentation: AlarmPresentation(alert: alert), metadata: Info(), tintColor: Color(red: 1, green: 0.416, blue: 0.239))
        let conf = AlarmManager.AlarmConfiguration<Info>.alarm(schedule: .fixed(date), attributes: look,
            stopIntent: WeckerAus(id: id.uuidString), secondaryIntent: Schlummern(id: id.uuidString), sound: .default)
        do { _ = try await m.schedule(id: id, configuration: conf); return id } catch { return nil }
    }
}

/// „Ausschalten“ am klingelnden Wecker: aufgestanden, also die Nacht abschließen
struct WeckerAus: LiveActivityIntent {
    static let title: LocalizedStringResource = "Wecker ausschalten"
    static let isDiscoverable = false
    @Parameter(title: "Wecker") var id: String
    init() { }
    init(id: String) { self.id = id }
    @MainActor func perform() async throws -> some IntentResult {
        if let u = UUID(uuidString: id) {
            let own = UserDefaults.standard.string(forKey: "wakeId") == id
            Wecker.shared.remove(u)
            if own { _ = await Wecker.shared.set(0); Sleep.shared.stop() } // der Probewecker beendet keine Messung
        }
        return .result()
    }
}
struct Schlummern: LiveActivityIntent {
    static let title: LocalizedStringResource = "Schlummern"
    static let isDiscoverable = false
    @Parameter(title: "Wecker") var id: String
    init() { }
    init(id: String) { self.id = id }
    @MainActor func perform() async throws -> some IntentResult {
        if let u = UUID(uuidString: id) { await Wecker.shared.snooze(u) }
        return .result()
    }
}
