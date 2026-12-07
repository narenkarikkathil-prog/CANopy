import SwiftUI

enum AppearanceMode: Int, CaseIterable, Identifiable {
    case system = 0
    case light = 1
    case dark = 2

    var id: Int { rawValue }

    var label: String {
        switch self {
        case .system: return "System"
        case .light: return "Light"
        case .dark: return "Dark"
        }
    }

    var colorScheme: ColorScheme? {
        switch self {
        case .system: return nil
        case .light: return .light
        case .dark: return .dark
        }
    }
}

enum UnitPreference: Int, CaseIterable, Identifiable {
    case metric = 0
    case imperial = 1

    var id: Int { rawValue }

    var label: String {
        switch self {
        case .metric: return "Metric"
        case .imperial: return "Imperial"
        }
    }
}

enum UnitConverter {
    static func convert(
        _ value: Double?,
        from sourceUnit: String?,
        override overrideUnit: String? = nil,
        preference: UnitPreference
    ) -> (value: Double?, unit: String) {
        let orig = (sourceUnit ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let target = resolveTargetUnit(sourceUnit: orig, override: overrideUnit, preference: preference)

        guard let value else {
            return (nil, target)
        }
        guard !target.isEmpty, target.lowercased() != orig.lowercased() else {
            return (value, orig)
        }

        let s = orig.lowercased()
        let t = target.lowercased()

        // Speed
        if (s == "km/h" || s == "kph" || s == "kmh") && t == "mph" {
            return (value * 0.621371, target)
        }
        if s == "mph" && (t == "km/h" || t == "kph" || t == "kmh") {
            return (value * 1.60934, target)
        }

        // Temperature
        if (s == "°c" || s == "c" || s == "celsius") && (t == "°f" || t == "f") {
            return ((value * 9.0) / 5.0 + 32.0, target)
        }
        if (s == "°f" || s == "f" || s == "fahrenheit") && (t == "°c" || t == "c") {
            return (((value - 32.0) * 5.0) / 9.0, target)
        }

        // Pressure
        if s == "kpa" && t == "psi" { return (value * 0.145038, target) }
        if s == "kpa" && t == "bar" { return (value / 100.0, target) }
        if s == "bar" && t == "psi" { return (value * 14.5038, target) }
        if s == "bar" && t == "kpa" { return (value * 100.0, target) }
        if s == "psi" && t == "kpa" { return (value / 0.145038, target) }
        if s == "psi" && t == "bar" { return (value / 14.5038, target) }

        // Power
        if s == "kw" && t == "hp" { return (value * 1.34102, target) }
        if s == "hp" && t == "kw" { return (value / 1.34102, target) }
        if s == "w" && t == "hp" { return (value * 0.00134102, target) }
        if s == "hp" && t == "w" { return (value / 0.00134102, target) }

        // Torque
        if s == "nm" && t == "lb-ft" { return (value * 0.737562, target) }
        if (s == "lb-ft" || s == "lbft" || s == "ft-lb") && t == "nm" { return (value / 0.737562, target) }

        // Distance & Length
        if s == "km" && t == "mi" { return (value * 0.621371, target) }
        if s == "mi" && t == "km" { return (value * 1.60934, target) }
        if s == "mm" && t == "in" { return (value * 0.0393701, target) }
        if s == "in" && t == "mm" { return (value / 0.0393701, target) }

        // Volume & Flow
        if s == "l" && t == "gal" { return (value * 0.264172, target) }
        if s == "gal" && t == "l" { return (value / 0.264172, target) }
        if s == "l/h" && t == "gal/h" { return (value * 0.264172, target) }
        if s == "gal/h" && t == "l/h" { return (value / 0.264172, target) }

        // Mass Flow & Acceleration
        if s == "g/s" && t == "lb/min" { return (value * 0.132277, target) }
        if s == "lb/min" && t == "g/s" { return (value / 0.132277, target) }
        if s == "kg/h" && t == "lb/h" { return (value * 2.20462, target) }
        if s == "lb/h" && t == "kg/h" { return (value / 2.20462, target) }
        if (s == "m/s²" || s == "m/s2") && (t == "ft/s²" || t == "ft/s2") { return (value * 3.28084, target) }
        if (s == "ft/s²" || s == "ft/s2") && (t == "m/s²" || t == "m/s2") { return (value / 3.28084, target) }

        return (value, target)
    }

    static func resolveTargetUnit(
        sourceUnit: String,
        override overrideUnit: String? = nil,
        preference: UnitPreference
    ) -> String {
        if let overrideUnit, !overrideUnit.isEmpty {
            return overrideUnit
        }
        let s = sourceUnit.lowercased()
        switch preference {
        case .metric:
            switch s {
            case "mph": return "km/h"
            case "°f", "f", "fahrenheit": return "°C"
            case "psi": return "kPa"
            case "hp": return "kW"
            case "lb-ft", "lbft", "ft-lb": return "Nm"
            case "mi": return "km"
            case "in": return "mm"
            case "gal": return "L"
            case "gal/h": return "L/h"
            case "lb/min": return "g/s"
            case "lb/h": return "kg/h"
            case "ft/s²", "ft/s2": return "m/s²"
            default: return sourceUnit
            }
        case .imperial:
            switch s {
            case "km/h", "kph", "kmh": return "mph"
            case "°c", "c", "celsius": return "°F"
            case "kpa", "bar": return "psi"
            case "kw", "w": return "hp"
            case "nm": return "lb-ft"
            case "km": return "mi"
            case "mm": return "in"
            case "l": return "gal"
            case "l/h": return "gal/h"
            case "g/s": return "lb/min"
            case "kg/h": return "lb/h"
            case "m/s²", "m/s2": return "ft/s²"
            default: return sourceUnit
            }
        }
    }

    static func availableOptions(for sourceUnit: String?) -> [String]? {
        guard let sourceUnit else { return nil }
        switch sourceUnit.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "km/h", "kph", "kmh", "mph": return ["km/h", "mph"]
        case "°c", "c", "celsius", "°f", "f", "fahrenheit": return ["°C", "°F"]
        case "kpa", "psi", "bar": return ["kPa", "psi", "bar"]
        case "kw", "hp": return ["kW", "hp"]
        case "w": return ["W", "hp"]
        case "nm", "lb-ft", "lbft", "ft-lb": return ["Nm", "lb-ft"]
        case "km", "mi": return ["km", "mi"]
        case "mm", "in": return ["mm", "in"]
        case "l", "gal": return ["L", "gal"]
        case "l/h", "gal/h": return ["L/h", "gal/h"]
        case "g/s", "lb/min": return ["g/s", "lb/min"]
        case "kg/h", "lb/h": return ["kg/h", "lb/h"]
        case "m/s²", "m/s2", "ft/s²", "ft/s2": return ["m/s²", "ft/s²"]
        default: return nil
        }
    }
}
