import Foundation

/// Schickt ein Foto zum Bestimmen an Pl@ntNet, nur nach Antippen. Der Schlüssel gehört der Person und liegt nur auf diesem iPhone.
enum PlantNet {
    static func request(_ key: String, _ jpg: Data) -> URLRequest? {
        guard key.range(of: "^[A-Za-z0-9]{10,80}$", options: .regularExpression) != nil,
              let u = URL(string: "https://my-api.plantnet.org/v2/identify/all?include-related-images=true&nb-results=4&lang=de&api-key=" + key) else { return nil }
        let b = "familie" + UUID().uuidString
        var r = URLRequest(url: u, timeoutInterval: 45), d = Data()
        d.append(Data("--\(b)\r\nContent-Disposition: form-data; name=\"organs\"\r\n\r\nauto\r\n--\(b)\r\nContent-Disposition: form-data; name=\"images\"; filename=\"foto.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n".utf8))
        d.append(jpg)
        d.append(Data("\r\n--\(b)--\r\n".utf8))
        r.httpMethod = "POST"; r.httpBody = d
        r.setValue("multipart/form-data; boundary=" + b, forHTTPHeaderField: "Content-Type")
        r.setValue("FamilienApp (iOS; private use)", forHTTPHeaderField: "User-Agent")
        return r
    }
    /// Antwort für die Oberfläche: { id, status, body } oder { id, err }
    static func ask(_ id: String, _ key: String, _ jpg: Data) async -> [String: Any] {
        guard let r = request(key, jpg), let (d, a) = try? await URLSession(configuration: .ephemeral).data(for: r), let h = a as? HTTPURLResponse, d.count < 600_000 else { return ["id": id, "err": true] }
        return ["id": id, "status": h.statusCode, "body": String(decoding: d, as: UTF8.self)]
    }
}
