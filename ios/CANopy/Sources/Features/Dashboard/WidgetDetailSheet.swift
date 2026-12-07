import Charts
import SwiftUI

struct WidgetDetailSheet: View {
    @State var widget: WidgetConfig
    let command: OBDCommand?
    let liveValue: Double?
    let history: [TelemetryPoint]
    let onSave: (WidgetConfig) -> Void
    let onDelete: () -> Void
    @Environment(\.dismiss) private var dismiss
    @AppStorage("canopy_unit_preference") private var unitPrefRaw = UnitPreference.metric.rawValue

    private var unitPreference: UnitPreference {
        UnitPreference(rawValue: unitPrefRaw) ?? .metric
    }

    private var convertedLive: (value: Double?, unit: String) {
        UnitConverter.convert(
            liveValue,
            from: command?.units,
            override: widget.unitOverride,
            preference: unitPreference
        )
    }

    private var convertedHistory: [TelemetryPoint] {
        history.map { pt in
            let conv = UnitConverter.convert(
                pt.value,
                from: command?.units,
                override: widget.unitOverride,
                preference: unitPreference
            )
            return TelemetryPoint(timestamp: pt.timestamp, value: conv.value ?? pt.value)
        }
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(alignment: .leading, spacing: AppTheme.Spacing.sm) {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Text(convertedLive.value.map { String(format: "%.2f", $0) } ?? "—")
                                .font(AppTheme.Fonts.metricValue(36))
                                .foregroundStyle(AppTheme.Colors.textPrimary)
                            Text(convertedLive.unit)
                                .font(.subheadline)
                                .foregroundStyle(AppTheme.Colors.textMuted)
                        }

                        if !convertedHistory.isEmpty {
                            Chart(convertedHistory.suffix(80)) { pt in
                                AreaMark(
                                    x: .value("Time", pt.timestamp),
                                    y: .value("Value", pt.value)
                                )
                                .foregroundStyle(widget.accentColor.color.opacity(0.18))
                                LineMark(
                                    x: .value("Time", pt.timestamp),
                                    y: .value("Value", pt.value)
                                )
                                .foregroundStyle(widget.accentColor.color)
                            }
                            .frame(height: 180)
                        }
                    }
                    .padding(.vertical, 4)
                } header: {
                    Text(command?.modePid ?? "")
                        .font(AppTheme.Fonts.monoCaption)
                }

                Section("Appearance") {
                    Picker("Style", selection: $widget.type) {
                        ForEach(WidgetType.allCases) { t in
                            Label(t.label, systemImage: t.systemImage).tag(t)
                        }
                    }
                    Picker("Accent", selection: $widget.accentColor) {
                        ForEach(GaugeAccent.allCases) { accent in
                            Text(accent.displayName).tag(accent)
                        }
                    }
                    Picker("Precision", selection: $widget.precision) {
                        ForEach(PrecisionOption.allCases) { p in
                            Text(p.label).tag(p)
                        }
                    }
                    if let unitOptions = UnitConverter.availableOptions(for: command?.units) {
                        let masterUnit = UnitConverter.resolveTargetUnit(
                            sourceUnit: command?.units ?? "",
                            override: nil,
                            preference: unitPreference
                        )
                        Picker("Units", selection: Binding(
                            get: { widget.unitOverride ?? masterUnit },
                            set: { newVal in
                                widget.unitOverride = (newVal == masterUnit) ? nil : newVal
                            }
                        )) {
                            ForEach(unitOptions, id: \.self) { opt in
                                Text(opt == masterUnit ? "\(opt) (Master)" : opt).tag(opt)
                            }
                        }
                    }
                }

                Section {
                    Button("Remove from Dashboard", role: .destructive) {
                        Haptics.impact(.medium)
                        onDelete()
                        dismiss()
                    }
                }
            }
            .navigationTitle(command?.commandName ?? "Widget")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        onSave(widget)
                        dismiss()
                    }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
