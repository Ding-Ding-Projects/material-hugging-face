import Foundation

struct SavedFile: Identifiable, Equatable { var id: URL { url }; let url: URL; let size: Int; let at: Date; var name: String { url.lastPathComponent } }

/// Files from the page. They lie in the app's own folder, which the Files app shows too.
enum SavedFiles {
    static let folder: URL = {
        let dir = URL.documentsDirectory.appending(path: "Saved files", directoryHint: .isDirectory)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }()

    static func all() -> [SavedFile] {
        let keys: Set<URLResourceKey> = [.fileSizeKey, .contentModificationDateKey]
        return ((try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: Array(keys), options: .skipsHiddenFiles)) ?? [])
            .filter { $0.pathExtension != "part" }
            .map { let v = try? $0.resourceValues(forKeys: keys); return SavedFile(url: $0, size: v?.fileSize ?? 0, at: v?.contentModificationDate ?? .now) }
            .sorted { $0.at > $1.at }
    }

    /// A free name in the folder. The name comes from the page, so nothing of a path is taken over.
    static func place(_ wanted: String) -> URL {
        var name = wanted.components(separatedBy: CharacterSet(charactersIn: "/\\:").union(.controlCharacters)).last(where: { !$0.isEmpty }) ?? "file"
        while name.hasPrefix(".") { name.removeFirst() }
        if name.isEmpty { name = "file" }
        name = String(name.suffix(120))
        let base = (name as NSString).deletingPathExtension, ext = (name as NSString).pathExtension
        var url = folder.appending(path: name), n = 2
        while FileManager.default.fileExists(atPath: url.path) { url = folder.appending(path: "\(base) \(n)" + (ext.isEmpty ? "" : ".\(ext)")); n += 1 }
        return url
    }
    static func remove(_ file: SavedFile) { try? FileManager.default.removeItem(at: file.url) }
    static func removeAll() { all().forEach(remove) }
}
