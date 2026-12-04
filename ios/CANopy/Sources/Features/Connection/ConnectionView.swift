import SwiftUI

struct ConnectionView: View {
    @Bindable var engine: TelemetryEngine
    let signalStore: SignalStore
    let widgetStore: WidgetStore

    @State private var showScannerSheet = false
    @State private var showAdvancedRate = false
    @State private var showHardwareProfile = false
    @State private var isBenchmarking = false

    @AppStorage("canopy_appearance_mode") private var appearanceRaw = AppearanceMode.system.rawValue
    var onReplayTutorial: (() -> Void)? = nil

    private let presets = [2, 5, 10, 15, 20]

    var body: some View {
        Form {
            connectionSection
            pollingRateSection
            hardwareSection
            appSettingsSection
            developerSection
        }
        .scrollContentBackground(.hidden)
        .background(AppTheme.Colors.background)
        .navigationTitle("Connection")
        .sheet(isPresented: $showScannerSheet) {
            BLEScannerSheet(engine: engine, signalStore: signalStore, widgetStore: widgetStore)
        }
    }

    private var connectionSection: some View {
        Section {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(engine.connectedDeviceName ?? "OBDLink MX+ / BLE")
                        .font(.headline)
                    Text(engine.connectionStatus.label)
                        .font(.caption)
                        .foregroundStyle(AppTheme.Colors.textMuted)
                }
                Spacer()
                if engine.connectionStatus == .connected {
                    Button("Disconnect") {
                        Haptics.impact(.medium)
                        Task { await engine.disconnect() }
                    }
                    .buttonStyle(.bordered)
                    .tint(AppTheme.Colors.error)
                } else {
                    Button("Connect") {
                        Haptics.impact(.light)
                        if engine.isSimulated {
                            connectSim()
                        } else {
                            engine.bleManager.startScan()
                            showScannerSheet = true
                        }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(AppTheme.Colors.accent)
                }
            }
            .padding(.vertical, 4)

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

            DisclosureGroup("Advanced (\(engine.pollingRateHz) req/s)", isExpanded: $showAdvancedRate) {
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
                    HStack {
                        Text("Target: \(engine.pollingRateHz) Hz")
                        Spacer()
                        Text(String(format: "Live: %.1f req/s", engine.actualRateHz))
                    }
                    .font(.caption)
                    .foregroundStyle(AppTheme.Colors.textMuted)
                }
            }
        } header: {
            Text("Polling Rate")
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
        }
    }

    private var appSettingsSection: some View {
        Section("App Settings") {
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

    private var developerSection: some View {
        Section("Developer") {
            NavigationLink {
                ATConsoleView(engine: engine)
            } label: {
                Label("AT Diagnostic Console", systemImage: "terminal")
            }
        }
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
