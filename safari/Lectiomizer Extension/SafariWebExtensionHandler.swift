import AppKit
import SafariServices
import os.log

/// Answers browser.runtime.sendNativeMessage from the extension:
///   {type: 'lectio-status'}                                → {session, cookies, savedAt?, school?: {id, name}}
///   {type: 'open-app'}                                     → {ok} (opens the app to choose a school / log in)
///   {type: 'lectio-fetch', url, method?, bodyBase64?, headers?}
///                                                         → {status, url, bodyBase64, contentType?, location?}
/// Fetches go out with the Lectio login the app saved (see LectioSession), never Safari's.
class SafariWebExtensionHandler: NSObject, NSExtensionRequestHandling {

    func beginRequest(with context: NSExtensionContext) {
        let message = (context.inputItems.first as? NSExtensionItem)?.userInfo?[SFExtensionMessageKey] as? [String: Any] ?? [:]
        Task {
            let reply = await Self.handle(message)
            let response = NSExtensionItem()
            response.userInfo = [SFExtensionMessageKey: reply]
            context.completeRequest(returningItems: [response], completionHandler: nil)
        }
    }

    static func handle(_ message: [String: Any]) async -> [String: Any] {
        switch message["type"] as? String {
        case "lectio-status":
            let stored = LectioSession.load()
            var reply: [String: Any] = [
                // Saved by the app once Lectio showed a logged-in page; it may have expired since
                // (a fetch then ends at login.aspx or a redirect to Unilogin).
                "session": !(stored?.cookies.isEmpty ?? true),
                "cookies": stored?.cookies.count ?? 0,
            ]
            if let savedAt = stored?.savedAt { reply["savedAt"] = savedAt.timeIntervalSince1970 * 1000 }
            if let school = LectioSession.loadSchool() { reply["school"] = ["id": school.id, "name": school.name] }
            return reply
        case "open-app":
            // The appex sits in Lectiomizer.app/Contents/PlugIns/; open (or bring forward) that app.
            let app = Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            let config = NSWorkspace.OpenConfiguration()
            config.activates = true
            do { try await NSWorkspace.shared.openApplication(at: app, configuration: config); return ["ok": true] }
            catch { return ["error": error.localizedDescription] }
        case "lectio-fetch":
            do { return try await LectioFetch.run(message) } catch {
                os_log(.error, "lectio-fetch failed: %{public}@", String(describing: error))
                return ["error": error.localizedDescription]
            }
        default:
            return ["error": "unknown message type"]
        }
    }
}
