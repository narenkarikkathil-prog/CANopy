import SwiftUI

private struct TutorialStep: Identifiable {
    let id: Int
    let symbol: String
    let accent: Color
    let title: String
    let subtitle: String
}

struct OnboardingTutorialView: View {
    let onComplete: () -> Void
    @State private var currentPage = 0

    private let steps: [TutorialStep] = [
        TutorialStep(
            id: 0,
            symbol: "gauge.with.dots.needle.67percent",
            accent: AppTheme.Colors.accent,
            title: "Live Telemetry Grid",
            subtitle: "Monitor up to 8 compact gauges, big numbers, and Swift Charts sparklines. Tap any tile for details, long-press to customize, or drag to reorder."
        ),
        TutorialStep(
            id: 1,
            symbol: "list.bullet.rectangle",
            accent: AppTheme.Colors.success,
            title: "OBDb Signals & Custom PIDs",
            subtitle: "Search built-in vehicle signalsets, build custom math-formula PIDs, or import 8-column CSV files with a single tap to pin to your dashboard."
        ),
        TutorialStep(
            id: 2,
            symbol: "dot.radiowaves.left.and.right",
            accent: AppTheme.Colors.warning,
            title: "OBDLink MX+ & Simulator",
            subtitle: "Connect wirelessly via iPhone CoreBluetooth with automatic STN2255 tuning, or toggle Simulate Adapter to test everything indoors."
        ),
        TutorialStep(
            id: 3,
            symbol: "record.circle",
            accent: AppTheme.Colors.error,
            title: "Crash-Safe CSV Logging",
            subtitle: "Tap the record button in the Dashboard toolbar to write millisecond-timestamped telemetry incrementally to disk and export via Share Sheet."
        ),
    ]

    var body: some View {
        ZStack {
            AppTheme.Colors.background.ignoresSafeArea()

            VStack(spacing: 0) {
                HStack {
                    Spacer()
                    Button("Skip") {
                        Haptics.selection()
                        onComplete()
                    }
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(AppTheme.Colors.textMuted)
                    .frame(minWidth: 44, minHeight: 44)
                }
                .padding(.horizontal, AppTheme.Spacing.lg)

                TabView(selection: $currentPage) {
                    ForEach(steps) { step in
                        VStack(spacing: AppTheme.Spacing.lg) {
                            Spacer()

                            ZStack {
                                Circle()
                                    .fill(step.accent.opacity(0.14))
                                    .frame(width: 112, height: 112)
                                Image(systemName: step.symbol)
                                    .font(.system(size: 46, weight: .medium))
                                    .foregroundStyle(step.accent)
                            }

                            Text(step.title)
                                .font(AppTheme.Fonts.serifTitle(.title))
                                .foregroundStyle(AppTheme.Colors.textPrimary)
                                .multilineTextAlignment(.center)

                            Text(step.subtitle)
                                .font(.body)
                                .foregroundStyle(AppTheme.Colors.textMuted)
                                .multilineTextAlignment(.center)
                                .padding(.horizontal, AppTheme.Spacing.xl)

                            Spacer()
                        }
                        .tag(step.id)
                    }
                }
                .tabViewStyle(.page(indexDisplayMode: .always))
                .indexViewStyle(.page(backgroundDisplayMode: .always))

                Button {
                    Haptics.impact(.light)
                    if currentPage < steps.count - 1 {
                        withAnimation(.easeInOut(duration: 0.25)) {
                            currentPage += 1
                        }
                    } else {
                        onComplete()
                    }
                } label: {
                    Text(currentPage < steps.count - 1 ? "Next" : "Get Started")
                        .font(.headline)
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity)
                        .frame(height: 52)
                        .background(AppTheme.Colors.accent, in: RoundedRectangle(cornerRadius: AppTheme.Radius.chip, style: .continuous))
                }
                .padding(.horizontal, AppTheme.Spacing.lg)
                .padding(.bottom, AppTheme.Spacing.xl)
            }
        }
    }
}
