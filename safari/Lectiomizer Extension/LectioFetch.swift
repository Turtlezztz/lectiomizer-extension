import Foundation

/// One Lectio request with the app's saved login. Cookies Lectio sets on the reply are
/// written back, so the shared session stays current.
enum LectioFetch {
    struct NotAllowed: LocalizedError {
        var errorDescription: String? { "only https://www.lectio.dk/ and https://lectio.dk/ URLs are allowed" }
    }

    static func run(_ message: [String: Any]) async throws -> [String: Any] {
        guard let string = message["url"] as? String, let url = URL(string: string), LectioSession.isLectio(url)
        else { throw NotAllowed() }

        var request = URLRequest(url: url)
        request.httpMethod = (message["method"] as? String)?.uppercased() ?? "GET"
        if let body = message["bodyBase64"] as? String { request.httpBody = Data(base64Encoded: body) }
        else if let body = message["body"] as? String { request.httpBody = Data(body.utf8) }
        for (name, value) in message["headers"] as? [String: String] ?? [:] {
            request.setValue(value, forHTTPHeaderField: name)
        }

        let stored = LectioSession.load()
        if let ua = stored?.userAgent, request.value(forHTTPHeaderField: "User-Agent") == nil {
            request.setValue(ua, forHTTPHeaderField: "User-Agent")
        }

        // A private, in-memory cookie jar seeded with the saved login: URLSession then sends
        // the right cookies on every redirect hop and collects what Lectio sets.
        let config = URLSessionConfiguration.ephemeral
        let jar = config.httpCookieStorage!
        stored?.cookies.forEach(jar.setCookie)
        let session = URLSession(configuration: config, delegate: StayOnLectio(), delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }

        let (data, response) = try await session.data(for: request)
        let http = response as? HTTPURLResponse

        // Only refresh an existing login; an anonymous fetch must not create a "session".
        if var stored, !stored.cookies.isEmpty {
            stored.cookies = (jar.cookies ?? []).filter(LectioSession.isLectio)
            stored.savedAt = Date()
            try? LectioSession.save(stored)
        }

        var reply: [String: Any] = [
            "status": http?.statusCode ?? 0,
            "url": response.url?.absoluteString ?? string,
            // Base64, so files and images survive the trip as well as pages.
            "bodyBase64": data.base64EncodedString(),
        ]
        if let type = http?.value(forHTTPHeaderField: "Content-Type") { reply["contentType"] = type }
        if let location = http?.value(forHTTPHeaderField: "Location") { reply["location"] = location }
        return reply
    }

    /// Follows redirects within Lectio only; a redirect elsewhere (Unilogin, when the login
    /// has expired) is returned as the 3xx itself.
    final class StayOnLectio: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
            completionHandler(request.url.map(LectioSession.isLectio) == true ? request : nil)
        }
    }
}
