import SwiftUI
import UIKit

/// The web app's own page, with one slim bar of ours above it.
struct PageScreen: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    @ObservedObject var page: PageModel
    let server: Server
    @State private var menu = false

    var body: some View {
        let c = look.colors
        VStack(spacing: 0) {
            if !(page.hasMenu && page.signedIn && page.phase == .ready) {
                HStack(spacing: 4) {
                    Button { app.path.append(.servers) } label: {
                        HStack(spacing: 8) { Icon(server.pin == nil ? "lock" : "shieldlock", 20, fill: true); Text(server.name).type(16, .semibold).lineLimit(1); Icon("chev", 18) }.foregroundStyle(c.onSurface).padding(.leading, 14).frame(minHeight: 48).contentShape(Rectangle())
                    }.buttonStyle(Press()).accessibilityIdentifier("web apps")
                    Spacer(minLength: 0)
                    Button { app.path.append(.now) } label: { Text(verbatim: "🐤").font(.system(size: 21)).frame(width: 48, height: 48) }.buttonStyle(Press()).accessibilityIdentifier("now")
                    IconButton(icon: "more", label: "Menu") { menu = true }
                }.padding(.horizontal, 4)
            }
            ZStack {
                WebPage(page: page).opacity(page.phase == .ready ? 1 : 0).ignoresSafeArea(.container, edges: .bottom)
                switch page.phase {
                case .ready: EmptyView()
                case .loading: VStack(spacing: 24) { Logo(size: 88); Say("Opening %@", server.name).type(20, .medium).foregroundStyle(c.onSurface); Wave().frame(width: 180) }
                case .gone(let next): Gone(server: server, next: next) { page.again() }
                case .network: Lost(icon: "nowifi", title: "iPhone keeps the app off your network", text: "Open Settings and switch on Local Network for HF Control. Then come back, it goes on by itself.") { Btn("Open Settings", icon: "settings") { if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) } }; Btn("Try now", .tonal) { page.again() } }
                case .changed(let hash): Changed(server: server, now: hash)
                }
            }.frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .background((page.phase == .ready ? page.paper : nil).unwrap(or: c.surface).ignoresSafeArea())
        .preferredColorScheme(page.phase == .ready ? page.paperIsDark.map { $0 ? .dark : .light } : nil)
        .toolbar(.hidden, for: .navigationBar)
        .sheet(isPresented: $menu) { MainMenu(server: server, page: page).dressed(look) }
        .sheet(item: $page.pressed) { LinkMenu(page: page, pressed: $0).dressed(look) }
        .onChange(of: page.askedMenu) { _, asked in if asked { page.askedMenu = false; menu = true } }
        .onChange(of: look) { _, now in page.tell(now) }
    }
}
private extension Optional where Wrapped == Color { func unwrap(or c: Color) -> Color { self ?? c } }

private struct Lost<Buttons: View>: View {
    let icon: String, title: String, text: String
    @ViewBuilder let buttons: Buttons
    var body: some View { VStack { ScrollView { Moment(icon: icon, tone: .warm, blob: .puffy, title: title, text: text).padding(.horizontal, 20) }; VStack(spacing: 8) { buttons }.padding(20) } }
}

private struct Gone: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    let server: Server, next: Date
    let again: () -> Void
    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(spacing: 14) {
                    Badge(icon: "nowifi", tone: .warm, size: 108, blob: .puffy)
                    Say("%@ does not answer", server.name).type(26, .medium).foregroundStyle(look.colors.onSurface).multilineTextAlignment(.center)
                    TimelineView(.periodic(from: .now, by: 1)) { t in Say("Trying again in %@ seconds", "\(max(0, Int(next.timeIntervalSince(t.date).rounded(.up))))").type(15).foregroundStyle(look.colors.onVariant) }
                    Rows {
                        Row(icon: "devices", title: "Is the computer on?", sub: server.seen.map { word("It was last seen %@", $0.formatted(.relative(presentation: .named))) } ?? word("Web control has to be running on it"))
                        Row(icon: "wifi", title: "Same Wi-Fi?", sub: "Away from home you need a VPN of your own")
                        Row(icon: "link", title: "Its address may be new", sub: "Change the link", act: { app.path.append(.connect(server.id)) }) { Next() }
                    }.padding(.top, 8)
                }.padding(20).frame(maxWidth: 640).frame(maxWidth: .infinity)
            }.scrollBounceBehavior(.basedOnSize)
            VStack(spacing: 8) { Btn("Try now", icon: "retry", act: again); Btn("Your web apps", .tonal) { app.path.append(.servers) } }.padding(.horizontal, 20).padding(.vertical, 8)
        }
    }
}

private struct Changed: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    let server: Server, now: Data
    var body: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack(spacing: 16) { Badge(icon: "bad", tone: .warm, size: 84, blob: .burst); Say("%@ shows another certificate", server.name).type(25, .medium).foregroundStyle(look.colors.onSurface) }
                    Say("That happens after the web app is set up again. It also happens when someone else answers in its place. Nothing was sent.").type(16).foregroundStyle(look.colors.onSurface)
                    if let pin = server.pin { Label3("The code you compared"); CodeGrid(hash: pin) }
                    Label3("The code now"); CodeGrid(hash: now, bad: true)
                }.padding(20).frame(maxWidth: 640)
            }.scrollBounceBehavior(.basedOnSize)
            VStack(spacing: 8) {
                Btn("Stay away") { app.path.append(.servers) }
                Btn("I set it up again, compare", .outline) { app.path.append(.looking(server.url, server.id)) }
            }.padding(.horizontal, 20).padding(.vertical, 8)
        }.accessibilityIdentifier("changed")
    }
}

struct MainMenu: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    @Environment(\.dismiss) private var dismiss
    let server: Server, page: PageModel
    @State private var find = Finder()

    private struct Item: Identifiable { var id: String { title }; let icon: String, title: String; var end: String?; let act: () -> Void }
    private var items: [Item] {
        var all = [
            Item(icon: "retry", title: "Load it again") { page.again() },
            Item(icon: "dns", title: "Your web apps", end: "\(app.servers.count)") { app.path.append(.servers) },
            Item(icon: "bellon", title: "Alerts", end: word(server.alerts ? "While open" : "Off")) { app.path.append(.alerts) }
        ]
        if app.settings.lock { all.append(Item(icon: "lock", title: "Lock now") { app.locked = true }) }
        if let s = app.signature { all.append(Item(icon: "hour", title: "Opens until", end: s.until.formatted(.dateTime.day().month())) { app.path.append(.renew) }) }
        all += [
            Item(icon: "palette", title: "Look") { app.path.append(.look) },
            Item(icon: "down", title: "Saved files", end: "\(SavedFiles.all().count)") { app.path.append(.files) },
            Item(icon: "safari", title: "Open in Safari") { UIApplication.shared.open(server.url) },
            Item(icon: "settings", title: "App settings") { app.path.append(.settings) }
        ]
        return all
    }
    var body: some View {
        let shown = items.filter { find.fits($0.title, word($0.title), $0.end ?? "") }
        Below {
            Find(hint: "Search this menu", find: $find).padding(.horizontal, 16).padding(.bottom, 8)
            if !find.text.isEmpty { Say("%@ of %@", "\(shown.count)", "\(items.count)").type(13).foregroundStyle(look.colors.onVariant).padding(.horizontal, 24).padding(.bottom, 4) }
            ForEach(shown) { i in MenuRow(icon: i.icon, title: i.title, end: i.end) { dismiss(); i.act() } }
        }
    }
}

struct LinkMenu: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    @Environment(\.dismiss) private var dismiss
    let page: PageModel, pressed: PageModel.Pressed
    @State private var find = Finder()
    private struct Item: Identifiable { var id: String { title }; let icon: String, title: String; let act: () -> Void }
    private var items: [Item] {
        let url = pressed.url, mine = app.server(page.id)?.owns(url) == true || url.scheme == "blob"
        var all: [Item] = []
        if mine { if !pressed.image { all.append(Item(icon: "openin", title: "Open here") { page.web.load(URLRequest(url: url)) }) }; all.append(Item(icon: "down", title: "Save it") { page.save(url) }) }
        if url.scheme != "blob" {
            all += [Item(icon: "share", title: "Share the link") { share([url]) }, Item(icon: "copy", title: "Copy the link") { UIPasteboard.general.url = url; app.snack = word("Copied") }, Item(icon: "safari", title: "Open in Safari") { UIApplication.shared.open(url) }]
        }
        return all
    }
    var body: some View {
        Below {
            HStack(spacing: 12) { Icon(pressed.image ? "image" : "link"); Text(verbatim: name).type(16, .semibold).lineLimit(2).truncationMode(.middle) }.foregroundStyle(look.colors.onSurface).padding(.horizontal, 24).padding(.bottom, 12)
            Find(hint: "Search this menu", find: $find).padding(.horizontal, 16).padding(.bottom, 8)
            ForEach(items.filter { find.fits($0.title, word($0.title)) }) { i in MenuRow(icon: i.icon, title: i.title) { dismiss(); i.act() } }
        }
    }
    private var name: String { let last = pressed.url.lastPathComponent; return last.isEmpty || last == "/" ? (pressed.url.fragment() ?? pressed.url.host() ?? "") : last }
}

/// iPhone's own sheet for sending things on.
@MainActor func share(_ things: [Any]) {
    guard let window = (UIApplication.shared.connectedScenes.first { $0.activationState == .foregroundActive } as? UIWindowScene)?.keyWindow else { return }
    let sheet = UIActivityViewController(activityItems: things, applicationActivities: nil)
    // The menu that asked for it is still closing.
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) {
        var top = window.rootViewController
        while let next = top?.presentedViewController, !next.isBeingDismissed { top = next }
        sheet.popoverPresentationController?.sourceView = window; sheet.popoverPresentationController?.sourceRect = CGRect(x: window.bounds.midX, y: window.bounds.maxY - 40, width: 1, height: 1)
        top?.present(sheet, animated: true)
    }
}
