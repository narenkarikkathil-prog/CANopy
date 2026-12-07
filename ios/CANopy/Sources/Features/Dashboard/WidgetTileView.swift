import Charts
import SwiftUI

struct WidgetTileView: View {
    let engine: TelemetryEngine
    let widget: WidgetConfig
    let command: OBDCommand?
    var isEditing: Bool = false
    var onRemove: (() -> Void)? = nil

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage("canopy_unit_preference") private var unitPrefRaw = UnitPreference.metric.rawValue

    private var unitPreference: UnitPreference {
        UnitPreference(rawValue: unitPrefRaw) ?? .metric
    }

    private var converted: (value: Double?, unit: String) {
        UnitConverter.convert(
            engine.liveValues[widget.signalSourceId],
            from: command?.units,
            override: widget.unitOverride,
            preference: unitPreference
        )
    }

    private var value: Double? {
        converted.value
    }

    private var history: [TelemetryPoint] {
        let raw = engine.historyBuffers[widget.signalSourceId] ?? []
        return raw.map { pt in
            let conv = UnitConverter.convert(
                pt.value,
                from: command?.units,
                override: widget.unitOverride,
                preference: unitPreference
            )
            return TelemetryPoint(timestamp: pt.timestamp, value: conv.value ?? pt.value)
        }
    }

    private var isLive: Bool {
        engine.connectionStatus == .connected
    }

    private var isStale: Bool {
        guard value != nil, let last = engine.lastUpdatedAt else { return false }
        return !isLive || Date().timeIntervalSince(last) > 5
    }

    private var displayValue: String {
        guard let value else { return "No data yet" }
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
        converted.unit
    }

    private var minVal: Double {
        if let scaleMin = widget.scaleMin { return scaleMin }
        let rawMin = command?.minVal ?? 0
        return UnitConverter.convert(rawMin, from: command?.units, override: widget.unitOverride, preference: unitPreference).value ?? rawMin
    }

    private var maxVal: Double {
        if let scaleMax = widget.scaleMax {
            return scaleMax > minVal ? scaleMax : minVal + 100
        }
        let rawMax = command?.maxVal ?? 100
        let convertedMax = UnitConverter.convert(rawMax, from: command?.units, override: widget.unitOverride, preference: unitPreference).value ?? rawMax
        return convertedMax > minVal ? convertedMax : minVal + 100
    }

    private var progress: Double {
        guard let value else { return 0 }
        return max(0, min(1, (value - minVal) / (maxVal - minVal)))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: AppTheme.Spacing.sm) {
            HStack(alignment: .top, spacing: AppTheme.Spacing.xs) {
                Text(command?.commandName ?? "Unknown Signal")
                    .font(.caption.weight(.medium))
                    .foregroundStyle(AppTheme.Colors.textMuted)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
                    .multilineTextAlignment(.leading)

                Spacer(minLength: 0)

                if isEditing, let onRemove {
                    Button(action: onRemove) {
                        Image(systemName: "minus.circle.fill")
                            .font(.body)
                            .foregroundStyle(AppTheme.Colors.critical)
                    }
                    .buttonStyle(.plain)
                    .frame(minWidth: 32, minHeight: 32)
                    .accessibilityLabel("Remove \(command?.commandName ?? "signal")")
                }
            }

            Spacer(minLength: 0)

            switch widget.type {
            case .lineGraph:
                lineGraphBody
            case .gauge:
                gaugeBody
            }

            if isStale, let last = engine.lastUpdatedAt {
                Text("Updated \(last, style: .relative)")
                    .font(.caption2)
                    .foregroundStyle(AppTheme.Colors.textMuted)
                    .lineLimit(1)
            }
        }
        .padding(AppTheme.Spacing.md)
        .frame(minHeight: 152, alignment: .leading)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.Colors.card, in: RoundedRectangle(cornerRadius: AppTheme.Radius.tile, style: .continuous))
        .accessibilityElement(children: .combine)
        .accessibilityLabel(accessibilityText)
    }

    private var accessibilityText: String {
        let name = command?.commandName ?? "Signal"
        guard value != nil else {
            return "\(name), no data yet, \(isLive ? "live" : "offline")"
        }
        let unit = unitText.isEmpty ? "" : " \(unitText)"
        let state = isLive ? "live" : "stale"
        return "\(name), \(displayValue)\(unit), \(state)"
    }

    private var lineGraphBody: some View {
        VStack(alignment: .leading, spacing: AppTheme.Spacing.sm) {
            if value != nil {
                HStack(alignment: .firstTextBaseline, spacing: AppTheme.Spacing.xs) {
                    Text(displayValue)
                        .font(AppTheme.Fonts.metric(.title))
                        .foregroundStyle(isStale ? AppTheme.Colors.textMuted : AppTheme.Colors.textPrimary)
                        .minimumScaleFactor(0.65)
                        .lineLimit(1)

                    if !unitText.isEmpty {
                        Text(unitText)
                            .font(.caption)
                            .foregroundStyle(AppTheme.Colors.textMuted)
                            .lineLimit(1)
                    }
                }
            } else {
                Text("No data yet")
                    .font(.subheadline)
                    .foregroundStyle(AppTheme.Colors.textMuted.opacity(0.75))
            }

            if isLive, history.count >= 2 {
                ThinSparkline(values: history.suffix(30).map(\.value), color: widget.accentColor.color)
                    .frame(height: 24)
            }
        }
    }

    private var gaugeBody: some View {
        ZStack {
            Circle()
                .trim(from: 0.15, to: 0.85)
                .stroke(AppTheme.Colors.track, style: StrokeStyle(lineWidth: 7, lineCap: .round))
                .rotationEffect(.degrees(90))

            Circle()
                .trim(from: 0.15, to: 0.15 + 0.70 * progress)
                .stroke(
                    value == nil ? AppTheme.Colors.track : widget.accentColor.color,
                    style: StrokeStyle(lineWidth: 7, lineCap: .round)
                )
                .rotationEffect(.degrees(90))
                .animation(AppTheme.Motion.quick(reduceMotion: reduceMotion), value: progress)

            VStack(spacing: 2) {
                if value != nil {
                    Text(displayValue)
                        .font(AppTheme.Fonts.metric(.title3))
                        .foregroundStyle(isStale ? AppTheme.Colors.textMuted : AppTheme.Colors.textPrimary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.6)
                    if !unitText.isEmpty {
                        Text(unitText)
                            .font(.caption2)
                            .foregroundStyle(AppTheme.Colors.textMuted)
                    }
                } else {
                    Text("No data")
                        .font(.caption)
                        .foregroundStyle(AppTheme.Colors.textMuted.opacity(0.75))
                }
            }
        }
        .frame(height: 86)
        .frame(maxWidth: .infinity)
    }

    private var wideChartBody: some View {
        VStack(alignment: .leading, spacing: AppTheme.Spacing.sm) {
            HStack(alignment: .firstTextBaseline, spacing: AppTheme.Spacing.xs) {
                if value != nil {
                    Text(displayValue)
                        .font(AppTheme.Fonts.metric(.title))
                        .foregroundStyle(isStale ? AppTheme.Colors.textMuted : AppTheme.Colors.textPrimary)
                        .lineLimit(1)
                    if !unitText.isEmpty {
                        Text(unitText)
                            .font(.caption)
                            .foregroundStyle(AppTheme.Colors.textMuted)
                    }
                } else {
                    Text("No data yet")
                        .font(.subheadline)
                        .foregroundStyle(AppTheme.Colors.textMuted.opacity(0.75))
                }
                Spacer()
                Text("\(Int(minVal))–\(Int(maxVal)) \(unitText)")
                    .font(AppTheme.Fonts.tabularCaption)
                    .foregroundStyle(AppTheme.Colors.textMuted)
            }

            if history.count >= 2 {
                Chart(history.suffix(60)) { pt in
                    AreaMark(
                        x: .value("Time", pt.timestamp),
                        y: .value("Value", pt.value)
                    )
                    .foregroundStyle(widget.accentColor.color.opacity(0.14))
                    LineMark(
                        x: .value("Time", pt.timestamp),
                        y: .value("Value", pt.value)
                    )
                    .foregroundStyle(widget.accentColor.color)
                    .interpolationMethod(.catmullRom)
                }
                .chartXAxis(.hidden)
                .chartYAxis(.hidden)
                .frame(height: 64)
            } else {
                RoundedRectangle(cornerRadius: 6, style: .continuous)
                    .fill(AppTheme.Colors.elevated)
                    .frame(height: 44)
                    .overlay(
                        Text(isLive ? "Collecting samples…" : "Waiting for telemetry")
                            .font(.caption)
                            .foregroundStyle(AppTheme.Colors.textMuted)
                    )
            }
        }
    }
}

private struct ThinSparkline: View {
    let values: [Double]
    let color: Color

    var body: some View {
        GeometryReader { geo in
            if values.count >= 2 {
                let minV = values.min() ?? 0
                let maxV = values.max() ?? 1
                let span = max(maxV - minV, 0.0001)

                Path { path in
                    for (idx, val) in values.enumerated() {
                        let x = geo.size.width * CGFloat(idx) / CGFloat(values.count - 1)
                        let norm = (val - minV) / span
                        let y = geo.size.height * (1 - CGFloat(norm))
                        if idx == 0 {
                            path.move(to: CGPoint(x: x, y: y))
                        } else {
                            path.addLine(to: CGPoint(x: x, y: y))
                        }
                    }
                }
                .stroke(color, style: StrokeStyle(lineWidth: 1.75, lineCap: .round, lineJoin: .round))
            }
        }
        .accessibilityHidden(true)
    }
}
