import CryptoKit
import Foundation
import Security

/// What is known about the certificate that a web app showed.
struct Certificate: Equatable {
    /// SHA-256 of its public key. The key stays when the web app writes its certificate anew, once a year or for a new address.
    let hash: Data
    let until: Date?
    /// A public authority vouches for it and it belongs to this address.
    let vouched: Bool

    init?(_ trust: SecTrust) {
        guard let leaf = (SecTrustCopyCertificateChain(trust) as? [SecCertificate])?.first else { return nil }
        guard let key = publicKey(SecCertificateCopyData(leaf) as Data) else { return nil }
        hash = Data(SHA256.hash(data: key))
        if #available(iOS 18, *) { until = SecCertificateCopyNotValidAfterDate(leaf) as Date? } else { until = nil }
        vouched = SecTrustEvaluateWithError(trust, nil)
    }
}

/// The public key of a certificate, together with its kind (SubjectPublicKeyInfo), cut out of the DER form.
func publicKey(_ certificate: Data) -> Data? {
    let b = [UInt8](certificate)
    /// Where the part at `at` has its content, and where it ends.
    func part(_ at: Int) -> (inside: Int, end: Int)? {
        guard at + 1 < b.count else { return nil }
        var length = Int(b[at + 1]), inside = at + 2
        if length > 127 {
            let n = length & 127; guard n > 0, n < 5, inside + n <= b.count else { return nil }
            length = b[inside..<inside + n].reduce(0) { $0 << 8 | Int($1) }; inside += n
        }
        return inside + length <= b.count ? (inside, inside + length) : nil
    }
    guard let whole = part(0), let body = part(whole.inside) else { return nil }
    var at = body.inside
    if at < b.count, b[at] == 0xa0 { guard let version = part(at) else { return nil }; at = version.end }
    // Number, kind of signature, maker, dates, owner. Then comes the key.
    for _ in 0..<5 { guard at < body.end, let p = part(at) else { return nil }; at = p.end }
    guard at < body.end, let key = part(at), key.end <= body.end else { return nil }
    return Data(b[at..<key.end])
}

/// The code that people compare: the first 15 bytes of the SHA-256, in letters that are not mistaken for each other.
func compareCode(_ hash: Data) -> [String] {
    let letters = Array("0123456789ABCDEFGHJKMNPQRSTVWXYZ")
    var out = "", bits = 0, held = 0
    for byte in hash.prefix(15) {
        held = (held << 8) | Int(byte); bits += 8
        while bits >= 5 { bits -= 5; out.append(letters[(held >> bits) & 31]) }
        held &= (1 << bits) - 1
    }
    return stride(from: 0, to: out.count, by: 4).map { String(out.dropFirst($0).prefix(4)) }
}

enum Verdict { case fine, changed(Certificate), none }

/// The one place that decides whether a connection may go on.
func verdict(_ trust: SecTrust?, pin: Data?) -> Verdict {
    guard let trust, let shown = Certificate(trust) else { return .none }
    if let pin { return shown.hash == pin ? .fine : .changed(shown) }
    return shown.vouched ? .fine : .changed(shown)
}
