import AVFoundation

/// Liest Texte mit der Stimme des iPhones vor. Der Ton geht dorthin, wo auch Musik läuft, also auch auf Kopfhörer.
@MainActor final class Speaker: NSObject, @preconcurrency AVSpeechSynthesizerDelegate {
    static let shared = Speaker()
    private let s = AVSpeechSynthesizer()
    private var last: AVSpeechUtterance?

    /// JSON-Liste von Texten, nacheinander mit kurzer Pause
    func say(_ json: String) {
        stop()
        let list = ((try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String] ?? []).filter { !$0.isEmpty }
        // die beste Stimme, die auf dem iPhone geladen ist
        let voice = AVSpeechSynthesisVoice.speechVoices().filter { $0.language == "de-DE" }.max { $0.quality.rawValue < $1.quality.rawValue } ?? AVSpeechSynthesisVoice(language: "de-DE")
        guard !list.isEmpty else { return WebScreen.shared.send("speech") }
        guard let voice else { return WebScreen.shared.tell("speech", "Auf diesem iPhone fehlt eine deutsche Stimme. Du kannst sie in den Einstellungen unter Bedienungshilfen laden.") }
        s.delegate = self
        // Während der Schlafmessung gehört das Tonsystem dem Mikrofon
        if Sleep.shared.running == nil {
            try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .spokenAudio, options: .duckOthers)
            try? AVAudioSession.sharedInstance().setActive(true)
        }
        for t in list {
            let u = AVSpeechUtterance(string: t); u.voice = voice; u.postUtteranceDelay = 0.3
            last = u
            s.speak(u)
        }
    }
    func stop() {
        last = nil
        if s.isSpeaking { s.stopSpeaking(at: .immediate); release() }
    }
    private func release() { if Sleep.shared.running == nil { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) } }

    func speechSynthesizer(_ x: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) {
        guard u === last else { return }
        last = nil
        release()
        WebScreen.shared.send("speech")
    }
}
