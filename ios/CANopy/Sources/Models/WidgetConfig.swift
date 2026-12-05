import SwiftUI

enum WidgetType: String, Codable, CaseIterable, Identifiable, Sendable {
    case lineGraph
    case gauge

    var id: String { rawValue }

    var label: String {
        switch self {
        case .lineGraph: return "Line Graph"
        case .gauge: return "Gauge"
        }
    }

    var systemImage: String {
        switch self {
        case .lineGraph: return "chart.xyaxis.line"
        case .gauge: return "gauge.with.needle"
        }
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        let raw = try container.decode(String.self)
        switch raw {
        case "gauge": self = .gauge
        default: self = .lineGraph
        }
    }
}

enum GaugeAccent: String, Codable, CaseIterable, Identifiable, Sendable {
    case tan
    case green
    case amber
    case red
    case cyan
    case blue

    var id: String { rawValue }

    var color: Color {
        switch self {
        case .tan: return AppTheme.Colors.accent
        case .green: return Color(red: 0.22, green: 0.72, blue: 0.48)
        case .amber: return Color(red: 0.85, green: 0.64, blue: 0.25)
        case .red: return Color(red: 0.75, green: 0.26, blue: 0.23)
        case .cyan: return Color(red: 0.31, green: 0.61, blue: 0.61)
        case .blue: return Color(red: 0.29, green: 0.44, blue: 0.65)
        }
    }

    var displayName: String {
        rawValue.capitalized
    }
}

enum PrecisionOption: String, Codable, CaseIterable, Identifiable, Sendable {
    case auto, sig2, sig3, sig4, dec0, dec1, dec2

    var id: String { rawValue }

    var label: String {
        switch self {
        case .auto: return "Auto"
        case .sig2: return "2 Sig Figs"
        case .sig3: return "3 Sig Figs"
        case .sig4: return "4 Sig Figs"
        case .dec0: return "0 Decimals"
        case .dec1: return "1 Decimal"
        case .dec2: return "2 Decimals"
        }
    }
}

enum ScalingMode: String, Codable, Sendable {
    case auto
    case manual
}

struct WidgetConfig: Identifiable, Codable, Hashable, Sendable {
    var id: String
    var slotIndex: Int
    var type: WidgetType
    var signalSourceId: String
    var precision: PrecisionOption
    var unitOverride: String?
    var accentColor: GaugeAccent
    var scaleMin: Double?
    var scaleMax: Double?
    var scalingMode: ScalingMode
    var xAxisWindowSec: Int

    init(
        id: String = UUID().uuidString,
        slotIndex: Int,
        type: WidgetType = .lineGraph,
        signalSourceId: String,
        precision: PrecisionOption = .auto,
        unitOverride: String? = nil,
        accentColor: GaugeAccent = .tan,
        scaleMin: Double? = nil,
        scaleMax: Double? = nil,
        scalingMode: ScalingMode = .auto,
        xAxisWindowSec: Int = 60
    ) {
        self.id = id
        self.slotIndex = slotIndex
        self.type = type
        self.signalSourceId = signalSourceId
        self.precision = precision
        self.unitOverride = unitOverride
        self.accentColor = accentColor
        self.scaleMin = scaleMin
        self.scaleMax = scaleMax
        self.scalingMode = scalingMode
        self.xAxisWindowSec = xAxisWindowSec
    }
}

struct TelemetryPoint: Identifiable, Hashable, Sendable {
    let id = UUID()
    let timestamp: Date
    let value: Double
}
