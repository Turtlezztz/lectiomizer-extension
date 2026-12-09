import UIKit
import Capacitor

/// `WebSession` in src/mobile/plugins.ts: the in-app browser, and the cookie copying that lets
/// a sign-in made there carry over to the app's own Lectio requests.
@objc(WebSessionPlugin)
final class WebSessionPlugin: CAPInstancePlugin, CAPBridgedPlugin {
    let identifier = "WebSessionPlugin"
    let jsName = "WebSession"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "close", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearCookies", returnType: CAPPluginReturnPromise),
    ]

    private weak var presenter: UIViewController?
    /// The browser that is showing, from the `open` call until that call has resolved.
    private var session: (browser: BrowserViewController, call: CAPPluginCall, domains: [String])?

    init(presenter: UIViewController) {
        self.presenter = presenter
        super.init()
    }

    @objc func open(_ call: CAPPluginCall) {
        guard let url = call.getString("url").flatMap(URL.init(string:)),
              let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http"
        else { return call.reject("url must be an http(s) address") }

        var finishPattern: NSRegularExpression?
        if let source = call.getString("finishPattern"), !source.isEmpty {
            guard let pattern = try? NSRegularExpression(pattern: source, options: [.caseInsensitive]) else {
                return call.reject("finishPattern is not a valid regular expression")
            }
            finishPattern = pattern
        }
        let title = call.getString("title")
        let domains = (call.getArray("cookieDomains", String.self) ?? []).filter { !$0.isEmpty }

        DispatchQueue.main.async { [weak self] in
            guard let self, let presenter = self.presenter else { return call.reject("The app shell is gone") }
            guard self.session == nil else { return call.reject("A browser is already open") }

            let browser = BrowserViewController(url: url, title: title, finishPattern: finishPattern) { [weak self] result in
                self?.finish(result)
            }
            self.session = (browser, call, domains)

            CookieStores.copyToBrowser(domains: domains) {
                let navigation = UINavigationController(rootViewController: browser)
                navigation.modalPresentationStyle = .fullScreen
                Self.topmost(from: presenter).present(navigation, animated: true)
                browser.start()
            }
        }
    }

    @objc func close(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            self?.session?.browser.close()
            call.resolve()
        }
    }

    @objc func clearCookies(_ call: CAPPluginCall) {
        let domains = (call.getArray("domains", String.self) ?? []).filter { !$0.isEmpty }
        DispatchQueue.main.async {
            CookieStores.clear(domains: domains) {
                SessionCookieVault.shared.saveNow()
                call.resolve()
            }
        }
    }

    /// Every way the browser closes ends here, once.
    private func finish(_ result: BrowserViewController.Result) {
        guard let session else { return }
        CookieStores.copyFromBrowser(domains: session.domains) { [weak self] in
            SessionCookieVault.shared.saveNow()
            let done = {
                self?.session = nil
                session.call.resolve(["finished": result.finished, "url": result.url])
            }
            if let presenting = session.browser.navigationController?.presentingViewController {
                presenting.dismiss(animated: true, completion: done)
            } else {
                done()
            }
        }
    }

    /// Something else may already be presented over the shell (a share sheet, an alert).
    private static func topmost(from controller: UIViewController) -> UIViewController {
        var top = controller
        while let presented = top.presentedViewController, !presented.isBeingDismissed { top = presented }
        return top
    }
}
