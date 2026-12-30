import Foundation

/// The first visit: who answers at this address, and with which certificate. Nothing about the person is sent.
final class Probe: NSObject, URLSessionDelegate, URLSessionTaskDelegate {
    struct Answer: Equatable { let certificate: Certificate }
    enum Fault: Error, Equatable { case noAnswer, network, notOurs, closed, stopped }
    private struct App: Decodable { let app: String }

    private var seen: Certificate?
    private var session: URLSession?

    func ask(_ address: URL) async throws -> Answer {
        let quiet = URLSessionConfiguration.ephemeral
        quiet.timeoutIntervalForRequest = 8; quiet.httpCookieAcceptPolicy = .never; quiet.httpShouldSetCookies = false; quiet.urlCache = nil
        let session = URLSession(configuration: quiet, delegate: self, delegateQueue: nil)
        self.session = session
        defer { session.finishTasksAndInvalidate() }
        do {
            let (data, answer) = try await session.data(from: address.appending(path: "app.json"))
            guard let seen else { throw Fault.noAnswer }
            // Until somebody registered on the hosting computer, the door to the network says so and nothing else.
            if (answer as? HTTPURLResponse)?.statusCode == 503, String(decoding: data.prefix(200), as: UTF8.self).contains("no owner yet") { throw Fault.closed }
            guard (answer as? HTTPURLResponse)?.statusCode == 200, data.count < 10_000, let app = try? JSONDecoder().decode(App.self, from: data), app.app == "material-hugging-face-web-control" else { throw Fault.notOurs }
            return Answer(certificate: seen)
        } catch let fault as Fault { throw fault } catch {
            if (error as? URLError)?.code == .cancelled || error is CancellationError { throw Fault.stopped }
            throw networkIsOff(error) ? Fault.network : Fault.noAnswer
        }
    }

    // The certificate is only read here. It counts once the person has compared it.
    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge) async -> (URLSession.AuthChallengeDisposition, URLCredential?) {
        guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust, let trust = challenge.protectionSpace.serverTrust else { return (.performDefaultHandling, nil) }
        seen = Certificate(trust)
        return (.useCredential, URLCredential(trust: trust))
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest) async -> URLRequest? { nil }
}

/// iOS says it in passing when the person has not let the app onto the home network.
func networkIsOff(_ error: Error) -> Bool {
    let e = error as NSError
    return "\(e.userInfo)".localizedCaseInsensitiveContains("local network prohibited")
}
