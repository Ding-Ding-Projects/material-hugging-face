import Foundation

/// How long this copy still opens. Apple writes the day into the app when it is signed.
struct Signature: Equatable {
    let until: Date
    let from: Date
    /// This copy came from TestFlight, where every build works for 90 days.
    var test = false
    var paid: Bool { !test && until.timeIntervalSince(from) > 60 * 86_400 }
    var days: Int { max(0, Int(ceil(until.timeIntervalSinceNow / 86_400))) }
    var part: Double { min(1, max(0, until.timeIntervalSinceNow / max(1, until.timeIntervalSince(from)))) }

    static func read(_ data: Data) -> Signature? {
        guard let a = data.range(of: Data("<?xml".utf8)), let b = data.range(of: Data("</plist>".utf8), in: a.lowerBound..<data.endIndex),
              let list = try? PropertyListSerialization.propertyList(from: data[a.lowerBound..<b.upperBound], format: nil) as? [String: Any],
              let until = list["ExpirationDate"] as? Date else { return nil }
        return Signature(until: until, from: list["CreationDate"] as? Date ?? until.addingTimeInterval(-7 * 86_400))
    }

    static let own: Signature? = {
        #if DEBUG
        if let days = ProcessInfo.processInfo.environment["TRY_DAYS_LEFT"].flatMap(Double.init) {
            return Signature(until: .now.addingTimeInterval(days * 86_400 - 60), from: .now.addingTimeInterval((days - (days > 60 ? 365 : 7)) * 86_400))
        }
        #endif
        // TestFlight leaves no day inside the app. The build that goes there carries its own birthday instead.
        if let born = (Bundle.main.infoDictionary?["HFTestFlight"] as? String).flatMap({ ISO8601DateFormatter().date(from: $0) }) {
            return Signature(until: born.addingTimeInterval(90 * 86_400), from: born, test: true)
        }
        return Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision").flatMap { try? Data(contentsOf: $0) }.flatMap(read)
    }()
}

/// The project's own list of versions, the same one that AltStore reads.
enum Versions {
    static let source = URL(string: "https://raw.githubusercontent.com/Ding-Ding-Projects/material-hugging-face/iphone-source/altstore.json")!
    static let pages = URL(string: "https://github.com/Ding-Ding-Projects/material-hugging-face/releases")!
    static let mine = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0"

    struct Version: Decodable, Equatable { let version: String; var localizedDescription: String?; var size: Int?; var date: String? }
    private struct Source: Decodable { struct App: Decodable { let versions: [Version] }; let apps: [App] }

    static func newest() async throws -> Version? {
        var ask = URLRequest(url: source, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        ask.setValue("web-control-iphone", forHTTPHeaderField: "User-Agent")
        let (data, _) = try await URLSession(configuration: .ephemeral).data(for: ask)
        return try JSONDecoder().decode(Source.self, from: data).apps.first?.versions.first
    }
    static func isNewer(_ v: String) -> Bool { v.compare(mine, options: .numeric) == .orderedDescending }
}
