import Foundation
import XCTest
@testable import PolicyWatcherNative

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
    func testOnboardingCreatesEphemeralWebViewWithNavigationDelegate() {
        let controller = ViewController()
        controller.loadViewIfNeeded()
        XCTAssertTrue(controller.view === controller.webView)
        XCTAssertTrue(controller.webView.navigationDelegate === controller)
        XCTAssertFalse(controller.webView.configuration.websiteDataStore.isPersistent)
    }
    #endif
}
