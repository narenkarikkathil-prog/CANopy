import SwiftUI

struct GaugeSweepLaunchView: View {
    let forceFull: Bool
    let onFinished: () -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    // Arc & needle state (0.00 - 1.55 s)
    @State private var arcOpacity: Double = 0
    @State private var arcTrim: CGFloat = 0
    @State private var arcScale: CGFloat = 1.0
    @State private var needleOpacity: Double = 0
    /// Angle in degrees relative to 12 o'clock (0° = up, -135° = start of 270° arc, +45° = icon rest angle, +81° ≈ 80% of 270° arc).
    @State private var needleAngleDeg: Double = -135

    // Icon & leaf state (1.05 - 1.55 s)
    @State private var squircleScale: CGFloat = 0.72
    @State private var squircleOpacity: Double = 0
    @State private var leafOpacity: Double = 0
    @State private var leafOffsetY: CGFloat = 8

    // Wordmark state (1.55 - 1.95 s)
    @State private var letterOpacities: [Double] = Array(repeating: 0, count: LaunchAnimationConstants.wordmarkLetters.count)
    @State private var wordmarkTracking: CGFloat = 8
    @State private var wordmarkOpacity: Double = 1

    // Exit state (1.95 - 2.50 s)
    @State private var iconScale: CGFloat = 1.0
    @State private var iconOffsetY: CGFloat = 0
    @State private var containerOpacity: Double = 1.0
    @State private var didFinish = false
    @State private var animationTask: Task<Void, Never>?

    var body: some View {
        ZStack {
            // Exact match to UILaunchScreen LaunchBackground color set
            Color("LaunchBackground")
                .ignoresSafeArea()

            VStack(spacing: AppTheme.Spacing.md) {
                ZStack {
                    // 270° thin gauge arc (135° to 45° clockwise)
                    Circle()
                        .trim(from: 0, to: 0.75 * arcTrim)
                        .stroke(
                            AngularGradient(
                                colors: LaunchAnimationConstants.arcGradientColors,
                                center: .center,
                                startAngle: .degrees(135),
                                endAngle: .degrees(405)
                            ),
                            style: StrokeStyle(lineWidth: 3, lineCap: .round)
                        )
                        .rotationEffect(.degrees(135))
                        .frame(
                            width: LaunchAnimationConstants.arcDiameter,
                            height: LaunchAnimationConstants.arcDiameter
                        )
                        .scaleEffect(arcScale)
                        .opacity(arcOpacity)

                    // Dark rounded-square icon background
                    RoundedRectangle(
                        cornerRadius: LaunchAnimationConstants.iconSize * 0.28,
                        style: .continuous
                    )
                    .fill(LaunchAnimationConstants.brandNearBlack)
                    .frame(
                        width: LaunchAnimationConstants.iconSize,
                        height: LaunchAnimationConstants.iconSize
                    )
                    .scaleEffect(squircleScale)
                    .opacity(squircleOpacity)

                    // Tan canopy leaf shape
                    CanopyLeafShape()
                        .fill(LaunchAnimationConstants.brandTan)
                        .frame(
                            width: LaunchAnimationConstants.iconSize,
                            height: LaunchAnimationConstants.iconSize
                        )
                        .offset(y: leafOffsetY)
                        .opacity(leafOpacity)

                    // White gauge hub + sweeping needle (from CanopyLogoView geometry)
                    GaugeNeedleOverlay(angleDeg: needleAngleDeg)
                        .frame(
                            width: LaunchAnimationConstants.iconSize,
                            height: LaunchAnimationConstants.iconSize
                        )
                        .opacity(needleOpacity)
                }
                .scaleEffect(iconScale)
                .offset(y: iconOffsetY)

                // Letter-by-letter "CANopy" wordmark with tracking easing
                HStack(spacing: 0) {
                    ForEach(Array(LaunchAnimationConstants.wordmarkLetters.enumerated()), id: \.offset) { idx, letter in
                        Text(letter)
                            .opacity(letterOpacities[idx])
                    }
                }
                .font(.system(.largeTitle, design: .default, weight: .semibold))
                .tracking(wordmarkTracking)
                .foregroundStyle(AppTheme.Colors.textPrimary)
                .opacity(wordmarkOpacity)
            }
        }
        .opacity(containerOpacity)
        .contentShape(Rectangle())
        .onTapGesture {
            skipToDashboard()
        }
        .accessibilityLabel("CANopy launch animation. Tap to skip.")
        .task {
            animationTask = Task {
                await runSequence()
            }
        }
        .onDisappear {
            animationTask?.cancel()
        }
    }

    private func runSequence() async {
        // Reduce Motion: 0.30 s cross-fade of icon + wordmark
        if reduceMotion {
            squircleScale = 1.0
            squircleOpacity = 1.0
            leafOpacity = 1.0
            leafOffsetY = 0
            needleAngleDeg = 45
            needleOpacity = 1.0
            letterOpacities = Array(repeating: 1.0, count: LaunchAnimationConstants.wordmarkLetters.count)
            wordmarkTracking = 0
            try? await Task.sleep(for: .milliseconds(350))
            guard !Task.isCancelled else { return }
            finishWithFade(duration: LaunchAnimationConstants.reduceMotionFadeDuration)
            return
        }

        // Subsequent same-day launches: short 1.0 s version
        if !LaunchAnimationConstants.shouldPlayFullLaunch(forceFull: forceFull) {
            squircleScale = 0.94
            needleAngleDeg = 45
            wordmarkTracking = 0
            withAnimation(.easeOut(duration: 0.35)) {
                squircleScale = 1.0
                squircleOpacity = 1.0
                leafOpacity = 1.0
                leafOffsetY = 0
                needleOpacity = 1.0
                letterOpacities = Array(repeating: 1.0, count: LaunchAnimationConstants.wordmarkLetters.count)
            }
            try? await Task.sleep(for: .milliseconds(700))
            guard !Task.isCancelled else { return }
            finishWithFade(duration: 0.30)
            return
        }

        // 0.00–0.25 s: Thin tan 270° arc fades in at center, empty
        withAnimation(.easeOut(duration: 0.25)) {
            arcOpacity = 1.0
            needleOpacity = 1.0
        }
        try? await Task.sleep(for: .milliseconds(250))
        guard !Task.isCancelled else { return }

        // 0.25–1.05 s: Arc draws clockwise; needle sweeps to ~80% (+81°) then eases back to 45°
        withAnimation(.easeInOut(duration: 0.70)) {
            arcTrim = 1.0
        }
        withAnimation(.spring(response: 0.70, dampingFraction: 0.80)) {
            needleAngleDeg = 81
        }
        try? await Task.sleep(for: .milliseconds(500))
        guard !Task.isCancelled else { return }

        withAnimation(.easeOut(duration: 0.30)) {
            needleAngleDeg = 45
        }
        try? await Task.sleep(for: .milliseconds(300))
        guard !Task.isCancelled else { return }

        // 1.05–1.55 s: Arc shrinks & fades; dark squircle scales in; tan leaf fades up
        withAnimation(.spring(response: 0.45, dampingFraction: 0.82)) {
            arcScale = 0.65
            arcOpacity = 0.0
            squircleScale = 1.0
            squircleOpacity = 1.0
        }
        withAnimation(.easeOut(duration: 0.40).delay(0.08)) {
            leafOpacity = 1.0
            leafOffsetY = 0
        }
        LaunchAnimationConstants.fireLandingHaptic()
        try? await Task.sleep(for: .milliseconds(500))
        guard !Task.isCancelled else { return }

        // 1.55–1.95 s: Wordmark letters fade in left-to-right (~20 ms stagger), tracking wide -> normal
        withAnimation(.easeOut(duration: 0.38)) {
            wordmarkTracking = 0
        }
        for idx in LaunchAnimationConstants.wordmarkLetters.indices {
            withAnimation(.easeOut(duration: 0.22)) {
                letterOpacities[idx] = 1.0
            }
            try? await Task.sleep(for: .milliseconds(LaunchAnimationConstants.letterStaggerMs))
            guard !Task.isCancelled else { return }
        }
        try? await Task.sleep(for: .milliseconds(280))
        guard !Task.isCancelled else { return }

        // 1.95–2.50 s: Icon shrinks & moves up toward dashboard header; wordmark fades out in place
        withAnimation(.easeInOut(duration: 0.45)) {
            iconScale = 0.36
            iconOffsetY = -280
            wordmarkOpacity = 0.0
        }
        try? await Task.sleep(for: .milliseconds(220))
        guard !Task.isCancelled else { return }

        finishWithFade(duration: 0.30)
    }

    private func skipToDashboard() {
        animationTask?.cancel()
        finishWithFade(duration: LaunchAnimationConstants.skipFadeDuration)
    }

    private func finishWithFade(duration: Double) {
        guard !didFinish else { return }
        didFinish = true
        withAnimation(.easeOut(duration: duration)) {
            containerOpacity = 0.0
        }
        Task {
            try? await Task.sleep(for: .milliseconds(Int(duration * 1000)))
            onFinished()
        }
    }
}

private struct CanopyLeafShape: Shape {
    func path(in rect: CGRect) -> Path {
        let sx = rect.width / 32.0
        let sy = rect.height / 32.0
        var leaf = Path()
        leaf.move(to: CGPoint(x: 7 * sx, y: 21 * sy))
        leaf.addCurve(
            to: CGPoint(x: 25 * sx, y: 8 * sy),
            control1: CGPoint(x: 7 * sx, y: 13 * sy),
            control2: CGPoint(x: 13 * sx, y: 8 * sy)
        )
        leaf.addCurve(
            to: CGPoint(x: 12 * sx, y: 21 * sy),
            control1: CGPoint(x: 25 * sx, y: 16 * sy),
            control2: CGPoint(x: 20 * sx, y: 21 * sy)
        )
        leaf.closeSubpath()
        return leaf
    }
}

private struct GaugeNeedleOverlay: View {
    let angleDeg: Double

    var body: some View {
        GeometryReader { geo in
            let sx = geo.size.width / 32.0
            let sy = geo.size.height / 32.0
            let pivot = CGPoint(x: 16 * sx, y: 18 * sy)
            let length = hypot(5.5 * sx, 5.5 * sy)

            ZStack {
                Circle()
                    .fill(.white)
                    .frame(width: 6 * sx, height: 6 * sy)
                    .position(pivot)

                Path { path in
                    path.move(to: pivot)
                    path.addLine(to: CGPoint(x: pivot.x, y: pivot.y - length))
                }
                .stroke(.white, style: StrokeStyle(lineWidth: 2.2 * sx, lineCap: .round))
                .rotationEffect(.degrees(angleDeg), anchor: UnitPoint(x: pivot.x / geo.size.width, y: pivot.y / geo.size.height))
            }
        }
    }
}
