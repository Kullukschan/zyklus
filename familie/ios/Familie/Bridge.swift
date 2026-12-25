import AVFoundation
import UIKit
import UserNotifications
import WebKit

/// Dieselbe Schnittstelle `FamNative` wie in der Android-App, dazu `os` zum Unterscheiden.
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    static let prefix = "FamNative:"
    static let script = """
    (() => {
      "use strict";
      const call = (n, a) => { const r = window.prompt("\(prefix)" + n, JSON.stringify(a)); return r == null ? null : JSON.parse(r); };
      const o = { os: "ios" };
      ["open", "sleepState", "sleepStart", "sleepStop", "nights", "night", "deleteNight", "alarm", "testAlarm", "setup", "fix", "geoState", "geoSet", "geoEvents", "geoOff", "geoRequest", "saveFile", "steps", "stepsRequest", "scan", "lens", "remind", "remindTest", "takeGo", "print", "plant", "deleteClip", "speak", "speakStop", "saveClips", "sportState", "sportStart", "sportPoints", "sportPause", "sportStop", "sportClear", "sportAgain", "sportDelete", "keepOn", "listenInfo", "listen", "listenStop", "sharedList", "sharedClear", "watchState", "watchSet", "watchData", "watchRequest", "watchOff"]
        .forEach(n => { o[n] = (...a) => call(n, a); });
      Object.defineProperty(window, "FamNative", { value: Object.freeze(o) });
      Object.defineProperty(navigator, "standalone", { value: true, configurable: true });
      // Standort über die App abfragen, sonst fragt iOS zweimal nach der Erlaubnis
      const get = (ok, no) => { window.webkit.messageHandlers.fam.postMessage("locate").then(p => ok({ coords: p, timestamp: Date.now() }), e => no && no({ code: /denied/.test(String(e)) ? 1 : 2, message: String(e) })); };
      Object.defineProperty(navigator, "geolocation", { value: { getCurrentPosition: get }, configurable: true });
    })();
    """

    private var screen: WebScreen { .shared }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) async -> (Any?, String?) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.protocol == LocalFiles.scheme, m.body as? String == "locate" else { return (nil, "unknown") }
        switch await Locator().once() {
        case .success(let l): return (["latitude": l.coordinate.latitude, "longitude": l.coordinate.longitude, "accuracy": l.horizontalAccuracy], nil)
        case .failure(let e): return (nil, e == .denied ? "denied" : "failed")
        }
    }

    /// Liefert den Wert für die Oberfläche. Listen und Objekte gehen wie bei Android als JSON-Text hinüber.
    @MainActor func call(_ name: String, _ a: [Any]) async -> Any? {
        let text = a.first as? String ?? "", num = (a.first as? NSNumber)?.doubleValue ?? 0
        switch name {
        case "open": if let u = URL(string: text) { screen.openOutside(u) }
        case "sleepState": return json(["running": Sleep.shared.running != nil, "since": Sleep.shared.since, "wake": Wecker.shared.wake])
        case "sleepStart":
            // nicht warten: Die Erlaubnisfragen dürfen die Oberfläche nicht anhalten
            if let o = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any] { Task { await sleepStart(o) } }
        case "sleepStop": Sleep.shared.stop()
        case "nights": return json(Nights.list(running: Sleep.shared.running))
        case "night": return json(Nights.epochs(text))
        case "deleteNight": if text != Sleep.shared.running { Nights.delete(text) }
        case "deleteClip": if a.count > 1, let f = a[1] as? String { Nights.deleteClip(text, f) }
        case "alarm": return await Wecker.shared.set(num)
        case "testAlarm": Task { if !(await Wecker.shared.test()) { screen.tell("sleep", Wecker.denied) } }
        case "setup": return json(await setup())
        case "fix": Task { await fix(text) }
        case "geoState": return json(["on": Places.shared.on])
        case "geoSet": Places.shared.set(text)
        case "geoEvents": return json(Places.shared.events.map(\.dict))
        case "geoOff": Places.shared.off()
        case "watchState": return json(["on": Watch.shared.on])
        case "watchSet": Watch.shared.set(text)
        case "watchData": return json(Watch.shared.data)
        case "watchRequest": Watch.shared.request()
        case "watchOff": Watch.shared.off()
        case "geoRequest": Places.shared.request()
        case "saveFile": save(text, a.count > 1 ? a[1] as? String ?? "" : "")
        case "steps": Task { if let r = await Steps.shared.read(days: min(30, max(1, Int(num)))) { screen.send("steps", r) } }
        case "stepsRequest": Task { screen.send("steps", await Steps.shared.request()) }
        case "scan": scan()
        case "lens": return share(photo: text)
        case "print": printOut(a)
        case "saveClips": Clips.save(text, a.count > 1 ? a[1] as? String ?? "" : "")
        case "sportState": return json(Ride.shared.state)
        case "sportStart": Ride.shared.start(text)
        case "sportAgain": Ride.shared.start("")
        case "sportPoints": return json(Ride.shared.points(text, a.count > 1 ? (a[1] as? NSNumber)?.intValue ?? 0 : 0))
        case "sportPause": Ride.shared.pause(num != 0)
        case "sportStop": Ride.shared.stop()
        case "sportClear": Ride.shared.clear()
        case "sportDelete": Ride.shared.delete(text)
        case "keepOn": UIApplication.shared.isIdleTimerDisabled = num != 0
        case "listenInfo": return json(Ears.shared.info)
        case "listen": Speaker.shared.stop(); Ears.shared.listen(text)
        case "listenStop": Ears.shared.stop()
        case "sharedList": return json(Shared.list)
        case "sharedClear": Shared.clear()
        case "speak": Speaker.shared.say(text)
        case "speakStop": Speaker.shared.stop()
        case "plant":
            if a.count > 2, let key = a[1] as? String, let jpg = (a[2] as? String).flatMap({ Data(base64Encoded: $0) }) { Task { screen.send("plant", await PlantNet.ask(text, key, jpg)) } }
            else { screen.send("plant", ["id": text, "err": true]) }
        case "remind": Reminders.shared.set(text)
        case "remindTest": Reminders.shared.test()
        case "takeGo": return Reminders.shared.takeGo()
        default: break
        }
        return nil
    }
    private func json(_ o: Any) -> String { (try? JSONSerialization.data(withJSONObject: o)).flatMap { String(data: $0, encoding: .utf8) } ?? "null" }

    // MARK: Schlafen gehen

    @MainActor private func sleepStart(_ o: [String: Any]) async {
        let wake = (o["wake"] as? NSNumber)?.doubleValue ?? 0, now = Date().timeIntervalSince1970 * 1000
        guard await Wecker.shared.set(wake > now ? wake : 0) else { return screen.tell("sleep", Wecker.denied) }
        let set = wake > now
        guard await AVAudioApplication.requestRecordPermission() else {
            return screen.tell("sleep", set ? "Ohne Mikrofon läuft keine Messung. Der Wecker ist aber gestellt." : "Ohne Mikrofon läuft keine Messung.")
        }
        Ears.shared.stop() // ab jetzt gehört das Mikrofon der Messung
        do {
            try Sleep.shared.start(win: (o["win"] as? NSNumber)?.intValue ?? 0, snore: o["snore"] as? Bool ?? true, other: o["other"] as? Bool ?? false, planned: set ? wake : 0)
            screen.tell("sleep", "Gute Nacht")
        } catch {
            screen.tell("sleep", "Die Messung konnte nicht starten." + (set ? " Der Wecker ist gestellt." : ""))
        }
    }

    // MARK: Erlaubnisse

    @MainActor private func setup() async -> [String: Bool] {
        let n = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
        return ["notif": n == .authorized || n == .provisional, "mic": AVAudioApplication.shared.recordPermission == .granted, "alarm": Wecker.shared.allowed, "loc": Ride.shared.precise]
    }
    @MainActor private func fix(_ k: String) async {
        var asked = false
        switch k {
        case "mic": if AVAudioApplication.shared.recordPermission == .undetermined { asked = true; _ = await AVAudioApplication.requestRecordPermission() }
        case "alarm": if Wecker.shared.undecided { asked = true; _ = await Wecker.shared.authorize() }
        case "loc": asked = Ride.shared.ask()
        case "notif": if await UNUserNotificationCenter.current().notificationSettings().authorizationStatus == .notDetermined { asked = true; await Reminders.ask() }
        default: break
        }
        if !asked, let u = URL(string: UIApplication.openSettingsURLString) { await UIApplication.shared.open(u) }
        screen.send("sleep")
    }

    // MARK: Datei sichern, Barcode

    @MainActor private func save(_ name: String, _ text: String) {
        let safe = name.replacingOccurrences(of: "/", with: "-"), u = FileManager.default.temporaryDirectory.appendingPathComponent(safe.isEmpty ? "Familie.csv" : safe)
        guard (try? Data(text.utf8).write(to: u)) != nil else { return screen.tell("file", "Die Datei ließ sich nicht speichern. Versuch es bitte noch einmal.") }
        share([u]) { try? FileManager.default.removeItem(at: u) }
    }
    /// Fertiges PDF drucken: Inhalt, Name, Breite und Höhe der Seite in Millimetern
    @MainActor private func printOut(_ a: [Any]) {
        guard a.count > 3, let pdf = (a[0] as? String).flatMap({ Data(base64Encoded: $0) }), let w = (a[2] as? NSNumber)?.doubleValue, let h = (a[3] as? NSNumber)?.doubleValue,
              Printer.show(pdf, a[1] as? String ?? "Familie", w, h) else { return screen.tell("file", "Drucken ist auf diesem iPhone gerade nicht möglich.") }
    }
    /// Foto an eine andere App geben, zum Beispiel an Google zur Bildersuche
    @MainActor private func share(photo: String) -> Bool {
        guard let d = Data(base64Encoded: photo), let i = UIImage(data: d) else { return false }
        share([i])
        return true
    }
    @MainActor private func share(_ items: [Any], done: @escaping () -> Void = { }) {
        let c = UIActivityViewController(activityItems: items, applicationActivities: nil)
        c.popoverPresentationController?.sourceView = screen.view
        c.popoverPresentationController?.sourceRect = CGRect(x: screen.view.bounds.midX, y: screen.view.bounds.maxY - 1, width: 1, height: 1)
        c.completionWithItemsHandler = { _, _, _, _ in done() }
        screen.top.present(c, animated: true)
    }
    @MainActor private func scan() {
        let s = Scanner { code, format in self.screen.send("scan", ["code": code, "format": format]) }
        s.modalPresentationStyle = .fullScreen
        screen.top.present(s, animated: true)
    }
}
