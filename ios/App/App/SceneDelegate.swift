import UIKit
import Capacitor

// UIKit owns the window (not SwiftUI): the shell is a UITabBarController, and the system
// only moves its bars for the device (the iPhone Duo's vertical bar) when it is the window's root.
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: windowScene)
        window.backgroundColor = AppColors.background
        window.tintColor = AppColors.accent
        window.rootViewController = ShellViewController()
        window.makeKeyAndVisible()
        self.window = window
        // Links the app was launched with; Capacitor holds them until its plugins are listening.
        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }

    func sceneDidEnterBackground(_ scene: UIScene) {
        // iOS may kill the app at any point after this without telling it.
        SessionCookieVault.shared.saveNow()
    }
}
