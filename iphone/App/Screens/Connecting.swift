import SwiftUI
import UIKit

struct ConnectView: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    var changing: UUID?
    var first = false
    @State private var link = ""
    @State private var fault: String?
    @FocusState private var typing: Bool

    var body: some View {
        let c = look.colors
        Group {
            VStack(alignment: .leading, spacing: 0) {
                if first { Color.clear.frame(height: 20) } else { BackBar() }
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        if !look.plain { Logo().padding(.top, 20) }
                        Say(changing == nil ? "Your computers, from this iPhone" : "Change the link").type(32, .medium).foregroundStyle(c.onSurface).padding(.top, 24).accessibilityAddTraits(.isHeader)
                        Say("Open Web control in the desktop app and copy its link.").type(16).foregroundStyle(c.onVariant)
                        VStack(alignment: .leading, spacing: 8) {
                            Label3("Link")
                            HStack(spacing: 6) {
                                Icon("link", 20).foregroundStyle(c.onVariant)
                                TextField(text: $link, prompt: Text(verbatim: "https://192.168.1.20:8443")) { Say("Link") }.type(16, mono: true).foregroundStyle(c.onSurface).keyboardType(.URL).textContentType(.URL).autocorrectionDisabled().textInputAutocapitalization(.never).submitLabel(.go).focused($typing).onSubmit(go).padding(.leading, 6).accessibilityIdentifier("link")
                                if link.isEmpty { IconButton(icon: "paste", label: "Paste", size: 20) { if let s = UIPasteboard.general.string { link = s } } } else { IconButton(icon: "close", label: "Clear the link", size: 20) { link = ""; fault = nil; typing = true } }
                            }.padding(.leading, 14).frame(minHeight: 56).background(c.surface, in: RoundedRectangle(cornerRadius: look.plain ? 4 : 14)).overlay(RoundedRectangle(cornerRadius: look.plain ? 4 : 14).strokeBorder(typing ? c.primary : c.outline, lineWidth: typing ? 2 : 1))
                            if let fault { Say(fault).type(14).foregroundStyle(c.error).padding(.horizontal, 4) }
                        }.padding(.top, 60)
                    }.padding(.horizontal, 20).frame(maxWidth: 640).frame(maxWidth: .infinity)
                }.scrollBounceBehavior(.basedOnSize).scrollDismissesKeyboard(.interactively)
                VStack(spacing: 8) {
                    Btn("Connect", act: go)
                    Btn("Where do I find the link?", .tonal) { app.path.append(.demo) }
                }.padding(.horizontal, 20).padding(.vertical, 8).frame(maxWidth: 640).frame(maxWidth: .infinity)
            }
        }.background(alignment: .topTrailing) { if !look.plain { BlobShape(blob: .cookie).fill(c.primaryContainer).frame(width: 430, height: 430).offset(x: 150, y: -190).ignoresSafeArea().accessibilityHidden(true) } }
            .background(c.surface.ignoresSafeArea()).toolbar(.hidden, for: .navigationBar)
            .onAppear { if link.isEmpty, let changing, let s = app.server(changing) { link = s.url.absoluteString } }
    }

    private func go() {
        typing = false; fault = nil
        do {
            let url = try serverAddress(link)
            app.path.append(app.settings.networkExplained ? .looking(url, changing) : .network(url, changing))
        } catch LinkFault.notEncrypted(let text) { app.path.append(.wrong(text)) } catch LinkFault.empty { fault = "Type or paste the link first." } catch { fault = "This does not look like a link." }
    }
}

struct BackBar: View { @Environment(\.dismiss) private var dismiss; var body: some View { HStack { IconButton(icon: "back", label: "Back") { dismiss() }; Spacer() }.padding(.horizontal, 6).frame(minHeight: 56) } }

struct DemoView: View {
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Page3(title: "Where the link is") {
            Rows {
                Row(icon: "devices", title: "On the computer", sub: "Open Material Hugging Face.") { step(1) }
                Row(icon: "dns", title: "Local, Web control", sub: "Press Host it. It takes one press.") { step(2) }
                Row(icon: "wifi", title: "Reachable at home", sub: "Switch it on, so that this iPhone can reach it.") { step(3) }
                Row(icon: "copy", title: "Copy the link", sub: "It starts with https and your computer's address.") { step(4) }
            }
            Card(tone: .soft) { Say("On the same Wi-Fi").type(17, .medium); Say("The iPhone reaches the computer straight through your router. Away from home, use a VPN of your own.").type(14) }
        } foot: { Btn("Enter the link") { dismiss() } }
    }
    private func step(_ n: Int) -> some View { Text("\(n)").type(16, .bold) }
}

/// A large badge, a headline and one sentence.
struct Moment<Content: View>: View {
    @Environment(\.look) private var look
    let icon: String
    var tone = Tone.strong
    var blob: Blob?
    let title: String, text: String?
    @ViewBuilder let content: Content
    var body: some View {
        VStack(spacing: 14) {
            Badge(icon: icon, tone: tone, size: 128, blob: blob)
            Say(title).type(27, .medium).foregroundStyle(look.colors.onSurface).padding(.top, 10)
            if let text { Say(text).type(16).foregroundStyle(look.colors.onVariant) }
            content
        }.multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(.top, 28)
    }
}
extension Moment where Content == EmptyView { init(icon: String, tone: Tone = .strong, blob: Blob? = nil, title: String, text: String?) { self.init(icon: icon, tone: tone, blob: blob, title: title, text: text) { EmptyView() } } }

struct NetworkView: View {
    @EnvironmentObject private var app: AppModel
    let url: URL, changing: UUID?
    var body: some View {
        Page3(title: "") {
            Moment(icon: "lan", title: "iPhone will ask about your network", text: "Your web app runs on a computer at home. Without this yes, iPhone keeps the app from reaching it.")
            Rows {
                Row(icon: "check", title: "Only the address you typed", sub: "The app looks at nothing else on your network")
                Row(icon: "settings", title: "You can change it later", sub: "Settings, Privacy & Security, Local Network")
            }.padding(.top, 8)
        } foot: { Btn("Go on") { app.settings.networkExplained = true; app.path.removeLast(); app.path.append(.looking(url, changing)) } }
    }
}

struct LookingView: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    let url: URL, changing: UUID?
    @State private var fault: Probe.Fault?
    @State private var turn = 0

    var body: some View {
        Page3(title: "Connecting") {
            switch fault {
            case nil:
                VStack(spacing: 20) {
                    Badge(icon: "devices", tone: .strong, size: 128, blob: .cookie)
                    Say("Reaching %@", url.host() ?? "").type(24, .medium).foregroundStyle(look.colors.onSurface).multilineTextAlignment(.center)
                    Wave()
                }.frame(maxWidth: .infinity).padding(.top, 48)
            case .network: Moment(icon: "nowifi", tone: .warm, blob: .puffy, title: "iPhone keeps the app off your network", text: "Open Settings and switch on Local Network for HF Control. Then come back, it goes on by itself.")
            case .notOurs: Moment(icon: "linkoff", tone: .soft, blob: .clover, title: "This is not your web app", text: "Something answers at this address, but it is not Web control. Copy the link again in the desktop app.")
            case .closed: Moment(icon: "devices", tone: .soft, blob: .clover, title: "One step is left on the computer", text: "Web control has no account yet. Register on the computer that hosts it, then try again here.")
            default:
                Moment(icon: "nowifi", tone: .warm, blob: .puffy, title: "Nothing answers there", text: nil)
                Rows {
                    Row(icon: "devices", title: "Is the computer on?", sub: "Web control has to be running on it")
                    Row(icon: "wifi", title: "Same Wi-Fi?", sub: "Away from home you need a VPN of your own")
                    Row(icon: "lan", title: "Is Reachable at home on?", sub: "It is a switch in Web control")
                }
            }
        } foot: {
            if fault == nil { Btn("Cancel", .outline) { dismiss() } } else {
                if fault == .network { Btn("Open Settings", icon: "settings") { if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) } } } else { Btn("Try now", icon: "retry") { again() } }
                Btn("Change the link", .tonal) { dismiss() }
            }
        }
        .task(id: turn) { await ask() }
        .onChange(of: phase) { _, now in if now == .active, fault == .network { again() } }
    }
    private func again() { fault = nil; turn += 1 }

    private func ask() async {
        // The first try after iOS has asked about the network often fails, because the answer comes later than the timeout.
        for round in 0..<2 {
            do {
                let answer = try await Probe().ask(url)
                guard !Task.isCancelled else { return }
                let found = Found(url: url, hash: answer.certificate.hash, until: answer.certificate.until, replaces: changing)
                if answer.certificate.vouched { app.add(url, pin: nil, replaces: changing) } else { app.path.removeLast(); app.path.append(.compare(found)) }
                return
            } catch let f as Probe.Fault {
                if f == .stopped || Task.isCancelled { return }
                if round == 0, f != .notOurs, f != .closed { try? await Task.sleep(for: .seconds(1.5)); continue }
                fault = f; return
            } catch { fault = .noAnswer; return }
        }
    }
}

struct CompareView: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    let found: Found
    var body: some View {
        Page3(title: "Same code?") {
            Say("Look in Web control on your computer, under Home network. It shows this code too.").type(16).foregroundStyle(look.colors.onSurface)
            CodeGrid(hash: found.hash)
            Rows {
                Row(icon: "dns", title: found.url.host() ?? "", sub: word("Port %@", "\(found.url.port ?? 443)"), raw: true)
                Row(icon: "shieldlock", title: found.until.map { word("Good until %@", $0.formatted(date: .long, time: .omitted)) } ?? word("A certificate of its own"), sub: word("Made by the web app itself"), raw: true)
            }
            Say("A different code means that something else answered. Then do not go on.").type(14).foregroundStyle(look.colors.onVariant)
        } foot: {
            Btn("It is the same", icon: "check") { app.add(found.url, pin: found.hash, replaces: found.replaces) }
            Btn("It is different", .outline) { app.path.removeLast(); app.path.append(.different) }
        }
    }
}

struct DifferentView: View {
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        Page3(title: "") { Moment(icon: "bad", tone: .warm, blob: .burst, title: "Good that you looked", text: "Nothing was saved and no password was sent. Another device may be using that address.") } foot: { Btn("Try the link again") { dismiss() } }
    }
}

struct WrongView: View {
    @Environment(\.look) private var look
    @Environment(\.dismiss) private var dismiss
    let link: String
    var body: some View {
        Page3(title: "") {
            Moment(icon: "linkoff", tone: .soft, blob: .clover, title: "This link is not encrypted", text: "Anyone on the network could read your password. Switch on Reachable at home in Web control and use the link that starts with https.") {
                Text(verbatim: String(link.prefix(200))).type(16, .medium, mono: true).padding(.horizontal, 20).padding(.vertical, 16).frame(maxWidth: .infinity, alignment: .leading).background(look.colors.low, in: RoundedRectangle(cornerRadius: 28))
            }
        } foot: { Btn("Change the link") { dismiss() } }
    }
}
