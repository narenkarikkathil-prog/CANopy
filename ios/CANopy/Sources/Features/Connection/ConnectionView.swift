import SwiftUI

struct ConnectionView: View {
    @Bindable var engine: TelemetryEngine
    let signalStore: SignalStore
    let widgetStore: WidgetStore

    @State private var showScannerSheet = false
    @State private var showConnectionHelp = false
    @State private var showAdvancedRate = false
    @State private var showHardwareProfile = false
    @State private var isBenchmarking = false

    @AppStorage("canopy_appearance_mode") private var appearanceRaw = AppearanceMode.system.rawValue
    var onReplayTutorial: (() -> Void)? = nil
    var onReplayLaunchAnimation: (() -> Void)? = nil

    private let presets = [2, 5, 10, 15, 20]

    private var statusColor: Color {
        switch engine.connectionStatus {
        case .connected: return AppTheme.Colors.ok
        case .connecting, .scanning: return AppTheme.Colors.warning
        case .disconnected: return AppTheme.Colors.offline
        }
    }

    private var statusIcon: String {
        switch engine.connectionStatus {
        case .connected: return "checkmark.circle.fill"
        case .connecting, .scanning: return "dot.radiowaves.left.and.right"
        case .disconnected: return "antenna.radiowaves.left.and.right.slash"
        }
    }

    private var stateTitle: String {
        switch engine.connectionStatus {
        case .connected: return engine.isSimulated ? "Demo Live" : "Connected"
        case .connecting: return "Connecting"
        case .scanning: return "Scanning"
        case .disconnected: return "Offline"
        }
    }

    var body: some View {
        Form {
            statusCardSection
            pollingRateSection
            demoSection
            appSettingsSection
            hardwareSection
            developerSection
        }
        .scrollContentBackground(.hidden)
        .background(AppTheme.Colors.background)
        .navigationTitle("Connection")
        .sheet(isPresented: $showScannerSheet) {
            BLEScannerSheet(engine: engine, signalStore: signalStore, widgetStore: widgetStore)
        }
        .sheet(isPresented: $showConnectionHelp) {
            connectionHelpSheet
        }
    }

    private var statusCardSection: some View {
        Section {
            VStack(alignment: .leading, spacing: AppTheme.Spacing.md) {
                HStack(spacing: AppTheme.Spacing.sm) {
                    Image(systemName: statusIcon)
                        .font(.title2)
                        .foregroundStyle(statusColor)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(stateTitle)
                            .font(.title2.weight(.semibold))
                            .foregroundStyle(AppTheme.Colors.textPrimary)
                        Text(engine.connectedDeviceName ?? "No adapter selected")
                            .font(.subheadline)
                            .foregroundStyle(AppTheme.Colors.textMuted)
                    }
                    Spacer()
                }

                if engine.connectionStatus == .connected {
                    HStack(spacing: AppTheme.Spacing.md) {
                        if let caps = engine.capabilities {
                            Label(caps.identity, systemImage: "cpu")
                                .font(.caption)
                                .foregroundStyle(AppTheme.Colors.textMuted)
                                .lineLimit(1)
                        }
                        Spacer()
                        Text(String(format: "%.1f Hz", engine.actualRateHz))
                            .font(AppTheme.Fonts.tabularCaption.weight(.semibold))
                            .foregroundStyle(AppTheme.Colors.ok)
                    }
                }

                if engine.connectionStatus == .connecting, let stage = engine.initStage {
                    initProgressView(current: stage)
                }

                if engine.connectionStatus == .connected {
                    Button {
                        Haptics.impact(.medium)
                        Task { await engine.disconnect() }
                    } label: {
                        Text("Disconnect")
                            .font(.subheadline.weight(.semibold))
                            .frame(maxWidth: .infinity)
                            .frame(minHeight: 44)
                    }
                    .buttonStyle(.bordered)
                    .tint(AppTheme.Colors.critical)
                } else {
                    Button {
                        Haptics.impact(.light)
                        if engine.isSimulated {
                            connectSim()
                        } else {
                            engine.bleManager.startScan()
                            showScannerSheet = true
                        }
                    } label: {
                        Text("Connect")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(AppTheme.Colors.accentForeground)
                            .frame(maxWidth: .infinity)
                            .frame(minHeight: 44)
                            .background(AppTheme.Colors.accent, in: RoundedRectangle(cornerRadius: AppTheme.Radius.chip, style: .continuous))
                    }
                    .buttonStyle(.plain)
                    .disabled(engine.connectionStatus == .connecting)
                }

                Button("Having trouble?") {
                    showConnectionHelp = true
                }
                .font(.caption.weight(.medium))
                .foregroundStyle(AppTheme.Colors.accent)
                .frame(minHeight: 32)
            }
            .padding(.vertical, AppTheme.Spacing.xs)
        }
    }

    private func initProgressView(current: ConnectionInitStage) -> some View {
        let stages: [ConnectionInitStage] = [.findingAdapter, .waking, .configuring, .startingTelemetry]
        return VStack(alignment: .leading, spacing: 6) {
            ForEach(stages, id: \.rawValue) { stage in
                let done = stage.stepIndex < current.stepIndex
                let active = stage == current
                HStack(spacing: 8) {
                    if done {
                        Image(systemName: "checkmark.circle.fill")
                            .foregroundStyle(AppTheme.Colors.ok)
                    } else if active {
                        ProgressView()
                            .controlSize(.small)
                    } else {
                        Image(systemName: "circle")
                            .foregroundStyle(AppTheme.Colors.textMuted.opacity(0.5))
                    }
                    Text(stage.rawValue)
                        .font(.caption.weight(active ? .semibold : .regular))
                        .foregroundStyle(active || done ? AppTheme.Colors.textPrimary : AppTheme.Colors.textMuted)
                }
            }
        }
        .padding(AppTheme.Spacing.sm)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.Colors.elevated, in: RoundedRectangle(cornerRadius: AppTheme.Radius.chip, style: .continuous))
    }

    private var pollingRateSection: some View {
        Section {
            Picker("Preset Rate", selection: Binding(
                get: { presets.contains(engine.pollingRateHz) ? engine.pollingRateHz : 10 },
                set: { newVal in
                    Haptics.selection()
                    engine.pollingRateHz = newVal
                }
            )) {
                ForEach(presets, id: \.self) { hz in
                    Text("\(hz) Hz").tag(hz)
                }
            }
            .pickerStyle(.segmented)

            if engine.connectionStatus == .connected {
                HStack {
                    Text("Achieved vs Requested")
                        .font(.caption)
                        .foregroundStyle(AppTheme.Colors.textMuted)
                    Spacer()
                    Text(String(format: "%.1f / %d Hz", engine.actualRateHz, engine.pollingRateHz))
                        .font(AppTheme.Fonts.tabularCaption.weight(.medium))
                        .foregroundStyle(AppTheme.Colors.textPrimary)
                }
            }

            DisclosureGroup("Custom rate (\(engine.pollingRateHz) Hz)", isExpanded: $showAdvancedRate) {
                VStack(alignment: .leading, spacing: 6) {
                    Slider(
                        value: Binding(
                            get: { Double(engine.pollingRateHz) },
                            set: { engine.pollingRateHz = Int($0.rounded()) }
                        ),
                        in: 1...30,
                        step: 1
                    )
                    .tint(AppTheme.Colors.accent)
                    Text("Requested: \(engine.pollingRateHz) req/s")
                        .font(.caption)
                        .foregroundStyle(AppTheme.Colors.textMuted)
                }
            }
        } header: {
            Text("Polling Rate")
        }
    }

    private var demoSection: some View {
        Section("Demo") {
            Toggle("Simulate Adapter (Offline Demo)", isOn: Binding(
                get: { engine.isSimulated },
                set: { enabled in
                    Haptics.selection()
                    if enabled {
                        connectSim()
                    } else if engine.isSimulated {
                        Task { await engine.disconnect() }
                    }
                }
            ))
        }
    }

    private var appSettingsSection: some View {
        Section("App") {
            Picker("Appearance", selection: $appearanceRaw) {
                ForEach(AppearanceMode.allCases) { mode in
                    Text(mode.label).tag(mode.rawValue)
                }
            }
            .pickerStyle(.segmented)
            .onChange(of: appearanceRaw) { _, _ in
                Haptics.selection()
            }

            if let onReplayTutorial {
                Button {
                    Haptics.impact(.light)
                    onReplayTutorial()
                } label: {
                    Label("Replay Welcome Tutorial", systemImage: "sparkles.rectangle.stack")
                }
            }
        }
    }

    private var hardwareSection: some View {
        Section {
            DisclosureGroup("Hardware Profile & Benchmark", isExpanded: $showHardwareProfile) {
                if let caps = engine.capabilities {
                    LabeledContent("Adapter", value: caps.identity)
                    LabeledContent("Chipset", value: caps.isSTN ? "STN2255 / STN" : "ELM327")
                    LabeledContent("Protocol", value: "ISO \(caps.protocolNumber)")
                    LabeledContent("Init Time", value: "\(caps.totalInitTimeMs) ms")
                } else {
                    Text("Connect an adapter to inspect hardware capabilities.")
                        .font(.caption)
                        .foregroundStyle(AppTheme.Colors.textMuted)
                }

                if let bench = engine.lastBenchmark {
                    LabeledContent("Latency", value: "\(bench.latencyMs) ms (Safe \(bench.recommendedRateHz) Hz)")
                }

                Button {
                    isBenchmarking = true
                    Task {
                        _ = await engine.runBenchmark()
                        isBenchmarking = false
                    }
                } label: {
                    HStack {
                        Text(isBenchmarking ? "Benchmarking…" : "Run Speed Benchmark")
                        if isBenchmarking {
                            Spacer()
                            ProgressView()
                        }
                    }
                }
                .disabled(engine.connectionStatus != .connected || isBenchmarking)
            }
            .foregroundStyle(AppTheme.Colors.textMuted)
        }
    }

    private var developerSection: some View {
        Section("Developer") {
            NavigationLink {
                ATConsoleView(engine: engine)
            } label: {
                Label("AT Diagnostic Console", systemImage: "terminal")
                    .foregroundStyle(AppTheme.Colors.textMuted)
            }

            if let onReplayLaunchAnimation {
                Button {
                    Haptics.impact(.light)
                    onReplayLaunchAnimation()
                } label: {
                    Label("Replay Launch Animation", systemImage: "play.circle")
                        .foregroundStyle(AppTheme.Colors.textMuted)
                }
            }
        }
    }

    private var connectionHelpSheet: some View {
        NavigationStack {
            List {
                Section("Quick Checklist") {
                    Text("1. Plug the OBD-II adapter firmly into the 16-pin port under the dash.")
                    Text("2. Turn the vehicle ignition ON (or start the engine/EV ready mode).")
                    Text("3. Make sure Bluetooth is enabled in iOS Settings.")
                    Text("4. Tap Connect and pick your adapter from the scan list—no iOS Settings pairing is needed for BLE adapters.")
                }
                .font(.subheadline)
            }
            .navigationTitle("Connection Help")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { showConnectionHelp = false }
                }
            }
        }
        .presentationDetents([.medium])
    }

    private func connectSim() {
        Task {
            await engine.connectSimulated(
                protocolNumber: signalStore.activeDefinition.protocolNumber,
                commandsProvider: {
                    let ids = Set(widgetStore.widgets.map(\.signalSourceId))
                    return signalStore.allCommands.filter { ids.contains($0.id) }
                }
            )
            Haptics.notify(.success)
        }
    }
}

private struct BLEScannerSheet: View {
    let engine: TelemetryEngine
    let signalStore: SignalStore
    let widgetStore: WidgetStore
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            List {
                if engine.bleManager.discoveredPeripherals.isEmpty {
                    HStack(spacing: 12) {
                        ProgressView()
                        Text("Scanning for OBDLink MX+ and BLE adapters…")
                            .font(.subheadline)
                            .foregroundStyle(AppTheme.Colors.textMuted)
                    }
                } else {
                    ForEach(engine.bleManager.discoveredPeripherals) { device in
                        Button {
                            Haptics.impact(.light)
                            Task {
                                try? await engine.connectBLE(
                                    peripheralId: device.id,
                                    protocolNumber: signalStore.activeDefinition.protocolNumber,
                                    commandsProvider: {
                                        let ids = Set(widgetStore.widgets.map(\.signalSourceId))
                                        return signalStore.allCommands.filter { ids.contains($0.id) }
                                    }
                                )
                                dismiss()
                            }
                        } label: {
                            HStack {
                                Text(device.name)
                                    .foregroundStyle(AppTheme.Colors.textPrimary)
                                Spacer()
                                Text("\(device.rssi) dBm")
                                    .font(AppTheme.Fonts.monoCaption)
                                    .foregroundStyle(AppTheme.Colors.textMuted)
                            }
                        }
                    }
                }
            }
            .navigationTitle("Select Adapter")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        engine.bleManager.stopScan()
                        dismiss()
                    }
                }
            }
        }
        .presentationDetents([.medium])
    }
}
