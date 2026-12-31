import XCTest

/// The whole way, against the real web app with made-up computers (iphone/test/serve.mjs).
final class WebControlTests: XCTestCase {
    private let app = XCUIApplication()
    private let board = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    private let link = "https://127.0.0.1:8788"

    override func setUp() { continueAfterFailure = false }

    @discardableResult private func door(_ what: String) -> String {
        var out = ""; let done = expectation(description: what)
        URLSession.shared.dataTask(with: URL(string: "http://127.0.0.1:8790/\(what)")!) { d, _, e in out = d.map { String(decoding: $0, as: UTF8.self) } ?? "\(e!)"; done.fulfill() }.resume()
        wait(for: [done], timeout: 90); return out
    }
    private func picture(_ name: String) { let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }
    private func start(fresh: Bool, _ more: [String: String] = [:]) {
        app.terminate()
        app.launchEnvironment = more.merging(["TRY_FRESH": fresh ? "1" : "0", "TRY_CALM": "1"]) { $1 }
        app.launch()
    }
    private func see(_ e: XCUIElement, _ seconds: Double = 20, file: StaticString = #filePath, line: UInt = #line) {
        if !e.waitForExistence(timeout: seconds) { picture("missing"); XCTFail("not there: \(e)", file: file, line: line) }
    }
    private func tap(_ e: XCUIElement, _ seconds: Double = 20, file: StaticString = #filePath, line: UInt = #line) { see(e, seconds, file: file, line: line); e.tap() }
    private func allow() { let b = board.buttons["Allow"]; if b.waitForExistence(timeout: 4) { b.tap() } }

    private func type(_ text: String) {
        let f = app.textFields["link"]; tap(f); f.typeText(text); app.buttons["Connect"].firstMatch.tap()
    }
    private func compare(_ code: String) {
        if app.buttons["Go on"].waitForExistence(timeout: 5) { app.buttons["Go on"].tap() }
        see(app.descendants(matching: .any)["code " + code], 45)
    }
    private func signIn() {
        let web = app.webViews.firstMatch
        let name = web.textFields.firstMatch; tap(name, 40); name.typeText("Owner")
        let word = web.secureTextFields.firstMatch; tap(word); word.typeText("warm-dumplings-at-noon\n")
        see(web.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Studio PC'")).firstMatch, 40)
    }

    func test1TheWholeWay() {
        let code = door("code")
        start(fresh: true)
        see(app.textFields["link"]); picture("01-connect")
        type(link)
        see(app.buttons["Go on"], 8); picture("02-network")
        compare(code); picture("03-compare")
        app.buttons["It is the same"].tap()
        see(app.webViews.textFields.firstMatch, 40); picture("04-sign-in")
        signIn(); allow(); picture("05-page")

        // A waiting question of a coding agent arrives as an alert.
        let banner = board.staticTexts.containing(NSPredicate(format: "label CONTAINS 'French menu page' OR label CONTAINS 'npm test'")).firstMatch
        XCTAssertTrue(banner.waitForExistence(timeout: 30), "no alert came"); picture("06-alert")
        // Pressing it leads to the question, and the question takes a yes.
        banner.tap()
        let web = app.webViews.firstMatch, yes = web.buttons.matching(NSPredicate(format: "label CONTAINS 'Yes, once'")).firstMatch
        see(yes, 40); picture("06b-question"); yes.tap()
        XCTAssertTrue(yes.waitForNonExistence(timeout: 20), "the question stayed"); picture("06c-answered")

        // A chat, with an answer that comes word by word.
        tap(web.links.matching(NSPredicate(format: "label CONTAINS[c] 'Chat'")).firstMatch)
        tap(web.buttons.matching(NSPredicate(format: "label CONTAINS 'New chat'")).firstMatch); let say = web.textViews.firstMatch; tap(say); say.typeText("Good evening"); picture("07-chat")
        tap(web.buttons.matching(NSPredicate(format: "label CONTAINS 'Send'")).firstMatch)
        see(web.staticTexts.containing(NSPredicate(format: "label CONTAINS 'word by word'")).firstMatch, 40); picture("07b-answer")

        // Still signed in after the app was ended: the session comes from the Keychain.
        app.terminate(); start(fresh: false)
        see(app.webViews.staticTexts.containing(NSPredicate(format: "label CONTAINS 'Studio PC'")).firstMatch, 40); picture("08-again")
    }

    func test2AnotherCertificateIsRefused() {
        let code = door("code"); start(fresh: true); type(link); compare(code); app.buttons["It is the same"].tap(); signIn(); allow()
        let new = door("swap"); XCTAssertNotEqual(code, new)
        start(fresh: false)
        see(app.staticTexts["Home shows another certificate"], 40); picture("10-changed")
        see(app.descendants(matching: .any)["code " + code]); see(app.descendants(matching: .any)["code " + new])
        XCTAssertFalse(app.webViews.textFields.firstMatch.exists)
        app.buttons["I set it up again, compare"].tap()
        compare(new); app.buttons["It is the same"].tap()
        // The old session is not handed to the new one.
        see(app.webViews.textFields.firstMatch, 40)
    }

    func test3GoneAndBack() {
        let code = door("code"); start(fresh: true); type(link); compare(code); app.buttons["It is the same"].tap()
        see(app.webViews.textFields.firstMatch, 40)
        door("stop"); app.buttons["Menu"].tap(); tap(app.buttons["menu Load it again"])
        see(app.staticTexts["Home does not answer"], 40); picture("11-gone")
        let new = door("start")
        // It tries again by itself. The key is a new one, so that is what it says.
        see(app.staticTexts["Home shows another certificate"], 60); XCTAssertNotEqual(code, new)
    }

    func test4Refusals() {
        start(fresh: true); type("http://192.168.1.20:8080")
        see(app.staticTexts["This link is not encrypted"]); picture("12-not-encrypted")
        app.buttons["Change the link"].tap()
        tap(app.buttons["Clear the link"]); type(link); compare(door("code"))
        app.buttons["It is different"].tap(); see(app.staticTexts["Good that you looked"]); picture("13-different")
        start(fresh: false); see(app.textFields["link"])
    }

    func test5ScreensAndMenus() {
        start(fresh: true, ["TRY_DAYS_LEFT": "5"]); type(link); compare(door("code")); app.buttons["It is the same"].tap(); see(app.webViews.textFields.firstMatch, 40)
        app.buttons["Menu"].tap(); see(app.buttons["menu Look"]); picture("20-menu")
        app.buttons["regex"].firstMatch.tap(); let find = app.textFields["find"].firstMatch; find.tap(); find.typeText("^(alerts|look)")
        XCTAssertTrue(app.buttons["menu Look"].waitForExistence(timeout: 5)); XCTAssertFalse(app.buttons["menu Your web apps"].exists); picture("21-menu-regex")
        app.buttons["menu Look"].tap(); see(app.buttons["Marigold"]); picture("22-look")
        app.buttons["light Dark"].tap(); app.buttons["Marigold"].tap(); picture("23-look-dark"); app.buttons["Blue"].tap(); app.buttons["light iPhone"].tap()
        app.buttons["Back"].firstMatch.tap()
        for (row, name) in [("Your web apps", "24-web-apps"), ("Alerts", "25-alerts"), ("Lock", "26-lock"), ("Language", "27-language"), ("Opens until", "28-opens-until"), ("Version", "29-version")] {
            app.buttons["Menu"].tap(); tap(app.buttons["menu App settings"]); if row == "Your web apps" { see(app.buttons[row].firstMatch); picture("24a-settings") }
            tap(app.buttons[row].firstMatch); Thread.sleep(forTimeInterval: 1); picture(name)
            if row == "Language" { app.buttons["Words on the screen"].tap(); tap(app.buttons["Both"]); Thread.sleep(forTimeInterval: 1); picture("27b-both"); app.buttons["Words on the screen"].tap(); tap(app.buttons["English"]) }
            app.buttons["Back"].firstMatch.tap(); app.buttons["Back"].firstMatch.tap()
        }
        app.buttons["now"].tap(); Thread.sleep(forTimeInterval: 1); picture("30-now"); app.buttons["Back"].firstMatch.tap()
        app.buttons["Menu"].tap(); app.buttons["menu Look"].tap(); app.switches["Plain mode"].firstMatch.tap(); picture("31-plain"); app.buttons["Back"].firstMatch.tap()
        app.buttons["Menu"].tap(); see(app.buttons["menu Look"]); picture("32-plain-menu")
    }

    func test6Lock() {
        XCTAssertEqual(door("face"), "ok")
        start(fresh: true); type(link); compare(door("code")); app.buttons["It is the same"].tap(); see(app.webViews.textFields.firstMatch, 40)
        app.buttons["Menu"].tap(); tap(app.buttons["menu App settings"]); tap(app.buttons["Lock"].firstMatch)
        tap(app.switches["Ask before opening"].firstMatch)
        let ask = board.buttons["Allow"]; if ask.waitForExistence(timeout: 4) { ask.tap() }
        Thread.sleep(forTimeInterval: 2); door("look")
        see(app.buttons["Lock after"]); app.buttons["Lock after"].tap(); picture("33-lock-choices")
        start(fresh: false); see(app.descendants(matching: .any)["locked"]); picture("34-locked")
        Thread.sleep(forTimeInterval: 2); door("look")
        XCTAssertTrue(app.descendants(matching: .any)["locked"].waitForNonExistence(timeout: 10))
    }
}
