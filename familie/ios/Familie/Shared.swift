import Foundation
import UniformTypeIdentifiers

/// Dateien, die eine andere App über „Teilen“ schickt, zum Beispiel Kassenbons. Sie liegen nur so lange im Zwischenspeicher, bis die Oberfläche sie gelesen hat.
@MainActor enum Shared {
    nonisolated private static let dir = FileManager.default.temporaryDirectory.appendingPathComponent("geteilt")
    private static let max = 100, bytes = 30_000_000
    private(set) static var list: [[String: Any]] = []
    private static var next = 0

    static func take(_ u: URL) {
        guard u.isFileURL else { return }
        let open = u.startAccessingSecurityScopedResource()
        defer {
            if open { u.stopAccessingSecurityScopedResource() }
            if u.path.contains("/Documents/Inbox/") { try? FileManager.default.removeItem(at: u) } // die Kopie, die iOS für die App angelegt hat
        }
        let v = try? u.resourceValues(forKeys: [.fileSizeKey, .contentTypeKey])
        guard list.count < max, let n = v?.fileSize, n > 0, n <= bytes else { return WebScreen.shared.tell("file", "Die geteilte Datei ließ sich nicht lesen.") }
        do {
            if list.isEmpty { try? FileManager.default.removeItem(at: dir) } // Rest vom letzten Mal
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            try FileManager.default.copyItem(at: u, to: dir.appendingPathComponent(String(next)))
        } catch { return WebScreen.shared.tell("file", "Die geteilte Datei ließ sich nicht lesen.") }
        list.append(["i": next, "n": u.lastPathComponent, "t": v?.contentType?.preferredMIMEType ?? ""])
        next = (next + 1) % 1000
        Reminders.shared.tapped("mehr:bons")
    }
    nonisolated static func file(_ n: String) -> URL? { (1...3).contains(n.utf8.count) && n.utf8.allSatisfy { (48...57).contains($0) } ? dir.appendingPathComponent(n) : nil }
    static func clear() {
        list = []
        try? FileManager.default.removeItem(at: dir)
    }
}
