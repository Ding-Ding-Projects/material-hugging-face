import Foundation

/// One web app that this iPhone knows.
struct Server: Codable, Identifiable, Equatable {
    var id = UUID()
    var name: String
    /// Scheme, host and port only.
    var url: URL
    /// SHA-256 of the certificate that the person compared. Nil when a public authority vouches for it.
    var pin: Data?
    var alerts = true
    var seen: Date?
    /// The last alert that was shown, so nothing is told twice.
    var lastAlert: String?

    var host: String { url.host() ?? url.absoluteString }
    var place: String { url.port.map { "\(host):\($0)" } ?? host }
    func page(_ fragment: String = "") -> URL { URL(string: url.absoluteString + "/" + (fragment.hasPrefix("#") ? fragment : "")) ?? url }
    func path(_ path: String) -> URL { url.appending(path: path) }

    /// Same scheme, host and port.
    func owns(_ other: URL?) -> Bool {
        guard let other else { return false }
        return other.scheme?.lowercased() == "https" && other.host()?.lowercased() == host.lowercased() && (other.port ?? 443) == (url.port ?? 443)
    }
}

enum LinkFault: Error, Equatable { case empty, unclear, notEncrypted(String) }

/// Turns what was pasted into the address of a web app. Only https is taken: anyone on the network could read a password otherwise.
func serverAddress(_ typed: String) throws -> URL {
    var text = typed.trimmingCharacters(in: .whitespacesAndNewlines)
    if text.isEmpty { throw LinkFault.empty }
    if !text.contains("://") { text = "https://" + text }
    guard let parts = URLComponents(string: text), let host = parts.host, !host.isEmpty, parts.user == nil, parts.password == nil else { throw LinkFault.unclear }
    if parts.scheme?.lowercased() == "http" { throw LinkFault.notEncrypted(text) }
    guard parts.scheme?.lowercased() == "https" else { throw LinkFault.unclear }
    var clean = URLComponents(); clean.scheme = "https"; clean.host = host; clean.port = parts.port
    guard let url = clean.url else { throw LinkFault.unclear }
    return url
}
