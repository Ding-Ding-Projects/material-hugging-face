import SwiftUI
import UIKit
import UserNotifications

struct ServersView: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    @State private var find = Finder()
    @State private var more: Server?
    var body: some View {
        let c = look.colors
        Page3(title: "Your web apps") {
            Find(hint: "Search", find: $find)
            let shown = app.servers.filter { find.fits($0.name, $0.url.absoluteString) }
            if shown.isEmpty { Say("Nothing fits this search.").type(15).foregroundStyle(c.onVariant) }
            Rows {
                ForEach(shown) { s in
                    let here = s.id == app.server?.id
                    Row(icon: here ? "home" : "dns", title: s.name, sub: s.place + (app.signedOut.contains(s.id) ? ", " + word("signed out") : app.listening[s.id] != nil ? ", " + word("connected") : ""), tone: here ? .strong : .soft, raw: true, act: { app.current = s.id; app.path = [] }) {
                        HStack(spacing: 0) { if here { Icon("check").foregroundStyle(c.primary) }; IconButton(icon: "more", label: "More") { more = s } }
                    }
                }
            }
        } foot: { Btn("Add another", icon: "plus") { app.path.append(.connect(nil)) } }
            .sheet(item: $more) { ServerMenu(server: $0).dressed(look) }
    }
}

private struct ServerMenu: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    @Environment(\.dismiss) private var dismiss
    let server: Server
    @State private var find = Finder()
    @State private var name = ""
    @State private var naming = false
    @State private var sure = false
    var body: some View {
        Below {
            Text(server.name).type(18, .semibold).foregroundStyle(look.colors.onSurface).padding(.horizontal, 24).padding(.bottom, 12)
            if naming {
                VStack(spacing: 12) {
                    TextField(word("Name"), text: $name).type(16).padding(.horizontal, 14).frame(minHeight: 52).overlay(RoundedRectangle(cornerRadius: look.plain ? 4 : 14).strokeBorder(look.colors.outline)).accessibilityIdentifier("name")
                    Btn("Save") { let n = name.trimmingCharacters(in: .whitespaces); if !n.isEmpty { app.change(server.id) { $0.name = String(n.prefix(40)) } }; dismiss() }
                }.padding(.horizontal, 20)
            } else if sure {
                VStack(alignment: .leading, spacing: 12) {
                    Say("This iPhone forgets its link, its certificate and your session. The web app itself stays as it is.").type(15).foregroundStyle(look.colors.onSurface)
                    Btn("Forget it", icon: "trash", .danger) { dismiss(); app.remove(server.id) }
                    Btn("Keep it", .tonal) { dismiss() }
                }.padding(.horizontal, 20)
            } else {
                Find(hint: "Search this menu", find: $find).padding(.horizontal, 16).padding(.bottom, 8)
                if find.fits("Rename", word("Rename")) { MenuRow(icon: "edit", title: "Rename") { name = server.name; naming = true } }
                if find.fits("Change the link", word("Change the link")) { MenuRow(icon: "link", title: "Change the link") { dismiss(); app.path.append(.connect(server.id)) } }
                if find.fits("Copy the link", word("Copy the link")) { MenuRow(icon: "copy", title: "Copy the link") { UIPasteboard.general.url = server.url; app.snack = word("Copied"); dismiss() } }
                if find.fits("Alerts", word("Alerts")) { MenuRow(icon: "bell", title: "Alerts", end: word(server.alerts ? "On" : "Off")) { app.change(server.id) { $0.alerts.toggle() }; app.listen(); dismiss() } }
                if find.fits("Forget it", word("Forget it")) { MenuRow(icon: "trash", title: "Forget it") { sure = true } }
            }
        }
    }
}

struct FilesView: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    @State private var find = Finder()
    @State private var files: [SavedFile] = []
    var body: some View {
        let c = look.colors
        Page3(title: "Saved files") {
            Find(hint: "Search", find: $find)
            if let server = app.server { Running(page: app.page(server)) }
            let shown = files.filter { find.fits($0.name) }
            if shown.isEmpty { Moment(icon: "down", tone: .soft, title: files.isEmpty ? "Nothing saved yet" : "Nothing fits this search.", text: files.isEmpty ? "Files that you save from the page show up here, and in the Files app." : nil) }
            Rows {
                ForEach(shown) { f in
                    Row(icon: ["png", "jpg", "jpeg", "gif", "webp", "heic"].contains(f.url.pathExtension.lowercased()) ? "image" : "file", title: f.name, sub: Int64(f.size).formatted(.byteCount(style: .file)) + ", " + f.at.formatted(.relative(presentation: .named)), raw: true) {
                        HStack(spacing: 0) { IconButton(icon: "share", label: "Share") { share([f.url]) }; IconButton(icon: "trash", label: "Remove") { SavedFiles.remove(f); files = SavedFiles.all() } }
                    }
                }
            }.id(files)
        }.onAppear { files = SavedFiles.all() }.onChange(of: app.snack) { _, _ in files = SavedFiles.all() }.background(c.surface)
    }
    private struct Running: View {
        @Environment(\.look) private var look
        @ObservedObject var page: PageModel
        var body: some View {
            ForEach(page.downloads) { d in
                Card {
                    HStack { Text(d.name).type(16, .semibold).lineLimit(1); Spacer(); if d.all > 0 { Text("\(Int(Double(d.got) / Double(d.all) * 100)) %").type(14, mono: true) } }
                    Wave(part: d.all > 0 ? Double(d.got) / Double(d.all) : nil)
                    HStack { Say("%@, keep the app open", d.got.formatted(.byteCount(style: .file))).type(14).foregroundStyle(look.colors.onVariant); Spacer(); Btn("Stop", .tonal, small: true) { page.stop(d) } }
                }
            }
        }
    }
}

struct NowView: View {
    @EnvironmentObject private var app: AppModel
    @Environment(\.look) private var look
    var body: some View {
        Page3(title: "🐤") {
            if let s = app.server { State3(server: s, page: app.page(s)) }
            if !app.log.isEmpty { Label3("Lately") }
            Rows { ForEach(app.log.prefix(20)) { e in Row(title: e.at.formatted(date: .omitted, time: .standard), sub: e.text, raw: true) } }
        } foot: { Btn("Copy as text", icon: "copy", .tonal) { UIPasteboard.general.string = app.log.map { $0.at.formatted(date: .numeric, time: .standard) + "  " + $0.text }.joined(separator: "\n"); app.snack = word("Copied") } }
    }
    private struct State3: View {
        @EnvironmentObject private var app: AppModel
        @Environment(\.look) private var look
        let server: Server
        @ObservedObject var page: PageModel
        var body: some View {
            Rows {
                switch page.phase {
                case .ready: Row(icon: "shieldlock", title: word("Connected to %@", server.name), sub: word(server.pin == nil ? "A public authority vouches for its certificate" : "The certificate is the one you compared"), tone: .strong, raw: true) { dot }
                case .loading: Row(icon: "retry", title: word("Opening %@", server.name), raw: true)
                case .gone, .network: Row(icon: "nowifi", title: word("%@ does not answer", server.name), sub: word("It tries again by itself"), tone: .warm, raw: true)
                case .changed: Row(icon: "bad", title: word("%@ shows another certificate", server.name), sub: word("Nothing was sent"), tone: .warm, raw: true)
                }
                if !server.alerts { Row(icon: "bell", title: "Alerts are off") } else if app.signedOut.contains(server.id) { Row(icon: "bell", title: "No alerts: you are signed out", tone: .warm) } else if let at = app.listening[server.id] {
                    Row(icon: "bellon", title: "Listening for alerts", sub: word("Last sign of life %@", at.formatted(date: .omitted, time: .standard))) { dot }
                } else { Row(icon: "bell", title: "Not listening for alerts", sub: "It starts once you are signed in") }
                if let s = app.signature { Row(icon: "hour", title: word("Opens for %@ more days", "\(s.days)"), sub: s.until.formatted(date: .long, time: .shortened), raw: true) }
                ForEach(page.downloads) { d in Row(icon: "down", title: word("Saving %@", d.name), sub: d.got.formatted(.byteCount(style: .file)), raw: true) }
            }
        }
        private var dot: some View { Circle().fill(look.colors.good).frame(width: 10, height: 10).padding(4).background(look.colors.good.opacity(0.25), in: Circle()).accessibilityHidden(true) }
    }
}
