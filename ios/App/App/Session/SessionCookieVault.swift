import Foundation
import Security
import UIKit

/// Keeps the student signed in to Lectio across app restarts.
///
/// Lectio's session cookie has no expiry, so the HTTP client's store drops it when the process
/// ends, and iOS ends background apps freely. The Lectio cookies are therefore mirrored into
/// the Keychain and put back at launch. The item is `ThisDeviceOnly` and not synchronizable:
/// it is in no backup that can be restored elsewhere and never in iCloud Keychain.
final class SessionCookieVault {
    static let shared = SessionCookieVault()

    private let domains = ["lectio.dk"]
    private let service = "dk.lectiomizer.app.session"
    private let account = "lectio-cookies"
    private let installedKey = "sessionVaultInstalled"

    private var savedSignature: String?
    private var saveScheduled = false

    private init() {}

    // MARK: Launch

    func restore() {
        // The Keychain outlives a deleted app; a fresh install must not start signed in.
        if !UserDefaults.standard.bool(forKey: installedKey) {
            UserDefaults.standard.set(true, forKey: installedKey)
            deleteItem()
            return
        }
        guard let data = readItem(), let cookies = decode(data) else { return }
        let store = CookieStores.http
        let present = Set((store.cookies ?? []).map(Self.key))
        let now = Date()
        for cookie in cookies where !present.contains(Self.key(cookie)) {
            // A cookie with an expiry survived on its own if it is still valid.
            if let expires = cookie.expiresDate, expires <= now { continue }
            store.setCookie(cookie)
        }
        savedSignature = signature(CookieStores.httpCookies(for: domains))
    }

    func startObserving() {
        NotificationCenter.default.addObserver(
            forName: .NSHTTPCookieManagerCookiesChanged, object: CookieStores.http, queue: .main
        ) { [weak self] _ in
            self?.scheduleSave()
        }
    }

    // MARK: Saving

    /// Lectio sets several cookies per response; one write a moment later covers them all.
    private func scheduleSave() {
        guard !saveScheduled else { return }
        saveScheduled = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
            self?.saveScheduled = false
            self?.saveNow()
        }
    }

    func saveNow() {
        let cookies = CookieStores.httpCookies(for: domains)
        let signature = signature(cookies)
        guard signature != savedSignature else { return }
        if cookies.isEmpty {
            deleteItem()
        } else if let data = encode(cookies) {
            writeItem(data)
        }
        savedSignature = signature
    }

    private static func key(_ cookie: HTTPCookie) -> String {
        "\(cookie.domain)\t\(cookie.path)\t\(cookie.name)"
    }

    private func signature(_ cookies: [HTTPCookie]) -> String {
        cookies
            .map { "\(Self.key($0))\t\($0.value)\t\($0.expiresDate?.timeIntervalSince1970 ?? 0)" }
            .sorted()
            .joined(separator: "\n")
    }

    // MARK: Encoding

    private func encode(_ cookies: [HTTPCookie]) -> Data? {
        let list: [[String: Any]] = cookies.compactMap { cookie in
            guard let properties = cookie.properties else { return nil }
            var plain: [String: Any] = [:]
            for (key, value) in properties {
                switch value {
                case let value as String: plain[key.rawValue] = value
                case let value as Date: plain[key.rawValue] = value
                case let value as NSNumber: plain[key.rawValue] = value
                case let value as URL: plain[key.rawValue] = value.absoluteString
                default: plain[key.rawValue] = String(describing: value)
                }
            }
            return plain
        }
        return try? PropertyListSerialization.data(fromPropertyList: list, format: .binary, options: 0)
    }

    private func decode(_ data: Data) -> [HTTPCookie]? {
        guard let list = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [[String: Any]] else { return nil }
        return list.compactMap { plain in
            var properties: [HTTPCookiePropertyKey: Any] = [:]
            for (key, value) in plain { properties[HTTPCookiePropertyKey(key)] = value }
            return HTTPCookie(properties: properties)
        }
    }

    // MARK: Keychain

    private var baseQuery: [CFString: Any] {
        [
            kSecClass: kSecClassGenericPassword,
            kSecAttrService: service,
            kSecAttrAccount: account,
            kSecAttrSynchronizable: false,
        ]
    }

    private func readItem() -> Data? {
        var query = baseQuery
        query[kSecReturnData] = true
        query[kSecMatchLimit] = kSecMatchLimitOne
        var result: CFTypeRef?
        guard SecItemCopyMatching(query as CFDictionary, &result) == errSecSuccess else { return nil }
        return result as? Data
    }

    private func writeItem(_ data: Data) {
        let attributes: [CFString: Any] = [
            kSecValueData: data,
            // Readable when the app is woken in the background after a restart, but never off this device.
            kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        let status = SecItemUpdate(baseQuery as CFDictionary, attributes as CFDictionary)
        if status == errSecItemNotFound {
            SecItemAdd(baseQuery.merging(attributes) { _, new in new } as CFDictionary, nil)
        }
    }

    private func deleteItem() {
        SecItemDelete(baseQuery as CFDictionary)
    }
}
