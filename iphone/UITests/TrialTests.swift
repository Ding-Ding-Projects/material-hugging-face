import XCTest

final class TrialTests: XCTestCase {
    func testOpensAndAnswersAPress() {
        let app = XCUIApplication()
        app.launch()
        XCTAssertTrue(app.staticTexts["It works"].waitForExistence(timeout: 30))
        app.buttons["try"].tap()
        XCTAssertTrue(app.buttons["Pressed 1"].waitForExistence(timeout: 10))
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "trial"; shot.lifetime = .keepAlways; add(shot)
    }
}
