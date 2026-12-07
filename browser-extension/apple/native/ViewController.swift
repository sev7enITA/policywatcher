import Foundation

enum OnboardingNavigation: Equatable {
    case localFile, openSite(URL), cancel
}

func onboardingNavigation(_ url: URL?, userActivated: Bool) -> OnboardingNavigation {
    guard let url else { return .cancel }
    if url.isFileURL { return .localFile }
    if userActivated, url.scheme == "https", url.host == "policywatcher.online",
       url.user == nil, url.password == nil, url.port == nil {
        return .openSite(url)
    }
    return .cancel
}

#if canImport(UIKit)
import UIKit
import WebKit

/// A local onboarding screen. Policy evidence and requests stay in the Safari extension.
final class ViewController: UIViewController, WKNavigationDelegate {
    @IBOutlet var webView: WKWebView!

    override func viewDidLoad() {
        super.viewDidLoad()
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        webView = WKWebView(frame: view.bounds, configuration: configuration)
        webView.navigationDelegate = self
        view = webView
        guard let page = Bundle.main.url(forResource: "Main", withExtension: "html"),
              let resources = Bundle.main.resourceURL else { return }
        webView.loadFileURL(page, allowingReadAccessTo: resources)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
        let decision = onboardingNavigation(action.request.url, userActivated: action.navigationType == .linkActivated)
        if case let .openSite(url) = decision { UIApplication.shared.open(url) }
        decisionHandler(decision == .localFile ? .allow : .cancel)
    }
}
#endif
