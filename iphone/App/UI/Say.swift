import SwiftUI

/// The language of this moment, also for words that are no view, such as an alert.
var chosen = Words.en

private func fill(_ text: String, _ values: [String]) -> String { values.isEmpty ? text : String(format: text, arguments: values.map { $0 as CVarArg }) }

/// One sentence in the chosen language. The English one is the key.
func word(_ english: String, _ values: String...) -> String { word(english, values) }
func word(_ english: String, _ values: [String]) -> String {
    let en = fill(english, values)
    guard chosen != .en, let y = cantonese[english] else { return en }
    return chosen == .yue ? fill(y, values) : fill(y, values) + "\n" + en
}

/// The same on the screen. With both languages, Cantonese stands on top and English below in smaller letters.
struct Say: View {
    @Environment(\.look) private var look
    private let english: String, values: [String]
    init(_ english: String, _ values: String...) { self.english = english; self.values = values }
    var body: some View {
        let en = fill(english, values)
        if look.settings.words == .en || cantonese[english] == nil { Text(verbatim: en) } else {
            let y = fill(cantonese[english]!, values)
            if look.settings.words == .yue { Text(verbatim: y) } else { Text(verbatim: y) + Text(verbatim: "\n" + en).font(Lettering.font(13, .regular, plain: look.plain)) }
        }
    }
}
