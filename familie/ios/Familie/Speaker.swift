import AVFoundation

/// Liest Texte mit der Stimme des iPhones vor. Der Ton geht dorthin, wo auch Musik läuft, also auch auf Kopfhörer.
@MainActor final class Speaker: NSObject, @preconcurrency AVSpeechSynthesizerDelegate {
    static let shared = Speaker()
    private var s = AVSpeechSynthesizer()
    private var started = false, watch: Task<Void, Never>?
    private var last: AVSpeechUtterance?

    /// JSON-Liste von Texten, nacheinander mit kurzer Pause
    func say(_ json: String) {
        stop()
        let list = ((try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String] ?? []).filter { !$0.isEmpty }
        // die beste Stimme, die auf dem iPhone geladen ist
        let voice = AVSpeechSynthesisVoice.speechVoices().filter { $0.language == "de-DE" }.max { $0.quality.rawValue < $1.quality.rawValue } ?? AVSpeechSynthesisVoice(language: "de-DE")
        guard !list.isEmpty else { return WebScreen.shared.send("speech") }
        guard let voice else { return WebScreen.shared.tell("speech", "Auf diesem iPhone fehlt eine deutsche Stimme. Du kannst sie in den Einstellungen unter Bedienungshilfen laden.") }
        // Während der Schlafmessung gehört das Tonsystem dem Mikrofon
        if Sleep.shared.running == nil {
            try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: .duckOthers)
            try? AVAudioSession.sharedInstance().setActive(true)
        }
        speak(list, voice, again: true)
    }
    /// Manchmal nimmt iOS den Text an, spricht aber nie los. Dann hilft ein neuer Sprecher, und wenn auch der stumm bleibt, erfährt es die Oberfläche.
    private func speak(_ list: [String], _ voice: AVSpeechSynthesisVoice, again: Bool) {
        started = false
        s.delegate = self
        for t in list {
            let u = AVSpeechUtterance(string: t); u.voice = voice; u.postUtteranceDelay = 0.3
            last = u
            s.speak(u)
        }
        watch = Task { [weak self] in
            try? await Task.sleep(for: .seconds(12))
            guard let self, !Task.isCancelled, !self.started, self.last != nil else { return }
            #if DEBUG
            print("GEPRÜFT: Vorlesen begann nicht, \(again ? "neuer Versuch" : "aufgegeben"), spricht \(self.s.isSpeaking), angehalten \(self.s.isPaused), Ton \(AVAudioSession.sharedInstance().category.rawValue)")
            #endif
            self.last = nil
            self.s.delegate = nil
            self.s.stopSpeaking(at: .immediate)
            self.s = AVSpeechSynthesizer()
            if again { self.speak(list, voice, again: false) } else { self.release(); WebScreen.shared.tell("speech", "Das Vorlesen hat nicht geklappt. Versuch es bitte noch einmal.") }
        }
    }
    func stop() {
        watch?.cancel()
        last = nil
        if s.isSpeaking { s.stopSpeaking(at: .immediate); release() }
    }
    private func release() { if Sleep.shared.running == nil { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) } }

    func speechSynthesizer(_ x: AVSpeechSynthesizer, didStart u: AVSpeechUtterance) { started = true }
    func speechSynthesizer(_ x: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) {
        guard u === last else { return }
        last = nil
        release()
        WebScreen.shared.send("speech")
    }
}
