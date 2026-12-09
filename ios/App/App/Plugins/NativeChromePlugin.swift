import UIKit
import Capacitor

/// `NativeChrome` in src/mobile/plugins.ts: the web app's remote control for the native bars.
@objc(NativeChromePlugin)
final class NativeChromePlugin: CAPInstancePlugin, CAPBridgedPlugin {
    let identifier = "NativeChromePlugin"
    let jsName = "NativeChrome"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setTabs", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "selectTab", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setTopBar", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setVisibility", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setTheme", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setCanGoBack", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getLayout", returnType: CAPPluginReturnPromise),
    ]

    private weak var shell: ShellViewController?

    init(shell: ShellViewController) {
        self.shell = shell
        super.init()
    }

    override func load() {
        shell?.onEvent = { [weak self] event in
            switch event {
            case let .tabSelected(id, reselected):
                self?.notifyListeners("tabSelected", data: ["id": id, "reselected": reselected])
            case .backTapped:
                self?.notifyListeners("backTapped", data: [:])
            case let .actionTapped(id):
                self?.notifyListeners("actionTapped", data: ["id": id])
            case let .layoutChanged(layout):
                self?.notifyListeners("layoutChanged", data: Self.json(layout))
            }
        }
    }

    @objc func setTabs(_ call: CAPPluginCall) {
        let tabs: [ShellTab] = (call.getArray("tabs", JSObject.self) ?? []).compactMap { tab in
            guard let id = tab["id"] as? String else { return nil }
            return ShellTab(
                id: id,
                title: tab["title"] as? String ?? "",
                icon: tab["icon"] as? String ?? "",
                badge: tab["badge"] as? String
            )
        }
        let selected = call.getString("selected") ?? tabs.first?.id ?? ""
        onShell(call) { $0.defineTabs(tabs, selected: selected) }
    }

    @objc func selectTab(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("id is required") }
        onShell(call) { $0.selectTab(id) }
    }

    @objc func setTopBar(_ call: CAPPluginCall) {
        let title = call.getString("title") ?? ""
        let canGoBack = call.getBool("canGoBack") ?? false
        // "At most two": more would crowd out the title on a phone.
        let actions: [ShellAction] = (call.getArray("actions", JSObject.self) ?? []).prefix(2).compactMap { action in
            guard let id = action["id"] as? String else { return nil }
            return ShellAction(id: id, icon: action["icon"] as? String ?? "", label: action["label"] as? String ?? "")
        }
        onShell(call) { $0.setTopBar(title: title, canGoBack: canGoBack, actions: actions) }
    }

    @objc func setVisibility(_ call: CAPPluginCall) {
        let tabBar = call.getBool("tabBar") ?? true
        let topBar = call.getBool("topBar") ?? true
        let animated = call.getBool("animated") ?? false
        onShell(call) { $0.setVisibility(tabBar: tabBar, topBar: topBar, animated: animated) }
    }

    @objc func setTheme(_ call: CAPPluginCall) {
        let style: UIUserInterfaceStyle
        switch call.getString("mode") {
        case "light": style = .light
        case "dark": style = .dark
        default: style = .unspecified
        }
        let accent = call.getString("accent").flatMap(UIColor.init(hexString:))
        onShell(call) { $0.setTheme(style: style, accent: accent) }
    }

    @objc func setCanGoBack(_ call: CAPPluginCall) {
        let canGoBack = call.getBool("canGoBack") ?? false
        onShell(call) { $0.setCanGoBack(canGoBack) }
    }

    @objc func getLayout(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let shell = self?.shell else { return call.reject("The app shell is gone") }
            call.resolve(Self.json(shell.layout))
        }
    }

    /// Plugin calls arrive on a background queue; the bars are UIKit.
    private func onShell(_ call: CAPPluginCall, _ work: @escaping (ShellViewController) -> Void) {
        DispatchQueue.main.async { [weak self] in
            guard let shell = self?.shell else { return call.reject("The app shell is gone") }
            work(shell)
            call.resolve()
        }
    }

    private static func json(_ layout: ShellLayout) -> [String: Any] {
        [
            "width": Double(layout.width),
            "height": Double(layout.height),
            "widthClass": layout.isExpanded ? "expanded" : "compact",
            "unfolded": layout.unfolded,
        ]
    }
}
