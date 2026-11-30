import Cocoa
import WebKit

/// The app has three steps: choose a school, log in to its Lectio (in our own web view), and a
/// "you're logged in" page. The school and the login are saved to the App Group (LectioSession),
/// where the Safari extension's handler reads them.
class ViewController: NSViewController, WKNavigationDelegate, WKUIDelegate, NSTableViewDataSource, NSTableViewDelegate, NSSearchFieldDelegate {

    @IBOutlet var webView: WKWebView!

    private enum Step { case pickSchool, login, loggedIn }

    private var school = LectioSession.loadSchool()
    private var schools: [LectioSession.School] = []
    private var filtered: [LectioSession.School] = []

    // Top bar
    private let titleLabel = NSTextField(labelWithString: "")
    private lazy var changeSchoolButton = NSButton(title: "Skift skole", target: self, action: #selector(changeSchool))
    private lazy var logOutButton = NSButton(title: "Log ud", target: self, action: #selector(logOut))

    // School picker
    private let pickerView = NSStackView()
    private let searchField = NSSearchField()
    private let table = NSTableView()
    private let pickerMessage = NSTextField(labelWithString: "Henter skoler fra Lectio …")

    // Logged in
    private let doneView = NSStackView()
    private let doneDetail = NSTextField(wrappingLabelWithString: "")

    // Checking a saved login, before deciding between the login page and "logged in".
    private let checkingLabel = NSTextField(labelWithString: "Tjekker dit Lectio-login …")

    override func viewDidLoad() {
        super.viewDidLoad()
        buildLayout()
        webView.navigationDelegate = self
        webView.uiDelegate = self
        NotificationCenter.default.addObserver(self, selector: #selector(appBecameActive), name: NSApplication.didBecomeActiveNotification, object: nil)
        loadSchools()
        // `open Lectiomizer.app --args --reset`: forget the school and the login, to try the
        // whole flow from the start.
        if CommandLine.arguments.contains("--reset") {
            school = nil
            LectioSession.saveSchool(nil)
            forgetLogin { [weak self] in self?.start() }
        } else {
            start()
        }
    }

    // MARK: Steps

    /// Where to begin: the picker without a school, otherwise check the login by loading the forside.
    private func start() {
        guard let school else { return show(.pickSchool) }
        titleLabel.stringValue = school.name
        checkingLabel.isHidden = false
        webView.isHidden = true
        doneView.isHidden = true
        pickerView.isHidden = true
        // Forsiden sends a logged-out visitor on to login.aspx (and from there to Unilogin).
        webView.load(URLRequest(url: forside(school)))
    }

    private func show(_ step: Step) {
        checkingLabel.isHidden = true
        pickerView.isHidden = step != .pickSchool
        webView.isHidden = step != .login
        doneView.isHidden = step != .loggedIn
        changeSchoolButton.isHidden = step == .pickSchool
        logOutButton.isHidden = step != .loggedIn
        switch step {
        case .pickSchool:
            titleLabel.stringValue = "Vælg din skole"
            view.window?.makeFirstResponder(searchField)
        case .login:
            titleLabel.stringValue = "Log ind på \(school?.name ?? "Lectio")"
        case .loggedIn:
            titleLabel.stringValue = school?.name ?? ""
            doneDetail.stringValue = "Lectiomizer i Safari bruger nu dit Lectio-login hos \(school?.name ?? "din skole"). Du kan lukke dette vindue og åbne Lectiomizer fra ikonet i Safaris værktøjslinje."
        }
    }

    /// Coming back to the app (e.g. the extension sent the student here because the login ran
    /// out): check the saved login again.
    @objc private func appBecameActive() {
        if school != nil, !doneView.isHidden { start() }
    }

    private func forside(_ school: LectioSession.School) -> URL {
        URL(string: "https://www.lectio.dk/lectio/\(school.id)/forside.aspx")!
    }

    // MARK: Web view

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView.url?.scheme == "about" { return }  // cleared after logging in
        guard let url = webView.url, isLoggedInPage(url) else {
            // Lectio sent us to its login (or on to Unilogin): any saved login has run out.
            LectioSession.clear()
            show(.login)
            return
        }
        Task { await saveSession() }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { loadFailed(error) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { loadFailed(error) }

    private func loadFailed(_ error: Error) {
        if (error as NSError).code == NSURLErrorCancelled { return }
        show(.login)
    }

    /// Unilogin/MitID may open links in a new window: keep them in this one.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        webView.load(navigationAction.request)
        return nil
    }

    /// A page of the chosen school's Lectio that isn't the login page.
    private func isLoggedInPage(_ url: URL) -> Bool {
        guard let school else { return false }
        let path = url.path.lowercased()
        return LectioSession.isLectio(url) && path.hasPrefix("/lectio/\(school.id)/") && !path.contains("login")
    }

    private func saveSession() async {
        let cookies = await webView.configuration.websiteDataStore.httpCookieStore.allCookies().filter(LectioSession.isLectio)
        let userAgent = try? await webView.evaluateJavaScript("navigator.userAgent") as? String
        do {
            try LectioSession.save(.init(cookies: cookies, userAgent: userAgent, savedAt: Date()))
            show(.loggedIn)
            webView.load(URLRequest(url: URL(string: "about:blank")!))
        } catch {
            show(.login)
            titleLabel.stringValue = "Logget ind, men login kunne ikke gemmes: \(error.localizedDescription)"
        }
    }

    // MARK: Actions

    @objc private func logOut() {
        forgetLogin { [weak self] in self?.start() }
    }

    @objc private func changeSchool() {
        forgetLogin { [weak self] in
            guard let self else { return }
            school = nil
            LectioSession.saveSchool(nil)
            searchField.stringValue = ""
            filter()
            show(.pickSchool)
        }
    }

    private func pick(_ picked: LectioSession.School) {
        school = picked
        LectioSession.saveSchool(picked)
        start()
    }

    /// Drops the saved login and the web view's Lectio cookies (and Unilogin's, so the next
    /// login doesn't silently reuse the last one).
    private func forgetLogin(then done: @escaping () -> Void) {
        LectioSession.clear()
        let store = webView.configuration.websiteDataStore
        store.fetchDataRecords(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes()) { records in
            store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), for: records) { done() }
        }
    }

    // MARK: School list

    private func loadSchools() {
        let url = URL(string: "https://www.lectio.dk/lectio/login_list.aspx?showall=1")!
        URLSession(configuration: .ephemeral).dataTask(with: url) { data, _, error in
            let html = data.map { String(decoding: $0, as: UTF8.self) } ?? ""
            let found = Self.parseSchools(html)
            DispatchQueue.main.async {
                self.schools = found
                self.pickerMessage.stringValue = found.isEmpty ? "Kunne ikke hente skolelisten fra Lectio\(error.map { " (\($0.localizedDescription))" } ?? "")." : ""
                self.pickerMessage.isHidden = !found.isEmpty
                self.filter()
            }
        }.resume()
    }

    static func parseSchools(_ html: String) -> [LectioSession.School] {
        let regex = try! NSRegularExpression(pattern: #"<a href=['"]/lectio/(\d+)/default\.aspx['"]>([^<]+)</a>"#)
        var seen = Set<String>()
        let ns = html as NSString
        return regex.matches(in: html, range: NSRange(location: 0, length: ns.length)).compactMap { m in
            let id = ns.substring(with: m.range(at: 1))
            let name = decodeEntities(ns.substring(with: m.range(at: 2))).trimmingCharacters(in: .whitespacesAndNewlines)
            guard !name.isEmpty, seen.insert(id).inserted else { return nil }
            return .init(id: id, name: name)
        }.sorted { $0.name.compare($1.name, locale: Locale(identifier: "da")) == .orderedAscending }
    }

    private static func decodeEntities(_ s: String) -> String {
        guard s.contains("&"), let data = s.data(using: .utf8),
              let attributed = try? NSAttributedString(data: data, options: [.documentType: NSAttributedString.DocumentType.html, .characterEncoding: String.Encoding.utf8.rawValue], documentAttributes: nil)
        else { return s }
        return attributed.string
    }

    private func filter() {
        let needle = searchField.stringValue.trimmingCharacters(in: .whitespaces)
        filtered = needle.isEmpty ? schools : schools.filter { $0.name.range(of: needle, options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "da")) != nil }
        table.reloadData()
        if !filtered.isEmpty { table.selectRowIndexes([0], byExtendingSelection: false) }
    }

    func controlTextDidChange(_ obj: Notification) { filter() }

    /// Enter in the search field picks the selected school; arrow keys move the selection.
    func control(_ control: NSControl, textView: NSTextView, doCommandBy selector: Selector) -> Bool {
        switch selector {
        case #selector(NSResponder.insertNewline(_:)):
            if table.selectedRow >= 0 { pick(filtered[table.selectedRow]) }
            return true
        case #selector(NSResponder.moveDown(_:)), #selector(NSResponder.moveUp(_:)):
            let row = max(0, min(filtered.count - 1, table.selectedRow + (selector == #selector(NSResponder.moveDown(_:)) ? 1 : -1)))
            table.selectRowIndexes([row], byExtendingSelection: false)
            table.scrollRowToVisible(row)
            return true
        default:
            return false
        }
    }

    func numberOfRows(in tableView: NSTableView) -> Int { filtered.count }

    func tableView(_ tableView: NSTableView, viewFor tableColumn: NSTableColumn?, row: Int) -> NSView? {
        let cell = NSTextField(labelWithString: filtered[row].name)
        cell.lineBreakMode = .byTruncatingTail
        return cell
    }

    @objc private func tableClicked() {
        if table.clickedRow >= 0 { pick(filtered[table.clickedRow]) }
    }

    // MARK: Layout

    private func buildLayout() {
        titleLabel.font = .systemFont(ofSize: 15, weight: .semibold)
        titleLabel.lineBreakMode = .byTruncatingTail
        titleLabel.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        let spacer = NSView()
        spacer.setContentHuggingPriority(.init(1), for: .horizontal)
        let bar = NSStackView(views: [titleLabel, spacer, changeSchoolButton, logOutButton])
        bar.edgeInsets = NSEdgeInsets(top: 10, left: 16, bottom: 10, right: 12)

        // School picker
        searchField.placeholderString = "Søg efter skole …"
        searchField.delegate = self
        let column = NSTableColumn(identifier: .init("school"))
        table.addTableColumn(column)
        table.headerView = nil
        table.rowHeight = 26
        table.style = .inset
        table.dataSource = self
        table.delegate = self
        table.target = self
        table.action = #selector(tableClicked)
        let scroll = NSScrollView()
        scroll.documentView = table
        scroll.hasVerticalScroller = true
        let intro = NSTextField(wrappingLabelWithString: "Vælg den skole, du bruger Lectio på. Bagefter logger du ind, og så kan Lectiomizer i Safari hente dit skema, dine opgaver og beskeder.")
        intro.textColor = .secondaryLabelColor
        pickerMessage.textColor = .secondaryLabelColor
        for v in [intro, searchField, pickerMessage, scroll] as [NSView] { pickerView.addArrangedSubview(v) }
        pickerView.orientation = .vertical
        pickerView.alignment = .leading
        pickerView.spacing = 10
        pickerView.edgeInsets = NSEdgeInsets(top: 4, left: 16, bottom: 16, right: 16)
        for v in [intro, searchField, scroll] { v.widthAnchor.constraint(equalTo: pickerView.widthAnchor, constant: -32).isActive = true }

        // Logged in
        let check = NSImageView(image: NSImage(systemSymbolName: "checkmark.circle.fill", accessibilityDescription: nil)!)
        check.symbolConfiguration = .init(pointSize: 44, weight: .regular)
        check.contentTintColor = .systemGreen
        let headline = NSTextField(labelWithString: "Du er logget ind")
        headline.font = .systemFont(ofSize: 22, weight: .semibold)
        doneDetail.alignment = .center
        doneDetail.textColor = .secondaryLabelColor
        doneDetail.preferredMaxLayoutWidth = 420
        for v in [check, headline, doneDetail] as [NSView] { doneView.addArrangedSubview(v) }
        doneView.orientation = .vertical
        doneView.alignment = .centerX
        doneView.spacing = 12

        checkingLabel.textColor = .secondaryLabelColor

        for v in [bar, pickerView, webView!, doneView, checkingLabel] as [NSView] {
            v.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(v)
        }
        NSLayoutConstraint.activate([
            bar.topAnchor.constraint(equalTo: view.topAnchor),
            bar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            bar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            bar.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
            webView.topAnchor.constraint(equalTo: bar.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            pickerView.topAnchor.constraint(equalTo: bar.bottomAnchor),
            pickerView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            pickerView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            pickerView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            doneView.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            doneView.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            doneView.widthAnchor.constraint(lessThanOrEqualToConstant: 440),
            checkingLabel.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            checkingLabel.centerYAnchor.constraint(equalTo: view.centerYAnchor),
        ])
    }
}
