import SwiftUI
import UIKit
import UserNotifications

struct SettingsView: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    @State private var find = Finder()
    @State private var forget = false
    var body: some View {
        Page3(title: "App settings") {
            Find(hint: "Search settings", find: $find)
            Rows {
                line("dns", "Your web apps", word("%@ remembered", "\(app.servers.count)"), .servers)
                line("bellon", "Alerts", word("While the app is open"), .alerts)
                line("face", "Lock", word(app.settings.lock ? "On" : "Off"), .lockSet)
                line("palette", "Look", word(app.settings.plain ? "Plain mode" : app.settings.seed.name), .look)
                line("translate", "Language", app.settings.words.name, .words)
            }
            Rows {
                line("hour", "Opens until", app.signature.map { $0.until.formatted(date: .long, time: .omitted) } ?? word("Not known for this copy"), .renew, .strong)
                line("store", "Version", Versions.mine, .update)
                if find.fits("Forget everything", word("Forget everything on this iPhone")) { Row(icon: "trash", title: "Forget everything on this iPhone", sub: "Links, sessions and settings", tone: .warm, act: { forget = true }) { Next() } }
            }
        }.sheet(isPresented: $forget) { ForgetSheet().dressed(look) }
    }
    @ViewBuilder private func line(_ icon: String, _ title: String, _ sub: String, _ to: Screen, _ tone: Tone = .soft) -> some View {
        if find.fits(title, word(title), sub) { Row(icon: icon, title: word(title), sub: sub, tone: tone, raw: true, act: { app.path.append(to) }) { Next() }.accessibilityIdentifier(title) }
    }
}
extension Seed { var hex: String { switch self { case .blue: "#2155cd"; case .marigold: "#f7be36"; case .jade: "#57dcb7"; case .coral: "#ffb5a1" } }
    var name: String { switch self { case .blue: "Blue"; case .marigold: "Marigold"; case .jade: "Jade"; case .coral: "Coral" } } }
extension Words { var name: String { switch self { case .en: "English"; case .yue: "廣東話"; case .both: "廣東話 + English" } } }

/// Needs a hold, so no slip of the thumb does it.
private struct ForgetSheet: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    @Environment(\.dismiss) private var dismiss
    @State private var held = 0.0
    @State private var timer: Timer?
    var body: some View {
        let c = look.colors
        Below {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 16) { Badge(icon: "trash", tone: .warm, size: 64, blob: .burst); Say("Forget everything on this iPhone?").type(23, .medium) }
                Say("%@ web apps, their certificates, your sessions, saved files and these settings. Your computers stay as they are.", "\(app.servers.count)").type(15)
                ZStack {
                    RoundedRectangle(cornerRadius: look.plain ? 4 : 28).fill(c.errorContainer)
                    GeometryReader { g in Rectangle().fill(c.error.opacity(0.35)).frame(width: g.size.width * held) }.clipShape(RoundedRectangle(cornerRadius: look.plain ? 4 : 28))
                    Say("Hold to forget").type(16, .medium).foregroundStyle(c.onErrorContainer)
                }.frame(height: 56).contentShape(Rectangle())
                    .gesture(DragGesture(minimumDistance: 0).onChanged { _ in start() }.onEnded { _ in stop() })
                    .accessibilityElement(children: .combine).accessibilityAddTraits(.isButton).accessibilityAction { app.forgetEverything(); dismiss() }.accessibilityIdentifier("hold to forget")
                Btn("Keep it", .tonal) { dismiss() }
            }.foregroundStyle(c.onSurface).padding(.horizontal, 24)
        }.onDisappear(perform: stop)
    }
    private func start() {
        guard timer == nil else { return }
        timer = Timer.scheduledTimer(withTimeInterval: 0.03, repeats: true) { _ in
            Task { @MainActor in held = min(1, held + 0.03 / 1.6); if held >= 1, timer != nil { stop(); app.forgetEverything(); dismiss() } }
        }
    }
    private func stop() { timer?.invalidate(); timer = nil; withAnimation { held = 0 } }
}

struct AlertsView: View {
    @EnvironmentObject private var app: AppModel
    @State private var allowed = UNAuthorizationStatus.notDetermined
    @Environment(\.scenePhase) private var phase
    var body: some View {
        Page3(title: "Alerts") {
            if allowed == .denied {
                Card(tone: .warm) { Say("iPhone keeps this app's alerts away").type(17, .medium); Say("They are switched off in Settings.").type(14); Btn("Open Settings", icon: "settings", small: true) { if let u = URL(string: UIApplication.openNotificationSettingsURLString) { UIApplication.shared.open(u) } } }
            }
            Rows {
                if let s = app.server {
                    Row(icon: "bellon", title: word("Alerts from %@", s.name), sub: word("While the app is open"), tone: .strong, raw: true) { Toggle3(label: "Alerts", on: Binding(get: { s.alerts }, set: { on in app.change(s.id) { $0.alerts = on }; app.listen(); if on { Task { _ = await Bell.shared.ask(); await read() } } })) }
                }
                Row(icon: "radar", title: "Look now and then", sub: "iPhone picks the moment, often hours apart") { Toggle3(label: "Look now and then", on: $app.settings.glance) }
            }
            Label3("Tell me when")
            Rows {
                Row(title: "A coding agent asks for a yes", sub: "With sound") { Toggle3(label: "A coding agent asks for a yes", on: $app.settings.asks) }
                Row(title: "A coding agent is finished", sub: "Silent") { Toggle3(label: "A coding agent is finished", on: $app.settings.finished) }
                Row(title: "Something failed", sub: "With sound") { Toggle3(label: "Something failed", on: $app.settings.failed) }
                Row(title: "A download is done", sub: "Silent") { Toggle3(label: "A download is done", on: $app.settings.downloads) }
            }
            Rows { Row(icon: "eyeoff", title: "Hide the words", sub: "An alert only says that something waits") { Toggle3(label: "Hide the words", on: $app.settings.hideWords) } }
            Card(tone: .soft) { Say("Closed means quiet").type(17, .medium); Say("iPhone stops an app soon after you leave it. An alert at once, with the app closed, would need Apple's push service and a paid membership.").type(14) }
        } foot: { Btn("Send a test alert", .tonal) { app.testAlert(); Task { try? await Task.sleep(for: .seconds(1)); await read() } } }
            .task { await read() }.onChange(of: phase) { _, _ in Task { await read() } }
    }
    private func read() async { allowed = await Bell.shared.allowed() }
}

struct LockSetView: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    private static let after = [Choice(value: 0, title: "At once"), Choice(value: 60, title: "1 minute", sub: "away from the app"), Choice(value: 300, title: "5 minutes"), Choice(value: 900, title: "15 minutes"), Choice(value: -1, title: "When the iPhone locks")]
    var body: some View {
        Page3(title: "Lock") {
            Rows { Row(icon: "face", title: "Ask before opening", sub: "Face ID, Touch ID or the iPhone's code", tone: .strong) { Toggle3(label: "Ask before opening", on: Binding(get: { app.settings.lock }, set: { on in Task { await app.setLock(on) } })) } }
            if app.settings.lock { Pick(label: "Lock after", icon: "clock", choices: Self.after, value: $app.settings.lockAfter) }
            Rows { Row(icon: "eyeoff", title: "Hide in the app switcher", sub: "Shows only the name of the app") { Toggle3(label: "Hide in the app switcher", on: $app.settings.hide) } }
            Card {
                Say("What the iPhone keeps").type(17, .medium)
                fact("Your password", "Never"); fact("Your session", "In the Keychain"); fact("Certificates", "The ones you compared")
            }
        }
    }
    private func fact(_ a: String, _ b: String) -> some View { HStack(alignment: .top) { Say(a).type(15).foregroundStyle(look.colors.onVariant); Spacer(); Say(b).type(15, .semibold).multilineTextAlignment(.trailing) } }
}

struct LockedView: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    var asks = true
    var body: some View {
        let c = look.colors
        ZStack {
            c.surface.ignoresSafeArea()
            if !look.plain { BlobShape(blob: .cookie).fill(c.primaryContainer).frame(width: 600, height: 600).offset(y: -20).accessibilityHidden(true) }
            VStack(spacing: 20) {
                Spacer()
                Logo(size: 88)
                if asks {
                    Say("Locked").type(32, .medium).foregroundStyle(c.onSurface).accessibilityIdentifier("locked")
                    Button { Task { await app.unlock() } } label: { Icon("face", 56).foregroundStyle(c.onPrimary).frame(width: 104, height: 104).background(c.primary, in: RoundedRectangle(cornerRadius: look.plain ? 4 : 36)) }.buttonStyle(Press()).padding(.top, 28).accessibilityLabel(word("Open")).accessibilityIdentifier("unlock")
                } else { Text(verbatim: "HF Control").type(24, .medium).foregroundStyle(c.onSurface) }
                Spacer()
            }
        }.task { if asks { await app.unlock() } }
    }
}

struct LookView: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    var body: some View {
        let c = look.colors
        Page3(title: "Look") {
            Label3("Colours")
            HStack(spacing: 8) {
                ForEach(Seed.allCases, id: \.self) { s in
                    let p = Palette.of(s, dark: look.dark), on = app.settings.seed == s
                    Button { app.settings.seed = s } label: {
                        VStack(spacing: 8) {
                            ZStack { Circle().fill(p.primary); Circle().trim(from: 0.25, to: 0.5).fill(p.tertiary); Circle().trim(from: 0, to: 0.25).fill(p.secondaryContainer) }.frame(width: 48, height: 48)
                            Say(s.name).type(13, .medium).lineLimit(2).minimumScaleFactor(0.8)
                        }.foregroundStyle(on ? c.onSecondaryContainer : c.onSurface).padding(.vertical, 14).frame(maxWidth: .infinity).background(on ? c.secondaryContainer : c.low, in: RoundedRectangle(cornerRadius: look.plain ? 4 : 22)).overlay { if on { RoundedRectangle(cornerRadius: look.plain ? 4 : 22).strokeBorder(c.primary, lineWidth: 2) } }
                    }.buttonStyle(Press()).accessibilityAddTraits(on ? .isSelected : []).accessibilityIdentifier(s.name)
                }
            }
            Label3("Light")
            HStack(spacing: 4) {
                ForEach([(Light.phone, "iPhone", "phone"), (.light, "Light", "sun"), (.dark, "Dark", "dark")], id: \.0) { l, name, icon in
                    let on = app.settings.light == l
                    Button { app.settings.light = l } label: {
                        HStack(spacing: 8) { Icon(on ? "check" : icon, 18); Say(name).type(15, .medium) }.foregroundStyle(on ? c.onSecondaryContainer : c.onSurface).frame(maxWidth: .infinity, minHeight: 48).background(on ? c.secondaryContainer : c.low, in: RoundedRectangle(cornerRadius: look.plain ? 4 : on ? 24 : 10))
                    }.buttonStyle(Press()).accessibilityAddTraits(on ? .isSelected : []).accessibilityIdentifier("light \(name)")
                }
            }
            Rows {
                Row(title: "Move with me", sub: "Parts spring a little when you press them") { Toggle3(label: "Move with me", on: $app.settings.motion) }
                Row(title: "Plain mode", sub: "iPhone's own plain parts, no motion, less memory") { Toggle3(label: "Plain mode", on: $app.settings.plain) }
                Row(title: "Give the page these colours too", sub: "When the web app can") { Toggle3(label: "Give the page these colours too", on: $app.settings.paintPage) }
            }
        }
    }
}

struct WordsView: View {
    @EnvironmentObject private var app: AppModel
    var body: some View {
        Page3(title: "Language") {
            Pick(label: "Words on the screen", icon: "translate", choices: [Choice(value: Words.en, title: "English"), Choice(value: .yue, title: "廣東話", sub: "Cantonese"), Choice(value: .both, title: "Both", sub: "Cantonese on top, English below")], value: $app.settings.words)
            Card { Say("Same code?").type(20, .medium); Say("Look in Web control on your computer, under Home network. It shows this code too.").type(15) }
        }
    }
}

struct RenewView: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    var body: some View {
        Page3(title: "Opens until") {
            if let s = app.signature {
                let months = s.days / 30
                Card(tone: nil) {
                    HStack(spacing: 18) {
                        Ring(part: s.part, text: "\(s.paid ? months : s.days)")
                        VStack(alignment: .leading, spacing: 4) { Say(s.paid ? "%@ months left" : "%@ days left", "\(s.paid ? months : s.days)").type(25, .medium); Text(s.until.formatted(date: .complete, time: .shortened)).type(14) }
                    }.foregroundStyle(look.colors.onPrimaryContainer).padding(20).padding(.vertical, 4).frame(maxWidth: .infinity, alignment: .leading).background(look.colors.primaryContainer, in: RoundedRectangle(cornerRadius: look.plain ? 0 : 20)).padding(-20)
                }
                Rows {
                    if s.test { Row(icon: "renew", title: "A new version starts a new 90 days", sub: "TestFlight puts it on by itself, if you let it") } else if s.paid { Row(icon: "renew", title: "GitHub signs the next version", sub: "Each one starts a new year") } else { Row(icon: "renew", title: "AltStore renews it by itself", sub: "While AltServer runs on a computer in the same Wi-Fi") }
                    Row(icon: "bellon", title: s.test ? "Remind me a week before" : s.paid ? "Remind me a month before" : "Remind me 2 days before", sub: "Also while the app is closed") { Toggle3(label: "Remind me", on: $app.settings.remind) }
                    Row(icon: "shieldlock", title: "Nothing is lost", sub: "Your web apps and settings stay")
                }
                Say("When the day has passed, the app stays on the Home Screen but does not open until it is renewed.").type(14).foregroundStyle(look.colors.onVariant)
            } else { Moment(icon: "hour", tone: .soft, title: "Not known for this copy", text: "Apple writes the day into an app when it is signed. This copy carries none.") }
        } foot: { if app.signature?.test == true { TestFlightButton() } else if app.signature?.paid == false { AltStoreButton(title: "Open AltStore") } }
    }
}

struct AltStoreButton: View {
    @EnvironmentObject private var app: AppModel
    let title: String
    var body: some View {
        Btn(title, icon: "openin") {
            guard let url = URL(string: "altstore://") else { return }
            UIApplication.shared.open(url) { done in if !done { app.snack = word("AltStore is not on this iPhone.") } }
        }
    }
}

struct TestFlightButton: View {
    @EnvironmentObject private var app: AppModel
    var body: some View {
        Btn("Open TestFlight", icon: "openin") {
            guard let url = URL(string: "itms-beta://") else { return }
            UIApplication.shared.open(url) { done in if !done { app.snack = word("TestFlight is not on this iPhone.") } }
        }
    }
}

struct UpdateView: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    @State private var looking = false
    var body: some View {
        Page3(title: "Version") {
            if let v = app.newer {
                HStack(spacing: 14) { Badge(icon: "rocket", tone: .strong, size: 56, blob: .burst); VStack(alignment: .leading) { Say("%@ is here", v.version).type(21, .medium); if let size = v.size { Text(Int64(size).formatted(.byteCount(style: .file))).type(14) } } }
                    .foregroundStyle(look.colors.onPrimaryContainer).padding(20).frame(maxWidth: .infinity, alignment: .leading).background(look.colors.primaryContainer, in: RoundedRectangle(cornerRadius: look.plain ? 0 : 20))
                if let text = v.localizedDescription { Label3("What is new"); Card { Text(text.prefix(1500)).type(15) } }
            } else { Card { Say(app.unsure || app.checked == nil ? "This is version %@." : "You have the newest version, %@.", Versions.mine).type(17, .medium); if app.unsure { Say("GitHub did not answer, so nobody knows if there is a newer one.").type(14).foregroundStyle(look.colors.onVariant) }; if let at = app.checked { Say("Checked %@", at.formatted(date: .abbreviated, time: .shortened)).type(14).foregroundStyle(look.colors.onVariant) } } }
            Rows {
                if app.signature?.test == true { Row(icon: "store", title: "TestFlight installs new versions", sub: "An iPhone app cannot replace itself") } else {
                    Row(icon: "store", title: "AltStore installs new versions", sub: "An iPhone app cannot replace itself")
                    Row(icon: "link", title: "First time only", sub: "Copy the source and add it in AltStore, under Sources") { IconButton(icon: "copy", label: "Copy the source") { UIPasteboard.general.url = Versions.source; app.snack = word("Copied") } }
                }
                Row(icon: "openin", title: "All versions", sub: "On GitHub", act: { UIApplication.shared.open(Versions.pages) }) { Next() }
            }
        } foot: {
            if app.signature?.test == true { TestFlightButton() } else if app.newer != nil { AltStoreButton(title: "Update in AltStore") }
            Btn(looking ? "Looking" : "Look now", icon: "retry", .tonal) { looking = true; Task { await app.look(); looking = false } }.disabled(looking)
        }
    }
}
