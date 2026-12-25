import AVFoundation
import Speech

/// Macht aus einem gesprochenen Satz Text. Mit „local“ bleibt der Ton auf dem iPhone, mit „net“ geht er zur Erkennung an Apple. Aufgenommen oder gespeichert wird hier nichts.
@MainActor final class Ears {
    static let shared = Ears()
    private let engine = AVAudioEngine()
    private var task: SFSpeechRecognitionTask?, request: SFSpeechAudioBufferRecognitionRequest?, timer: Timer?
    private var part = ""
    /// Zählt jeden Start und Halt, damit verspätete Antworten eines alten Versuchs nichts mehr auslösen
    private var turn = 0
    private static var german: SFSpeechRecognizer? { SFSpeechRecognizer(locale: Locale(identifier: "de-DE")) }

    var info: [String: Any] {
        let r = Self.german
        return ["local": r?.supportsOnDeviceRecognition ?? false, "net": r != nil, "who": "Apple", "load": false]
    }
    private func send(_ k: String, _ v: Any) { WebScreen.shared.send("voice", [k: v]) }

    func listen(_ how: String) {
        stop()
        guard Sleep.shared.running == nil else { return send("err", "sleep") }
        let t = turn
        Task {
            guard await AVAudioApplication.requestRecordPermission(), await Self.allowed() else { if t == turn { send("err", "mic") }; return }
            if t == turn { start(how == "local", t) }
        }
    }
    private nonisolated static func allowed() async -> Bool {
        await withCheckedContinuation { k in SFSpeechRecognizer.requestAuthorization { k.resume(returning: $0 == .authorized) } }
    }
    private func start(_ local: Bool, _ t: Int) {
        guard let r = Self.german else { return send("err", "none") }
        if local, !r.supportsOnDeviceRecognition { return send("err", "lang") }
        guard r.isAvailable else { return send("err", local ? "other" : "net") }
        let q = SFSpeechAudioBufferRecognitionRequest()
        q.requiresOnDeviceRecognition = local
        q.taskHint = .dictation
        do {
            let s = AVAudioSession.sharedInstance()
            try s.setCategory(.record, mode: .measurement, options: .duckOthers)
            try s.setActive(true)
            let f = engine.inputNode.outputFormat(forBus: 0)
            guard f.sampleRate > 0, f.channelCount > 0 else { release(); return send("err", "nomic") }
            Self.feed(engine.inputNode, f, q)
            engine.prepare()
            try engine.start()
        } catch { silence(); return send("err", "busy") }
        request = q; part = ""
        task = Self.recognize(r, q) { [weak self] text, done, code in
            DispatchQueue.main.async { self?.heard(t, text, done, code) }
        }
        send("on", true)
        wait(8)
    }
    // Beide Rückrufe kommen nicht auf dem Hauptthread
    private nonisolated static func feed(_ n: AVAudioInputNode, _ f: AVAudioFormat, _ q: SFSpeechAudioBufferRecognitionRequest) {
        n.installTap(onBus: 0, bufferSize: 1024, format: f) { b, _ in q.append(b) }
    }
    private nonisolated static func recognize(_ r: SFSpeechRecognizer, _ q: SFSpeechRecognitionRequest, _ out: @escaping (String?, Bool, Int?) -> Void) -> SFSpeechRecognitionTask {
        r.recognitionTask(with: q) { x, e in out(x?.bestTranscription.formattedString, x?.isFinal ?? false, (e as NSError?)?.code) }
    }
    private func heard(_ t: Int, _ text: String?, _ done: Bool, _ code: Int?) {
        guard t == turn else { return }
        if let text, !text.isEmpty, text != part || done {
            part = text
            if !done { send("part", text); wait(1.8) }
        }
        if done || code != nil { finish(code) }
    }
    /// iOS hört sonst bis zu einer Minute weiter. Nach einer Sprechpause ist der Satz fertig.
    private func wait(_ s: TimeInterval) {
        timer?.invalidate()
        let t = turn
        timer = Timer.scheduledTimer(withTimeInterval: s, repeats: false) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self, t == self.turn else { return }
                if self.part.isEmpty { return self.finish(nil) }
                self.silence() // das Mikrofon ist aus, die Erkennung liefert noch den fertigen Satz
                self.request?.endAudio()
                self.timer = Timer.scheduledTimer(withTimeInterval: 3, repeats: false) { [weak self] _ in MainActor.assumeIsolated { if let self, t == self.turn { self.finish(nil) } } }
            }
        }
    }
    private func finish(_ code: Int?) {
        let text = part
        stop()
        if !text.isEmpty { return send("text", text) }
        switch code {
        case nil, 203, 216, 1110, 301: send("err", "quiet") // nichts gesprochen oder abgebrochen
        case 102, 201, 1101, 1107: send("err", "lang") // Sprachpaket fehlt oder Diktat ist ausgeschaltet
        default: send("err", "other")
        }
    }
    func stop() {
        turn += 1
        timer?.invalidate(); timer = nil
        task?.cancel(); task = nil; request = nil; part = ""
        silence()
    }
    private func silence() {
        guard engine.isRunning else { return }
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        release()
    }
    private func release() { if Sleep.shared.running == nil { try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation) } }
}
