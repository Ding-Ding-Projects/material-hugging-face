import SwiftUI

extension Color {
    init(hex: UInt32) { self.init(.sRGB, red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255) }
}

/// The look of this moment: what the person chose, together with the iPhone's own light or dark.
struct LookNow: Equatable {
    let settings: Settings
    let dark: Bool
    let colors: Palette
    init(_ settings: Settings, system: ColorScheme) {
        self.settings = settings
        dark = settings.light == .phone ? system == .dark : settings.light == .dark
        colors = settings.plain ? .plain(dark) : .of(settings.seed, dark: dark)
    }
    var plain: Bool { settings.plain }
}

extension Palette {
    /// iPhone's own colours, for plain mode.
    static func plain(_ dark: Bool) -> Palette {
        let back = Color(uiColor: .systemBackground), text = Color(uiColor: .label), box = Color(uiColor: .secondarySystemBackground), line = Color(uiColor: .separator), blue = Color(hex: dark ? 0x6ea8ff : 0x0b57d0)
        return Palette(surface: back, onSurface: text, onVariant: Color(uiColor: .secondaryLabel), outlineVariant: line, outline: Color(uiColor: .systemGray), primary: blue, onPrimary: dark ? .black : .white, primaryContainer: box, onPrimaryContainer: text,
                       secondaryContainer: box, onSecondaryContainer: text, tertiary: text, tertiaryContainer: box, onTertiaryContainer: text, error: .red, errorContainer: box, onErrorContainer: text, good: .green, low: back, container: box, high: box, highest: box, sheet: back, menu: back)
    }
}

private struct LookKey: EnvironmentKey { static let defaultValue = LookNow(Settings(), system: .light) }
extension EnvironmentValues { var look: LookNow { get { self[LookKey.self] } set { self[LookKey.self] = newValue } } }

/// Google Sans Flex in the sizes of Material's type scale. It grows with the text size of the iPhone. Plain mode takes the iPhone's own letters.
struct Lettering: ViewModifier {
    @Environment(\.look) private var look
    let size: CGFloat, weight: Font.Weight, mono: Bool
    func body(content: Content) -> some View { content.font(Lettering.font(size, weight, mono: mono, plain: look.plain)) }
    static func font(_ size: CGFloat, _ weight: Font.Weight, mono: Bool = false, plain: Bool) -> Font {
        let style: Font.TextStyle = size >= 28 ? .largeTitle : size >= 20 ? .title2 : size >= 15 ? .body : .footnote
        if plain { return .system(style, design: mono ? .monospaced : .default, weight: weight) }
        return .custom(mono ? "Google Sans Code" : "Google Sans Flex", size: size, relativeTo: style).weight(weight)
    }
}
extension View {
    func type(_ size: CGFloat, _ weight: Font.Weight = .regular, mono: Bool = false) -> some View { modifier(Lettering(size: size, weight: weight, mono: mono)) }
}

/// Spatial springs of Material's expressive motion. Still when the person or the iPhone asks for less motion.
enum Motion {
    static func spring(_ look: LookNow, _ calm: Bool) -> Animation? { look.plain || !look.settings.motion || calm ? nil : .spring(response: 0.38, dampingFraction: 0.72) }
}
