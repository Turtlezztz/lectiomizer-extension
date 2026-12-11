import UIKit

// What the web app asks of the native bars, and what they tell it back
// (the NativeChrome contract in src/mobile/plugins.ts, without Capacitor's types).

struct ShellTab: Equatable {
    let id: String
    let title: String
    let icon: String
    let badge: String?
}

struct ShellAction: Equatable {
    let id: String
    let icon: String
    let label: String
}

struct ShellLayout: Equatable {
    /// The web view's size in points, which is CSS px.
    var width: CGFloat
    var height: CGFloat
    var unfolded: Bool

    /// The contract's `expanded`: room for a second column.
    var isExpanded: Bool { width >= 600 }
}

enum ShellEvent {
    case tabSelected(id: String, reselected: Bool)
    case backTapped
    case actionTapped(id: String)
    case layoutChanged(ShellLayout)
}

/// The contract's `NativeIcon` vocabulary as SF Symbols.
enum NativeIcons {
    private static let symbols: [String: String] = [
        "schedule": "calendar",
        "homework": "book",
        "assistant": "sparkles",
        "more": "ellipsis",
        "search": "magnifyingglass",
        "bell": "bell",
        "settings": "gearshape",
        "share": "square.and.arrow.up",
        "refresh": "arrow.clockwise",
        "add": "plus",
        "close": "xmark",
    ]

    /// Outlined, as bar buttons are.
    static func barImage(_ icon: String) -> UIImage? {
        UIImage(systemName: symbols[icon] ?? "circle")
    }

    /// Filled where the symbol has a fill, as the system's own tab bars are.
    static func tabImage(_ icon: String) -> UIImage? {
        let name = symbols[icon] ?? "circle"
        return UIImage(systemName: name + ".fill") ?? UIImage(systemName: name)
    }
}
