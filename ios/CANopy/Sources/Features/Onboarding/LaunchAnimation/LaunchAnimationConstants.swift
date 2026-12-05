import SwiftUI
import UIKit

enum LaunchAnimationStyle: String, CaseIterable, Identifiable, Sendable {
    case gaugeSweep = "Gauge Sweep"
    var id: String { rawValue }
}

enum LaunchAnimationConstants {
    // Exact brand palette from CanopyLogoView & Assets
    static let brandGreen = Color(red: 0.300, green: 0.478, blue: 0.353)      // #4C7A5A
    static let brandLightTan = Color(red: 0.855, green: 0.745, blue: 0.596)   // #DABF98
    static let brandTan = Color(red: 0.737, green: 0.604, blue: 0.439)        // #BC9A70
    static let brandNearBlack = Color(red: 0.165, green: 0.141, blue: 0.125)  // #2A2420

    static let arcGradientColors: [Color] = [
        brandGreen,
        brandLightTan,
        brandTan,
        brandNearBlack,
    ]

    static let wordmarkLetters = ["C", "A", "N", "o", "p", "y"]

    // Timeline (seconds)
    static let arcDiameter: CGFloat = 120
    static let iconSize: CGFloat = 88
    static let letterStaggerMs: Int = 20
    static let skipFadeDuration: Double = 0.25
    static let reduceMotionFadeDuration: Double = 0.30
    static let minimumLogoHold: Double = 1.20

    private static let lastFullLaunchKey = "canopy_last_full_launch_day"

    @MainActor
    static func shouldPlayFullLaunch(forceFull: Bool) -> Bool {
        if forceFull { return true }
        let today = ISO8601DateFormatter.string(
            from: Date(),
            timeZone: .current,
            formatOptions: [.withFullDate]
        )
        let lastDay = UserDefaults.standard.string(forKey: lastFullLaunchKey)
        if lastDay != today {
            UserDefaults.standard.set(today, forKey: lastFullLaunchKey)
            return true
        }
        return false
    }

    @MainActor
    static func fireLandingHaptic() {
        let generator = UIImpactFeedbackGenerator(style: .soft)
        generator.prepare()
        generator.impactOccurred()
    }
}
