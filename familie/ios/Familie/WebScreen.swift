import UIKit
import WebKit

/// Zeigt die gemeinsame Oberfläche aus dem Ordner „web“ der App und verbindet sie mit den iPhone-Funktionen.
final class WebScreen: UIViewController, WKNavigationDelegate, WKUIDelegate {
    static let shared = WebScreen()
    /// „localhost“, weil der Browser Verschlüsselung und Zwischenablage nur dort freigibt. Anfragen dorthin verlassen das iPhone nie.
    static let home = URL(string: "\(LocalFiles.scheme)://localhost/familie/index.html")!

    private(set) var web: WKWebView!
    private let bridge = Bridge()

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.059, green: 0.208, blue: 0.196, alpha: 1) : UIColor(red: 0.078, green: 0.259, blue: 0.247, alpha: 1) }
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(LocalFiles(), forURLScheme: LocalFiles.scheme)
        c.allowsInlineMediaPlayback = true
        c.userContentController.addUserScript(WKUserScript(source: Bridge.script, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        c.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "fam")
        web = WKWebView(frame: .zero, configuration: c)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        // Seitenfarbe, falls die Seite beim schnellen Scrollen noch nicht fertig gezeichnet ist
        web.backgroundColor = UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.047, green: 0.086, blue: 0.082, alpha: 1) : .white }
        web.underPageBackgroundColor = view.backgroundColor
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsLinkPreview = false
        #if DEBUG
        web.isInspectable = true
        #endif
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        // Oben unterhalb der Statusleiste, damit die Uhrzeit beim Scrollen lesbar bleibt. Unten bis zum Rand.
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor), web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor), web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
        web.load(URLRequest(url: Self.home))
    }

    /// Ergebnis an die Oberfläche melden, genau wie in der Android-App
    func send(_ what: String, _ data: [String: Any] = [:]) {
        guard let web, let d = try? JSONSerialization.data(withJSONObject: data), let json = String(data: d, encoding: .utf8) else { return }
        web.callAsyncJavaScript("window.__onNative && window.__onNative(what, JSON.parse(json))", arguments: ["what": what, "json": json], in: nil, in: .page)
    }
    func run(_ js: String) { web?.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) }
    /// Im Hintergrund mit den anderen Geräten abgleichen. Hat iOS die App dafür neu gestartet, lädt die Oberfläche zuerst.
    func refresh() async {
        loadViewIfNeeded()
        for _ in 0..<60 {
            if (try? await web.callAsyncJavaScript("return !!window.__bg", arguments: [:], in: nil, contentWorld: .page)) as? Bool == true { break }
            try? await Task.sleep(for: .milliseconds(250))
        }
        _ = try? await web.callAsyncJavaScript("if (window.__bg) await window.__bg()", arguments: [:], in: nil, contentWorld: .page)
    }
    func tell(_ what: String, _ text: String) { send(what, ["msg": text]) }

    var top: UIViewController { var c: UIViewController = self; while let p = c.presentedViewController { c = p }; return c }

    // MARK: Seitenwechsel

    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let u = a.request.url else { return .cancel }
        if u.scheme == LocalFiles.scheme { return .allow }
        openOutside(u)
        return .cancel
    }
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let u = a.request.url { openOutside(u) }
        return nil
    }
    func openOutside(_ u: URL) { if u.scheme == "https" { UIApplication.shared.open(u) } }

    /// iOS beendet die Anzeige bei knappem Speicher. Wecker und Schlafmessung laufen davon unabhängig weiter.
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.load(URLRequest(url: Self.home)) }

    // MARK: Fragen der Oberfläche

    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo) async { _ = await ask(m, cancel: nil) }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo) async -> Bool { await ask(m, cancel: "Abbrechen") }
    private func ask(_ m: String, cancel: String?) async -> Bool {
        await withCheckedContinuation { k in
            let a = UIAlertController(title: nil, message: m, preferredStyle: .alert)
            if let cancel { a.addAction(UIAlertAction(title: cancel, style: .cancel) { _ in k.resume(returning: false) }) }
            a.addAction(UIAlertAction(title: "OK", style: .default) { _ in k.resume(returning: true) })
            top.present(a, animated: true)
        }
    }
    /// Die Oberfläche braucht viele Antworten sofort. `prompt()` ist der einzige Aufruf, bei dem sie auf die App wartet.
    func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt p: String, defaultText t: String?, initiatedByFrame f: WKFrameInfo) async -> String? {
        guard f.isMainFrame, f.securityOrigin.protocol == LocalFiles.scheme, p.hasPrefix(Bridge.prefix) else { return nil }
        let args = (try? JSONSerialization.jsonObject(with: Data((t ?? "[]").utf8))) as? [Any] ?? []
        let r = await bridge.call(String(p.dropFirst(Bridge.prefix.count)), args)
        guard let d = try? JSONSerialization.data(withJSONObject: r ?? NSNull(), options: .fragmentsAllowed) else { return nil }
        return String(data: d, encoding: .utf8)
    }
    func webView(_ w: WKWebView, decideMediaCapturePermissionsFor o: WKSecurityOrigin, initiatedBy f: WKFrameInfo, type: WKMediaCaptureType) async -> WKPermissionDecision {
        o.protocol == LocalFiles.scheme && type == .camera ? .grant : .deny
    }
}

/// Liefert die Dateien der Oberfläche und die Schnarch-Aufnahmen aus dem Speicher der App.
final class LocalFiles: NSObject, WKURLSchemeHandler {
    static let scheme = "familie"
    private static let types = ["html": "text/html", "js": "text/javascript", "css": "text/css", "png": "image/png", "wav": "audio/wav", "webmanifest": "application/manifest+json", "json": "application/json", "txt": "text/plain", "wasm": "application/wasm"]

    func webView(_ w: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        guard let file = Self.file(url.path), let data = try? Data(contentsOf: file, options: .mappedIfSafe) else {
            task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: ["Content-Length": "0"])!)
            task.didFinish()
            return
        }
        let type = Self.types[file.pathExtension] ?? "application/octet-stream"
        var head = ["Content-Type": type.hasPrefix("text/") ? type + "; charset=utf-8" : type, "Accept-Ranges": "bytes", "Cache-Control": "no-cache"]
        var body = data, code = 200
        if let r = task.request.value(forHTTPHeaderField: "Range"), let (a, b) = Self.range(r, data.count) {
            code = 206
            body = data.subdata(in: a..<(b + 1))
            head["Content-Range"] = "bytes \(a)-\(b)/\(data.count)"
        }
        head["Content-Length"] = String(body.count)
        task.didReceive(HTTPURLResponse(url: url, statusCode: code, httpVersion: "HTTP/1.1", headerFields: head)!)
        task.didReceive(body)
        task.didFinish()
    }
    func webView(_ w: WKWebView, stop task: WKURLSchemeTask) { }

    static func file(_ path: String) -> URL? {
        let p = path.split(separator: "/").map(String.init)
        if p.contains("..") { return nil }
        if p.count == 4, p[0] == "native", p[1] == "clip" { return Nights.clip(p[2], p[3]) }
        if p.count == 3, p[0] == "native", p[1] == "shared" { return Shared.file(p[2]) }
        return Bundle.main.resourceURL?.appendingPathComponent("web").appendingPathComponent(p.joined(separator: "/"))
    }
    /// „bytes=a-b“, „bytes=a-“ und „bytes=-n“
    static func range(_ s: String, _ size: Int) -> (Int, Int)? {
        guard s.hasPrefix("bytes="), size > 0 else { return nil }
        let p = s.dropFirst(6).split(separator: "-", omittingEmptySubsequences: false)
        guard p.count == 2 else { return nil }
        if p[0].isEmpty { guard let n = Int(p[1]), n > 0 else { return nil }; return (max(0, size - n), size - 1) }
        guard let a = Int(p[0]), a >= 0, a < size else { return nil }
        let b = min(size - 1, Int(p[1]) ?? size - 1)
        return b >= a ? (a, b) : nil
    }
}
