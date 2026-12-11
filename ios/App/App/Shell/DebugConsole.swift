#if DEBUG
import UIKit
import WebKit

/// Debug builds only, and only when launched with `-LMDebugDir <folder>` (a simulator can read
/// the Mac's disk): a way to drive the running app from a terminal without touching it.
/// Drop `<name>.cmd` in the folder and `<name>.out` appears. The first line is the kind:
///
///     js        the rest is the body of an async function run in the web app; its return value is the output
///     native    dump | cookies <domain> | views | backswipe
///
/// Real touches need XCUITest; this covers everything else.
final class DebugConsole {
    private let folder: URL
    private weak var shell: ShellViewController?
    private var timer: Timer?
    private var hinge: String = "unavailable"

    static func start(shell: ShellViewController) -> DebugConsole? {
        guard let path = UserDefaults.standard.string(forKey: "LMDebugDir") else { return nil }
        let console = DebugConsole(folder: URL(fileURLWithPath: path, isDirectory: true), shell: shell)
        console.timer = Timer.scheduledTimer(withTimeInterval: 0.2, repeats: true) { [weak console] _ in console?.poll() }
        return console
    }

    private init(folder: URL, shell: ShellViewController) {
        self.folder = folder
        self.shell = shell
        if #available(iOS 27.1, *) {
            shell.view.addInteraction(UIHingeInteraction { [weak self] _, update in
                guard let hinge = update.hinge else { self?.hinge = "none"; return }
                let status: String
                switch hinge.status {
                case .closed: status = "closed"
                case .partiallyOpen: status = "partiallyOpen"
                case .fullyOpen: status = "fullyOpen"
                default: status = "unknown"
                }
                self?.hinge = "\(status) angle=\(hinge.angle)"
            })
        }
    }

    private func poll() {
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        for file in files.filter({ $0.pathExtension == "cmd" }).sorted(by: { $0.path < $1.path }) {
            guard let text = try? String(contentsOf: file, encoding: .utf8) else { continue }
            try? FileManager.default.removeItem(at: file)
            let output = file.deletingPathExtension().appendingPathExtension("out")
            let (kind, body) = Self.split(text)
            run(kind: kind, body: body) { result in
                try? result.write(to: output, atomically: true, encoding: .utf8)
            }
        }
    }

    private static func split(_ text: String) -> (String, String) {
        guard let newline = text.firstIndex(of: "\n") else { return (text.trimmingCharacters(in: .whitespaces), "") }
        return (text[..<newline].trimmingCharacters(in: .whitespaces), String(text[text.index(after: newline)...]))
    }

    private func run(kind: String, body: String, done: @escaping (String) -> Void) {
        guard let shell else { return done("no shell") }
        switch kind {
        case "js":
            guard let webView = shell.bridgeController.webView else { return done("no web view") }
            webView.callAsyncJavaScript(body, arguments: [:], in: nil, in: .page) { result in
                switch result {
                case let .success(value): done(Self.describe(value))
                case let .failure(error): done("ERROR \(error)")
                }
            }
        case "native":
            let words = body.trimmingCharacters(in: .whitespacesAndNewlines).split(separator: " ", maxSplits: 1).map(String.init)
            switch words.first {
            case "dump": done(dump(shell))
            case "views":
                let roots: [UIView] = [shell.tabBar, shell.navigation.navigationBar]
                done(roots.map { String(describing: $0.perform(Selector(("recursiveDescription")))?.takeUnretainedValue() ?? "" as AnyObject) }.joined(separator: "\n\n"))
            case "cookies":
                // Names and flags only: the values are the student's session.
                let domains = [words.count > 1 ? words[1] : "lectio.dk"]
                let describe = { (cookie: HTTPCookie) in
                    "\(cookie.domain) \(cookie.name) len=\(cookie.value.count) httpOnly=\(cookie.isHTTPOnly) secure=\(cookie.isSecure) session=\(cookie.isSessionOnly)"
                }
                let http = CookieStores.httpCookies(for: domains).map(describe).sorted()
                CookieStores.browser.getAllCookies { cookies in
                    let browser = cookies.filter { CookieStores.cookie($0, belongsTo: domains) }.map(describe).sorted()
                    done("http:\n" + http.joined(separator: "\n") + "\nbrowser:\n" + browser.joined(separator: "\n"))
                }
            case "backswipe": shell.webHost.onBackSwipe?(); done("ok")
            default: done("unknown native command")
            }
        default:
            done("unknown kind \(kind)")
        }
    }

    private static func describe(_ value: Any?) -> String {
        guard let value else { return "undefined" }
        if JSONSerialization.isValidJSONObject(value),
           let data = try? JSONSerialization.data(withJSONObject: value, options: [.prettyPrinted, .sortedKeys]) {
            return String(decoding: data, as: UTF8.self)
        }
        return String(describing: value)
    }

    private func dump(_ shell: ShellViewController) -> String {
        let window = shell.view.window
        let screen = window?.windowScene?.screen
        let traits = shell.traitCollection
        var lines: [String] = []
        lines.append("screen bounds=\(String(describing: screen?.bounds)) native=\(String(describing: screen?.nativeBounds)) scale=\(String(describing: screen?.scale))")
        lines.append("scene bounds=\(String(describing: window?.windowScene?.coordinateSpace.bounds)) orientation=\(String(describing: window?.windowScene?.effectiveGeometry.interfaceOrientation.rawValue))")
        lines.append("window bounds=\(String(describing: window?.bounds)) safe=\(String(describing: window?.safeAreaInsets))")
        lines.append("traits h=\(traits.horizontalSizeClass.rawValue) v=\(traits.verticalSizeClass.rawValue) idiom=\(traits.userInterfaceIdiom.rawValue) style=\(traits.userInterfaceStyle.rawValue)")
        if #available(iOS 27.1, *) {
            lines.append("verticalBarEdge=\(traits.verticalBarEdge.rawValue)")
        }
        lines.append("hinge=\(hinge)")
        lines.append("layout=\(shell.layout) expanded=\(shell.layout.isExpanded)")
        lines.append("tabBar frame=\(shell.tabBar.frame) hidden=\(shell.tabBar.isHidden) selected=\(shell.selectedIndex)")
        let bar = shell.navigation.navigationBar
        lines.append("navBar frame=\(bar.convert(bar.bounds, to: nil)) hidden=\(shell.navigation.isNavigationBarHidden)")
        if let webView = shell.bridgeController.webView {
            lines.append("webView frame=\(webView.convert(webView.bounds, to: nil)) safe=\(webView.safeAreaInsets) inWindow=\(webView.window != nil)")
            lines.append("scroll contentInset=\(webView.scrollView.adjustedContentInset) offset=\(webView.scrollView.contentOffset) contentSize=\(webView.scrollView.contentSize)")
        }
        lines.append("presented=\(String(describing: shell.presentedViewController))")
        return lines.joined(separator: "\n")
    }
}
#endif
