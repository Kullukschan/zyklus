import CoreMotion
import Foundation
import HealthKit

/// Schritte aus Apple Health (iPhone und Apple Watch ohne Doppelzählung), sonst vom Schrittzähler des iPhones.
final class Steps {
    static let shared = Steps()
    private let health = HKHealthStore(), pedometer = CMPedometer(), type = HKQuantityType(.stepCount)
    private var asked: Bool { get { UserDefaults.standard.bool(forKey: "steps") } set { UserDefaults.standard.set(newValue, forKey: "steps") } }

    func request() async -> [String: Any] {
        if HKHealthStore.isHealthDataAvailable() { try? await health.requestAuthorization(toShare: [], read: [type]) }
        asked = true
        var r = await read(days: 30) ?? [:]
        if (r["days"] as? [String: Int] ?? [:]).isEmpty {
            // Apple verrät der App nicht, ob das Lesen abgelehnt wurde oder ob es keine Schritte gibt
            r["msg"] = "Es sind noch keine Schritte da. Falls du sie nicht erlaubt hast: Health-App, dein Profilbild, Apps, Familie."
        }
        return r
    }
    /// nil, solange niemand in der App auf „Schritte zählen“ getippt hat
    func read(days: Int) async -> [String: Any]? {
        guard asked else { return nil }
        let h = await fromHealth(days)
        if !h.isEmpty { return ["src": "hk", "days": h] }
        let p = await fromSensor(min(7, days)) // der Sensor merkt sich nur sieben Tage
        return p.isEmpty ? ["days": p] : ["src": "sensor", "days": p]
    }

    static func key(_ d: Date, _ cal: Calendar = .current) -> String {
        let c = cal.dateComponents([.year, .month, .day], from: d)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }
    private func fromHealth(_ days: Int) async -> [String: Int] {
        guard HKHealthStore.isHealthDataAvailable() else { return [:] }
        let cal = Calendar(identifier: .gregorian), today = cal.startOfDay(for: Date()), from = cal.date(byAdding: .day, value: 1 - days, to: today)!
        let q = HKStatisticsCollectionQueryDescriptor(predicate: .quantitySample(type: type, predicate: HKQuery.predicateForSamples(withStart: from, end: nil)),
                                                      options: .cumulativeSum, anchorDate: today, intervalComponents: DateComponents(day: 1))
        guard let r = try? await q.result(for: health) else { return [:] }
        var out: [String: Int] = [:]
        for s in r.statistics() { if let n = s.sumQuantity()?.doubleValue(for: .count()), n > 0 { out[Self.key(s.startDate, cal)] = Int(n) } }
        return out
    }
    private func fromSensor(_ days: Int) async -> [String: Int] {
        guard CMPedometer.isStepCountingAvailable() else { return [:] }
        let cal = Calendar(identifier: .gregorian), today = cal.startOfDay(for: Date())
        var out: [String: Int] = [:]
        for i in 0..<days {
            let a = cal.date(byAdding: .day, value: -i, to: today)!, b = min(Date(), cal.date(byAdding: .day, value: 1, to: a)!)
            let n: Int? = await withCheckedContinuation { k in pedometer.queryPedometerData(from: a, to: b) { d, _ in k.resume(returning: d?.numberOfSteps.intValue) } }
            guard let n else { break } // nicht erlaubt
            if n > 0 { out[Self.key(a, cal)] = n }
        }
        return out
    }
}
