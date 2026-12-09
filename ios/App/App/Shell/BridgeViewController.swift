import UIKit
import Capacitor

/// Capacitor's web view, with the app's own two plugins.
final class BridgeViewController: CAPBridgeViewController {
    weak var shell: ShellViewController?

    override func capacitorDidLoad() {
        // App-local plugins are not in capacitor.config.json's packageClassList (the CLI writes that
        // from node_modules), so they are registered here, before the web app loads.
        if let shell {
            bridge?.registerPluginInstance(NativeChromePlugin(shell: shell))
            bridge?.registerPluginInstance(WebSessionPlugin(presenter: shell))
        }
        // The app's background instead of white while the web app starts, and behind overscroll.
        webView?.isOpaque = false
        webView?.backgroundColor = AppColors.background
        webView?.scrollView.backgroundColor = AppColors.background
    }
}
