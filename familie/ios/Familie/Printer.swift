import UIKit

/// Reicht ein fertiges PDF an den Druckdialog von iOS weiter. Dort lässt es sich auch teilen und sichern.
@MainActor final class Printer: NSObject, @preconcurrency UIPrintInteractionControllerDelegate {
    private static var current: Printer?
    private let size: CGSize

    /// Seitengröße in Millimetern
    private init(_ w: Double, _ h: Double) { size = Self.points(w, h) }
    static func points(_ w: Double, _ h: Double) -> CGSize { CGSize(width: w / 25.4 * 72, height: h / 25.4 * 72) }

    /// false, wenn die Datei kein druckbares PDF ist oder das iPhone nicht drucken kann
    static func show(_ pdf: Data, _ name: String, _ w: Double, _ h: Double) -> Bool {
        guard UIPrintInteractionController.isPrintingAvailable, UIPrintInteractionController.canPrint(pdf) else { return false }
        let c = UIPrintInteractionController.shared, i = UIPrintInfo(dictionary: nil), p = Printer(w, h)
        i.jobName = name; i.outputType = .grayscale; i.orientation = w > h ? .landscape : .portrait
        c.printInfo = i; c.printingItem = pdf; c.delegate = p
        current = p
        return c.present(animated: true) { _, _, _ in current = nil }
    }
    /// Papier in der Größe der Seite, damit die Maße der Etiketten stimmen
    func printInteractionController(_ c: UIPrintInteractionController, choosePaper l: [UIPrintPaper]) -> UIPrintPaper { UIPrintPaper.bestPaper(forPageSize: size, withPapersFrom: l) }
}
