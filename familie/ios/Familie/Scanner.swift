import AVFoundation
import UIKit

/// Barcode mit der Kamera lesen. Das Bild wird nur auf dem iPhone ausgewertet und nicht gespeichert.
final class Scanner: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    static let formats: [AVMetadataObject.ObjectType: String] = [.ean13: "EAN_13", .ean8: "EAN_8", .upce: "UPC_E", .code128: "CODE_128", .code39: "CODE_39", .code93: "CODE_93", .itf14: "ITF", .interleaved2of5: "ITF", .codabar: "CODABAR", .qr: "QR_CODE", .dataMatrix: "DATA_MATRIX", .pdf417: "PDF417", .aztec: "AZTEC"]

    private let done: (String, String) -> Void
    private let session = AVCaptureSession(), q = DispatchQueue(label: "kamera"), text = UILabel()
    private var layer: AVCaptureVideoPreviewLayer?, camera: AVCaptureDevice?, ended = false

    init(_ done: @escaping (String, String) -> Void) { self.done = done; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError() }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        text.text = "Halte den Barcode vor die Kamera"
        text.textColor = .white
        text.numberOfLines = 0
        text.textAlignment = .center
        text.font = .preferredFont(forTextStyle: .headline)
        let close = button("Abbrechen") { [weak self] in self?.end("", "") }
        let light = button("Licht") { [weak self] in
            guard let c = self?.camera, c.hasTorch, (try? c.lockForConfiguration()) != nil else { return }
            c.torchMode = c.torchMode == .on ? .off : .on
            c.unlockForConfiguration()
        }
        let row = UIStackView(arrangedSubviews: [close, light]); row.spacing = 12; row.distribution = .fillEqually
        let all = UIStackView(arrangedSubviews: [text, row]); all.axis = .vertical; all.spacing = 20
        all.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(all)
        NSLayoutConstraint.activate([
            all.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor), all.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor),
            all.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -20),
        ])
        Task { if await AVCaptureDevice.requestAccess(for: .video) { open() } else { text.text = "Ohne Kamera geht das Scannen nicht. Du kannst sie in den iPhone-Einstellungen bei „Familie“ erlauben." } }
    }
    private func button(_ t: String, _ f: @escaping () -> Void) -> UIButton {
        var c = UIButton.Configuration.filled(); c.title = t; c.baseBackgroundColor = UIColor(white: 1, alpha: 0.2); c.baseForegroundColor = .white; c.buttonSize = .large; c.cornerStyle = .large
        return UIButton(configuration: c, primaryAction: UIAction { _ in f() })
    }
    private func open() {
        // Das Kamerasystem mit Weitwinkel wechselt bei kleinen Codes von selbst in den Nahbereich
        guard let c = AVCaptureDevice.default(.builtInTripleCamera, for: .video, position: .back) ?? .default(.builtInDualWideCamera, for: .video, position: .back) ?? .default(for: .video),
              let i = try? AVCaptureDeviceInput(device: c), session.canAddInput(i) else { text.text = "Die Kamera ist gerade nicht verfügbar."; return }
        let o = AVCaptureMetadataOutput()
        session.addInput(i)
        guard session.canAddOutput(o) else { return }
        session.addOutput(o)
        o.setMetadataObjectsDelegate(self, queue: .main)
        o.metadataObjectTypes = Array(Self.formats.keys).filter(o.availableMetadataObjectTypes.contains)
        camera = c
        if (try? c.lockForConfiguration()) != nil {
            // im Systemverbund ist 1 der Weitwinkel; so beginnt das Bild wie in der Kamera-App
            if let z = c.virtualDeviceSwitchOverVideoZoomFactors.first { c.videoZoomFactor = CGFloat(truncating: z) }
            c.unlockForConfiguration()
        }
        let l = AVCaptureVideoPreviewLayer(session: session); l.videoGravity = .resizeAspectFill; l.frame = view.bounds
        view.layer.insertSublayer(l, at: 0); layer = l
        q.async { self.session.startRunning() }
    }
    override func viewDidLayoutSubviews() { super.viewDidLayoutSubviews(); layer?.frame = view.bounds }

    func metadataOutput(_ o: AVCaptureMetadataOutput, didOutput l: [AVMetadataObject], from c: AVCaptureConnection) {
        guard let x = l.compactMap({ $0 as? AVMetadataMachineReadableCodeObject }).first(where: { !($0.stringValue ?? "").isEmpty }) else { return }
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        end(x.stringValue ?? "", Self.formats[x.type] ?? "")
    }
    private func end(_ code: String, _ format: String) {
        if ended { return }
        ended = true
        q.async { self.session.stopRunning() }
        dismiss(animated: true) { self.done(code, format) }
    }
}
