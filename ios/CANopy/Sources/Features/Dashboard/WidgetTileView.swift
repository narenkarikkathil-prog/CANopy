import Charts
import SwiftUI

struct WidgetTileView: View {
    let widget: WidgetConfig
    let command: OBDCommand?
    let value: Double?
    let history: [TelemetryPoint]

    private var displayValue: String {
        guard let value else { return "—" }
        switch widget.precision {
        case .dec0: return String(format: "%.0f", value)
        case .dec1: return String(format: "%.1f", value)
        case .dec2: return String(format: "%.2f", value)
        case .sig2: return String(format: "%.2g", value)
        case .sig3: return String(format: "%.3g", value)
        case .sig4: return String(format: "%.4g", value)
        case .auto:
            return abs(value) >= 100 ? String(format: "%.0f", value) : String(format: "%.1f", value)
        }
    }

    private var unitText: String {
        widget.unitOverride ?? command?.units ?? ""
    }

    private var minVal: Double { widget.scaleMin ?? command?.minVal ?? 0 }
    private var maxVal: Double {
        let maxV = widget.scaleMax ?? command?.maxVal ?? 100
        return maxV > minVal ? maxV : minVal + 100
    }

    private var progress: Double {
        guard let value else { return 0 }
        return max(0, min(1, (value - minVal) / (maxVal - minVal)))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: AppTheme.Spacing.sm) {
            HStack(spacing: 4) {
                Text(command?.commandName ?? "Unknown Signal")
                    .font(.caption.weight(.medium))
                    .foregroundStyle(AppTheme.Colors.textMuted)
                    .lineLimit(1)
                Spacer(minLength: 0)
            }

            Spacer(minLength: 0)

            switch widget.type {
            case .gauge:
                gaugeBody
            case .lineGraph:
                sparklineBody
            case .numeric:
                numericBody
            }
        }
        .padding(AppTheme.Spacing.md)
        .frame(height: 150)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.Colors.card, in: RoundedRectangle(cornerRadius: AppTheme.Radius.tile, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: AppTheme.Radius.tile, style: .continuous)
                .stroke(AppTheme.Colors.track, lineWidth: 1)
        )
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(command?.commandName ?? "Signal"): \(displayValue) \(unitText)")
    }

    private var numericBody: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(displayValue)
                .font(AppTheme.Fonts.metricValue(30))
                .foregroundStyle(AppTheme.Colors.textPrimary)
                .minimumScaleFactor(0.6)
                .lineLimit(1)
            if !unitText.isEmpty {
                Text(unitText)
                    .font(.caption)
                    .foregroundStyle(AppTheme.Colors.textMuted)
            }
        }
    }

    private var gaugeBody: some View {
        VStack(spacing: 6) {
            ZStack {
                Circle()
                    .trim(from: 0.15, to: 0.85)
                    .stroke(AppTheme.Colors.track, style: StrokeStyle(lineWidth: 8, lineCap: .round))
                    .rotationEffect(.degrees(90))
                Circle()
                    .trim(from: 0.15, to: 0.15 + 0.70 * progress)
                    .stroke(widget.accentColor.color, style: StrokeStyle(lineWidth: 8, lineCap: .round))
                    .rotationEffect(.degrees(90))
                    .animation(.easeOut(duration: 0.15), value: progress)

                VStack(spacing: 0) {
                    Text(displayValue)
                        .font(AppTheme.Fonts.metricValue(20))
                        .foregroundStyle(AppTheme.Colors.textPrimary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                    if !unitText.isEmpty {
                        Text(unitText)
                            .font(.caption2)
                            .foregroundStyle(AppTheme.Colors.textMuted)
                    }
                }
            }
            .frame(height: 88)
        }
    }

    private var sparklineBody: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline, spacing: 4) {
                Text(displayValue)
                    .font(AppTheme.Fonts.metricValue(22))
                    .foregroundStyle(AppTheme.Colors.textPrimary)
                    .lineLimit(1)
                if !unitText.isEmpty {
                    Text(unitText)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.Colors.textMuted)
                }
            }

            Chart(history.suffix(40)) { pt in
                LineMark(
                    x: .value("Time", pt.timestamp),
                    y: .value("Value", pt.value)
                )
                .foregroundStyle(widget.accentColor.color)
                .interpolationMethod(.catmullRom)
            }
            .chartXAxis(.hidden)
            .chartYAxis(.hidden)
            .frame(height: 54)
        }
    }
}
