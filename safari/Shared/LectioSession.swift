import Foundation

/// The Lectio login, shared between the app (which logs in, in its own web view) and the
/// Safari extension handler (which fetches Lectio pages with it). Safari can't fetch Lectio
/// from the extension page itself: the session cookie is SameSite=Lax, so it isn't sent, and
/// the reply's Set-Cookie would overwrite the user's real Lectio session in Safari.
///
/// Stored as a property list in the App Group container both targets are entitled to. The
/// group is read from our own signature (build.sh adds it as "<team id>.dk.lectiomizer").
nonisolated enum LectioSession {
    static let appGroup: String? = {
        guard let task = SecTaskCreateFromSelf(nil),
              let groups = SecTaskCopyValueForEntitlement(task, "com.apple.security.application-groups" as CFString, nil) as? [String]
        else { return nil }
        return groups.first
    }()

    struct Stored {
        var cookies: [HTTPCookie]
        var userAgent: String?
        var savedAt: Date?
    }

    static var fileURL: URL? {
        appGroup
            .flatMap(FileManager.default.containerURL(forSecurityApplicationGroupIdentifier:))?
            .appendingPathComponent("LectioSession.plist")
    }

    static func isLectio(_ cookie: HTTPCookie) -> Bool {
        let domain = cookie.domain.lowercased()
        return domain == "lectio.dk" || domain.hasSuffix(".lectio.dk")
    }

    static func isLectio(_ url: URL) -> Bool {
        url.scheme == "https" && (url.host == "www.lectio.dk" || url.host == "lectio.dk")
    }

    static func load() -> Stored? {
        guard let url = fileURL, let data = try? Data(contentsOf: url),
              let plist = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any]
        else { return nil }
        let cookies = (plist["cookies"] as? [[String: Any]] ?? []).compactMap { dict in
            HTTPCookie(properties: Dictionary(uniqueKeysWithValues: dict.map { (HTTPCookiePropertyKey($0.key), $0.value) }))
        }
        return Stored(cookies: cookies, userAgent: plist["userAgent"] as? String, savedAt: plist["savedAt"] as? Date)
    }

    static func save(_ stored: Stored) throws {
        guard let url = fileURL else { throw CocoaError(.fileNoSuchFile) }
        var plist: [String: Any] = [
            "cookies": stored.cookies.filter(isLectio).compactMap { cookie in
                cookie.properties.map { Dictionary(uniqueKeysWithValues: $0.map { ($0.key.rawValue, $0.value) }) }
            },
            "savedAt": stored.savedAt ?? Date(),
        ]
        if let ua = stored.userAgent { plist["userAgent"] = ua }
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        let data = try PropertyListSerialization.data(fromPropertyList: plist, format: .binary, options: 0)
        try data.write(to: url, options: .atomic)
    }

    static func clear() {
        if let url = fileURL { try? FileManager.default.removeItem(at: url) }
    }

    // MARK: School

    /// The school chosen in the app. Kept apart from the login, so logging out keeps it.
    struct School: Equatable {
        var id: String
        var name: String
    }

    static var schoolURL: URL? { fileURL?.deletingLastPathComponent().appendingPathComponent("LectioSchool.plist") }

    static func loadSchool() -> School? {
        guard let url = schoolURL, let dict = NSDictionary(contentsOf: url) as? [String: String],
              let id = dict["id"], let name = dict["name"]
        else { return nil }
        return School(id: id, name: name)
    }

    static func saveSchool(_ school: School?) {
        guard let url = schoolURL else { return }
        guard let school else { try? FileManager.default.removeItem(at: url); return }
        try? FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        (["id": school.id, "name": school.name] as NSDictionary).write(to: url, atomically: true)
    }
}
