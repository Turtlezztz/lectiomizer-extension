import UIKit

/// The web app's colours (src/styles/app.css), for what shows before and around the web view.
enum AppColors {
    /// `--color-bg`
    static let background = UIColor { $0.userInterfaceStyle == .dark ? UIColor(rgb: 0x0F0D0C) : UIColor(rgb: 0xFBFAF9) }
    /// `--color-accent`, until the web app sends its own with `setTheme`.
    static let accent = UIColor { $0.userInterfaceStyle == .dark ? UIColor(rgb: 0xEF6856) : UIColor(rgb: 0xE24A3F) }
}

extension UIColor {
    convenience init(rgb: UInt32) {
        self.init(
            red: CGFloat((rgb >> 16) & 0xFF) / 255,
            green: CGFloat((rgb >> 8) & 0xFF) / 255,
            blue: CGFloat(rgb & 0xFF) / 255,
            alpha: 1
        )
    }

    /// `#rrggbb`, as the web app sends its accent.
    convenience init?(hexString: String) {
        let hex = hexString.hasPrefix("#") ? String(hexString.dropFirst()) : hexString
        guard hex.count == 6, let value = UInt32(hex, radix: 16) else { return nil }
        self.init(rgb: value)
    }
}
