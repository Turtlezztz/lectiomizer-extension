import Foundation
import WebKit

/// The two places cookies live in the app, and the copying between them.
///
/// `http` is what CapacitorHttp sends with: it uses `URLSession.shared`, whose cookies are
/// `HTTPCookieStorage.shared` (node_modules/@capacitor/ios, CapacitorUrlRequest.getUrlSession).
/// `browser` is WebKit's default store, where the in-app browser signs in. Both are on this
/// device only; cookies are never sent anywhere but to the site that set them.
enum CookieStores {
    static var http: HTTPCookieStorage { .shared }
    static var browser: WKHTTPCookieStore { WKWebsiteDataStore.default().httpCookieStore }

    /// A cookie for one of the domains or a subdomain of one ("lectio.dk" covers ".lectio.dk" and "www.lectio.dk").
    static func cookie(_ cookie: HTTPCookie, belongsTo domains: [String]) -> Bool {
        let host = normalized(cookie.domain)
        return domains.contains { domain in
            let domain = normalized(domain)
            return !domain.isEmpty && (host == domain || host.hasSuffix("." + domain))
        }
    }

    private static func normalized(_ domain: String) -> String {
        let lowered = domain.lowercased()
        return lowered.hasPrefix(".") ? String(lowered.dropFirst()) : lowered
    }

    static func httpCookies(for domains: [String]) -> [HTTPCookie] {
        (http.cookies ?? []).filter { cookie($0, belongsTo: domains) }
    }

    /// HTTP client → browser, before the browser's first load.
    static func copyToBrowser(domains: [String], completion: @escaping () -> Void) {
        let group = DispatchGroup()
        for cookie in httpCookies(for: domains) {
            group.enter()
            browser.setCookie(cookie) { group.leave() }
        }
        group.notify(queue: .main, execute: completion)
    }

    /// Browser → HTTP client when the browser closes, replacing what the HTTP client had for the
    /// domains: a cookie the site deleted (signing out) must not survive in the other store.
    static func copyFromBrowser(domains: [String], completion: @escaping () -> Void) {
        guard !domains.isEmpty else { return completion() }
        browser.getAllCookies { cookies in
            httpCookies(for: domains).forEach(http.deleteCookie)
            cookies.filter { cookie($0, belongsTo: domains) }.forEach(http.setCookie)
            completion()
        }
    }

    /// Signing out locally: the domains' cookies go from both stores.
    static func clear(domains: [String], completion: @escaping () -> Void) {
        httpCookies(for: domains).forEach(http.deleteCookie)
        browser.getAllCookies { cookies in
            let group = DispatchGroup()
            for cookie in cookies where self.cookie(cookie, belongsTo: domains) {
                group.enter()
                browser.delete(cookie) { group.leave() }
            }
            group.notify(queue: .main, execute: completion)
        }
    }
}
