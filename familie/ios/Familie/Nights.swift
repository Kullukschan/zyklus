import Foundation

/// Nächte im privaten App-Speicher: nights/<id>/epochs.csv (eine Zeile je 30 s), done, Ausschnitte als *.wav.
/// Zeilenweise angehängt, damit bei einem Abbruch nur die letzte halbe Minute fehlt.
enum Nights {
    private static let fm = FileManager.default
    static let root: URL = {
        var u = fm.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("nights")
        try? fm.createDirectory(at: u, withIntermediateDirectories: true)
        var v = URLResourceValues(); v.isExcludedFromBackup = true // Tonaufnahmen sollen nicht in die iCloud-Sicherung
        try? u.setResourceValues(v)
        return u
    }()
    private static func digits(_ s: String, _ r: ClosedRange<Int>) -> Bool { r.contains(s.count) && s.utf8.allSatisfy { (48...57).contains($0) } }
    static func dir(_ id: String) -> URL? { digits(id, 8...16) ? root.appendingPathComponent(id) : nil }
    static func clip(_ id: String, _ f: String) -> URL? { f.hasSuffix(".wav") && digits(String(f.dropLast(4)), 1...16) ? dir(id)?.appendingPathComponent(f) : nil }

    static func append(_ dir: URL, _ t: Int, _ mov: Double, _ db: Double, _ snore: Bool) {
        let u = dir.appendingPathComponent("epochs.csv"), l = Data("\(t);\((mov * 10).rounded() / 10);\(Int(db.rounded()));\(snore ? 1 : 0)\n".utf8)
        guard let h = try? FileHandle(forWritingTo: u) else { try? l.write(to: u); return }
        defer { try? h.close() }
        _ = try? h.seekToEnd()
        try? h.write(contentsOf: l)
    }
    static func done(_ dir: URL) { let u = dir.appendingPathComponent("done"); if !fm.fileExists(atPath: u.path) { fm.createFile(atPath: u.path, contents: nil) } }

    static func epochs(_ id: String) -> [[Double]] {
        guard let d = dir(id), let s = try? String(contentsOf: d.appendingPathComponent("epochs.csv"), encoding: .utf8) else { return [] }
        return s.split(separator: "\n").compactMap { l in
            let p = l.split(separator: ";").compactMap { Double($0) }
            return p.count == 4 ? p : nil // halbe Zeile nach Abbruch
        }
    }
    private static func files(_ d: URL) -> [String] { ((try? fm.contentsOfDirectory(atPath: d.path)) ?? []).sorted() }

    static func list(running: String?) -> [[String: Any]] {
        files(root).compactMap { id in
            guard let d = dir(id) else { return nil }
            if id != running { done(d) } // Messung wurde beendet: Nacht mit dem auswerten, was da ist
            let size = (try? fm.attributesOfItem(atPath: d.appendingPathComponent("epochs.csv").path)[.size] as? Int) ?? 0
            let clips: [[String: Any]] = files(d).filter { clip(id, $0) != nil }.map { ["f": $0, "t": Int($0.dropLast(4)) ?? 0] }
            return ["id": id, "done": id != running, "n": size, "clips": clips]
        }
    }
    static func delete(_ id: String) { if let d = dir(id) { try? fm.removeItem(at: d) } }
    /// Tonaufnahmen nach 14 Tagen, ganze Nächte nach 400 Tagen löschen
    static func cleanup(now: Double = Date().timeIntervalSince1970 * 1000) {
        for id in files(root) {
            guard let d = dir(id), let t = Double(id) else { continue }
            if now - t > 400 * 864e5 { delete(id) } else if now - t > 14 * 864e5 { for f in files(d) { if let c = clip(id, f) { try? fm.removeItem(at: c) } } }
        }
    }
    static func wav(_ pcm: [Int16]) -> Data {
        var d = Data()
        func u32(_ v: Int) { withUnsafeBytes(of: UInt32(v).littleEndian) { d.append(contentsOf: $0) } }
        func u16(_ v: Int) { withUnsafeBytes(of: UInt16(v).littleEndian) { d.append(contentsOf: $0) } }
        let n = pcm.count * 2
        d.append(Data("RIFF".utf8)); u32(36 + n); d.append(Data("WAVEfmt ".utf8)); u32(16); u16(1); u16(1)
        u32(Analyse.rate); u32(Analyse.rate * 2); u16(2); u16(16); d.append(Data("data".utf8)); u32(n)
        pcm.withUnsafeBytes { d.append(contentsOf: $0) } // das iPhone speichert bereits in dieser Bytefolge
        return d
    }
}
