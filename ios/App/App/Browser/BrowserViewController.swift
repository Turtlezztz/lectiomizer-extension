import UIKit
import WebKit

/// The in-app browser: Lectio's login (UniLogin/MitID), Lectio pages the app only links to,
/// outside links and OAuth sign-ins. A plain page in a navigation bar with the page's title
/// and host, a close button and load progress.
final class BrowserViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    struct Result {
        let finished: Bool
        let url: String
    }

    private let startURL: URL
    private let fallbackTitle: String?
    private let finishPattern: NSRegularExpression?
    private let onDone: (Result) -> Void

    private let webView: WKWebView
    private let progressView = UIProgressView(progressViewStyle: .bar)
    private var observations: [NSKeyValueObservation] = []
    private var lastCommittedURL: URL
    private var isDone = false
    private var downloads: [WKDownload: URL] = [:]
    private var failureView: UIView?

    init(url: URL, title: String?, finishPattern: NSRegularExpression?, onDone: @escaping (Result) -> Void) {
        startURL = url
        lastCommittedURL = url
        fallbackTitle = title
        self.finishPattern = finishPattern
        self.onDone = onDone

        let configuration = WKWebViewConfiguration()
        // The store Capacitor mirrors into the HTTP client's; see CookieStores.
        configuration.websiteDataStore = .default()
        configuration.allowsInlineMediaPlayback = true
        // Without this a WKWebView's user agent has no browser name, and sign-in pages
        // (UniLogin, MitID) serve their "unsupported browser" path.
        let version = UIDevice.current.systemVersion.split(separator: ".").prefix(2).joined(separator: ".")
        configuration.applicationNameForUserAgent = "Version/\(version) Mobile/15E148 Safari/604.1"
        webView = WKWebView(frame: .zero, configuration: configuration)

        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground

        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)

        progressView.translatesAutoresizingMaskIntoConstraints = false
        progressView.trackTintColor = .clear
        view.addSubview(progressView)

        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            progressView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            progressView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            progressView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
        setContentScrollView(webView.scrollView)

        navigationItem.leftBarButtonItem = UIBarButtonItem(systemItem: .close, primaryAction: UIAction { [weak self] _ in self?.close() })
        navigationItem.rightBarButtonItem = UIBarButtonItem(image: UIImage(systemName: "ellipsis"), menu: makeMenu())
        navigationItem.rightBarButtonItem?.accessibilityLabel = "Mere"
        updateTitle()

        observations = [
            webView.observe(\.title) { [weak self] _, _ in self?.updateTitle() },
            webView.observe(\.url) { [weak self] _, _ in self?.updateTitle() },
            webView.observe(\.estimatedProgress) { [weak self] _, _ in self?.updateProgress() },
            webView.observe(\.isLoading) { [weak self] _, _ in self?.updateProgress() },
        ]
    }

    /// After the cookies are in place.
    func start() {
        loadViewIfNeeded()
        webView.load(URLRequest(url: startURL))
    }

    /// The student's close button, or the web app's `close()`.
    func close() {
        finish(finished: false, url: lastCommittedURL)
    }

    private func finish(finished: Bool, url: URL) {
        guard !isDone else { return }
        isDone = true
        webView.stopLoading()
        onDone(Result(finished: finished, url: url.absoluteString))
    }

    // MARK: Bar

    private func makeMenu() -> UIMenu {
        UIMenu(children: [
            UIAction(title: "Genindlæs", image: UIImage(systemName: "arrow.clockwise")) { [weak self] _ in
                guard let self else { return }
                // A first load that failed has nothing to reload.
                if self.webView.url == nil { self.webView.load(URLRequest(url: self.startURL)) } else { self.webView.reload() }
            },
            UIAction(title: "Del …", image: UIImage(systemName: "square.and.arrow.up")) { [weak self] _ in
                guard let self else { return }
                self.share([self.webView.url ?? self.startURL])
            },
            UIAction(title: "Åbn i Safari", image: UIImage(systemName: "safari")) { [weak self] _ in
                guard let self else { return }
                UIApplication.shared.open(self.webView.url ?? self.startURL)
            },
        ])
    }

    private func share(_ items: [Any]) {
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
        sheet.popoverPresentationController?.barButtonItem = navigationItem.rightBarButtonItem
        present(sheet, animated: true)
    }

    /// The host is always shown: on a sign-in page it is how the student sees who is asking.
    private func updateTitle() {
        let pageTitle = webView.title.flatMap { $0.isEmpty ? nil : $0 }
        let title = pageTitle ?? fallbackTitle ?? ""
        let host = (webView.url ?? startURL).host ?? ""
        if #available(iOS 26.0, *) {
            navigationItem.title = title.isEmpty ? host : title
            navigationItem.subtitle = title.isEmpty ? nil : host
        } else {
            navigationItem.title = title.isEmpty ? host : title
            navigationItem.prompt = nil
            navigationItem.titleView = title.isEmpty ? nil : Self.titleView(title: title, host: host)
        }
    }

    private static func titleView(title: String, host: String) -> UIView {
        let titleLabel = UILabel()
        titleLabel.text = title
        titleLabel.font = .preferredFont(forTextStyle: .subheadline).withWeight(.semibold)
        titleLabel.lineBreakMode = .byTruncatingTail
        let hostLabel = UILabel()
        hostLabel.text = host
        hostLabel.font = .preferredFont(forTextStyle: .caption2)
        hostLabel.textColor = .secondaryLabel
        let stack = UIStackView(arrangedSubviews: [titleLabel, hostLabel])
        stack.axis = .vertical
        stack.alignment = .center
        return stack
    }

    private func updateProgress() {
        let loading = webView.isLoading
        progressView.setProgress(Float(webView.estimatedProgress), animated: loading && webView.estimatedProgress > Double(progressView.progress))
        UIView.animate(withDuration: 0.25, delay: loading ? 0 : 0.2) {
            self.progressView.alpha = loading ? 1 : 0
        } completion: { _ in
            if !self.webView.isLoading { self.progressView.progress = 0 }
        }
    }

    // MARK: Navigation

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { return decisionHandler(.cancel) }
        // No target frame is a new window, which loads in this one (see createWebViewWith).
        let isMainFrame = navigationAction.targetFrame?.isMainFrame ?? true

        if isMainFrame, let finishPattern {
            let address = url.absoluteString
            if finishPattern.firstMatch(in: address, range: NSRange(address.startIndex..., in: address)) != nil {
                // Before the request is sent: an OAuth callback address need not even exist.
                decisionHandler(.cancel)
                finish(finished: true, url: url)
                return
            }
        }

        let scheme = url.scheme?.lowercased() ?? ""
        if !["http", "https", "about", "blob", "data"].contains(scheme) {
            // mailto:, tel: and other apps' links (the MitID app) belong to the system.
            decisionHandler(.cancel)
            if isMainFrame { UIApplication.shared.open(url) }
            return
        }
        decisionHandler(navigationAction.shouldPerformDownload ? .download : .allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        // What the web view can't show (a .docx from Lectio) is a file to hand over instead.
        decisionHandler(navigationResponse.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        if let url = webView.url { lastCommittedURL = url }
        hideFailure()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showFailure(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        showFailure(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // iOS reclaimed the page's process while the app was in the background.
        webView.reload()
    }

    private func showFailure(_ error: Error) {
        let error = error as NSError
        // Not failures: a navigation this class cancelled, or one that became a download.
        if error.domain == NSURLErrorDomain, error.code == NSURLErrorCancelled { return }
        if error.domain == "WebKitErrorDomain", error.code == 102 { return }
        guard !isDone, webView.url == nil || webView.url?.absoluteString == "about:blank" else { return }

        hideFailure()
        let image = UIImageView(image: UIImage(systemName: "wifi.exclamationmark"))
        image.tintColor = .secondaryLabel
        image.preferredSymbolConfiguration = UIImage.SymbolConfiguration(pointSize: 40, weight: .regular)
        let title = UILabel()
        title.text = "Siden kunne ikke indlæses"
        title.font = .preferredFont(forTextStyle: .headline)
        let detail = UILabel()
        detail.text = error.localizedDescription
        detail.font = .preferredFont(forTextStyle: .subheadline)
        detail.textColor = .secondaryLabel
        detail.numberOfLines = 0
        detail.textAlignment = .center
        var retry = UIButton.Configuration.tinted()
        retry.title = "Prøv igen"
        let button = UIButton(configuration: retry, primaryAction: UIAction { [weak self] _ in
            guard let self else { return }
            self.hideFailure()
            self.webView.load(URLRequest(url: self.startURL))
        })

        let stack = UIStackView(arrangedSubviews: [image, title, detail, button])
        stack.axis = .vertical
        stack.alignment = .center
        stack.spacing = 8
        stack.setCustomSpacing(16, after: detail)
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        NSLayoutConstraint.activate([
            stack.centerYAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerYAnchor),
            stack.leadingAnchor.constraint(equalTo: view.layoutMarginsGuide.leadingAnchor, constant: 16),
            stack.trailingAnchor.constraint(equalTo: view.layoutMarginsGuide.trailingAnchor, constant: -16),
        ])
        failureView = stack
    }

    private func hideFailure() {
        failureView?.removeFromSuperview()
        failureView = nil
    }

    // MARK: Windows and dialogs

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        // target="_blank" and window.open: there is one page here, so it opens in place.
        if navigationAction.targetFrame == nil { webView.load(navigationAction.request) }
        return nil
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler() })
        presentDialog(alert, otherwise: completionHandler)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Annuller", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in completionHandler(true) })
        presentDialog(alert) { completionHandler(false) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let alert = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        alert.addTextField { $0.text = defaultText }
        alert.addAction(UIAlertAction(title: "Annuller", style: .cancel) { _ in completionHandler(nil) })
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak alert] _ in completionHandler(alert?.textFields?.first?.text) })
        presentDialog(alert) { completionHandler(nil) }
    }

    /// WebKit raises an exception if a dialog's completion handler is never called.
    private func presentDialog(_ alert: UIAlertController, otherwise: @escaping () -> Void) {
        guard !isDone, viewIfLoaded?.window != nil, presentedViewController == nil else { return otherwise() }
        present(alert, animated: true)
    }

    // MARK: Downloads

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        // Its own folder per download: WebKit refuses to overwrite an existing file.
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appendingPathComponent(suggestedFilename)
        downloads[download] = file
        completionHandler(file)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let file = downloads.removeValue(forKey: download), !isDone else { return }
        share([file])
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads[download] = nil
    }
}

private extension UIFont {
    func withWeight(_ weight: UIFont.Weight) -> UIFont {
        UIFont.systemFont(ofSize: pointSize, weight: weight)
    }
}
