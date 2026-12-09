import UIKit
import Capacitor

/// The window's root: the system tab bar and navigation bar around the one web view.
///
/// The web app does all navigation itself (hash router), so the containers hold no pages of
/// their own. The tab bar controller has one empty slot per tab; the single navigation
/// controller with the web view moves into whichever slot is selected. That keeps the bars
/// entirely the system's: their look on this iOS version, where the device puts them (the
/// bottom on an iPhone, the vertical bar on an iPhone Duo's wide screens, the top on an iPad)
/// and the safe area the web view reports as `env(safe-area-inset-*)`.
final class ShellViewController: UITabBarController, UITabBarControllerDelegate {
    // Lazy, and wired to the shell on creation: UITabBarController loads its view inside its own
    // initializer, so viewDidLoad (and with it Capacitor's plugin registration) runs before init() returns.
    private(set) lazy var bridgeController: BridgeViewController = {
        let controller = BridgeViewController()
        controller.shell = self
        return controller
    }()
    private(set) lazy var webHost = WebHostViewController(bridgeController: bridgeController)
    private(set) lazy var navigation = UINavigationController(rootViewController: webHost)

    /// To the NativeChrome plugin.
    var onEvent: ((ShellEvent) -> Void)?

    private var tabModels: [ShellTab] = []
    private var slots: [String: TabSlotViewController] = [:]
    /// Holds the web view until the web app has defined its tabs.
    private let bootSlot = TabSlotViewController()

    // What the web app asked for with setVisibility; nothing shows before it has set tabs.
    private var wantsTabBar = true
    private var wantsTopBar = true

    private var topBarActions: [ShellAction] = []
    private var showsBackButton = false

    private var themeStyle: UIUserInterfaceStyle = .unspecified
    private var themeAccent: UIColor?

    private var isReselecting = false
    private var reportedLayout: ShellLayout?
    private var layoutReportScheduled = false
    /// nil: no hinge, or an iOS that can't tell.
    private var hingeIsOpen: Bool?

    #if DEBUG
    private var debugConsole: DebugConsole?
    #endif

    init() {
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = AppColors.background
        delegate = self

        navigation.setNavigationBarHidden(true, animated: false)
        webHost.onBackSwipe = { [weak self] in self?.onEvent?(.backTapped) }

        setViewControllers([bootSlot], animated: false)
        bootSlot.adopt(navigation)
        applyVisibility(animated: false)

        observeHinge()
        #if DEBUG
        debugConsole = DebugConsole.start(shell: self)
        #endif
    }

    override func viewIsAppearing(_ animated: Bool) {
        super.viewIsAppearing(animated)
        applyTheme()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        compensateHiddenTabBar()
        scheduleLayoutReport()
    }

    // MARK: Vertical bar

    // On an iPhone Duo the system moves the tab bar, the bar buttons and the status bar into one
    // vertical bar at the trailing edge wherever the screen is short for its width (both
    // orientations of the outer screen, the inner screen held wide). By default that is left to
    // the system: it is where every app's tabs are on that device, and the web view's
    // safe-area-inset-right covers it. `LMVerticalBar` = `disabled` in Info.plist (or as a launch
    // argument, to compare) keeps ordinary top and bottom bars in every posture instead.
    private static let disablesVerticalBar: Bool = {
        let setting = UserDefaults.standard.string(forKey: "LMVerticalBar")
            ?? Bundle.main.object(forInfoDictionaryKey: "LMVerticalBar") as? String
        return setting == "disabled"
    }()

    @available(iOS 27.1, *)
    override var preferredVerticalBarBehavior: UIVerticalBarBehavior {
        Self.disablesVerticalBar ? .disabled : .automatic
    }

    @available(iOS 27.1, *)
    override var childForPreferredVerticalBarBehavior: UIViewController? {
        // nil: this controller decides, instead of the tab's (empty) view controller.
        Self.disablesVerticalBar ? nil : super.childForPreferredVerticalBarBehavior
    }

    // MARK: Tabs

    func defineTabs(_ models: [ShellTab], selected: String) {
        let previous = tabModels
        // An id can only be one tab; a repeated one would otherwise be two tabs sharing a view controller.
        var seen = Set<String>()
        let models = models.filter { seen.insert($0.id).inserted }
        tabModels = models

        // Slots that stay keep their view controller, so the bar doesn't rebuild what didn't change.
        slots = Dictionary(uniqueKeysWithValues: models.map { ($0.id, slots[$0.id] ?? TabSlotViewController()) })
        for model in models {
            guard let item = slots[model.id]?.tabBarItem else { continue }
            if item.title != model.title { item.title = model.title }
            if item.image == nil || previous.first(where: { $0.id == model.id })?.icon != model.icon {
                item.image = NativeIcons.tabImage(model.icon)
            }
            let badge = (model.badge?.isEmpty ?? true) ? nil : model.badge
            if item.badgeValue != badge { item.badgeValue = badge }
        }

        let controllers = models.isEmpty ? [bootSlot] : models.compactMap { slots[$0.id] }
        if viewControllers != controllers {
            // The web view leaves with a slot that goes away; park it in one that stays first.
            let target = slots[selected] ?? controllers[0]
            target.adopt(navigation)
            setViewControllers(controllers, animated: false)
        }
        select(selected)
        applyVisibility(animated: false)
    }

    func selectTab(_ id: String) {
        select(id)
    }

    /// Selection that comes from the web app (its route changed). UIKit only tells the
    /// delegate about taps, so this is never reported back.
    private func select(_ id: String) {
        guard let slot = slots[id] ?? (viewControllers?.first as? TabSlotViewController) else { return }
        slot.adopt(navigation)
        if selectedViewController !== slot { selectedViewController = slot }
    }

    func tabBarController(_ tabBarController: UITabBarController, shouldSelect viewController: UIViewController) -> Bool {
        isReselecting = viewController === selectedViewController
        // Before the switch, so the web view is already in the slot that is about to show.
        (viewController as? TabSlotViewController)?.adopt(navigation)
        return true
    }

    func tabBarController(_ tabBarController: UITabBarController, didSelect viewController: UIViewController) {
        guard let id = slots.first(where: { $0.value === viewController })?.key else { return }
        // The web app navigates; until it has, the old page stays under the new tab.
        onEvent?(.tabSelected(id: id, reselected: isReselecting))
        isReselecting = false
    }

    // MARK: Top bar

    func setTopBar(title: String, canGoBack: Bool, actions: [ShellAction]) {
        let item = webHost.navigationItem
        if item.title != title { item.title = title }

        if canGoBack != showsBackButton {
            showsBackButton = canGoBack
            item.leftBarButtonItem = canGoBack ? makeBackButton() : nil
        }
        if actions != topBarActions {
            topBarActions = actions
            // The array's first item sits at the trailing edge; the web app lists them in reading order.
            item.rightBarButtonItems = actions.reversed().map { action in
                let button = UIBarButtonItem(
                    image: NativeIcons.barImage(action.icon),
                    primaryAction: UIAction { [weak self] _ in self?.onEvent?(.actionTapped(id: action.id)) }
                )
                button.accessibilityLabel = action.label
                button.title = action.label
                return button
            }
        }
        tintBarButtons()
    }

    /// Since iOS 26 bar buttons are drawn in the label colour whatever the window's tint is;
    /// the contract wants them in the accent, so each one is told.
    private func tintBarButtons() {
        let item = webHost.navigationItem
        let accent = themeAccent ?? AppColors.accent
        ((item.leftBarButtonItems ?? []) + (item.rightBarButtonItems ?? [])).forEach { $0.tintColor = accent }
    }

    private func makeBackButton() -> UIBarButtonItem {
        let button = UIBarButtonItem(
            image: UIImage(systemName: "chevron.backward"),
            primaryAction: UIAction { [weak self] _ in self?.onEvent?(.backTapped) }
        )
        button.accessibilityLabel = "Tilbage"
        return button
    }

    func setCanGoBack(_ canGoBack: Bool) {
        webHost.isBackSwipeEnabled = canGoBack
    }

    // MARK: Visibility

    func setVisibility(tabBar: Bool, topBar: Bool, animated: Bool) {
        wantsTabBar = tabBar
        wantsTopBar = topBar
        applyVisibility(animated: animated)
    }

    private func applyVisibility(animated: Bool) {
        let hasTabs = !tabModels.isEmpty
        let hidesTabBar = !(wantsTabBar && hasTabs)
        if #available(iOS 18.0, *) {
            if isTabBarHidden != hidesTabBar { setTabBarHidden(hidesTabBar, animated: animated) }
        } else if tabBar.isHidden != hidesTabBar {
            tabBar.isHidden = hidesTabBar
            view.setNeedsLayout()
        }
        let hidesTopBar = !(wantsTopBar && hasTabs)
        if navigation.isNavigationBarHidden != hidesTopBar { navigation.setNavigationBarHidden(hidesTopBar, animated: animated) }
    }

    /// iOS 16 and 17 have no way to hide the tab bar that also gives its space back, so there
    /// the slots' safe area is corrected to what it is without the bar.
    private func compensateHiddenTabBar() {
        if #available(iOS 18.0, *) { return }
        for slot in [bootSlot] + Array(slots.values) where slot.isViewLoaded {
            guard tabBar.isHidden, let window = view.window else {
                slot.additionalSafeAreaInsets.bottom = 0
                continue
            }
            let fromSystem = slot.view.safeAreaInsets.bottom - slot.additionalSafeAreaInsets.bottom
            slot.additionalSafeAreaInsets.bottom = window.safeAreaInsets.bottom - fromSystem
        }
    }

    // MARK: Theme

    func setTheme(style: UIUserInterfaceStyle, accent: UIColor?) {
        themeStyle = style
        themeAccent = accent
        applyTheme()
    }

    /// On the window, so everything presented over the shell (the in-app browser, share sheets) follows too.
    private func applyTheme() {
        guard let window = viewIfLoaded?.window else { return }
        window.overrideUserInterfaceStyle = themeStyle
        window.tintColor = themeAccent ?? AppColors.accent
        tintBarButtons()
    }

    // MARK: Layout

    var layout: ShellLayout {
        let size = bridgeController.viewIfLoaded?.bounds.size ?? view.bounds.size
        return ShellLayout(width: size.width, height: size.height, unfolded: hingeIsOpen ?? false)
    }

    /// Rotation and unfolding lay out many times; the web app hears once, with where it ended.
    private func scheduleLayoutReport() {
        guard !layoutReportScheduled else { return }
        layoutReportScheduled = true
        DispatchQueue.main.async { [weak self] in
            self?.layoutReportScheduled = false
            self?.reportLayout()
        }
    }

    private func reportLayout() {
        let layout = self.layout
        guard layout != reportedLayout, layout.width > 0 else { return }
        reportedLayout = layout
        onEvent?(.layoutChanged(layout))
    }

    private func observeHinge() {
        guard #available(iOS 27.1, *) else { return }
        // The only public fold signal: the scene just changes size and screen like any resize.
        // A hinge that is open at all means the inner display is the one in use.
        view.addInteraction(UIHingeInteraction { [weak self] _, update in
            guard let self else { return }
            switch update.hinge?.status {
            case .partiallyOpen, .fullyOpen: self.hingeIsOpen = true
            case .closed: self.hingeIsOpen = false
            default: self.hingeIsOpen = nil
            }
            // The hinge moves before the app is handed the other display. The resize that follows
            // reports both at once; this is for a hinge change that comes with no resize.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.75) { [weak self] in self?.reportLayout() }
        })
    }
}
