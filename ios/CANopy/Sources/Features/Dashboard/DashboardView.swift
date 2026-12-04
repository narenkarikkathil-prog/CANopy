import SwiftUI

struct DashboardView: View {
    let engine: TelemetryEngine
    let signalStore: SignalStore
    let widgetStore: WidgetStore
    let onOpenConnection: () -> Void
    let onOpenCommands: () -> Void

    @State private var selectedWidget: WidgetConfig?
    @State private var showVehicleSheet = false
    @State private var draggedWidgetId: String?
    @State private var showShareSheet = false

    private let columns = [
        GridItem(.flexible(), spacing: AppTheme.Spacing.md),
        GridItem(.flexible(), spacing: AppTheme.Spacing.md),
    ]

    var body: some View {
        ScrollView {
            LazyVGrid(columns: columns, spacing: AppTheme.Spacing.md) {
                ForEach(widgetStore.widgets) { widget in
                    let cmd = signalStore.allCommands.first(where: { $0.id == widget.signalSourceId })
                    WidgetTileView(
                        widget: widget,
                        command: cmd,
                        value: engine.liveValues[widget.signalSourceId],
                        history: engine.historyBuffers[widget.signalSourceId] ?? []
                    )
                    .contentShape(Rectangle())
                    .onTapGesture { selectedWidget = widget }
                    .contextMenu {
                        ForEach(WidgetType.allCases) { type in
                            Button {
                                var updated = widget
                                updated.type = type
                                widgetStore.updateWidget(updated)
                                Haptics.selection()
                            } label: {
                                Label(type.label, systemImage: type.systemImage)
                            }
                        }
                        Divider()
                        Button(role: .destructive) {
                            widgetStore.removeWidget(id: widget.id)
                            Haptics.impact(.medium)
                        } label: {
                            Label("Remove", systemImage: "trash")
                        }
                    }
                    .draggable(widget.id) {
                        draggedWidgetId = widget.id
                        return Text(cmd?.commandName ?? "Widget")
                            .padding(8)
                            .background(AppTheme.Colors.card, in: RoundedRectangle(cornerRadius: 10))
                    }
                    .dropDestination(for: String.self) { items, _ in
                        guard let sourceId = items.first else { return false }
                        widgetStore.moveWidget(from: sourceId, to: widget.id)
                        Haptics.selection()
                        return true
                    }
                }

                if widgetStore.widgets.count < WidgetStore.maxWidgets {
                    addTile
                }
            }
            .padding(.horizontal, AppTheme.Spacing.lg)
            .padding(.vertical, AppTheme.Spacing.sm)
        }
        .background(AppTheme.Colors.background)
        .navigationTitle("Dashboard")
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button {
                    showVehicleSheet = true
                } label: {
                    HStack(spacing: 4) {
                        Image(systemName: "car.fill")
                        Text(signalStore.activeVehicleName)
                            .lineLimit(1)
                    }
                    .font(.caption.weight(.medium))
                }
                .accessibilityLabel("Select vehicle: \(signalStore.activeVehicleName)")
            }

            ToolbarItemGroup(placement: .topBarTrailing) {
                recordToolbarButton
                ConnectionStatusPill(
                    status: engine.connectionStatus,
                    isSimulated: engine.isSimulated,
                    action: onOpenConnection
                )
            }
        }
        .sheet(item: $selectedWidget) { widget in
            WidgetDetailSheet(
                widget: widget,
                command: signalStore.allCommands.first(where: { $0.id == widget.signalSourceId }),
                liveValue: engine.liveValues[widget.signalSourceId],
                history: engine.historyBuffers[widget.signalSourceId] ?? [],
                onSave: { widgetStore.updateWidget($0) },
                onDelete: { widgetStore.removeWidget(id: widget.id) }
            )
        }
        .sheet(isPresented: $showVehicleSheet) {
            VehiclePickerSheet(signalStore: signalStore)
        }
        .sheet(isPresented: $showShareSheet) {
            if let url = engine.exportedCSVURL {
                ShareSheetView(activityItems: [url])
            }
        }
    }

    private var addTile: some View {
        Button {
            Haptics.impact(.light)
            onOpenCommands()
        } label: {
            VStack(spacing: AppTheme.Spacing.xs) {
                Image(systemName: "plus")
                    .font(.title2.weight(.medium))
                Text("Add Signal")
                    .font(.caption.weight(.medium))
            }
            .foregroundStyle(AppTheme.Colors.accent)
            .frame(maxWidth: .infinity)
            .frame(height: 150)
            .background(AppTheme.Colors.card.opacity(0.6), in: RoundedRectangle(cornerRadius: AppTheme.Radius.tile, style: .continuous))
            .overlay(
                RoundedRectangle(cornerRadius: AppTheme.Radius.tile, style: .continuous)
                    .strokeBorder(AppTheme.Colors.accent.opacity(0.4), style: StrokeStyle(lineWidth: 1.5, dash: [6]))
            )
        }
        .accessibilityLabel("Add signal widget to dashboard")
    }

    private var recordToolbarButton: some View {
        Button {
            Haptics.impact(.medium)
            Task {
                if engine.isRecording {
                    _ = await engine.stopRecording()
                    showShareSheet = engine.exportedCSVURL != nil
                } else {
                    let activeCmds = widgetStore.widgets.compactMap { w in
                        signalStore.allCommands.first(where: { $0.id == w.signalSourceId })
                    }
                    await engine.startRecording(channels: activeCmds)
                }
            }
        } label: {
            HStack(spacing: 5) {
                Image(systemName: engine.isRecording ? "stop.circle.fill" : "record.circle")
                    .foregroundStyle(AppTheme.Colors.error)
                if engine.isRecording {
                    Text(formatElapsed(engine.recordingElapsedSec))
                        .font(AppTheme.Fonts.monoCaption)
                        .foregroundStyle(AppTheme.Colors.error)
                }
            }
            .frame(minWidth: 44, minHeight: 44)
        }
        .accessibilityLabel(engine.isRecording ? "Stop recording" : "Start CSV recording")
    }

    private func formatElapsed(_ sec: Int) -> String {
        String(format: "%02d:%02d", sec / 60, sec % 60)
    }
}

private struct ShareSheetView: UIViewControllerRepresentable {
    let activityItems: [Any]

    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: activityItems, applicationActivities: nil)
    }

    func updateUIViewController(_ uiViewController: UIActivityViewController, context: Context) {}
}
