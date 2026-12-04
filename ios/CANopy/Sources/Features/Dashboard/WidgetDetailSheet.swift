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

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    VStack(alignment: .leading, spacing: AppTheme.Spacing.sm) {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Text(liveValue.map { String(format: "%.2f", $0) } ?? "—")
                                .font(AppTheme.Fonts.metricValue(36))
                                .foregroundStyle(AppTheme.Colors.textPrimary)
                            Text(command?.units ?? "")
                                .font(.subheadline)
                                .foregroundStyle(AppTheme.Colors.textMuted)
                        }

                        if !history.isEmpty {
                            Chart(history.suffix(80)) { pt in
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
