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
    func testOnboardingCreatesEphemeralWebViewWithNavigationDelegate() async throws {
        let controller = ViewController()
        controller.loadViewIfNeeded()
        XCTAssertTrue(controller.view === controller.webView)
        XCTAssertTrue(controller.webView.navigationDelegate === controller)
        XCTAssertTrue(controller.responds(to: NSSelectorFromString("webView:decidePolicyForNavigationAction:decisionHandler:")))
        XCTAssertFalse(controller.webView.configuration.websiteDataStore.isPersistent)
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: false)
        defer { try? FileManager.default.removeItem(at: directory) }
        let page = directory.appendingPathComponent("Main.html")
        try "<html><title>Local onboarding fixture</title></html>".write(to: page, atomically: true, encoding: .utf8)
        controller.webView.loadFileURL(page, allowingReadAccessTo: directory)
        for _ in 0..<120 {
            if controller.webView.title == "Local onboarding fixture" { break }
            try await Task.sleep(nanoseconds: 250_000_000)
        }
        XCTAssertEqual(controller.webView.title, "Local onboarding fixture")
    }
    #endif
}
