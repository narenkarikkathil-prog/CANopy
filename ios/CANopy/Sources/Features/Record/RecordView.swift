import SwiftUI
import UIKit

struct RecordView: View {
    let engine: TelemetryEngine
    let signalStore: SignalStore
    let widgetStore: WidgetStore

    @State private var searchText = ""
    @State private var selectedIds = Set<String>()
    @State private var hasInitialized = false
    @State private var showShareSheet = false

    private var dashboardIds: Set<String> {
        Set(widgetStore.widgets.map(\.signalSourceId))
    }

    private var filteredCommands: [OBDCommand] {
        let query = searchText.trimmingCharacters(in: .whitespacesAndNewlines)
        let matching = signalStore.allCommands.filter { cmd in
            query.isEmpty
                || cmd.commandName.localizedCaseInsensitiveContains(query)
                || cmd.modePid.localizedCaseInsensitiveContains(query)
                || cmd.header.localizedCaseInsensitiveContains(query)
        }
        // Keep selected and dashboard signals near the top when not searching
        if query.isEmpty {
            return matching.sorted { lhs, rhs in
                let lSel = selectedIds.contains(lhs.id)
                let rSel = selectedIds.contains(rhs.id)
                if lSel != rSel { return lSel }
                let lDash = dashboardIds.contains(lhs.id)
                let rDash = dashboardIds.contains(rhs.id)
                if lDash != rDash { return lDash }
                return lhs.commandName < rhs.commandName
            }
        }
        return matching
    }

    var body: some View {
        List {
            Section {
                recordingHeaderCard
                    .listRowInsets(EdgeInsets(top: 8, leading: 14, bottom: 8, trailing: 14))
                    .listRowBackground(AppTheme.Colors.card)
            }

            if filteredCommands.isEmpty {
                Section {
                    ContentUnavailableView.search(text: searchText)
                        .listRowBackground(Color.clear)
                }
            } else {
                Section {
                    ForEach(filteredCommands) { cmd in
                        signalSelectionRow(cmd)
                            .listRowBackground(AppTheme.Colors.card)
                    }
                } header: {
                    HStack {
                        Text("Signals (\(selectedIds.count) selected)")
                        Spacer()
                        if engine.isRecording {
                            Text("Locked while recording")
                                .font(.caption2)
                                .foregroundStyle(AppTheme.Colors.textMuted)
                        }
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
        .background(AppTheme.Colors.background)
        .navigationTitle("Record")
        .searchable(text: $searchText, prompt: "Search signals or PIDs")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Button {
                        Haptics.selection()
                        selectedIds = dashboardIds
                    } label: {
                        Label("Match Dashboard", systemImage: "gauge.with.dots.needle.67percent")
                    }
                    .disabled(engine.isRecording)

                    Button {
                        Haptics.selection()
                        selectedIds = Set(signalStore.allCommands.map(\.id))
                    } label: {
                        Label("Select All", systemImage: "checkmark.circle")
                    }
                    .disabled(engine.isRecording)

                    Button(role: .destructive) {
                        Haptics.selection()
                        selectedIds.removeAll()
                    } label: {
                        Label("Clear Selection", systemImage: "xmark.circle")
                    }
                    .disabled(engine.isRecording || selectedIds.isEmpty)
                } label: {
                    Image(systemName: "ellipsis.circle")
                        .frame(minWidth: 44, minHeight: 44)
                }
                .accessibilityLabel("Recording signal options")
            }
        }
        .sheet(isPresented: $showShareSheet) {
            if let url = engine.exportedCSVURL {
                RecordShareSheetView(activityItems: [url])
            }
        }
        .onAppear {
            if !hasInitialized {
                selectedIds = dashboardIds
                hasInitialized = true
            }
        }
        .onChange(of: dashboardIds) { oldVal, newVal in
            let added = newVal.subtracting(oldVal)
            if !added.isEmpty && !engine.isRecording {
                selectedIds.formUnion(added)
            }
        }
    }

    private var recordingHeaderCard: some View {
        HStack(spacing: AppTheme.Spacing.sm) {
            Circle()
                .fill(engine.isRecording ? AppTheme.Colors.critical : AppTheme.Colors.critical.opacity(0.65))
                .frame(width: 10, height: 10)

            VStack(alignment: .leading, spacing: 2) {
                Text(engine.isRecording ? "Recording • \(formatElapsed(engine.recordingElapsedSec))" : "CSV Telemetry Log")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.Colors.textPrimary)
                    .monospacedDigit()
                Text(
                    engine.isRecording
                        ? "Capturing \(selectedIds.count) signal\(selectedIds.count == 1 ? "" : "s")"
                        : "\(selectedIds.count) signal\(selectedIds.count == 1 ? "" : "s") ready to record"
                )
                .font(.caption)
                .foregroundStyle(AppTheme.Colors.textMuted)
            }

            Spacer(minLength: 0)

            if !engine.isRecording, engine.exportedCSVURL != nil {
                Button {
                    Haptics.selection()
                    showShareSheet = true
                } label: {
                    Image(systemName: "square.and.arrow.up")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(AppTheme.Colors.textMuted)
                        .frame(minWidth: 36, minHeight: 36)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Share last CSV recording")
            }

            Button {
                Haptics.impact(.medium)
                Task {
                    if engine.isRecording {
                        _ = await engine.stopRecording()
                        showShareSheet = engine.exportedCSVURL != nil
                    } else {
                        let channels = signalStore.allCommands.filter { selectedIds.contains($0.id) }
                        await engine.startRecording(channels: channels)
                    }
                }
            } label: {
                Text(engine.isRecording ? "Stop" : "Record")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(engine.isRecording ? .white : AppTheme.Colors.textPrimary)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 8)
                    .background(
                        engine.isRecording ? AppTheme.Colors.critical : AppTheme.Colors.elevated,
                        in: Capsule()
                    )
            }
            .buttonStyle(.plain)
            .disabled(!engine.isRecording && selectedIds.isEmpty)
            .opacity(!engine.isRecording && selectedIds.isEmpty ? 0.5 : 1.0)
            .accessibilityLabel(engine.isRecording ? "Stop recording, elapsed \(formatElapsed(engine.recordingElapsedSec))" : "Start CSV recording")
        }
        .padding(.vertical, 4)
    }

    private func signalSelectionRow(_ cmd: OBDCommand) -> some View {
        let isSelected = selectedIds.contains(cmd.id)
        let isOnDashboard = dashboardIds.contains(cmd.id)

        return Button {
            guard !engine.isRecording else { return }
            Haptics.selection()
            if isSelected {
                selectedIds.remove(cmd.id)
            } else {
                selectedIds.insert(cmd.id)
            }
        } label: {
            HStack(spacing: AppTheme.Spacing.sm) {
                Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                    .font(.title3)
                    .foregroundStyle(isSelected ? AppTheme.Colors.accent : AppTheme.Colors.textMuted.opacity(0.5))

                VStack(alignment: .leading, spacing: 2) {
                    Text(cmd.commandName)
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(AppTheme.Colors.textPrimary)
                        .lineLimit(1)

                    HStack(spacing: 6) {
                        Text("\(cmd.header) • \(cmd.modePid)")
                            .font(AppTheme.Fonts.monoCaption)
                            .foregroundStyle(AppTheme.Colors.textMuted)
                        if !cmd.units.isEmpty {
                            Text("• \(cmd.units)")
                                .font(.caption)
                                .foregroundStyle(AppTheme.Colors.textMuted)
                        }
                    }
                }

                Spacer(minLength: 0)

                if isOnDashboard {
                    Text("Dashboard")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(AppTheme.Colors.accent)
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(AppTheme.Colors.accent.opacity(0.14), in: Capsule())
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(engine.isRecording)
    }

    private func formatElapsed(_ sec: Int) -> String {
        String(format: "%02d:%02d", sec / 60, sec % 60)
    }
}

private struct RecordShareSheetView: UIViewControllerRepresentable {
    let activityItems: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: activityItems, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
