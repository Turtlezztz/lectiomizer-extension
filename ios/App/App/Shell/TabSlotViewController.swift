import UIKit

/// What a tab of the tab bar controller shows. There is one web view for the whole app,
/// so the slots are empty and the selected one holds the shared content (see ShellViewController).
final class TabSlotViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = AppColors.background
    }

    func adopt(_ content: UIViewController) {
        guard content.parent !== self else { return }
        if content.parent != nil {
            content.willMove(toParent: nil)
            content.view.removeFromSuperview()
            content.removeFromParent()
        }
        addChild(content)
        content.view.frame = view.bounds
        content.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(content.view)
        content.didMove(toParent: self)
    }

    // The status bar and home indicator are the web app's to decide (Capacitor's SystemBars plugin).
    override var childForStatusBarStyle: UIViewController? { children.first }
    override var childForStatusBarHidden: UIViewController? { children.first }
    override var childForHomeIndicatorAutoHidden: UIViewController? { children.first }
}
