import Foundation
import XCTest
@testable import PolicyWatcherNative
#if canImport(UIKit)
import WebKit

private final class FixtureNavigationAction: WKNavigationAction {
    private let destination: URL
    init(_ url: URL) {
        destination = url
        super.init()
    }
    override var request: URLRequest { URLRequest(url: destination) }
    override var navigationType: WKNavigationType { .other }
}
#endif

final class OnboardingTests: XCTestCase {
    func testLocalPageAndExplicitProjectLinkHaveDistinctDestinations() throws {
        let local = URL(fileURLWithPath: "/Application/Main.html")
        let home = try XCTUnwrap(URL(string: "https://policywatcher.online/methodology"))
        XCTAssertEqual(onboardingNavigation(local, userActivated: false), .localFile)
        XCTAssertEqual(onboardingNavigation(home, userActivated: true), .openSite(home))
        XCTAssertEqual(onboardingNavigation(home, userActivated: false), .cancel)
        XCTAssertEqual(onboardingNavigation(nil, userActivated: true), .cancel)
        for value in ["https://catalog.example/", "http://policywatcher.online/", "https://policywatcher.online:8443/"] {
            XCTAssertEqual(onboardingNavigation(URL(string: value), userActivated: true), .cancel)
        }
    }

    #if canImport(UIKit)
    @MainActor
    func testOnboardingCreatesEphemeralWebViewWithNavigationDelegate() async throws {
        let controller = ViewController()
        controller.loadViewIfNeeded()
        XCTAssertTrue(controller.view === controller.webView)
        XCTAssertTrue(controller.webView.navigationDelegate === controller)
        XCTAssertTrue(controller.responds(to: NSSelectorFromString("webView:decidePolicyForNavigationAction:decisionHandler:")))
        XCTAssertFalse(controller.webView.configuration.websiteDataStore.isPersistent)
        let delegate: WKNavigationDelegate = controller
        let local = URL(fileURLWithPath: "/Application/Main.html")
        let foreign = try XCTUnwrap(URL(string: "https://catalog.example/"))
        for (destination, expected) in [(local, WKNavigationActionPolicy.allow), (foreign, .cancel)] {
            var decision: WKNavigationActionPolicy?
            delegate.webView?(controller.webView, decidePolicyFor: FixtureNavigationAction(destination)) { decision = $0 }
            XCTAssertEqual(decision, expected)
        }
    }
    #endif
}
