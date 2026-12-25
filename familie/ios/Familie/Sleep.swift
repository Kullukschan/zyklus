import AVFoundation
import CoreMotion

/// Misst nachts Bewegung und Geräusche. Ton wird nur im Arbeitsspeicher ausgewertet; gespeichert werden höchstens 20 kurze Ausschnitte mit Schnarchen und, wenn gewünscht, 20 mit anderen Geräuschen.
/// Solange das Mikrofon läuft, hält iOS die App auch bei gesperrtem Bildschirm wach.
final class Sleep: @unchecked Sendable {
    static let shared = Sleep()
    private static let clipSec = 12, maxClips = 20

    // nur im Hauptthread
    private(set) var running: String?
    private(set) var since = 0.0
    private var watch: [NSObjectProtocol] = []

    // alles Weitere nur in `q`
    private let q = DispatchQueue(label: "schlaf", qos: .userInitiated)
    private var on = false, engine: AVAudioEngine?, timer: DispatchSourceTimer?
    private let mover = CMMotionManager()
    private var dir = Nights.root, win = 0, planned = 0.0, keepSnore = true, keepOther = false, begin = 0.0
    private var sn = Analyse.Snore(), ld = Analyse.Loud(), motion = Analyse.Motion()
    private var buf: [Int16] = [], ring: [Int16] = [], pos = 0, filled = 0
    private var moveSec = 0, clips = 0, rustle = false, snore = false, dbMax = 0.0, lastClip = 0.0, clipAt = 0.0
    private var other = false, others = 0, lastOther = 0.0, lastSnore = 0.0
    private var epoch = 0.0, heard = 0.0, tried = 0.0, mv: [Double] = []

    private static var now: Double { (Date().timeIntervalSince1970 * 1000).rounded() }

    @MainActor func start(win: Int, snore keep: Bool, other also: Bool, planned: Double) throws {
        guard running == nil else { return }
        let s = AVAudioSession.sharedInstance()
        // Musik oder Hörbuch zum Einschlafen darf weiterlaufen
        try s.setCategory(.playAndRecord, mode: .default, options: [.mixWithOthers, .defaultToSpeaker, .allowBluetoothA2DP])
        try? s.setAllowHapticsAndSystemSoundsDuringRecording(true) // sonst vibriert der Wecker nicht
        try s.setActive(true)
        let t = Self.now, id = String(Int(t)), d = Nights.root.appendingPathComponent(id)
        do {
            try FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
            try q.sync {
                (dir, self.win, self.planned, keepSnore, keepOther, begin) = (d, win, planned, keep, also, t)
                sn = .init(); ld = .init(); motion = .init(); buf = []; ring = Array(repeating: 0, count: Analyse.rate * Self.clipSec); pos = 0; filled = 0
                moveSec = 0; clips = 0; rustle = false; self.snore = false; dbMax = 0; lastClip = 0; clipAt = 0; mv = []
                other = false; others = 0; lastOther = 0; lastSnore = 0
                epoch = t; heard = t; tried = t
                try listen()
                on = true
            }
        } catch {
            try? FileManager.default.removeItem(at: d)
            try? s.setActive(false, options: .notifyOthersOnDeactivation)
            throw error
        }
        running = id; since = t
        let oq = OperationQueue(); oq.underlyingQueue = q
        if mover.isAccelerometerAvailable {
            mover.accelerometerUpdateInterval = 0.1
            mover.startAccelerometerUpdates(to: oq) { [weak self] a, _ in
                if let a = a?.acceleration { self?.motion.add(a.x * 9.81, a.y * 9.81, a.z * 9.81) } // iOS liefert Vielfache der Erdbeschleunigung
            }
        }
        let tm = DispatchSource.makeTimerSource(queue: q)
        tm.schedule(deadline: .now() + 1, repeating: 1)
        tm.setEventHandler { [weak self] in self?.second() }
        tm.resume()
        q.sync { timer = tm }
        // Anruf vorbei, Kopfhörer getrennt oder Tonsystem neu gestartet: Mikrofon wieder öffnen
        let nc = NotificationCenter.default
        watch = [
            nc.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: nil) { [weak self] n in
                if n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.ended.rawValue { self?.q.async { self?.reopen() } }
            },
            nc.addObserver(forName: .AVAudioEngineConfigurationChange, object: nil, queue: nil) { [weak self] n in
                let from = n.object as AnyObject?
                self?.q.async { if let self, from === self.engine { self.reopen() } }
            },
            nc.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: nil) { [weak self] _ in self?.q.async { self?.reopen() } },
        ]
    }

    @MainActor func stop() {
        guard running != nil else { return }
        watch.forEach(NotificationCenter.default.removeObserver); watch = []
        mover.stopAccelerometerUpdates()
        q.sync {
            on = false
            timer?.cancel(); timer = nil
            close()
            Nights.done(dir)
        }
        running = nil; since = 0
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        WebScreen.shared.send("sleep")
    }

    // MARK: Mikrofon

    private func listen() throws {
        let e = AVAudioEngine(), input = e.inputNode, from = input.outputFormat(forBus: 0)
        guard from.sampleRate > 0, from.channelCount > 0,
              let to = AVAudioFormat(commonFormat: .pcmFormatInt16, sampleRate: Double(Analyse.rate), channels: 1, interleaved: true),
              let conv = AVAudioConverter(from: from, to: to) else { throw NSError(domain: "Schlaf", code: 1) }
        input.installTap(onBus: 0, bufferSize: 4096, format: from) { [weak self] b, _ in
            guard let out = AVAudioPCMBuffer(pcmFormat: to, frameCapacity: AVAudioFrameCount(Double(b.frameLength) * to.sampleRate / from.sampleRate) + 32) else { return }
            var given = false, err: NSError?
            conv.convert(to: out, error: &err) { _, st in
                if given { st.pointee = .noDataNow; return nil }
                given = true; st.pointee = .haveData; return b
            }
            guard err == nil, let p = out.int16ChannelData, out.frameLength > 0 else { return }
            let pcm = Array(UnsafeBufferPointer(start: p[0], count: Int(out.frameLength)))
            self?.q.async { self?.sound(pcm) }
        }
        e.prepare()
        do { try e.start() } catch { input.removeTap(onBus: 0); throw error }
        engine = e
    }
    private func close() { engine?.inputNode.removeTap(onBus: 0); engine?.stop(); engine = nil }
    private func reopen() {
        guard on else { return }
        tried = Self.now
        close()
        try? AVAudioSession.sharedInstance().setActive(true)
        try? listen()
    }

    // MARK: Auswertung

    private func sound(_ pcm: [Int16]) {
        guard on else { return }
        heard = Self.now
        buf += pcm
        var i = 0
        while buf.count - i >= Analyse.frame { frame(buf[i..<(i + Analyse.frame)]); i += Analyse.frame }
        buf.removeFirst(i)
    }
    private func frame(_ b: ArraySlice<Int16>) {
        let hit = sn.add(b), now = Self.now, loud = ld.add(pow(10, sn.lastDb / 20))
        dbMax = max(dbMax, sn.lastDb)
        if sn.rustle { rustle = true }
        if hit { snore = true; lastSnore = now }
        guard keepSnore || keepOther else { return }
        for s in b { ring[pos] = s; pos = (pos + 1) % ring.count }
        filled += b.count
        if hit {
            if keepSnore, clipAt == 0, clips < Self.maxClips, now - lastClip > 15 * 60000 { clipAt = now + 4000; other = false }
        } else if loud, keepOther, clipAt == 0, others < Self.maxClips, now - begin > 3 * 60000, now - lastOther > 10 * 60000, now - lastSnore > 60000 {
            // andere Geräusche erst nach drei Minuten, sonst wird das Hinlegen aufgenommen
            clipAt = now + 5000; other = true
        }
        if clipAt > 0, now >= clipAt, filled >= ring.count {
            let f = dir.appendingPathComponent("\(Int(now) - Self.clipSec * 1000).wav")
            if (try? Nights.wav(Array(ring[pos...] + ring[..<pos])).write(to: f)) != nil { if other { others += 1 } else { clips += 1 } }
            if other { lastOther = now } else { lastClip = now }
            clipAt = 0
        }
    }
    private func second() {
        guard on else { return }
        let now = Self.now
        if motion.second() || (rustle && !snore) { moveSec += 1 }
        rustle = false
        if now - heard > 60000, now - tried > 60000 { reopen() } // Mikrofon kurz von anderer App belegt
        guard now - epoch >= 30000 else { return }
        let mov = min(10, Double(moveSec) / 3)
        Nights.append(dir, Int(epoch), mov, dbMax, snore)
        mv.append(mov); if mv.count > 40 { mv.removeFirst() }
        epoch = now; moveSec = 0; snore = false; dbMax = 0
        let last = mv, w = win, p = planned, from = begin
        Task { @MainActor in
            let wake = Wecker.shared.wake
            // nur der abends gestellte Wecker darf früher klingeln, nicht das Schlummern
            if w > 0, wake > 0, wake == p, wake - now <= Double(w) * 60000, now - from > 90 * 60000, Analyse.lightNow(last) {
                if await Wecker.shared.set(Self.now + 2000) { q.async { self.win = 0 } }
            }
            // Wecker anders als über den Knopf beendet oder Messung vergessen
            if now - from > 15 * 3600000 || (p > 0 && now - p > 25 * 60000 && wake == 0) { stop() }
        }
    }
}
