import SwiftUI
import UIKit

struct UDPStreamView: View {
    @Bindable var udpService: UDPStreamService
    let signalStore: SignalStore
    let widgetStore: WidgetStore

    @State private var showChannelPicker = false
    @State private var showCodeSheet = false
    @State private var showPayloadPreview = false
    @State private var testSentRecently = false
    @State private var editMode: EditMode = .inactive

    private let ratePresets = [5, 10, 20, 30, 60]

    private var selectedCommands: [OBDCommand] {
        let byId = Dictionary(uniqueKeysWithValues: signalStore.allCommands.map { ($0.id, $0) })
        return udpService.config.channelIds.compactMap { byId[$0] }
    }

    private var statusColor: Color {
        if !udpService.config.isEnabled { return AppTheme.Colors.offline }
        if udpService.metrics.errors > 0, udpService.metrics.lastErrorMessage != nil {
            return AppTheme.Colors.critical
        }
        if udpService.metrics.connectionStateLabel == "Streaming" {
            return AppTheme.Colors.ok
        }
        return AppTheme.Colors.warning
    }

    private var statusTitle: String {
        if !udpService.config.isEnabled { return "UDP Stream Off" }
        return udpService.metrics.connectionStateLabel
    }

    var body: some View {
        Form {
            statusSection
            destinationSection
            formatAndRateSection
            channelsSection
            toolsSection
        }
        .environment(\.editMode, $editMode)
        .scrollContentBackground(.hidden)
        .background(AppTheme.Colors.background)
        .navigationTitle("UDP Stream")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear {
            let dashIds = widgetStore.widgets.map(\.signalSourceId)
            udpService.seedChannelsIfNeeded(dashboardIds: dashIds, availableCommands: signalStore.allCommands)
        }
        .sheet(isPresented: $showChannelPicker) {
            UDPChannelPickerSheet(
                udpService: udpService,
                signalStore: signalStore,
                widgetStore: widgetStore
            )
        }
        .sheet(isPresented: $showCodeSheet) {
            UDPCodeSnippetSheet(
                config: udpService.config,
                channels: selectedCommands
            )
        }
    }

    private var statusSection: some View {
        Section {
            VStack(alignment: .leading, spacing: AppTheme.Spacing.md) {
                HStack(spacing: AppTheme.Spacing.sm) {
                    Circle()
                        .fill(statusColor)
                        .frame(width: 10, height: 10)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(statusTitle)
                            .font(.headline)
                            .foregroundStyle(AppTheme.Colors.textPrimary)
                        Text("\(udpService.config.host.isEmpty ? "No host" : udpService.config.host):\(udpService.config.port) • \(udpService.config.format.label)")
                            .font(AppTheme.Fonts.tabularCaption)
                            .foregroundStyle(AppTheme.Colors.textMuted)
                            .lineLimit(1)
                    }
                    Spacer()
                }

                if udpService.config.isEnabled || udpService.metrics.totalPacketsSent > 0 {
                    HStack(spacing: AppTheme.Spacing.md) {
                        metricBadge(title: "Rate", value: "\(udpService.metrics.packetsPerSec) pkt/s")
                        metricBadge(title: "Throughput", value: String(format: "%.1f KB/s", udpService.metrics.throughputKBps))
                        metricBadge(
                            title: "Errors",
                            value: "\(udpService.metrics.errors)",
                            tint: udpService.metrics.errors > 0 ? AppTheme.Colors.critical : AppTheme.Colors.textPrimary
                        )
                    }
                }

                Toggle("Stream Live Telemetry", isOn: Binding(
                    get: { udpService.config.isEnabled },
                    set: { enabled in
                        Haptics.selection()
                        udpService.config.isEnabled = enabled
                    }
                ))
                .tint(AppTheme.Colors.accent)
                .disabled(!udpService.isEndpointValid && !udpService.config.isEnabled)

                if let err = udpService.metrics.lastErrorMessage {
                    Text(err)
                        .font(.caption)
                        .foregroundStyle(AppTheme.Colors.critical)
                }
            }
            .padding(.vertical, AppTheme.Spacing.xs)
        }
    }

    private func metricBadge(title: String, value: String, tint: Color = AppTheme.Colors.textPrimary) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title)
                .font(.caption2)
                .foregroundStyle(AppTheme.Colors.textMuted)
            Text(value)
                .font(AppTheme.Fonts.tabularCaption.weight(.semibold))
                .foregroundStyle(tint)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.vertical, 6)
        .padding(.horizontal, 10)
        .background(AppTheme.Colors.elevated, in: RoundedRectangle(cornerRadius: AppTheme.Radius.chip, style: .continuous))
    }

    private var destinationSection: some View {
        Section {
            HStack {
                Text("Receiver IP")
                    .foregroundStyle(AppTheme.Colors.textPrimary)
                Spacer()
                TextField("192.168.1.100", text: $udpService.config.host)
                    .multilineTextAlignment(.trailing)
                    .keyboardType(.numbersAndPunctuation)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .font(AppTheme.Fonts.monoBody)
                    .foregroundStyle(AppTheme.Colors.textPrimary)
            }

            HStack {
                Text("Port")
                    .foregroundStyle(AppTheme.Colors.textPrimary)
                Spacer()
                TextField("5000", value: $udpService.config.port, format: .number.grouping(.never))
                    .multilineTextAlignment(.trailing)
                    .keyboardType(.numberPad)
                    .font(AppTheme.Fonts.monoBody)
                    .foregroundStyle(AppTheme.Colors.textPrimary)
            }

            Button {
                Haptics.impact(.light)
                udpService.sendTestPacket(
                    vehicleName: signalStore.activeVehicleName,
                    availableCommands: signalStore.allCommands
                )
                testSentRecently = true
                Task {
                    try? await Task.sleep(for: .seconds(1.5))
                    testSentRecently = false
                }
            } label: {
                HStack {
                    Label(
                        testSentRecently ? "Test Packet Sent" : "Send Test Packet",
                        systemImage: testSentRecently ? "checkmark.circle.fill" : "paperplane"
                    )
                    .foregroundStyle(testSentRecently ? AppTheme.Colors.ok : AppTheme.Colors.accent)
                    Spacer()
                }
            }
            .disabled(!udpService.isEndpointValid)
        } header: {
            Text("Destination")
        } footer: {
            Text("Use your Mac or PC's Wi-Fi IP address (for example 192.168.1.42) and bind your receiver to 0.0.0.0 on the same port.")
        }
    }

    private var formatAndRateSection: some View {
        Section {
            Picker("Format", selection: Binding(
                get: { udpService.config.format },
                set: { newFmt in
                    Haptics.selection()
                    udpService.config.format = newFmt
                }
            )) {
                ForEach(UDPPayloadFormat.allCases) { fmt in
                    Text(fmt.label).tag(fmt)
                }
            }

            VStack(alignment: .leading, spacing: AppTheme.Spacing.sm) {
                HStack {
                    Text("Target Rate")
                    Spacer()
                    Text("\(udpService.config.rateHz) Hz")
                        .font(AppTheme.Fonts.tabularCaption.weight(.semibold))
                        .foregroundStyle(AppTheme.Colors.accent)
                }

                Picker("Preset Rate", selection: Binding(
                    get: { ratePresets.contains(udpService.config.rateHz) ? udpService.config.rateHz : 20 },
                    set: { newRate in
                        Haptics.selection()
                        udpService.config.rateHz = newRate
                    }
                )) {
                    ForEach(ratePresets, id: \.self) { hz in
                        Text("\(hz) Hz").tag(hz)
                    }
                }
                .pickerStyle(.segmented)
            }
            .padding(.vertical, 2)
        } header: {
            Text("Payload & Rate")
        } footer: {
            Text(udpService.config.format.detailLabel)
        }
    }

    private var channelsSection: some View {
        Section {
            if selectedCommands.isEmpty {
                Text("No signals selected. Tap Choose Signals to pick telemetry channels.")
                    .font(.caption)
                    .foregroundStyle(AppTheme.Colors.textMuted)
            } else {
                ForEach(Array(selectedCommands.enumerated()), id: \.element.id) { index, cmd in
                    HStack(spacing: AppTheme.Spacing.sm) {
                        if udpService.config.format.isBinary {
                            Text("#\(index + 1)")
                                .font(AppTheme.Fonts.monoCaption.weight(.semibold))
                                .foregroundStyle(AppTheme.Colors.accent)
                                .frame(width: 28, alignment: .leading)
                        }
                        VStack(alignment: .leading, spacing: 2) {
                            Text(cmd.commandName)
                                .font(.subheadline)
                                .foregroundStyle(AppTheme.Colors.textPrimary)
                            Text(cmd.units.isEmpty ? cmd.modePid : "\(cmd.modePid) • \(cmd.units)")
                                .font(.caption2)
                                .foregroundStyle(AppTheme.Colors.textMuted)
                        }
                        Spacer()
                    }
                }
                .onMove { source, destination in
                    udpService.moveChannels(from: source, to: destination)
                }
                .onDelete { offsets in
                    udpService.removeChannels(at: offsets)
                }
            }

            Button {
                Haptics.selection()
                showChannelPicker = true
            } label: {
                Label("Choose Signals", systemImage: "plus.circle")
                    .foregroundStyle(AppTheme.Colors.accent)
            }
        } header: {
            HStack {
                Text("Channels (\(selectedCommands.count))")
                Spacer()
                if !selectedCommands.isEmpty {
                    Button(editMode == .active ? "Done" : "Reorder") {
                        Haptics.selection()
                        editMode = editMode == .active ? .inactive : .active
                    }
                    .font(.caption.weight(.medium))
                    .foregroundStyle(AppTheme.Colors.accent)
                    .textCase(nil)
                }
            }
        } footer: {
            if udpService.config.format.isBinary {
                let count = 1 + selectedCommands.count
                let bytes = count * (udpService.config.format == .binaryF64 ? 8 : 4)
                Text("Channel #0 is elapsed seconds. Each packet sends \(count) values (\(bytes) bytes).")
            } else {
                Text("JSON packets include timestamp, vehicle name, and each selected signal by name.")
            }
        }
    }

    private var toolsSection: some View {
        Section("Receiver & Diagnostics") {
            Button {
                Haptics.selection()
                showCodeSheet = true
            } label: {
                HStack {
                    Label("Python & Simulink Receiver Code", systemImage: "chevron.left.forwardslash.chevron.right")
                        .foregroundStyle(AppTheme.Colors.textPrimary)
                    Spacer()
                    Image(systemName: "chevron.right")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(AppTheme.Colors.textMuted)
                }
            }

            DisclosureGroup("Last Packet Preview", isExpanded: $showPayloadPreview) {
                if udpService.metrics.lastPayloadPreview.isEmpty {
                    Text("Send a test packet or start streaming to inspect the payload.")
                        .font(.caption)
                        .foregroundStyle(AppTheme.Colors.textMuted)
                } else {
                    VStack(alignment: .leading, spacing: AppTheme.Spacing.sm) {
                        Text(udpService.metrics.lastPayloadPreview)
                            .font(AppTheme.Fonts.monoCaption)
                            .foregroundStyle(AppTheme.Colors.textPrimary)
                            .textSelection(.enabled)

                        if !udpService.metrics.lastBinaryFloats.isEmpty {
                            Divider()
                            ForEach(Array(udpService.metrics.lastBinaryFloats.enumerated()), id: \.offset) { idx, val in
                                let label = idx == 0
                                    ? "time_s"
                                    : (idx - 1 < selectedCommands.count ? selectedCommands[idx - 1].commandName : "ch\(idx)")
                                HStack {
                                    Text("[\(idx)] \(label)")
                                        .font(.caption2)
                                        .foregroundStyle(AppTheme.Colors.textMuted)
                                    Spacer()
                                    Text(String(format: "%.3f", val))
                                        .font(AppTheme.Fonts.monoCaption)
                                        .foregroundStyle(AppTheme.Colors.textPrimary)
                                }
                            }
                        }
                    }
                    .padding(.vertical, 4)
                }
            }
            .foregroundStyle(AppTheme.Colors.textPrimary)
        }
    }
}

private struct UDPChannelPickerSheet: View {
    @Bindable var udpService: UDPStreamService
    let signalStore: SignalStore
    let widgetStore: WidgetStore

    @State private var searchText = ""
    @Environment(\.dismiss) private var dismiss

    private var selectedSet: Set<String> {
        Set(udpService.config.channelIds)
    }

    private var filteredCommands: [OBDCommand] {
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines)
        let list = signalStore.allCommands.filter { cmd in
            q.isEmpty
                || cmd.commandName.localizedCaseInsensitiveContains(q)
                || cmd.modePid.localizedCaseInsensitiveContains(q)
        }
        return list.sorted { lhs, rhs in
            let lSel = selectedSet.contains(lhs.id)
            let rSel = selectedSet.contains(rhs.id)
            if lSel != rSel { return lSel }
            return lhs.commandName < rhs.commandName
        }
    }

    var body: some View {
        NavigationStack {
            List {
                ForEach(filteredCommands) { cmd in
                    let isSelected = selectedSet.contains(cmd.id)
                    Button {
                        Haptics.selection()
                        udpService.toggleChannel(cmd.id)
                    } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(cmd.commandName)
                                    .foregroundStyle(AppTheme.Colors.textPrimary)
                                Text(cmd.units.isEmpty ? cmd.modePid : "\(cmd.modePid) • \(cmd.units)")
                                    .font(.caption2)
                                    .foregroundStyle(AppTheme.Colors.textMuted)
                            }
                            Spacer()
                            Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                                .foregroundStyle(isSelected ? AppTheme.Colors.accent : AppTheme.Colors.textMuted.opacity(0.5))
                        }
                    }
                }
            }
            .searchable(text: $searchText, prompt: "Search signals or PIDs")
            .navigationTitle("Stream Channels")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Match Dashboard") {
                        Haptics.selection()
                        let dashIds = widgetStore.widgets.map(\.signalSourceId)
                        udpService.config.channelIds = dashIds.reduce(into: [String]()) { acc, id in
                            if !acc.contains(id) { acc.append(id) }
                        }
                    }
                    .font(.subheadline)
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
    }
}

private struct UDPCodeSnippetSheet: View {
    let config: UDPStreamConfig
    let channels: [OBDCommand]

    @State private var selectedTab: SnippetKind = .pythonBinary
    @State private var copied = false
    @Environment(\.dismiss) private var dismiss

    enum SnippetKind: String, CaseIterable, Identifiable {
        case pythonBinary = "Python Binary"
        case pythonJSON = "Python JSON"
        case simulink = "Simulink"

        var id: String { rawValue }
    }

    private var codeText: String {
        let isF64 = config.format != .binaryF32
        let elemBytes = isF64 ? 8 : 4
        let totalFloats = 1 + channels.count
        let totalBytes = totalFloats * elemBytes
        let structFmt = "<\(totalFloats)\(isF64 ? "d" : "f")"
        let unpackVars = (["timestamp_s"] + channels.indices.map { "ch\($0 + 1)" }).joined(separator: ", ")
        let printLines = channels.enumerated().map { idx, ch in
            "        \"\(ch.commandName)\": round(ch\(idx + 1), 3),"
        }.joined(separator: "\n")

        switch selectedTab {
        case .pythonBinary:
            return """
            import socket, struct

            UDP_IP = "0.0.0.0"
            UDP_PORT = \(config.port)
            FMT = "\(structFmt)"  # \(totalFloats) little-endian \(isF64 ? "float64" : "float32") (\(totalBytes) bytes)

            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            sock.bind((UDP_IP, UDP_PORT))
            print(f"Listening for CANopy UDP on {UDP_IP}:{UDP_PORT}...")

            while True:
                data, _ = sock.recvfrom(\(max(1024, totalBytes * 2)))
                if len(data) != \(totalBytes):
                    continue
                \(unpackVars) = struct.unpack(FMT, data)
                print(f"[{timestamp_s:.3f}s]", {
            \(printLines.isEmpty ? "        # Select channels in CANopy" : printLines)
                })
            """
        case .pythonJSON:
            return """
            import json, socket

            sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            sock.bind(("0.0.0.0", \(config.port)))
            print("Listening for CANopy JSON UDP on 0.0.0.0:\(config.port)...")

            while True:
                data, _ = sock.recvfrom(65535)
                pkt = json.loads(data.decode("utf-8"))
                print(pkt["timestamp"], pkt["vehicle"], pkt["signals"])
            """
        case .simulink:
            let typeName = isF64 ? "double" : "single"
            let mapping = (["Port 1: timestamp_s (\(typeName))"] + channels.enumerated().map {
                "Port \($0.offset + 2): \($0.element.commandName) (\(typeName))"
            }).joined(separator: "\n")
            return """
            MATLAB / Simulink (Instrument Control Toolbox)
            1. Add a "UDP Receive" block:
               • Local port: \(config.port)
               • Data type: uint8
               • Output size: \(totalBytes)
            2. Connect to a "Byte Unpack" block:
               • Output data type: \(typeName)
               • Output dimension: [\(totalFloats)]
               • Byte alignment: 1 (Little-Endian)
            3. Channel order:
            \(mapping)
            """
        }
    }

    var body: some View {
        NavigationStack {
            VStack(spacing: AppTheme.Spacing.md) {
                Picker("Receiver", selection: $selectedTab) {
                    ForEach(SnippetKind.allCases) { kind in
                        Text(kind.rawValue).tag(kind)
                    }
                }
                .pickerStyle(.segmented)
                .padding(.horizontal)

                ScrollView {
                    Text(codeText)
                        .font(AppTheme.Fonts.monoCaption)
                        .foregroundStyle(AppTheme.Colors.textPrimary)
                        .textSelection(.enabled)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding()
                        .background(AppTheme.Colors.card, in: RoundedRectangle(cornerRadius: AppTheme.Radius.tile, style: .continuous))
                        .padding(.horizontal)
                }

                HStack(spacing: AppTheme.Spacing.sm) {
                    Button {
                        UIPasteboard.general.string = codeText
                        Haptics.notify(.success)
                        copied = true
                        Task {
                            try? await Task.sleep(for: .seconds(1.5))
                            copied = false
                        }
                    } label: {
                        Label(copied ? "Copied" : "Copy Code", systemImage: copied ? "checkmark" : "doc.on.doc")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(AppTheme.Colors.accentForeground)
                            .frame(maxWidth: .infinity)
                            .frame(minHeight: 44)
                            .background(AppTheme.Colors.accent, in: RoundedRectangle(cornerRadius: AppTheme.Radius.chip, style: .continuous))
                    }
                    .buttonStyle(.plain)

                    ShareLink(item: codeText) {
                        Image(systemName: "square.and.arrow.up")
                            .font(.subheadline.weight(.semibold))
                            .frame(width: 48, height: 44)
                            .background(AppTheme.Colors.elevated, in: RoundedRectangle(cornerRadius: AppTheme.Radius.chip, style: .continuous))
                    }
                }
                .padding(.horizontal)
                .padding(.bottom)
            }
            .background(AppTheme.Colors.background)
            .navigationTitle("Receiver Code")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
            .onAppear {
                selectedTab = config.format == .json ? .pythonJSON : .pythonBinary
            }
        }
    }
}
