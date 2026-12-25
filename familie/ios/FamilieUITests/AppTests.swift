import XCTest

/// Bedient die App wie ein Mensch und hält Bilder der wichtigsten Seiten fest.
final class AppTests: XCTestCase {
    private let app = XCUIApplication(), home = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    override func setUp() { continueAfterFailure = false }

    private func shot(_ n: String) { let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = n; a.lifetime = .keepAlways; add(a) }
    private func tap(_ e: XCUIElement, _ s: TimeInterval = 20) { XCTAssertTrue(e.waitForExistence(timeout: s), e.debugDescription); e.tap() }
    private func button(_ t: String) -> XCUIElement { app.webViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", t)).firstMatch }
    private func down(to e: XCUIElement) { for _ in 0..<16 where !e.exists || !e.isHittable { app.swipeUp() } }
    /// Erlaubnisfragen des Systems bestätigen
    @discardableResult private func allow(_ s: TimeInterval = 8) -> Bool {
        for t in ["Erlauben", "Allow", "OK"] { let b = home.alerts.buttons[t].firstMatch; if b.waitForExistence(timeout: t == "Erlauben" ? s : 1) { b.tap(); return b.waitForNonExistence(timeout: 10) } }
        return false
    }

    /// Läuft zuerst: Der Wecker muss danach auch mit erlaubten Mitteilungen klingeln
    func testErinnerung() {
        app.launchArguments = ["-probe"]; app.launch()
        let asked = Date().addingTimeInterval(90); var allowed = false
        while !allowed, Date() < asked { allowed = allow(2) }
        XCTAssertTrue(allowed, "Die Frage nach den Mitteilungen kam nicht")
        XCUIDevice.shared.press(.home)
        let n = home.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'So sieht eine Erinnerung aus'")).firstMatch
        let came = n.waitForExistence(timeout: 60); shot("0-erinnerung")
        XCTAssertTrue(came, home.debugDescription)
        if n.exists { n.tap() }
        if !app.wait(for: .runningForeground, timeout: 20) {
            // Auf langsamen Macs ist die Mitteilung schon wieder weg, bevor der Finger ankommt. In der Mitteilungszentrale steht sie weiter.
            home.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.005)).press(forDuration: 0.1, thenDragTo: home.coordinate(withNormalizedOffset: CGVector(dx: 0.2, dy: 0.8)))
            tap(n)
            XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30))
        }
        // Ohne eingerichtete Familie bleibt die App auf der Startseite
        XCTAssertTrue(button("Mit Beispieldaten").waitForExistence(timeout: 30))
    }

    func testWeckerUndSchlaf() {
        // Klingelt der Probewecker genau beim Wechsel zum Startbildschirm, zeigt der Simulator ihn manchmal nicht. Mit mehr Vorlauf ist der Wechsel sicher vorbei, wie morgens auch.
        app.launchArguments = ["-spaet"]; app.launch()
        tap(button("Mit Beispieldaten"))
        XCTAssertTrue(button("Mehr").waitForExistence(timeout: 10)); shot("1-heute")
        tap(button("Mehr")); shot("2-mehr")
        let s = button("Schlaf und Wecker"); down(to: s); tap(s); shot("3-schlaf")

        // Zuerst die Erlaubnis, dann der Probewecker, damit die Fragen des Systems nichts verzögern
        let r = button("Wecker erlauben"); down(to: r); tap(r)
        // Auf langsamen Macs erscheinen die Fragen des Systems erst spät. Ohne Erlaubnis gibt es keinen Wecker.
        let asked = Date().addingTimeInterval(90); var allowed = false
        while !allowed, Date() < asked { allowed = allow(2) }
        shot("4-erlaubt"); XCTAssertTrue(allowed, "Die Frage nach dem Wecker kam nicht")
        let p = button("Probewecker"); down(to: p); tap(p)
        XCUIDevice.shared.press(.home)
        let off = home.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'Ausschalten' OR label CONTAINS[c] 'Stop' OR label CONTAINS[c] 'Stopp'")).firstMatch
        // Auf überlasteten Macs braucht iOS mitunter über eine Minute, bis der Wecker zu sehen ist
        let rang = off.waitForExistence(timeout: 180); shot("5-wecker-klingelt")
        XCTAssertTrue(rang, home.debugDescription)
        print("GEPRÜFT: Am klingelnden Wecker steht „\(off.label)“")
        off.tap()
        XCTAssertTrue(off.waitForNonExistence(timeout: 10))

        app.activate()
        let go = button("Schlafen gehen"); for _ in 0..<16 where !go.isHittable { app.swipeDown() }
        tap(go)
        let end = button("Aufgewacht"), until = Date().addingTimeInterval(90)
        while !end.exists, Date() < until { allow(2) }
        shot("6-messung-laeuft"); XCTAssertTrue(end.exists)
        XCUIDevice.shared.press(.home); sleep(35); app.activate() // im Hintergrund weitermessen
        tap(end); allow(2)
        let ok = app.alerts.buttons["OK"]; if ok.waitForExistence(timeout: 5) { ok.tap() }
        XCTAssertTrue(button("Schlafen gehen").waitForExistence(timeout: 10)); shot("7-beendet")
    }
}
