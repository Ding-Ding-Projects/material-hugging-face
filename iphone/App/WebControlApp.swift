import BackgroundTasks
import SwiftUI
import UIKit

private let glanceTask = "io.github.ding-ding-projects.webcontrol.glance"

@main
struct WebControlApp: App {
    @StateObject private var app = AppModel()
    @Environment(\.scenePhase) private var phase
    init() { Bell.shared.start() }

    var body: some Scene {
        WindowGroup {
            Root().environmentObject(app)
                .onChange(of: phase, initial: true) { _, now in
                    app.scene(now)
                    if now == .background, app.settings.glance {
                        let ask = BGAppRefreshTaskRequest(identifier: glanceTask); ask.earliestBeginDate = .now.addingTimeInterval(20 * 60)
                        try? BGTaskScheduler.shared.submit(ask)
                    }
                }
                .onReceive(NotificationCenter.default.publisher(for: UIApplication.protectedDataWillBecomeUnavailableNotification)) { _ in app.screenLocked() }
        }
        .backgroundTask(.appRefresh(glanceTask)) { await app.glance() }
    }
}

struct Root: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.colorScheme) private var system
    var body: some View {
        let look = LookNow(app.settings, system: system)
        ZStack {
            NavigationStack(path: $app.path) {
                Group { if let s = app.server { PageScreen(page: app.page(s), server: s).id(s.id) } else { ConnectView(first: true) } }
                    .navigationDestination(for: Screen.self) { view($0) }
            }
            if let text = app.snack { Snack(text: text) }
            if app.locked { LockedView() } else if app.covered { LockedView(asks: false) }
        }.dressed(look)
    }

    @ViewBuilder private func view(_ screen: Screen) -> some View {
        switch screen {
        case .connect(let id): ConnectView(changing: id)
        case .demo: DemoView()
        case .network(let url, let id): NetworkView(url: url, changing: id)
        case .looking(let url, let id): LookingView(url: url, changing: id)
        case .compare(let found): CompareView(found: found)
        case .different: DifferentView()
        case .wrong(let link): WrongView(link: link)
        case .servers: ServersView()
        case .alerts: AlertsView()
        case .lockSet: LockSetView()
        case .settings: SettingsView()
        case .look: LookView()
        case .words: WordsView()
        case .renew: RenewView()
        case .update: UpdateView()
        case .files: FilesView()
        case .now: NowView()
        }
    }
}

extension View {
    func dressed(_ look: LookNow) -> some View {
        environment(\.look, look).tint(look.colors.primary).preferredColorScheme(look.settings.light == .phone ? nil : look.dark ? .dark : .light)
    }
}

private struct Snack: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    let text: String
    var body: some View {
        VStack {
            Spacer()
            HStack { Text(text).type(15); Spacer(); IconButton(icon: "close", label: "Close", size: 20) { app.snack = nil } }.foregroundStyle(look.colors.surface).padding(.leading, 18).padding(.vertical, 4).background(look.colors.onSurface, in: RoundedRectangle(cornerRadius: look.plain ? 0 : 14)).environment(\.colorScheme, look.dark ? .light : .dark).padding(.horizontal, 16).padding(.bottom, 84)
        }.accessibilityIdentifier("snack").accessibilityAddTraits(.updatesFrequently)
            .task(id: text) { UIAccessibility.post(notification: .announcement, argument: text); try? await Task.sleep(for: .seconds(5)); if app.snack == text { app.snack = nil } }
    }
}

/// The bar of iOS is hidden, and with it the swipe back from the edge. This brings the swipe back.
extension UINavigationController: UIGestureRecognizerDelegate {
    open override func viewDidLoad() { super.viewDidLoad(); interactivePopGestureRecognizer?.delegate = self }
    public func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool { viewControllers.count > 1 }
}
