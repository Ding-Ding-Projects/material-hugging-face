import SwiftUI

enum Seed: String, Codable, CaseIterable { case blue, marigold, jade, coral }
enum Light: String, Codable, CaseIterable { case phone, light, dark }
enum Words: String, Codable, CaseIterable { case en, yue, both }

/// What the person chose for this iPhone. Everything else belongs to the web app's own settings.
struct Settings: Codable, Equatable {
    var seed = Seed.blue
    var light = Light.phone
    var words = Words.en
    var motion = true
    var plain = false
    var paintPage = true
    var lock = false
    /// Seconds away from the app. -1 means when the iPhone locks.
    var lockAfter = 60
    var hide = true
    var glance = true
    var asks = true
    var finished = true
    var failed = true
    var downloads = false
    var hideWords = false
    var remind = true
    var networkExplained = false

    init() {}
    /// Settings that a newer version brings keep their usual value when an older file is read.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        func get<T: Decodable>(_ key: CodingKeys, _ usual: T) -> T { (try? c.decodeIfPresent(T.self, forKey: key)) ?? usual }
        seed = get(.seed, seed); light = get(.light, light); words = get(.words, words); motion = get(.motion, motion); plain = get(.plain, plain)
        paintPage = get(.paintPage, paintPage); lock = get(.lock, lock); lockAfter = get(.lockAfter, lockAfter); hide = get(.hide, hide); glance = get(.glance, glance)
        asks = get(.asks, asks); finished = get(.finished, finished); failed = get(.failed, failed); downloads = get(.downloads, downloads)
        hideWords = get(.hideWords, hideWords); remind = get(.remind, remind); networkExplained = get(.networkExplained, networkExplained)
    }
}
