import CryptoKit
import Foundation
import Security

/// The session of each web app lives here and nowhere else. It stays on this iPhone and is in no backup.
enum Keychain {
    /// The session itself, the key that may only listen for alerts, and the key that seals what the page remembers.
    enum What: String, CaseIterable { case session, alerts, seal }
    private static let service = "web-control"
    private static func query(_ id: UUID, _ what: What) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: what.rawValue + "/" + id.uuidString]
    }

    @discardableResult
    static func save(_ data: Data, for id: UUID, _ what: What = .session) -> Bool {
        let set: [CFString: Any] = [kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        let done = SecItemUpdate(query(id, what) as CFDictionary, set as CFDictionary)
        if done == errSecSuccess { return true }
        return SecItemAdd(query(id, what).merging(set) { $1 } as CFDictionary, nil) == errSecSuccess
    }

    static func read(_ id: UUID, _ what: What = .session) -> Data? {
        var out: CFTypeRef?
        let ask = query(id, what).merging([kSecReturnData: true, kSecMatchLimit: kSecMatchLimitOne]) { $1 }
        return SecItemCopyMatching(ask as CFDictionary, &out) == errSecSuccess ? out as? Data : nil
    }

    static func forget(_ id: UUID) { What.allCases.forEach { SecItemDelete(query(id, $0) as CFDictionary) } }
    static func forget(_ id: UUID, _ what: What) { SecItemDelete(query(id, what) as CFDictionary) }
    static func key(_ id: UUID) -> String? { read(id, .alerts).map { String(decoding: $0, as: UTF8.self) } }
    static func keep(key: String?, for id: UUID) { if let key { save(Data(key.utf8), for: id, .alerts) } else { forget(id, .alerts) } }

    /// What the page remembers holds half of its session, so it is sealed before it goes to a file.
    static func seal(_ data: Data, for id: UUID) -> Data? {
        var raw = read(id, .seal)
        if raw?.count != 32 { raw = SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }; guard save(raw!, for: id, .seal) else { return nil } }
        return try? AES.GCM.seal(data, using: SymmetricKey(data: raw!)).combined
    }
    static func unseal(_ data: Data, for id: UUID) -> Data? {
        guard let raw = read(id, .seal), raw.count == 32, let box = try? AES.GCM.SealedBox(combined: data) else { return nil }
        return try? AES.GCM.open(box, using: SymmetricKey(data: raw))
    }
    static func forgetAll() { SecItemDelete([kSecClass: kSecClassGenericPassword, kSecAttrService: service] as CFDictionary) }
}

/// The cookies of one web app, in a form that can be kept.
struct Session: Codable {
    struct Cookie: Codable { var name, value, domain, path: String; var expires: Date?; var secure, httpOnly: Bool; var sameSite: String? }
    var cookies: [Cookie]

    init(_ all: [HTTPCookie]) {
        cookies = all.map { Cookie(name: $0.name, value: $0.value, domain: $0.domain, path: $0.path, expires: $0.expiresDate, secure: $0.isSecure, httpOnly: $0.isHTTPOnly, sameSite: $0.sameSitePolicy?.rawValue) }
    }

    /// Cookies that have run out are left behind.
    var live: [HTTPCookie] {
        cookies.filter { ($0.expires ?? .distantFuture) > .now }.compactMap { c in
            var p: [HTTPCookiePropertyKey: Any] = [.name: c.name, .value: c.value, .domain: c.domain, .path: c.path]
            if let e = c.expires { p[.expires] = e }
            if c.secure { p[.secure] = "TRUE" }
            if c.httpOnly { p[HTTPCookiePropertyKey("HttpOnly")] = "TRUE" }
            if let s = c.sameSite { p[.sameSitePolicy] = s }
            return HTTPCookie(properties: p)
        }
    }
    var header: String { live.map { "\($0.name)=\($0.value)" }.joined(separator: "; ") }

    static func kept(_ id: UUID) -> Session? { Keychain.read(id).flatMap { try? JSONDecoder().decode(Session.self, from: $0) } }
    func keep(_ id: UUID) { if cookies.isEmpty { Keychain.forget(id, .session) } else if let d = try? JSONEncoder().encode(self) { Keychain.save(d, for: id) } }
}
