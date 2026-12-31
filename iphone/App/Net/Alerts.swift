import Foundation
import UserNotifications

struct Alert: Decodable, Equatable {
    /// The web app counts its alerts, so this is a number there.
    struct Number: Decodable, Equatable {
        let text: String
        init(_ text: String) { self.text = text }
        init(from decoder: Decoder) throws { let c = try decoder.singleValueContainer(); if let n = try? c.decode(Int.self) { text = String(n) } else { text = try c.decode(String.self) } }
    }
    let id: Number
    let kind: String
    var computer: String?
    var title: String
    var text: String?
    var to: String?
}

enum AlertEvent: Equatable { case alert(Alert, seq: String), gone(String), alive }

/// Reads the event stream of a web app, line by line.
struct EventReader {
    private var event = "", data = "", id = ""

    mutating func take(_ line: String) -> AlertEvent? {
        if line.isEmpty {
            defer { event = ""; data = "" }
            guard let bytes = data.data(using: .utf8), !data.isEmpty else { return nil }
            struct Gone: Decodable { let id: Alert.Number }
            if event == "gone" { return (try? JSONDecoder().decode(Gone.self, from: bytes)).map { .gone($0.id.text) } }
            return (try? JSONDecoder().decode(Alert.self, from: bytes)).map { .alert($0, seq: id.isEmpty ? $0.id.text : id) }
        }
        if line.hasPrefix(":") { return .alive }
        let cut = line.firstIndex(of: ":") ?? line.endIndex
        var value = cut < line.endIndex ? String(line[line.index(after: cut)...]) : ""
        if value.hasPrefix(" ") { value.removeFirst() }
        switch line[..<cut] {
        case "event": event = value
        case "data": data += data.isEmpty ? value : "\n" + value
        case "id": id = value
        default: break
        }
        return nil
    }
}

/// Holds one line open to a web app for as long as iOS lets the app run.
final class AlertLine: NSObject, URLSessionDataDelegate {
    enum End: Equatable { case closed, signedOut, changed, off }
    let server: Server
    private let say: @Sendable (AlertEvent) -> Void
    private let end: @Sendable (End) -> Void
    private var session: URLSession!
    private var reader = EventReader(), rest = Data(), refused = false

    init(_ server: Server, key: String, say: @escaping @Sendable (AlertEvent) -> Void, end: @escaping @Sendable (End) -> Void) {
        self.server = server; self.say = say; self.end = end
        super.init()
        let quiet = URLSessionConfiguration.ephemeral
        quiet.timeoutIntervalForRequest = 70; quiet.timeoutIntervalForResource = 86_400; quiet.httpShouldSetCookies = false; quiet.httpCookieAcceptPolicy = .never
        let queue = OperationQueue(); queue.maxConcurrentOperationCount = 1
        session = URLSession(configuration: quiet, delegate: self, delegateQueue: queue)
        var ask = URLRequest(url: server.path("api/alerts"))
        ask.setValue("Bearer " + key, forHTTPHeaderField: "Authorization"); ask.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        if let last = server.lastAlert { ask.setValue(last, forHTTPHeaderField: "Last-Event-ID") }
        session.dataTask(with: ask).resume()
    }

    func stop() { session.invalidateAndCancel() }

    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge, completionHandler: @escaping @Sendable (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust else { return completionHandler(.performDefaultHandling, nil) }
        if case .fine = verdict(challenge.protectionSpace.serverTrust, pin: server.pin) { return completionHandler(.useCredential, URLCredential(trust: challenge.protectionSpace.serverTrust!)) }
        refused = true
        completionHandler(.cancelAuthenticationChallenge, nil)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) { completionHandler(nil) }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping @Sendable (URLSession.ResponseDisposition) -> Void) {
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        if code == 200, response.mimeType == "text/event-stream" { say(.alive); return completionHandler(.allow) }
        end(code == 401 ? .signedOut : .off)
        completionHandler(.cancel)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        rest.append(data)
        while let cut = rest.firstIndex(of: 10) {
            var line = rest[rest.startIndex..<cut]
            if line.last == 13 { line = line.dropLast() }
            if let event = reader.take(String(decoding: line, as: UTF8.self)) { say(event) }
            rest.removeSubrange(rest.startIndex...cut)
        }
        if rest.count > 1_000_000 { rest.removeAll() }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if (error as? URLError)?.code == .cancelled, !refused { return }
        end(refused ? .changed : .closed)
    }
}

/// Shows alerts, also while the app is on the screen.
final class Bell: NSObject, UNUserNotificationCenterDelegate {
    static let shared = Bell()
    var opened: ((UUID?, String) -> Void)?

    func start() { UNUserNotificationCenter.current().delegate = self }
    func ask() async -> Bool { (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])) ?? false }
    func allowed() async -> UNAuthorizationStatus { await UNUserNotificationCenter.current().notificationSettings().authorizationStatus }

    func show(_ alert: Alert, from server: Server, settings: Settings) {
        let wanted: Bool, loud: Bool
        switch alert.kind {
        case "ask": (wanted, loud) = (settings.asks, true)
        case "failed": (wanted, loud) = (settings.failed, true)
        case "download": (wanted, loud) = (settings.downloads, false)
        default: (wanted, loud) = (settings.finished, false)
        }
        guard wanted else { return }
        let note = UNMutableNotificationContent()
        // The web app may send no title of its own. Then the kind says what it is about.
        let usual = switch alert.kind { case "ask": "A coding agent asks for a yes"; case "failed": "Something failed"; case "download": "A download is done"; default: "A coding agent is finished" }
        note.title = settings.hideWords ? word("Something waits for you") : alert.title.isEmpty ? word(usual) : String(alert.title.prefix(120))
        if !settings.hideWords, let text = alert.text { note.body = String(text.prefix(300)) }
        note.subtitle = server.name
        note.threadIdentifier = server.id.uuidString
        note.sound = loud ? .default : nil
        note.interruptionLevel = loud ? .active : .passive
        note.userInfo = ["server": server.id.uuidString, "to": alert.to ?? ""]
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: Bell.name(alert.id.text, server), content: note, trigger: nil))
    }

    func remove(_ id: String, from server: Server) {
        UNUserNotificationCenter.current().removeDeliveredNotifications(withIdentifiers: [Bell.name(id, server)])
    }
    private static func name(_ id: String, _ server: Server) -> String { server.id.uuidString + "/" + id }

    /// One reminder before the app stops opening. iOS shows it by itself, also when the app is closed.
    func remind(until: Date?, days: Int, on: Bool) {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: ["renew"])
        guard on, let until, let day = Calendar.current.date(byAdding: .day, value: -days, to: until), day > .now else { return }
        let note = UNMutableNotificationContent()
        note.title = word("%@ days left", "\(days)")
        note.body = word("Renew HF Control before it stops opening.")
        note.sound = .default
        note.userInfo = ["to": "renew"]
        center.add(UNNotificationRequest(identifier: "renew", content: note, trigger: UNCalendarNotificationTrigger(dateMatching: Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: day), repeats: false)))
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions { [.banner, .list, .sound] }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let info = response.notification.request.content.userInfo
        let id = (info["server"] as? String).flatMap(UUID.init), to = info["to"] as? String ?? ""
        await MainActor.run { opened?(id, to) }
    }
}
