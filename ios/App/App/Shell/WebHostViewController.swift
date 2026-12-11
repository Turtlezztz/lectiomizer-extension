import UIKit
import Capacitor

/// The navigation controller's only page: the web view, full size under the bars.
/// The web app navigates inside it; the bars above only describe where it is.
final class WebHostViewController: UIViewController, UIGestureRecognizerDelegate {
    let bridgeController: BridgeViewController
    var onBackSwipe: (() -> Void)?

    /// The web app has somewhere to go back to (`setCanGoBack`).
    var isBackSwipeEnabled = false {
        didSet { backSwipe.isEnabled = isBackSwipeEnabled }
    }

    private lazy var backSwipe: UIScreenEdgePanGestureRecognizer = {
        let recognizer = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(handleBackSwipe(_:)))
        recognizer.edges = .left
        recognizer.delegate = self
        recognizer.isEnabled = false
        return recognizer
    }()

    init(bridgeController: BridgeViewController) {
        self.bridgeController = bridgeController
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = AppColors.background

        addChild(bridgeController)
        // Frame-based on purpose: Capacitor's Keyboard plugin resizes the web view by setting its frame.
        bridgeController.view.frame = view.bounds
        bridgeController.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(bridgeController.view)
        bridgeController.didMove(toParent: self)

        // Lets the bars follow the page when the document itself scrolls (scroll-edge effect, tap-to-top).
        if let scrollView = bridgeController.webView?.scrollView {
            setContentScrollView(scrollView)
        }
        view.addGestureRecognizer(backSwipe)
    }

    override var childForStatusBarStyle: UIViewController? { bridgeController }
    override var childForStatusBarHidden: UIViewController? { bridgeController }
    override var childForHomeIndicatorAutoHidden: UIViewController? { bridgeController }

    // MARK: Edge swipe

    /// There is no previous page to drag in (the web app draws both), so the swipe is a trigger:
    /// it fires once the finger has clearly left the edge, like the system's own back gesture commits.
    @objc private func handleBackSwipe(_ recognizer: UIScreenEdgePanGestureRecognizer) {
        guard recognizer.state == .changed, recognizer.translation(in: view).x > 24 else { return }
        // Ends this gesture, so one swipe is one step back.
        recognizer.isEnabled = false
        recognizer.isEnabled = isBackSwipeEnabled
        onBackSwipe?()
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldBeRequiredToFailBy otherGestureRecognizer: UIGestureRecognizer) -> Bool {
        // The web view's own pans (scrolling, text selection) wait until it is clear this is not a back swipe.
        otherGestureRecognizer is UIPanGestureRecognizer
    }
}
