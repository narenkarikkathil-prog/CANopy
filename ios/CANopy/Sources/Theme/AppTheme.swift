import SwiftUI
import UIKit

enum AppTheme {
    enum Colors {
        static let background = dynamicColor(light: 0xFAF9F6, dark: 0x141210)
        static let card = dynamicColor(light: 0xFFFFFF, dark: 0x1F1C19)
        static let elevated = dynamicColor(light: 0xF3EFE7, dark: 0x2A2622)
        static let track = dynamicColor(light: 0xE8E2D7, dark: 0x36312C)

        static let textPrimary = dynamicColor(light: 0x1F1B18, dark: 0xF4F1EC)
        static let textMuted = dynamicColor(light: 0x615B54, dark: 0xA8A198)

        static let accent = dynamicColor(light: 0x7D4E12, dark: 0xE0A958)
        static let accentForeground = dynamicColor(light: 0xFFFFFF, dark: 0x141210)
        static let accentSoft = Color(
            light: UIColor(hex: 0x7D4E12, alpha: 0.12),
            dark: UIColor(hex: 0xE0A958, alpha: 0.16)
        )

        static let ok = dynamicColor(light: 0x2D6A42, dark: 0x52B778)
        static let warning = dynamicColor(light: 0x9A5B00, dark: 0xF0A83C)
        static let critical = dynamicColor(light: 0xB3261E, dark: 0xF26B63)
        static let offline = dynamicColor(light: 0x6B655E, dark: 0x9E978E)

        // Semantic aliases
        static let success = ok
        static let error = critical
    }

    enum Spacing {
        static let xs: CGFloat = 4
        static let sm: CGFloat = 8
        static let md: CGFloat = 16
        static let lg: CGFloat = 24
        static let xl: CGFloat = 32
    }

    enum Radius {
        static let chip: CGFloat = 10
        static let tile: CGFloat = 16
        static let card: CGFloat = 20
    }

    enum Fonts {
        static func serifTitle(_ style: Font.TextStyle = .title2) -> Font {
            .system(style, design: .default, weight: .semibold)
        }

        static func metric(_ style: Font.TextStyle = .title) -> Font {
            .system(style, design: .default, weight: .semibold)
                .monospacedDigit()
        }

        static func metricValue(_ size: CGFloat = 28) -> Font {
            .system(size: size, weight: .semibold, design: .default)
                .monospacedDigit()
        }

        static let tabularCaption: Font = .caption.monospacedDigit()
        static let monoCaption: Font = .system(.caption, design: .monospaced)
        static let monoBody: Font = .system(.footnote, design: .monospaced)
    }

    enum Motion {
        static func spring(reduceMotion: Bool) -> Animation? {
            reduceMotion ? nil : .spring(response: 0.3, dampingFraction: 0.82)
        }

        static func quick(reduceMotion: Bool) -> Animation? {
            reduceMotion ? nil : .easeOut(duration: 0.15)
        }
    }

    private static func dynamicColor(light: UInt32, dark: UInt32) -> Color {
        Color(light: UIColor(hex: light), dark: UIColor(hex: dark))
    }
}

private extension Color {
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
