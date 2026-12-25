import SwiftUI

@main
struct FamilieApp: App {
    @UIApplicationDelegateAdaptor(AppStart.self) private var start
    var body: some Scene {
        WindowGroup { WebView().ignoresSafeArea().onOpenURL { Shared.take($0) } }
    }
}

final class AppStart: NSObject, UIApplicationDelegate {
    func application(_ app: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        // iOS startet die App auch im Hintergrund, wenn ein Arbeitsort erreicht oder verlassen wird.
        // Die Meldung kommt nur an, wenn der Empfänger sofort bereitsteht.
        Places.shared.start()
        Watch.shared.start()
        Reminders.shared.start()
        #if DEBUG
        // Nur für den Test im Simulator: erlauben lassen und die Probe schicken
        if ProcessInfo.processInfo.arguments.contains("-probe") { Task { if await Reminders.ask() { Reminders.shared.test() } } }
        #endif
        return true
    }
}

private struct WebView: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> WebScreen { WebScreen.shared }
    func updateUIViewController(_ c: WebScreen, context: Context) { }
}
