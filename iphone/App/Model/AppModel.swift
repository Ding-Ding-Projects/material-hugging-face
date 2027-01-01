import LocalAuthentication
import SwiftUI
import UIKit
import WebKit

enum Screen: Hashable {
    case connect(UUID?), demo, network(URL, UUID?), looking(URL, UUID?), compare(Found), different, wrong(String), servers
    case alerts, lockSet, settings, look, words, renew, update, files, now
}

/// A web app that answered and is not saved yet.
struct Found: Hashable {
    let url: URL, hash: Data, until: Date?
    /// Set when a known web app gets a new address or certificate.
    let replaces: UUID?
}

struct Entry: Identifiable, Equatable { let id = UUID(), at = Date.now; let text: String }

@MainActor
final class AppModel: ObservableObject {
    @Published var servers: [Server] { didSet { if servers != oldValue { keep() } } }
    @Published var settings: Settings { didSet { if settings != oldValue { keep(); chosen = settings.words; remind() } } }
    @Published var current: UUID? { didSet { if current != oldValue { keep() } } }
    @Published var path: [Screen] = []
    @Published private(set) var log: [Entry] = []
    @Published private(set) var listening: [UUID: Date] = [:]
    @Published private(set) var signedOut: Set<UUID> = []
    @Published private(set) var newest: Versions.Version?
    @Published private(set) var checked: Date?
    /// The last look for a new version got no answer, so nobody knows whether there is one.
    @Published private(set) var unsure = false
    private var asked: Date?
    @Published var locked = false
    @Published var covered = false
    @Published var snack: String?
    let signature = Signature.own

    private var pages: [UUID: PageModel] = [:]
    private var lines: [UUID: AlertLine] = [:]
    private var fails: [UUID: Int] = [:]
    private var paused: Set<UUID> = []
    private var left: Date?
    private var active = false
    private var asking = false
    private var grace = UIBackgroundTaskIdentifier.invalid

    private struct Kept: Codable { var servers: [Server] = []; var settings = Settings(); var current: UUID? }
    private static let folder: URL = {
        let dir = URL.applicationSupportDirectory.appending(path: "WebControl", directoryHint: .isDirectory)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }()
    private static let file = folder.appending(path: "state.json")

    init() {
        #if DEBUG
        if ProcessInfo.processInfo.environment["TRY_FRESH"] == "1" { Self.wipe() }
        #endif
        var kept = (try? Data(contentsOf: Self.file)).flatMap { try? JSONDecoder().decode(Kept.self, from: $0) } ?? Kept()
        #if DEBUG
        // A picture that never stands still keeps the tests waiting on a slow Mac.
        if ProcessInfo.processInfo.environment["TRY_CALM"] == "1" { kept.settings.motion = false }
        #endif
        // The Keychain outlives an app that was removed. A session without its web app is of no use to anyone.
        if kept.servers.isEmpty { Keychain.forgetAll() }
        servers = kept.servers; settings = kept.settings; current = kept.current ?? kept.servers.first?.id
        chosen = kept.settings.words
        locked = kept.settings.lock && !kept.servers.isEmpty
        Bell.shared.opened = { [weak self] id, to in self?.open(id, to) }
    }

    private func keep() {
        guard let data = try? JSONEncoder().encode(Kept(servers: servers, settings: settings, current: current)) else { return }
        try? data.write(to: Self.file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }
    private static func wipe() {
        Keychain.forgetAll()
        for f in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] { try? FileManager.default.removeItem(at: f) }
    }

    func note(_ text: String) { log.insert(Entry(text: text), at: 0); if log.count > 60 { log.removeLast() } }

    // MARK: web apps

    var server: Server? { servers.first { $0.id == current } ?? servers.first }
    func server(_ id: UUID) -> Server? { servers.first { $0.id == id } }
    func change(_ id: UUID, _ edit: (inout Server) -> Void) { if let i = servers.firstIndex(where: { $0.id == id }) { edit(&servers[i]) } }

    func page(_ server: Server) -> PageModel {
        if let page = pages[server.id] { return page }
        let page = PageModel(server, app: self, saved: Self.folder.appending(path: server.id.uuidString + ".page"))
        pages[server.id] = page
        return page
    }

    /// Called only after the person compared the code, or when a public authority vouches for the certificate.
    func add(_ url: URL, pin: Data?, replaces: UUID?) {
        if let id = replaces, let old = server(id) {
            let moved = old.pin != pin
            change(id) { $0.url = url; $0.pin = pin }
            // Another certificate means another web app may be behind the address, so the old session is not shown to it.
            if moved { Keychain.forget(id) }
            pages[id]?.close(); pages[id] = nil; stopLine(id)
            current = id
        } else if let same = servers.first(where: { $0.owns(url) && $0.url.port == url.port }) {
            if same.pin != pin { change(same.id) { $0.pin = pin }; Keychain.forget(same.id); pages[same.id]?.close(); pages[same.id] = nil }
            current = same.id
        } else {
            let first = servers.isEmpty
            let new = Server(name: first ? word("Home") : (url.host() ?? "?"), url: url, pin: pin)
            servers.append(new); current = new.id
        }
        note(word("Connected to %@", url.host() ?? ""))
        path = []
        listen()
    }

    func remove(_ id: UUID) {
        pages[id]?.close(); pages[id] = nil; stopLine(id); Keychain.forget(id)
        try? FileManager.default.removeItem(at: Self.folder.appending(path: id.uuidString + ".page"))
        servers.removeAll { $0.id == id }
        if current == id { current = servers.first?.id }
        if servers.isEmpty { path = [] }
    }

    func forgetEverything() {
        for s in servers { remove(s.id) }
        Self.wipe(); SavedFiles.removeAll()
        UNUserNotificationCenter.current().removeAllPendingNotificationRequests(); UNUserNotificationCenter.current().removeAllDeliveredNotifications()
        settings = Settings(); log = []; path = []
    }

    func open(_ id: UUID?, _ to: String) {
        if to == "renew" { path = [.renew]; return }
        guard let id, let server = server(id) else { return }
        current = id; path = []
        if to.hasPrefix("#/") { page(server).go(to) }
    }

    // MARK: alerts

    func listen() {
        guard active, !asking else { return }
        for s in servers where s.alerts && lines[s.id] == nil && !paused.contains(s.id) {
            guard let key = Keychain.key(s.id) else { continue }
            startLine(s, key)
        }
        for id in lines.keys where server(id)?.alerts != true { stopLine(id) }
    }

    private func startLine(_ s: Server, _ key: String) {
        let id = s.id
        lines[id] = AlertLine(s, key: key, say: { [weak self] event in Task { @MainActor [weak self] in self?.heard(event, id) } }, end: { [weak self] end in Task { @MainActor [weak self] in self?.ended(end, id) } })
    }
    private func stopLine(_ id: UUID) { lines[id]?.stop(); lines[id] = nil; listening[id] = nil; fails[id] = nil }

    private func heard(_ event: AlertEvent, _ id: UUID) {
        guard let s = server(id) else { return }
        listening[id] = .now; fails[id] = nil; signedOut.remove(id)
        switch event {
        case .alive: break
        case .gone(let what): Bell.shared.remove(what, from: s)
        case .alert(let alert, let seq):
            guard s.lastAlert != seq, (Int(seq) ?? .max) > (Int(s.lastAlert ?? "") ?? 0) else { return }
            change(id) { $0.lastAlert = seq; $0.seen = .now }
            Bell.shared.show(alert, from: s, settings: settings)
            note(word("Alert: %@", alert.title.isEmpty ? alert.text ?? "" : alert.title))
        }
    }

    private func ended(_ end: AlertLine.End, _ id: UUID) {
        lines[id]?.stop(); lines[id] = nil; listening[id] = nil
        switch end {
        case .signedOut: signedOut.insert(id); Keychain.keep(key: nil, for: id); pages[id]?.leftSession(); note(word("The session has ended. Sign in again."))
        case .changed: note(word("Another certificate answered. Nothing was sent."))
        case .off, .closed:
            let tries = min(6, (fails[id] ?? 0) + 1), wait = min(120, 5 * pow(2, Double(tries - 1))) * (end == .off ? 4 : 1)
            fails[id] = tries; paused.insert(id)
            Task { [weak self] in
                try? await Task.sleep(for: .seconds(wait))
                self?.paused.remove(id); self?.listen()
            }
        }
    }

    /// iOS lets the app look for a moment now and then. It decides when.
    func glance() async {
        let ids = servers.filter(\.alerts).map(\.id)
        guard settings.glance, !ids.isEmpty else { return }
        active = true; paused = []; listen()
        try? await Task.sleep(for: .seconds(18))
        if UIApplication.shared.applicationState != .active { active = false; for id in ids { stopLine(id) } }
    }

    /// The page asks the web app for a key that may listen for alerts and do nothing else, and hands it over.
    func gotKey(_ key: String, _ id: UUID) {
        Keychain.keep(key: key, for: id); signedOut.remove(id)
        let first = lines[id] == nil && listening.isEmpty
        lines[id]?.stop(); lines[id] = nil; paused.remove(id)
        guard first, server(id)?.alerts == true, !asking else { return listen() }
        // iOS drops an alert that comes before the person has said yes, and what waits already comes at once. So the question goes first.
        asking = true
        Task { _ = await Bell.shared.ask(); asking = false; listen() }
    }

    func testAlert() {
        guard let s = server else { return }
        Task {
            guard await Bell.shared.ask() else { snack = word("iPhone has alerts switched off for this app. Open Settings to change that."); return }
            Bell.shared.show(Alert(id: .init("test"), kind: "ask", title: word("This is a test"), text: word("Alerts from %@ look like this.", s.name)), from: s, settings: settings)
        }
    }

    func remind() { Bell.shared.remind(until: signature?.until, days: signature?.paid == true ? 30 : signature?.test == true ? 7 : 2, on: settings.remind) }

    // MARK: coming and going

    func scene(_ phase: ScenePhase) {
        switch phase {
        case .active:
            active = true; covered = false
            if settings.lock, let left, settings.lockAfter >= 0, Date.now.timeIntervalSince(left) >= Double(settings.lockAfter), !servers.isEmpty { locked = true }
            left = nil; paused = []
            listen(); remind()
            if asked == nil || Date.now.timeIntervalSince(asked!) > (unsure ? 3_600 : 86_400) { Task { await look() } }
        case .inactive:
            covered = settings.hide && !servers.isEmpty
        case .background:
            covered = settings.hide && !servers.isEmpty
            left = left ?? .now
            if settings.lock, settings.lockAfter == 0, !servers.isEmpty { locked = true }
            pages.values.forEach { $0.rest() }
            // A little time is left to hear the end of what is running. Then iOS stops the app.
            endGrace()
            grace = UIApplication.shared.beginBackgroundTask { [weak self] in self?.sleep(); self?.endGrace() }
            Task { [weak self] in
                try? await Task.sleep(for: .seconds(24))
                if UIApplication.shared.applicationState == .background { self?.sleep() }
                self?.endGrace()
            }
        @unknown default: break
        }
    }
    private func endGrace() { if grace != .invalid { UIApplication.shared.endBackgroundTask(grace); grace = .invalid } }
    private func sleep() { active = false; for id in Array(lines.keys) { stopLine(id) } }

    func screenLocked() { if settings.lock, settings.lockAfter == -1, !servers.isEmpty { locked = true } }

    func unlock() async {
        let ask = LAContext(); ask.localizedFallbackTitle = word("Use the iPhone's code")
        var why: NSError?
        guard ask.canEvaluatePolicy(.deviceOwnerAuthentication, error: &why) else { snack = word("This iPhone has no code set, so nothing can be locked."); return }
        if (try? await ask.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: word("Open your web apps"))) == true { locked = false }
    }

    /// Switching the lock on or off asks for the face once, so nobody else can do it.
    func setLock(_ on: Bool) async {
        let ask = LAContext(); var why: NSError?
        guard ask.canEvaluatePolicy(.deviceOwnerAuthentication, error: &why) else { snack = word("This iPhone has no code set, so nothing can be locked."); return }
        if (try? await ask.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: word("Change the lock"))) == true { settings.lock = on }
    }

    func look() async {
        asked = .now
        do { newest = try await Versions.newest(); checked = .now; unsure = false; note(newer == nil ? word("No newer version") : word("%@ is here", newest!.version)) } catch { unsure = true }
    }
    var newer: Versions.Version? { newest.flatMap { Versions.isNewer($0.version) ? $0 : nil } }
}
