import SwiftUI
import UIKit
import WebKit

/// The page of one web app, with everything around it: the certificate check, the session, downloads and the bridge.
@MainActor
final class PageModel: NSObject, ObservableObject {
    enum Phase: Equatable { case loading, ready, gone(Date), network, changed(Data) }
    struct Pressed: Identifiable, Equatable { let id = UUID(); let url: URL; let image: Bool }
    struct Loading: Identifiable, Equatable { let id = UUID(); var name: String; var got: Int64 = 0; var all: Int64 = 0 }

    let id: UUID
    @Published private(set) var phase = Phase.loading
    @Published private(set) var hasMenu = false
    /// The page has handed over the key for alerts, so somebody is signed in.
    @Published private(set) var signedIn = false
    @Published private(set) var paper: Color?
    @Published private(set) var paperIsDark: Bool?
    @Published private(set) var downloads: [Loading] = []
    @Published var pressed: Pressed?
    @Published var askedMenu = false

    private(set) var web: WKWebView!
    private unowned let app: AppModel
    private let saved: URL
    private var refused: Data?
    private var tries = 0
    private var retry: Task<Void, Never>?
    private var works: [ObjectIdentifier: (Loading.ID, WKDownload, URL, NSKeyValueObservation)] = [:]
    private var target: String?
    private var server: Server { app.server(id)! }

    init(_ server: Server, app: AppModel, saved: URL) {
        id = server.id; self.app = app; self.saved = saved
        super.init()
        let setup = WKWebViewConfiguration()
        // Nothing of the page is written to the disk by the browser part: the session goes to the Keychain, and what the
        // page remembers goes to one protected file of ours.
        setup.websiteDataStore = .nonPersistent()
        setup.allowsInlineMediaPlayback = true
        setup.applicationNameForUserAgent = "MaterialHuggingFacePhone/\(Versions.mine) (iPhone)"
        setup.userContentController.addUserScript(WKUserScript(source: Bridge.script(origin: server.url, kept: (try? Data(contentsOf: saved)).flatMap { Keychain.unseal($0, for: server.id) }), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        setup.userContentController.add(Weak(self), name: "hf")
        web = WKWebView(frame: .zero, configuration: setup)
        web.navigationDelegate = self; web.uiDelegate = self
        web.allowsBackForwardNavigationGestures = true
        web.allowsLinkPreview = false
        web.isOpaque = false; web.backgroundColor = .clear; web.scrollView.backgroundColor = .clear
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.accessibilityIdentifier = "page"
        #if DEBUG
        web.isInspectable = true
        #endif
        Task {
            for cookie in Session.kept(id)?.live ?? [] { await jar.setCookie(cookie) }
            jar.add(self)
            load()
        }
    }

    private var jar: WKHTTPCookieStore { web.configuration.websiteDataStore.httpCookieStore }

    func load() {
        retry?.cancel(); retry = nil; refused = nil
        guard app.server(id) != nil else { return }
        if phase != .ready { phase = .loading }
        web.load(URLRequest(url: server.page(target ?? ""), timeoutInterval: 15)); target = nil
    }

    func again() { tries = 0; if phase == .ready { web.reload() } else { load() } }

    /// Opens one place of the page, for example the step that an alert was about.
    func go(_ fragment: String) {
        guard phase == .ready else { target = fragment; return load() }
        web.evaluateJavaScript("location.hash = \(Bridge.quote(fragment))")
    }

    func close() { retry?.cancel(); works.values.forEach { $0.1.cancel { _ in } }; web.stopLoading(); web.configuration.userContentController.removeAllScriptMessageHandlers(); web.navigationDelegate = nil; web.uiDelegate = nil }

    /// Before the app goes to sleep: what the page remembers is written down.
    func rest() { keepSession(); web.evaluateJavaScript("window.__hfKeep && window.__hfKeep()") }

    func tell(_ look: LookNow) {
        guard app.settings.paintPage else { return }
        let words = "{seed:\(Bridge.quote(look.settings.seed.hex)),dark:\(look.dark),plain:\(look.settings.plain),lang:\(Bridge.quote(look.settings.words.rawValue))}"
        web.evaluateJavaScript("window.dispatchEvent(new CustomEvent('hf-phone',{detail:{look:\(words)}}))")
    }

    private func keepSession() {
        Task {
            let mine = await jar.allCookies().filter { $0.domain.trimmingCharacters(in: ["."]).lowercased() == server.host.lowercased() }
            let session = Session(mine)
            if session.header != (Session.kept(id)?.header ?? "") { session.keep(id) }
        }
    }

    private func failed(_ error: Error) {
        let e = error as NSError
        if e.domain == NSURLErrorDomain, e.code == NSURLErrorCancelled, refused == nil { return }
        if e.domain == "WebKitErrorDomain", e.code == 102 || e.code == 204 { return }
        if let hash = refused { refused = nil; phase = .changed(hash); app.note(word("Another certificate answered. Nothing was sent.")); return }
        if networkIsOff(error) { phase = .network; return }
        if tries == 0 { app.note(word("%@ stopped answering", server.name)) }
        tries += 1
        let wait = min(60, 4 * pow(2, Double(min(tries, 5) - 1)))
        phase = .gone(.now.addingTimeInterval(wait))
        retry?.cancel()
        retry = Task { [weak self] in
            try? await Task.sleep(for: .seconds(wait))
            if !Task.isCancelled { self?.load() }
        }
    }

    func save(_ url: URL) {
        Task { let work = await web.startDownload(using: URLRequest(url: url)); work.delegate = self }
    }
    func leftSession() { signedIn = false }
    func stop(_ item: Loading) { if let (key, value) = works.first(where: { $0.value.0 == item.id }) { value.1.cancel { _ in }; finish(key) } }
    private func finish(_ key: ObjectIdentifier) { if let v = works.removeValue(forKey: key) { downloads.removeAll { $0.id == v.0 } } }

    fileprivate func heard(_ message: [String: Any]) {
        switch message["do"] as? String {
        case "ready":
            if let text = message["value"] as? String, let o = Bridge.object(text) { hasMenu = o["menu"] as? Bool ?? false }
        case "key":
            if let key = message["value"] as? String, (20...200).contains(key.count), key.allSatisfy({ $0.isASCII && !$0.isWhitespace }) { signedIn = true; keepSession(); app.gotKey(key, id) }
        case "open": if message["value"] as? String == "menu" { askedMenu = true }
        case "look":
            if let text = message["value"] as? String, let o = Bridge.object(text) {
                paperIsDark = o["dark"] as? Bool
                if let c = o["colour"] as? String, c.count == 7, c.hasPrefix("#"), let hex = UInt32(c.dropFirst(), radix: 16) { paper = Color(hex: hex) }
            }
        case "press": if let s = message["value"] as? String, let url = URL(string: s), url.scheme == "https" || url.scheme == "blob" { pressed = Pressed(url: url, image: true) }
        case "keep":
            if let text = message["value"] as? String, text.utf8.count < 4_000_000 { try? Keychain.seal(Data(text.utf8), for: id)?.write(to: saved, options: [.atomic, .completeFileProtection]) }
        default: break
        }
    }
}

/// The page's way to the iPhone. It exists only on the web app's own address.
enum Bridge {
    static func quote(_ s: String) -> String { String(decoding: (try? JSONEncoder().encode(s)) ?? Data("\"\"".utf8), as: UTF8.self).replacingOccurrences(of: "\u{2028}", with: "\\u2028").replacingOccurrences(of: "\u{2029}", with: "\\u2029") }
    static func object(_ s: String) -> [String: Any]? { try? JSONSerialization.jsonObject(with: Data(s.utf8)) as? [String: Any] }

    static func script(origin: URL, kept: Data?) -> String {
        let old = kept.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: String] }.flatMap { try? JSONSerialization.data(withJSONObject: $0) }.map { String(decoding: $0, as: UTF8.self) } ?? "{}"
        return """
        (() => {
          if (location.protocol !== 'https:' || location.host !== \(quote(origin.host()! + (origin.port.map { $0 == 443 ? "" : ":\($0)" } ?? "")))) return;
          const say = (what, value) => window.webkit.messageHandlers.hf.postMessage({ do: what, value: String(value) });
          Object.defineProperty(window, 'hfPhone', { value: Object.freeze({ kind: 'iphone', ready: (v) => say('ready', v), open: (v) => say('open', v), look: (v) => say('look', v), key: (v) => say('key', v) }) });
          const old = JSON.parse(\(quote(old)));
          try { for (const k in old) if (localStorage.getItem(k) === null) localStorage.setItem(k, old[k]); } catch {}
          let last = '';
          const keep = () => { try { const now = JSON.stringify({ ...localStorage }); if (now !== last) { last = now; say('keep', now); } } catch {} };
          Object.defineProperty(window, '__hfKeep', { value: keep });
          addEventListener('pagehide', keep); setInterval(keep, 15000);
          let timer = 0;
          const off = () => clearTimeout(timer);
          addEventListener('touchstart', (e) => { off(); const i = e.target.closest && e.target.closest('img'); if (i && e.touches.length === 1 && !e.target.closest('a')) timer = setTimeout(() => say('press', i.currentSrc || i.src), 550); }, { passive: true });
          for (const n of ['touchend', 'touchmove', 'touchcancel']) addEventListener(n, off, { passive: true });
        })();
        """
    }
}

/// The page's controller would hold its handler forever otherwise.
private final class Weak: NSObject, WKScriptMessageHandler {
    weak var page: PageModel?
    init(_ page: PageModel) { self.page = page }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any] else { return }
        let o = message.frameInfo.securityOrigin
        guard let page, let server = page.owner, o.protocol == "https", o.host.lowercased() == server.host.lowercased(), (o.port == 0 ? 443 : o.port) == (server.url.port ?? 443) else { return }
        page.heard(body)
    }
}
extension PageModel { fileprivate var owner: Server? { app.server(id) } }

extension PageModel: WKHTTPCookieStoreObserver {
    nonisolated func cookiesDidChange(in store: WKHTTPCookieStore) { Task { @MainActor in keepSession() } }
}

extension PageModel: WKNavigationDelegate {
    func webView(_ webView: WKWebView, didReceive challenge: URLAuthenticationChallenge, completionHandler: @escaping @MainActor @Sendable (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) { check(challenge, completionHandler) }

    private func check(_ challenge: URLAuthenticationChallenge, _ done: @escaping @MainActor @Sendable (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        let space = challenge.protectionSpace
        guard space.authenticationMethod == NSURLAuthenticationMethodServerTrust else { return done(.rejectProtectionSpace, nil) }
        // Only the web app itself is spoken to. The page has no business anywhere else.
        guard let owner, space.host.lowercased() == owner.host.lowercased(), space.port == (owner.url.port ?? 443) else { return done(.cancelAuthenticationChallenge, nil) }
        switch verdict(space.serverTrust, pin: owner.pin) {
        case .fine: done(.useCredential, URLCredential(trust: space.serverTrust!))
        case .changed(let shown): refused = shown.hash; done(.cancelAuthenticationChallenge, nil)
        case .none: done(.cancelAuthenticationChallenge, nil)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, let owner else { return decisionHandler(.cancel) }
        if action.shouldPerformDownload { return decisionHandler(owner.owns(url) || url.scheme == "blob" || url.scheme == "data" ? .download : .cancel) }
        if owner.owns(url) || url.absoluteString == "about:blank" || (url.scheme == "blob" && action.targetFrame?.isMainFrame == false) { return decisionHandler(.allow) }
        decisionHandler(.cancel)
        if action.navigationType == .linkActivated { outside(url) }
    }

    private func outside(_ url: URL) { if ["https", "http", "mailto", "altstore", "altstore-classic"].contains(url.scheme?.lowercased() ?? "") { UIApplication.shared.open(url) } }

    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping @MainActor @Sendable (WKNavigationResponsePolicy) -> Void) {
        let http = response.response as? HTTPURLResponse
        if http?.value(forHTTPHeaderField: "Content-Disposition")?.lowercased().hasPrefix("attachment") == true || !response.canShowMIMEType { return decisionHandler(.download) }
        if response.isForMainFrame, let code = http?.statusCode, code >= 502, code <= 504 { decisionHandler(.cancel); failed(URLError(.badServerResponse)); return }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        tries = 0; phase = .ready
        app.change(id) { $0.seen = .now }
        keepSession()
        tell(LookNow(app.settings, system: webView.traitCollection.userInterfaceStyle == .dark ? .dark : .light))
    }
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) { hasMenu = false; signedIn = false }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }
}

extension PageModel: WKUIDelegate {
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { if owner?.owns(url) == true { webView.load(action.request) } else { outside(url) } }
        return nil
    }

    /// Links get our own menu, with the search bar in it.
    func webView(_ webView: WKWebView, contextMenuConfigurationForElement info: WKContextMenuElementInfo, completionHandler: @escaping @MainActor @Sendable (UIContextMenuConfiguration?) -> Void) {
        completionHandler(nil)
        if let url = info.linkURL { UIImpactFeedbackGenerator(style: .medium).impactOccurred(); pressed = Pressed(url: url, image: false) }
    }

    private func box(_ text: String, _ build: (UIAlertController) -> Void) {
        let box = UIAlertController(title: app.server(id)?.name, message: String(text.prefix(1000)), preferredStyle: .alert); build(box)
        var top = web.window?.rootViewController
        while let next = top?.presentedViewController { top = next }
        if let top { top.present(box, animated: true) }
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable () -> Void) {
        guard web.window != nil else { return completionHandler() }
        box(message) { $0.addAction(UIAlertAction(title: word("Good"), style: .default) { _ in completionHandler() }) }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable (Bool) -> Void) {
        guard web.window != nil else { return completionHandler(false) }
        box(message) { $0.addAction(UIAlertAction(title: word("No"), style: .cancel) { _ in completionHandler(false) }); $0.addAction(UIAlertAction(title: word("Yes"), style: .default) { _ in completionHandler(true) }) }
    }
    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable (String?) -> Void) {
        guard web.window != nil else { return completionHandler(nil) }
        box(prompt) { b in
            b.addTextField { $0.text = defaultText }
            b.addAction(UIAlertAction(title: word("Cancel"), style: .cancel) { _ in completionHandler(nil) })
            b.addAction(UIAlertAction(title: word("Good"), style: .default) { [weak b] _ in completionHandler(b?.textFields?.first?.text ?? "") })
        }
    }
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping @MainActor @Sendable (WKPermissionDecision) -> Void) {
        decisionHandler(origin.host.lowercased() == owner?.host.lowercased() ? .prompt : .deny)
    }
}

extension PageModel: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping @MainActor @Sendable (URL?) -> Void) {
        let place = SavedFiles.place(suggestedFilename), item = Loading(name: place.lastPathComponent, all: max(0, response.expectedContentLength)), key = ObjectIdentifier(download)
        downloads.append(item)
        let watch = download.progress.observe(\.completedUnitCount) { [weak self] p, _ in
            let got = p.completedUnitCount, all = p.totalUnitCount
            Task { @MainActor [weak self] in if let self, let i = self.downloads.firstIndex(where: { $0.id == item.id }) { self.downloads[i].got = got; if all > 0 { self.downloads[i].all = all } } }
        }
        works[key] = (item.id, download, place, watch)
        completionHandler(place)
    }
    func downloadDidFinish(_ download: WKDownload) {
        let key = ObjectIdentifier(download), name = works[key]?.2.lastPathComponent ?? ""
        finish(key); app.snack = word("%@ is saved", name); app.note(word("%@ is saved", name))
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        let key = ObjectIdentifier(download)
        if let half = works[key]?.2 { try? FileManager.default.removeItem(at: half) }
        finish(key)
        if (error as? URLError)?.code != .cancelled { app.snack = word("The file did not arrive completely, so it was not kept.") }
    }
    func download(_ download: WKDownload, didReceive challenge: URLAuthenticationChallenge, completionHandler: @escaping @MainActor @Sendable (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) { check(challenge, completionHandler) }
}

struct WebPage: UIViewRepresentable {
    let page: PageModel
    func makeUIView(context: Context) -> UIView { let holder = UIView(); hold(holder); return holder }
    func updateUIView(_ holder: UIView, context: Context) { if page.web.superview !== holder { hold(holder) } }
    private func hold(_ holder: UIView) {
        holder.subviews.forEach { $0.removeFromSuperview() }
        page.web.frame = holder.bounds; page.web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        holder.addSubview(page.web)
    }
}
