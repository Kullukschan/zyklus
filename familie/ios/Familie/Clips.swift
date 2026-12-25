import UIKit

/// Tonaufnahmen als eine ZIP-Datei an einen Ort eigener Wahl sichern, zum Beispiel in OneDrive.
@MainActor final class Clips: NSObject, UIDocumentPickerDelegate {
    private static var current: Clips?
    struct Result { let file: URL, n: Int, last: Int }
    private var zip: Result?

    /// Liste von der Oberfläche: Nacht `id`, Datei `f`, Name in der ZIP-Datei `n`
    static func save(_ name: String, _ list: String) {
        guard current == nil else { return }
        let c = Clips(), screen = WebScreen.shared
        current = c
        screen.send("clips") // „werden gespeichert“
        Task {
            guard let z = await Task.detached(operation: { Clips.pack(name, list) }).value else {
                current = nil
                return screen.send("clips", ["ok": false, "n": 0, "last": 0])
            }
            c.zip = z
            let p = UIDocumentPickerViewController(forExporting: [z.file], asCopy: true)
            p.delegate = c
            // Bricht jemand die Auswahl ab, soll der Hinweis nicht stehen bleiben
            screen.run("const e = document.getElementById('sz3'); if (e) e.textContent = '';")
            screen.top.present(p, animated: true)
        }
    }
    func documentPicker(_ p: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        if let z = zip { WebScreen.shared.send("clips", ["ok": true, "n": z.n, "last": z.last]) }
        end()
    }
    func documentPickerWasCancelled(_ p: UIDocumentPickerViewController) { end() }
    private func end() {
        if let z = zip { try? FileManager.default.removeItem(at: z.file.deletingLastPathComponent()) }
        Self.current = nil
    }

    /// iOS packt einen Ordner selbst als ZIP, wenn man ihn „zum Hochladen“ liest. nil, wenn nichts zu packen war oder der Platz fehlt.
    nonisolated static func pack(_ name: String, _ list: String) -> Result? {
        let fm = FileManager.default, tmp = fm.temporaryDirectory.appendingPathComponent("clips")
        try? fm.removeItem(at: tmp) // Rest von einem Abbruch
        let safe = name.replacingOccurrences(of: "/", with: "-"), out = tmp.appendingPathComponent(safe.hasSuffix(".zip") ? safe : "Tonaufnahmen.zip")
        let dir = tmp.appendingPathComponent(String(out.lastPathComponent.dropLast(4)))
        guard let a = (try? JSONSerialization.jsonObject(with: Data(list.utf8))) as? [[String: Any]], (try? fm.createDirectory(at: dir, withIntermediateDirectories: true)) != nil else { return nil }
        var n = 0, last = 0, ok = true
        for x in a {
            guard let id = x["id"] as? String, let f = x["f"] as? String, let from = Nights.clip(id, f), fm.fileExists(atPath: from.path) else { continue }
            var to = dir.appendingPathComponent(clean(x["n"] as? String ?? ""))
            if to.pathExtension != "wav" || fm.fileExists(atPath: to.path) { to = dir.appendingPathComponent(id + "/" + f) }
            do {
                try fm.createDirectory(at: to.deletingLastPathComponent(), withIntermediateDirectories: true)
                // ein zweiter Verweis auf dieselbe Datei braucht keinen Platz
                do { try fm.linkItem(at: from, to: to) } catch { try fm.copyItem(at: from, to: to) }
            } catch { ok = false; break }
            n += 1; last = max(last, Int(f.dropLast(4)) ?? 0)
        }
        if ok, n > 0 {
            var e: NSError?
            ok = false
            NSFileCoordinator().coordinate(readingItemAt: dir, options: .forUploading, error: &e) { u in ok = (try? fm.copyItem(at: u, to: out)) != nil }
        }
        try? fm.removeItem(at: dir)
        if ok, n > 0 { return Result(file: out, n: n, last: last) }
        try? fm.removeItem(at: tmp)
        return nil
    }
    /// Nur harmlose Zeichen und kein Weg aus dem Ordner hinaus
    nonisolated static func clean(_ s: String) -> String {
        String(s.filter { $0.isLetter || $0.isNumber || " ._()/-".contains($0) }).split(separator: "/").map(String.init).filter { !$0.hasPrefix(".") }.joined(separator: "/")
    }
}
