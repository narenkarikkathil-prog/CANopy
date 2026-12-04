import SwiftUI

struct SplashSwirlView: View {
    let onFinished: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var swirlAngle: Double = 0
    @State private var orbRadius: CGFloat = 78
    @State private var orbScale: CGFloat = 1.0
    @State private var orbOpacity: Double = 1.0
    @State private var logoScale: CGFloat = 0.4
    @State private var logoOpacity: Double = 0.0
    @State private var flowOffsetY: CGFloat = 0
    @State private var containerOpacity: Double = 1.0

    private let orbColors: [Color] = [
        Color(red: 0.737, green: 0.604, blue: 0.439), // #BC9A70 Tan
        Color(red: 0.165, green: 0.141, blue: 0.125), // #2A2420 Espresso
        Color(red: 0.855, green: 0.745, blue: 0.596), // #DABF98 Warm Gold
        Color(red: 0.300, green: 0.478, blue: 0.353), // #4C7A5A Sage
    ]

    var body: some View {
        ZStack {
            AppTheme.Colors.background
                .ignoresSafeArea()

            VStack(spacing: AppTheme.Spacing.md) {
                ZStack {
                    ForEach(0..<orbColors.count, id: \.self) { index in
                        let baseAngle = Double(index) * (.pi / 2.0) + swirlAngle
                        Circle()
                            .fill(orbColors[index])
                            .frame(width: 44, height: 44)
                            .blur(radius: orbRadius > 14 ? 8 : 2)
                            .scaleEffect(orbScale)
                            .opacity(orbOpacity)
                            .offset(
                                x: cos(baseAngle) * orbRadius,
                                y: sin(baseAngle) * orbRadius
                            )
                    }

                    CanopyLogoView(size: 92)
                        .scaleEffect(logoScale)
                        .opacity(logoOpacity)
                }
                .frame(width: 220, height: 220)

                Text("CANopy")
                    .font(AppTheme.Fonts.serifTitle(.largeTitle))
                    .foregroundStyle(AppTheme.Colors.textPrimary)
                    .opacity(logoOpacity)
            }
            .offset(y: flowOffsetY)
        }
        .opacity(containerOpacity)
        .task {
            await runAnimation()
        }
    }

    private func runAnimation() async {
        if reduceMotion {
            logoScale = 1.0
            logoOpacity = 1.0
            orbOpacity = 0.0
            try? await Task.sleep(for: .milliseconds(450))
            withAnimation(.easeOut(duration: 0.3)) {
                containerOpacity = 0
            }
            try? await Task.sleep(for: .milliseconds(300))
            onFinished()
            return
        }

        // Phase 1: Colors swirl inward into the center
        withAnimation(.easeInOut(duration: 0.85)) {
            swirlAngle = .pi * 2.2
            orbRadius = 0
            orbScale = 0.55
        }

        try? await Task.sleep(for: .milliseconds(550))

        // Phase 2: Orbs coalesce into the crisp CANopy logo
        withAnimation(.spring(response: 0.45, dampingFraction: 0.72)) {
            logoScale = 1.0
            logoOpacity = 1.0
            orbOpacity = 0.0
        }

        try? await Task.sleep(for: .milliseconds(650))

        // Phase 3: Logo flows upward to reveal the Dashboard
        withAnimation(.easeIn(duration: 0.42)) {
            flowOffsetY = -420
            containerOpacity = 0.0
        }

        try? await Task.sleep(for: .milliseconds(430))
        onFinished()
    }
}
