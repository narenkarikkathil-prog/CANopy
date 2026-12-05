import SwiftUI

struct ConnectionStatusPill: View {
    let status: BLEConnectionStatus
    let isSimulated: Bool
    let actualRateHz: Double
    let action: () -> Void

    private var dotColor: Color {
        switch status {
        case .connected: return AppTheme.Colors.ok
        case .connecting, .scanning: return AppTheme.Colors.warning
        case .disconnected: return AppTheme.Colors.offline
        }
    }

    private var labelText: String {
        switch status {
        case .connected:
            let hz = actualRateHz >= 0.5 ? Int(actualRateHz.rounded()) : 0
            let prefix = isSimulated ? "Sim" : "Live"
            return hz > 0 ? "\(prefix) \(hz) Hz" : prefix
        case .connecting:
            return "Connecting"
        case .scanning:
            return "Scanning"
        case .disconnected:
            return "Offline"
        }
    }

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Circle()
                    .fill(dotColor)
                    .frame(width: 7, height: 7)
                Text(labelText)
                    .font(AppTheme.Fonts.tabularCaption.weight(.medium))
                    .foregroundStyle(AppTheme.Colors.textPrimary)
                    .lineLimit(1)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(AppTheme.Colors.elevated, in: Capsule())
        }
        .frame(minHeight: 44)
        .accessibilityLabel("Connection status: \(labelText). Double tap to open connection settings.")
    }
}

struct VehiclePickerSheet: View {
    @Bindable var signalStore: SignalStore
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                Section("Vehicle Profile") {
                    ForEach(SignalStore.vehicleCatalog) { def in
                        Button {
                            Haptics.selection()
                            signalStore.activeVehicleName = def.name
                        } label: {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(def.name)
                                        .foregroundStyle(AppTheme.Colors.textPrimary)
                                    Text(def.powertrain.rawValue.uppercased())
                                        .font(.caption2)
                                        .foregroundStyle(AppTheme.Colors.textMuted)
                                }
                                Spacer()
                                if signalStore.activeVehicleName == def.name {
                                    Image(systemName: "checkmark")
                                        .foregroundStyle(AppTheme.Colors.accent)
                                }
                            }
                        }
                    }
                }

                if !signalStore.activeDefinition.years.isEmpty {
                    Section("Model Year") {
                        Button {
                            Haptics.selection()
                            signalStore.selectedYear = nil
                        } label: {
                            HStack {
                                Text("All Years")
                                    .foregroundStyle(AppTheme.Colors.textPrimary)
                                Spacer()
                                if signalStore.selectedYear == nil {
                                    Image(systemName: "checkmark")
                                        .foregroundStyle(AppTheme.Colors.accent)
                                }
                            }
                        }

                        ForEach(signalStore.activeDefinition.years, id: \.self) { year in
                            Button {
                                Haptics.selection()
                                signalStore.selectedYear = year
                            } label: {
                                HStack {
                                    Text(String(year))
                                        .foregroundStyle(AppTheme.Colors.textPrimary)
                                    Spacer()
                                    if signalStore.selectedYear == year {
                                        Image(systemName: "checkmark")
                                            .foregroundStyle(AppTheme.Colors.accent)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Vehicle")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
