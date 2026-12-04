import SwiftUI
import UIKit

enum AppTheme {
    enum Colors {
        static let background = dynamicColor(light: 0xFAF9F6, dark: 0x161412)
        static let card = dynamicColor(light: 0xFFFFFF, dark: 0x221F1C)
        static let elevated = dynamicColor(light: 0xF5F2EC, dark: 0x2A2622)
        static let textPrimary = dynamicColor(light: 0x2A2420, dark: 0xF4F1EC)
        static let textMuted = dynamicColor(light: 0x8A8580, dark: 0xA39D95)
        static let accent = dynamicColor(light: 0xBC9A70, dark: 0xCFAF84)
        static let accentSoft = Color(light: UIColor(hex: 0xBC9A70, alpha: 0.14),
                                      dark: UIColor(hex: 0xCFAF84, alpha: 0.18))
        static let track = dynamicColor(light: 0xF0ECE6, dark: 0x302B26)
        static let success = Color(hex: 0x4C7A5A)
        static let warning = Color(hex: 0xC98A3B)
        static let error = Color(hex: 0xB5453A)
    }

    enum Spacing {
        static let xs: CGFloat = 4
        static let sm: CGFloat = 8
        static let md: CGFloat = 12
        static let lg: CGFloat = 16
        static let xl: CGFloat = 24
    }

    enum Radius {
        static let tile: CGFloat = 18
        static let card: CGFloat = 22
        static let chip: CGFloat = 12
    }

    enum Fonts {
        static func serifTitle(_ style: Font.TextStyle = .title2) -> Font {
            .system(style, design: .serif, weight: .medium)
        }

        static func metricValue(_ size: CGFloat = 28) -> Font {
            .system(size: size, weight: .semibold, design: .rounded)
                .monospacedDigit()
        }

        static let monoCaption: Font = .system(.caption, design: .monospaced)
        static let monoBody: Font = .system(.footnote, design: .monospaced)
    }

    private static func dynamicColor(light: UInt32, dark: UInt32) -> Color {
        Color(light: UIColor(hex: light), dark: UIColor(hex: dark))
    }
}

private extension Color {
    init(hex: UInt32, alpha: Double = 1.0) {
        let r = Double((hex >> 16) & 0xFF) / 255.0
        let g = Double((hex >> 8) & 0xFF) / 255.0
        let b = Double(hex & 0xFF) / 255.0
        self.init(.sRGB, red: r, green: g, blue: b, opacity: alpha)
    }

    init(light: UIColor, dark: UIColor) {
        self.init(uiColor: UIColor { traits in
            traits.userInterfaceStyle == .dark ? dark : light
        })
    }
}

private extension UIColor {
    convenience init(hex: UInt32, alpha: CGFloat = 1.0) {
        let r = CGFloat((hex >> 16) & 0xFF) / 255.0
        let g = CGFloat((hex >> 8) & 0xFF) / 255.0
        let b = CGFloat(hex & 0xFF) / 255.0
        self.init(red: r, green: g, blue: b, alpha: alpha)
    }
}
