import SwiftUI

@main
struct WebControlApp: App {
    var body: some Scene {
        WindowGroup { TrialView() }
    }
}

/// The whole app of the free signing trial: one screen that proves it was built and opened.
struct TrialView: View {
    @State private var taps = 0

    var body: some View {
        VStack(spacing: 24) {
            Image(systemName: "checkmark.seal.fill").font(.system(size: 72)).foregroundStyle(.tint)
            Text("It works").font(.largeTitle.weight(.medium))
            Text("Built without a Mac of your own.").foregroundStyle(.secondary)
            Button(taps == 0 ? "Try the button" : "Pressed \(taps)") { taps += 1 }
                .buttonStyle(.borderedProminent).buttonBorderShape(.capsule).controlSize(.large)
                .accessibilityIdentifier("try")
        }
        .padding()
        .tint(Color(red: 0.42, green: 0.33, blue: 0.0))
    }
}
