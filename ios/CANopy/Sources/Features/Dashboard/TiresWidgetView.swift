import SwiftUI

enum TireCorner: String, CaseIterable, Identifiable {
    case frontLeft = "frontLeftTirePressure"
    case frontRight = "frontRightTirePressure"
    case rearLeft = "rearLeftTirePressure"
    case rearRight = "rearRightTirePressure"

    var id: String { rawValue }

    var shortLabel: String {
        switch self {
        case .frontLeft: return "FL"
        case .frontRight: return "FR"
        case .rearLeft: return "RL"
        case .rearRight: return "RR"
        }
    }

    var accessibilityName: String {
        switch self {
        case .frontLeft: return "Front left"
        case .frontRight: return "Front right"
        case .rearLeft: return "Rear left"
        case .rearRight: return "Rear right"
        }
    }
}

struct TiresWidgetView: View {
    let engine: TelemetryEngine
    let items: [(corner: TireCorner, widget: WidgetConfig, command: OBDCommand?)]
    let onTapCorner: (WidgetConfig) -> Void
    let onSplitIndividual: () -> Void

    private func item(for corner: TireCorner) -> (corner: TireCorner, widget: WidgetConfig, command: OBDCommand?)? {
        items.first(where: { $0.corner == corner })
    }

    private func statusInfo(for value: Double?) -> (color: Color, icon: String?, stateText: String) {
        guard let value else {
            return (AppTheme.Colors.offline, nil, "No data")
        }
        if value < 26 {
            return (AppTheme.Colors.critical, "exclamationmark.octagon.fill", "Critical low")
        } else if value < 30 {
            return (AppTheme.Colors.warning, "exclamationmark.triangle.fill", "Low")
        } else if value > 48 {
            return (AppTheme.Colors.warning, "exclamationmark.triangle.fill", "High")
        }
        return (AppTheme.Colors.ok, "checkmark.circle.fill", "Normal")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: AppTheme.Spacing.sm) {
            HStack {
                Label("Tires", systemImage: "car.top.radiowaves.rear.left.and.rear.right")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.Colors.textPrimary)
                Spacer()
                if let last = engine.lastUpdatedAt, engine.connectionStatus == .disconnected {
                    Text(last, style: .relative)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.Colors.textMuted)
                }
            }

            HStack(spacing: AppTheme.Spacing.md) {
                VStack(spacing: AppTheme.Spacing.md) {
                    cornerCell(.frontLeft, alignment: .leading)
                    cornerCell(.rearLeft, alignment: .leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                carOutline
                    .frame(width: 58, height: 104)

                VStack(spacing: AppTheme.Spacing.md) {
                    cornerCell(.frontRight, alignment: .trailing)
                    cornerCell(.rearRight, alignment: .trailing)
                }
                .frame(maxWidth: .infinity, alignment: .trailing)
            }
            .padding(.vertical, AppTheme.Spacing.xs)
        }
        .padding(AppTheme.Spacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.Colors.card, in: RoundedRectangle(cornerRadius: AppTheme.Radius.tile, style: .continuous))
        .contextMenu {
            Button {
                onSplitIndividual()
            } label: {
                Label("Show as Individual Tiles", systemImage: "square.grid.2x2")
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(accessibilitySummary)
    }

    @AppStorage("canopy_unit_preference") private var unitPrefRaw = UnitPreference.metric.rawValue

    private var unitPreference: UnitPreference {
        UnitPreference(rawValue: unitPrefRaw) ?? .metric
    }

    @ViewBuilder
    private func cornerCell(_ corner: TireCorner, alignment: HorizontalAlignment) -> some View {
        if let entry = item(for: corner) {
            let rawVal = engine.liveValues[entry.widget.signalSourceId]
            let conv = UnitConverter.convert(
                rawVal,
                from: entry.command?.units ?? "psi",
                override: entry.widget.unitOverride,
                preference: unitPreference
            )
            let val = conv.value
            let unit = conv.unit
            let status = statusInfo(for: rawVal)

            Button {
                onTapCorner(entry.widget)
            } label: {
                VStack(alignment: alignment, spacing: 2) {
                    HStack(spacing: 4) {
                        Text(corner.shortLabel)
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(AppTheme.Colors.textMuted)
                        if let icon = status.icon {
                            Image(systemName: icon)
                                .font(.caption2)
                                .foregroundStyle(status.color)
                        }
                    }
                    if let val {
                        HStack(alignment: .firstTextBaseline, spacing: 2) {
                            Text(String(format: "%.1f", val))
                                .font(AppTheme.Fonts.metric(.title3))
                                .foregroundStyle(AppTheme.Colors.textPrimary)
                            if !unit.isEmpty {
                                Text(unit)
                                    .font(.caption2)
                                    .foregroundStyle(AppTheme.Colors.textMuted)
                            }
                        }
                    } else {
                        Text("No data")
                            .font(.caption)
                            .foregroundStyle(AppTheme.Colors.textMuted.opacity(0.75))
                    }
                }
                .frame(minWidth: 44, minHeight: 44, alignment: alignment == .leading ? .leading : .trailing)
            }
            .buttonStyle(.plain)
        } else {
            VStack(alignment: alignment, spacing: 2) {
                Text(corner.shortLabel)
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(AppTheme.Colors.textMuted)
                Text("—")
                    .font(.caption)
                    .foregroundStyle(AppTheme.Colors.textMuted.opacity(0.5))
            }
            .frame(minHeight: 44)
        }
    }

    private var carOutline: some View {
        ZStack {
            // Wheels
            VStack {
                HStack {
                    wheelCapsule
                    Spacer()
                    wheelCapsule
                }
                Spacer()
                HStack {
                    wheelCapsule
                    Spacer()
                    wheelCapsule
                }
            }
            .padding(.vertical, 12)

            // Chassis
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .fill(AppTheme.Colors.elevated)
                .padding(.horizontal, 6)
                .overlay(
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .stroke(AppTheme.Colors.track, lineWidth: 1.5)
                        .padding(.horizontal, 6)
                )

            // Cabin glass
            VStack(spacing: 18) {
                RoundedRectangle(cornerRadius: 6, style: .continuous)
                    .fill(AppTheme.Colors.track)
                    .frame(width: 28, height: 16)
                RoundedRectangle(cornerRadius: 5, style: .continuous)
                    .fill(AppTheme.Colors.track)
                    .frame(width: 26, height: 12)
            }
        }
        .accessibilityHidden(true)
    }

    private var wheelCapsule: some View {
        RoundedRectangle(cornerRadius: 3, style: .continuous)
            .fill(AppTheme.Colors.textMuted.opacity(0.6))
            .frame(width: 6, height: 18)
    }

    private var accessibilitySummary: String {
        let parts = TireCorner.allCases.compactMap { corner -> String? in
            guard let entry = item(for: corner) else { return nil }
            let rawVal = engine.liveValues[entry.widget.signalSourceId]
            let conv = UnitConverter.convert(
                rawVal,
                from: entry.command?.units ?? "psi",
                override: entry.widget.unitOverride,
                preference: unitPreference
            )
            let val = conv.value
            let unit = conv.unit
            let status = statusInfo(for: rawVal)
            if let val {
                return "\(corner.accessibilityName) \(String(format: "%.1f", val)) \(unit) (\(status.stateText))"
            }
            return "\(corner.accessibilityName) no data yet"
        }
        return "Tires. " + parts.joined(separator: ", ")
    }
}
