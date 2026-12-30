import SwiftUI

// The parts that every screen is made of. Each one also knows its plain form.

struct Icon: View {
    let name: String
    var size: CGFloat = 24
    var fill = false
    init(_ name: String, _ size: CGFloat = 24, fill: Bool = false) { self.name = name; self.size = size; self.fill = fill }
    var body: some View { Image("i_\(name)\(fill ? "_fill" : "")").renderingMode(.template).resizable().frame(width: size, height: size).accessibilityHidden(true) }
}

struct BlobShape: Shape {
    let blob: Blob
    func path(in r: CGRect) -> Path {
        var p = Path(); p.addLines(blob.points.map { CGPoint(x: r.minX + $0.x / 100 * r.width, y: r.minY + $0.y / 100 * r.height) }); p.closeSubpath(); return p
    }
}

enum Tone { case strong, soft, warm, bad
    func colors(_ c: Palette) -> (Color, Color) {
        switch self { case .strong: (c.primary, c.onPrimary); case .soft: (c.secondaryContainer, c.onSecondaryContainer); case .warm: (c.tertiaryContainer, c.onTertiaryContainer); case .bad: (c.errorContainer, c.onErrorContainer) }
    }
    var blob: Blob { switch self { case .strong: .cookie; case .soft: .clover; case .warm: .sunny; case .bad: .burst } }
}

struct Badge: View {
    @Environment(\.look) private var look
    let icon: String
    var tone = Tone.soft
    var size: CGFloat = 44
    var blob: Blob?
    var body: some View {
        let (back, front) = tone.colors(look.colors)
        if look.plain { Icon(icon, size > 60 ? 40 : 22).foregroundStyle(look.colors.onSurface) } else {
            Icon(icon, size * 0.48).foregroundStyle(front).frame(width: size, height: size).background(BlobShape(blob: blob ?? tone.blob).fill(back))
        }
    }
}

struct Logo: View {
    @Environment(\.look) private var look
    var size: CGFloat = 72
    var body: some View {
        let c = look.colors
        ZStack {
            BlobShape(blob: .cookie).fill(c.primary)
            Canvas { g, s in
                let k = s.width / 100
                for x in [37.0, 63.0] { g.fill(Path(ellipseIn: CGRect(x: (x - 6.5) * k, y: 37.5 * k, width: 13 * k, height: 13 * k)), with: .color(c.onPrimary)) }
                var m = Path(); m.move(to: CGPoint(x: 30 * k, y: 58 * k)); m.addCurve(to: CGPoint(x: 70 * k, y: 58 * k), control1: CGPoint(x: 35 * k, y: 69 * k), control2: CGPoint(x: 65 * k, y: 69 * k))
                g.stroke(m, with: .color(c.onPrimary), style: StrokeStyle(lineWidth: 6.5 * k, lineCap: .round))
            }
        }.frame(width: size, height: size).accessibilityHidden(true)
    }
}

struct Press: ButtonStyle {
    @Environment(\.look) private var look
    @Environment(\.accessibilityReduceMotion) private var calm
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.scaleEffect(configuration.isPressed && !look.plain && look.settings.motion && !calm ? 0.965 : 1).opacity(configuration.isPressed ? 0.86 : 1)
            .animation(Motion.spring(look, calm), value: configuration.isPressed)
    }
}

enum Kind { case main, tonal, outline, danger }

struct Btn: View {
    @Environment(\.look) private var look
    @Environment(\.isEnabled) private var on
    let title: String
    var icon: String?
    var kind = Kind.main
    var small = false
    let act: () -> Void
    init(_ title: String, icon: String? = nil, _ kind: Kind = .main, small: Bool = false, act: @escaping () -> Void) { self.title = title; self.icon = icon; self.kind = kind; self.small = small; self.act = act }

    var body: some View {
        let c = look.colors
        let (back, front): (Color, Color) = switch kind { case .main: (c.primary, c.onPrimary); case .tonal: (c.secondaryContainer, c.onSecondaryContainer); case .outline: (.clear, look.plain ? c.onSurface : c.primary); case .danger: (c.errorContainer, c.onErrorContainer) }
        Button(action: act) {
            HStack(spacing: 10) {
                if let icon { Icon(icon, small ? 18 : 20) }
                Say(title).type(small ? 14 : 16, .medium).multilineTextAlignment(.center)
            }
            .foregroundStyle(front).padding(.horizontal, small ? 16 : 24).padding(.vertical, 8)
            .frame(maxWidth: small ? nil : .infinity, minHeight: small ? 44 : 56)
            .background(back, in: RoundedRectangle(cornerRadius: look.plain ? 4 : 28))
            .overlay { if kind == .outline || look.plain { RoundedRectangle(cornerRadius: look.plain ? 4 : 28).strokeBorder(c.outline, lineWidth: 1) } }
            .contentShape(RoundedRectangle(cornerRadius: 28))
        }.buttonStyle(Press()).opacity(on ? 1 : 0.45).accessibilityLabel(word(title)).accessibilityIdentifier(title)
    }
}

struct IconButton: View {
    @Environment(\.look) private var look
    let icon: String, label: String
    var size: CGFloat = 24
    let act: () -> Void
    var body: some View {
        Button(action: act) { Icon(icon, size).foregroundStyle(look.colors.onVariant).frame(width: 48, height: 48).contentShape(Circle()) }
            .buttonStyle(Press()).accessibilityLabel(word(label)).accessibilityIdentifier(label)
    }
}

/// Google's switch, with the tick in the handle. Plain mode shows the iPhone's own.
struct Toggle3: View {
    @Environment(\.look) private var look
    @Environment(\.accessibilityReduceMotion) private var calm
    let label: String
    @Binding var on: Bool
    var body: some View {
        if look.plain { Toggle(word(label), isOn: $on).labelsHidden() } else {
            let c = look.colors
            Button { on.toggle() } label: {
                ZStack(alignment: on ? .trailing : .leading) {
                    Capsule().fill(on ? c.primary : c.highest).overlay(Capsule().strokeBorder(on ? c.primary : c.outline, lineWidth: 2))
                    ZStack { Circle().fill(on ? c.onPrimary : c.outline); if on { Icon("check", 16).foregroundStyle(c.primary) } }
                        .frame(width: on ? 24 : 16, height: on ? 24 : 16).padding(.horizontal, on ? 4 : 8)
                }.frame(width: 52, height: 32).frame(minHeight: 48).contentShape(Rectangle())
            }.buttonStyle(.plain).animation(Motion.spring(look, calm), value: on)
                .accessibilityRepresentation { Toggle(word(label), isOn: $on) }.accessibilityIdentifier(label)
        }
    }
}

struct Row<End: View>: View {
    @Environment(\.look) private var look
    var icon: String?
    let title: String
    var sub: String?
    var tone = Tone.soft
    /// Shown as they are, because they come from the person or the web app.
    var raw = false
    var act: (() -> Void)?
    @ViewBuilder var end: End

    var body: some View {
        let inner = HStack(spacing: 14) {
            if let icon { Badge(icon: icon, tone: tone) }
            VStack(alignment: .leading, spacing: 2) {
                Group { if raw { Text(title) } else { Say(title) } }.type(16, .medium).foregroundStyle(look.colors.onSurface)
                if let sub { Group { if raw { Text(sub) } else { Say(sub) } }.type(14).foregroundStyle(look.colors.onVariant) }
            }.frame(maxWidth: .infinity, alignment: .leading).multilineTextAlignment(.leading)
            end
        }.padding(.horizontal, look.plain ? 4 : 16).padding(.vertical, 12).frame(minHeight: look.plain ? 48 : 68)
            .background(look.colors.low).contentShape(Rectangle())
        if let act { Button(action: act) { inner }.buttonStyle(Press()).accessibilityElement(children: .combine).accessibilityIdentifier(title) } else { inner }
    }
}
extension Row where End == EmptyView {
    init(icon: String? = nil, title: String, sub: String? = nil, tone: Tone = .soft, raw: Bool = false, act: (() -> Void)? = nil) { self.init(icon: icon, title: title, sub: sub, tone: tone, raw: raw, act: act) { EmptyView() } }
}
struct Next: View { @Environment(\.look) private var look; var body: some View { Icon("next", 20).foregroundStyle(look.colors.onVariant) } }

/// Rows that belong together: large corners outside, small ones between.
struct Rows<Content: View>: View {
    @Environment(\.look) private var look
    @ViewBuilder let content: Content
    var body: some View {
        if look.plain { VStack(spacing: 0) { _VariadicView.Tree(Lines(color: look.colors.outlineVariant)) { content } } } else {
            VStack(spacing: 3) { _VariadicView.Tree(Corners()) { content } }.clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
    }
    private struct Corners: _VariadicView.MultiViewRoot { func body(children: _VariadicView.Children) -> some View { ForEach(children) { $0.clipShape(RoundedRectangle(cornerRadius: 6)) } } }
    private struct Lines: _VariadicView.MultiViewRoot { let color: Color; func body(children: _VariadicView.Children) -> some View { ForEach(children) { child in child; Rectangle().fill(color).frame(height: 1) } } }
}

struct Card<Content: View>: View {
    @Environment(\.look) private var look
    var tone: Tone?
    @ViewBuilder let content: Content
    var body: some View {
        let (back, front) = tone?.colors(look.colors) ?? (look.colors.low, look.colors.onSurface)
        VStack(alignment: .leading, spacing: 10) { content }.foregroundStyle(front).padding(20).frame(maxWidth: .infinity, alignment: .leading)
            .background(back, in: RoundedRectangle(cornerRadius: look.plain ? 0 : 20)).overlay { if look.plain { Rectangle().strokeBorder(look.colors.outlineVariant) } }
    }
}

struct Label3: View { @Environment(\.look) private var look; let text: String; init(_ t: String) { text = t }
    var body: some View { Say(text).type(14, .medium).foregroundStyle(look.colors.onVariant).frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 4) } }

// MARK: search with a pattern

/// One search: words or a regular expression.
struct Finder: Equatable {
    var text = "", regex = false
    var fault: Bool { regex && !text.isEmpty && (try? NSRegularExpression(pattern: text)) == nil }
    func fits(_ things: String...) -> Bool {
        if text.isEmpty || fault { return true }
        let all = things.joined(separator: " ")
        if regex, let r = try? NSRegularExpression(pattern: text, options: .caseInsensitive) { return r.firstMatch(in: all, range: NSRange(all.startIndex..., in: all)) != nil }
        return all.localizedStandardContains(text)
    }
}

struct Find: View {
    @Environment(\.look) private var look
    let hint: String
    @Binding var find: Finder
    @State private var building = false
    var body: some View {
        let c = look.colors
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 4) {
                Icon("search", 20).foregroundStyle(c.onVariant)
                TextField(word(hint), text: $find.text).type(16, mono: find.regex).foregroundStyle(c.onSurface).autocorrectionDisabled().textInputAutocapitalization(.never).submitLabel(.search).padding(.leading, 6).accessibilityIdentifier("find")
                if !find.text.isEmpty { IconButton(icon: "close", label: "Clear the search", size: 18) { find.text = "" } }
                Button { find.regex.toggle() } label: {
                    Text(verbatim: ".*").type(15, .bold, mono: true).foregroundStyle(find.regex ? c.onPrimary : c.onVariant).frame(width: 34, height: 34).background(find.regex ? c.primary : c.high, in: RoundedRectangle(cornerRadius: look.plain ? 2 : 10)).frame(width: 40, height: 48).contentShape(Rectangle())
                }.buttonStyle(Press()).accessibilityLabel(word("Use a regular expression")).accessibilityAddTraits(find.regex ? .isSelected : []).accessibilityIdentifier("regex")
                IconButton(icon: "sliders", label: "Build a pattern", size: 20) { building.toggle() }
            }.padding(.leading, 14).frame(minHeight: 52).background(RoundedRectangle(cornerRadius: look.plain ? 4 : 14).strokeBorder(find.fault ? c.error : c.outline, lineWidth: 1))
            if find.fault { Say("This pattern is not complete yet.").type(13).foregroundStyle(c.error).padding(.horizontal, 6) }
            if building { Builder(find: $find) }
        }
    }
}

/// Puts a pattern together from plain words.
private struct Builder: View {
    @Environment(\.look) private var look
    @Binding var find: Finder
    private static let bits: [(String, String)] = [("Starts with", "^"), ("Ends with", "$"), ("Any letter or digit", "\\w"), ("A number", "\\d+"), ("Anything", ".*"), ("One or the other", "|"), ("A space", "\\s")]
    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                ForEach(Self.bits, id: \.1) { name, bit in
                    Button { find.regex = true; if bit == "^" { find.text = "^" + find.text } else { find.text += bit } } label: {
                        HStack(spacing: 6) { Say(name).type(14, .medium); Text(verbatim: bit).type(13, mono: true) }.foregroundStyle(look.colors.onSecondaryContainer).padding(.horizontal, 12).frame(minHeight: 44)
                            .background(look.colors.secondaryContainer, in: RoundedRectangle(cornerRadius: look.plain ? 2 : 10))
                    }.buttonStyle(Press())
                }
            }
        }
    }
}

struct Choice<Value: Hashable>: Identifiable { var id: Value { value }; let value: Value; let title: String; var sub: String? }

/// A list of choices that opens in place, with a search bar and a regex switch.
struct Pick<Value: Hashable>: View {
    @Environment(\.look) private var look
    @Environment(\.accessibilityReduceMotion) private var calm
    let label: String, icon: String, choices: [Choice<Value>]
    @Binding var value: Value
    @State private var open = false
    @State private var find = Finder()
    var body: some View {
        let c = look.colors
        VStack(alignment: .leading, spacing: 8) {
            Label3(label)
            Button { open.toggle(); find = Finder() } label: {
                HStack(spacing: 12) { Icon(icon, 20); Say(choices.first { $0.value == value }?.title ?? "").type(16, .medium); Spacer(); Icon(open ? "up" : "chev", 20) }
                    .foregroundStyle(c.onSurface).padding(.horizontal, 14).frame(minHeight: 54).background(RoundedRectangle(cornerRadius: look.plain ? 4 : 14).strokeBorder(open ? c.primary : c.outline, lineWidth: open ? 2 : 1)).contentShape(Rectangle())
            }.buttonStyle(Press()).accessibilityIdentifier(label)
            if open {
                VStack(alignment: .leading, spacing: 4) {
                    Find(hint: "Search options", find: $find).padding(8)
                    ForEach(choices.filter { find.fits(word($0.title), $0.title, word($0.sub ?? "")) }) { o in
                        Button { value = o.value; open = false } label: {
                            HStack { VStack(alignment: .leading, spacing: 1) { Say(o.title).type(16, .medium); if let s = o.sub { Say(s).type(13) } }; Spacer(); if o.value == value { Icon("check", 20) } }
                                .foregroundStyle(o.value == value ? c.onPrimary : c.onSurface).padding(.horizontal, 16).padding(.vertical, 8).frame(minHeight: 48).background(o.value == value ? c.primary : .clear).contentShape(Rectangle())
                        }.buttonStyle(.plain).accessibilityAddTraits(o.value == value ? .isSelected : []).accessibilityIdentifier(o.title)
                    }
                }.padding(.bottom, 8).background(c.menu, in: RoundedRectangle(cornerRadius: look.plain ? 0 : 16)).clipShape(RoundedRectangle(cornerRadius: look.plain ? 0 : 16)).shadow(color: .black.opacity(look.plain ? 0 : 0.16), radius: 6, y: 3)
                    .transition(.opacity.combined(with: .scale(scale: 0.96, anchor: .top)))
            }
        }.animation(Motion.spring(look, calm), value: open)
    }
}

// MARK: progress

struct Wave: View {
    @Environment(\.look) private var look
    @Environment(\.accessibilityReduceMotion) private var calm
    /// Nil while nobody knows how long it takes.
    var part: Double?
    var body: some View {
        if look.plain { if let part { ProgressView(value: part) } else { ProgressView() } } else {
            TimelineView(.animation(paused: calm || !look.settings.motion)) { time in
                Canvas { g, s in
                    let now = time.date.timeIntervalSinceReferenceDate, y = s.height / 2, w = s.width - 6
                    let from: CGFloat, to: CGFloat
                    if let part { from = 3; to = 3 + w * min(1, max(0.02, part)) } else { let k = CGFloat((now * 0.7).truncatingRemainder(dividingBy: 1.3)); from = 3 + w * max(0, k - 0.3); to = 3 + w * min(1, k) }
                    if part == nil || to + 8 < w { var rest = Path(); rest.move(to: CGPoint(x: part == nil ? 3 : to + 8, y: y)); rest.addLine(to: CGPoint(x: 3 + w, y: y)); g.stroke(rest, with: .color(look.colors.highest), style: StrokeStyle(lineWidth: 4, lineCap: .round)) }
                    guard to > from else { return }
                    var p = Path(); var x = from
                    while x <= to { let q = CGPoint(x: x, y: y + sin(x / 5.7 - CGFloat(now * 5)) * 3); if x == from { p.move(to: q) } else { p.addLine(to: q) }; x += 1.5 }
                    g.stroke(p, with: .color(look.colors.primary), style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
                }
            }.frame(height: 14).accessibilityElement().accessibilityLabel(word("Working")).accessibilityValue(part.map { "\(Int($0 * 100)) %" } ?? "")
        }
    }
}

struct Ring: View {
    @Environment(\.look) private var look
    let part: Double, text: String
    var body: some View {
        let ink = look.colors.onPrimaryContainer
        ZStack {
            Circle().stroke(ink.opacity(0.18), lineWidth: 6)
            Circle().trim(from: 0, to: part).stroke(ink, style: StrokeStyle(lineWidth: 8, lineCap: .round)).rotationEffect(.degrees(-90))
            Text(text).type(26, .semibold).foregroundStyle(ink)
        }.frame(width: 92, height: 92).padding(4).accessibilityHidden(true)
    }
}

// MARK: the frame of a screen

struct Page3<Content: View, Foot: View>: View {
    @Environment(\.look) private var look
    @Environment(\.dismiss) private var dismiss
    let title: String
    var back = true
    @ViewBuilder let content: Content
    @ViewBuilder let foot: Foot
    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 4) {
                if back { IconButton(icon: "back", label: "Back") { dismiss() } }
                if title == "🐤" { Text(verbatim: "🐤").font(.system(size: 26)) } else { Say(title).type(22, .medium).foregroundStyle(look.colors.onSurface).lineLimit(2) }
                Spacer(minLength: 0)
            }.padding(.horizontal, back ? 6 : 20).frame(minHeight: 56).accessibilityAddTraits(.isHeader)
            ScrollView { VStack(alignment: .leading, spacing: 16) { content }.padding(.horizontal, 20).padding(.top, 8).padding(.bottom, 24).frame(maxWidth: 640).frame(maxWidth: .infinity) }.scrollBounceBehavior(.basedOnSize).scrollDismissesKeyboard(.interactively)
            VStack(spacing: 8) { foot }.padding(.horizontal, 20).padding(.vertical, 8).frame(maxWidth: 640)
        }.background(look.colors.surface.ignoresSafeArea()).toolbar(.hidden, for: .navigationBar)
    }
}
extension Page3 where Foot == EmptyView { init(title: String, back: Bool = true, @ViewBuilder content: () -> Content) { self.init(title: title, back: back, content: content) { EmptyView() } } }

/// A sheet from below, in the shape of Material's. It is as high as what it holds.
struct Below<Content: View>: View {
    @Environment(\.look) private var look
    @State private var height: CGFloat = 320
    @ViewBuilder let content: Content
    var body: some View {
        ScrollView { VStack(alignment: .leading, spacing: 0) { content }.padding(.top, 28).padding(.bottom, 12).background(GeometryReader { g in Color.clear.onAppear { height = g.size.height }.onChange(of: g.size.height) { _, h in height = h } }) }
            .scrollBounceBehavior(.basedOnSize).presentationDetents([.height(min(height + 8, 720))]).presentationDragIndicator(.visible).presentationCornerRadius(look.plain ? 0 : 28).presentationBackground(look.colors.sheet)
    }
}

struct MenuRow: View {
    @Environment(\.look) private var look
    let icon: String, title: String
    var end: String?
    let act: () -> Void
    var body: some View {
        Button(action: act) {
            HStack(spacing: 16) { if !look.plain { Icon(icon) }; Say(title).type(16); Spacer(minLength: 8); if let end { Text(end).type(14).foregroundStyle(look.colors.onVariant) } }
                .foregroundStyle(look.colors.onSurface).padding(.horizontal, 24).frame(minHeight: 52).contentShape(Rectangle())
        }.buttonStyle(Press()).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton).accessibilityIdentifier("menu " + title)
    }
}

struct CodeGrid: View {
    @Environment(\.look) private var look
    let hash: Data
    var bad = false
    var body: some View {
        let c = look.colors, code = compareCode(hash)
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 3), spacing: 8) {
            ForEach(Array(code.enumerated()), id: \.offset) { _, part in
                Text(part).type(22, .semibold, mono: true).minimumScaleFactor(0.6).lineLimit(1).foregroundStyle(bad ? c.onErrorContainer : c.onSurface).frame(maxWidth: .infinity, minHeight: 58)
                    .background(bad ? c.errorContainer : c.low, in: RoundedRectangle(cornerRadius: look.plain ? 0 : 16)).overlay { if look.plain { Rectangle().strokeBorder(c.outline) } }
            }
        }.accessibilityElement().accessibilityLabel(word("Code") + ": " + code.map { $0.map(String.init).joined(separator: " ") }.joined(separator: ", ")).accessibilityIdentifier("code " + code.joined(separator: "-"))
    }
}
