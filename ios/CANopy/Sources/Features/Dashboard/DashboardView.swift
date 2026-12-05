import SwiftUI

private enum DashboardRowItem: Identifiable {
    case tires([(corner: TireCorner, widget: WidgetConfig, command: OBDCommand?)])
    case pair(WidgetConfig, WidgetConfig?)

    var id: String {
        switch self {
        case .tires: return "tires_group"
        case .pair(let a, let b): return "pair_\(a.id)_\(b?.id ?? "none")"
        }
    }
}

struct DashboardView: View {
    let engine: TelemetryEngine
    let signalStore: SignalStore
    let widgetStore: WidgetStore
    let onOpenConnection: () -> Void
    let onOpenCommands: () -> Void

    @State private var selectedWidget: WidgetConfig?
    @State private var showVehicleSheet = false
    @State private var showConnectionSheet = false
    @State private var showShareSheet = false
    @State private var isEditing = false

    @AppStorage("canopy_group_tires_widget") private var groupTiresWidget = true
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var allFourTireWidgetIds: Set<String> {
        let tireMetrics = Set(TireCorner.allCases.map(\.rawValue))
        var matchedCorners = Set<String>()
        var ids = Set<String>()
        for widget in widgetStore.widgets {
            guard let cmd = signalStore.allCommands.first(where: { $0.id == widget.signalSourceId }),
                  let metric = cmd.suggestedMetric,
                  tireMetrics.contains(metric) else { continue }
            matchedCorners.insert(metric)
            ids.insert(widget.id)
        }
        return matchedCorners.count == TireCorner.allCases.count ? ids : []
    }

    private var tireWidgetIds: Set<String> {
        groupTiresWidget ? allFourTireWidgetIds : []
    }

    private var tireItems: [(corner: TireCorner, widget: WidgetConfig, command: OBDCommand?)] {
        widgetStore.widgets.compactMap { widget in
            guard tireWidgetIds.contains(widget.id),
                  let cmd = signalStore.allCommands.first(where: { $0.id == widget.signalSourceId }),
                  let metric = cmd.suggestedMetric,
                  let corner = TireCorner(rawValue: metric) else { return nil }
            return (corner, widget, cmd)
        }
    }

    private var rows: [DashboardRowItem] {
        var result: [DashboardRowItem] = []
        var pendingSingle: WidgetConfig?
        var insertedTires = false

        for widget in widgetStore.widgets {
            if tireWidgetIds.contains(widget.id) {
                if !insertedTires {
                    if let single = pendingSingle {
                        result.append(.pair(single, nil))
                        pendingSingle = nil
                    }
                    result.append(.tires(tireItems))
                    insertedTires = true
                }
                continue
            }

            if let first = pendingSingle {
                result.append(.pair(first, widget))
                pendingSingle = nil
            } else {
                pendingSingle = widget
            }
        }

        if let remaining = pendingSingle {
            result.append(.pair(remaining, nil))
        }
        return result
    }

    var body: some View {
        ScrollView {
            VStack(spacing: AppTheme.Spacing.md) {
                if engine.connectionStatus == .disconnected && engine.liveValues.isEmpty {
                    offlineBanner
                }

                if widgetStore.widgets.isEmpty {
                    emptyWidgetsView
                } else {
                    ForEach(rows) { row in
                        switch row {
                        case .tires(let items):
                            TiresWidgetView(
                                engine: engine,
                                items: items,
                                onTapCorner: { selectedWidget = $0 },
                                onSplitIndividual: {
                                    withAnimation(AppTheme.Motion.spring(reduceMotion: reduceMotion)) {
                                        groupTiresWidget = false
                                    }
                                    Haptics.selection()
                                }
                            )
                        case .pair(let left, let right):
                            HStack(spacing: AppTheme.Spacing.md) {
                                widgetCell(left)
                                if let right {
                                    widgetCell(right)
                                } else if widgetStore.widgets.count < WidgetStore.maxWidgets {
                                    compactAddTile
                                } else {
                                    Color.clear.frame(maxWidth: .infinity)
                                }
                            }
                        }
                    }

                    if widgetStore.widgets.count < WidgetStore.maxWidgets,
                       case .tires = rows.last {
                        compactAddTile
                    } else if widgetStore.widgets.count < WidgetStore.maxWidgets,
                              case .pair(_, .some) = rows.last {
                        compactAddTile
                    }
                }
            }
            .padding(.horizontal, AppTheme.Spacing.md)
            .padding(.top, AppTheme.Spacing.sm)
            .padding(.bottom, AppTheme.Spacing.lg)
            .animation(AppTheme.Motion.spring(reduceMotion: reduceMotion), value: widgetStore.widgets)
            .animation(AppTheme.Motion.spring(reduceMotion: reduceMotion), value: isEditing)
        }
        .background(AppTheme.Colors.background)
        .navigationTitle(signalStore.activeVehicleName)
        .navigationBarTitleDisplayMode(.inline)
        .toolbarTitleMenu {
            Section("Vehicle Profile") {
                ForEach(SignalStore.vehicleCatalog) { def in
                    Button {
                        Haptics.selection()
                        signalStore.activeVehicleName = def.name
                    } label: {
                        if signalStore.activeVehicleName == def.name {
                            Label(def.name, systemImage: "checkmark")
                        } else {
                            Text(def.name)
                        }
                    }
                }
            }

            if !signalStore.activeDefinition.years.isEmpty {
                Button {
                    showVehicleSheet = true
                } label: {
                    Label(
                        signalStore.selectedYear.map { "Model Year: \($0)" } ?? "Choose Model Year…",
                        systemImage: "calendar"
                    )
                }
            }

            if !tireWidgetIds.isEmpty || !groupTiresWidget {
                Divider()
                Button {
                    withAnimation(AppTheme.Motion.spring(reduceMotion: reduceMotion)) {
                        groupTiresWidget.toggle()
                    }
                    Haptics.selection()
                } label: {
                    Label(
                        groupTiresWidget ? "Show Tire Tiles Separately" : "Group Tires Widget",
                        systemImage: "car.top.radiowaves.rear.left.and.rear.right"
                    )
                }
            }
        }
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                ConnectionStatusPill(
                    status: engine.connectionStatus,
                    isSimulated: engine.isSimulated,
                    actualRateHz: engine.actualRateHz,
                    action: { showConnectionSheet = true }
                )
            }

            ToolbarItemGroup(placement: .topBarTrailing) {
                recordToolbarButton

                if !widgetStore.widgets.isEmpty {
                    Button(isEditing ? "Done" : "Edit") {
                        withAnimation(AppTheme.Motion.spring(reduceMotion: reduceMotion)) {
                            isEditing.toggle()
                        }
                        Haptics.selection()
                    }
                    .font(.subheadline.weight(.medium))
                    .frame(minWidth: 44, minHeight: 44)
                }

                Button {
                    Haptics.impact(.light)
                    onOpenCommands()
                } label: {
                    Image(systemName: "plus")
                        .frame(minWidth: 44, minHeight: 44)
                }
                .accessibilityLabel("Add signal to dashboard")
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
        .sheet(isPresented: $showConnectionSheet) {
            NavigationStack {
                ConnectionView(
                    engine: engine,
                    signalStore: signalStore,
                    widgetStore: widgetStore
                )
                .toolbar {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Done") { showConnectionSheet = false }
                    }
                }
            }
        }
        .sheet(isPresented: $showShareSheet) {
            if let url = engine.exportedCSVURL {
                ShareSheetView(activityItems: [url])
            }
        }
    }

    private func widgetCell(_ widget: WidgetConfig) -> some View {
        let cmd = signalStore.allCommands.first(where: { $0.id == widget.signalSourceId })
        return WidgetTileView(
            engine: engine,
            widget: widget,
            command: cmd,
            isEditing: isEditing,
            onRemove: {
                withAnimation(AppTheme.Motion.spring(reduceMotion: reduceMotion)) {
                    widgetStore.removeWidget(id: widget.id)
                }
                Haptics.impact(.medium)
            }
        )
        .contentShape(Rectangle())
        .onTapGesture {
            if !isEditing {
                selectedWidget = widget
            }
        }
        .contextMenu {
            Section("Style") {
                ForEach(WidgetType.allCases) { type in
                    Button {
                        var updated = widget
                        updated.type = type
                        withAnimation(AppTheme.Motion.spring(reduceMotion: reduceMotion)) {
                            widgetStore.updateWidget(updated)
                        }
                        Haptics.selection()
                    } label: {
                        Label(
                            type.label,
                            systemImage: widget.type == type ? "checkmark" : type.systemImage
                        )
                    }
                }
            }
            if allFourTireWidgetIds.contains(widget.id) && !groupTiresWidget {
                Section {
                    Button {
                        withAnimation(AppTheme.Motion.spring(reduceMotion: reduceMotion)) {
                            groupTiresWidget = true
                        }
                        Haptics.selection()
                    } label: {
                        Label("Group into Tires Widget", systemImage: "car.top.radiowaves.rear.left.and.rear.right")
                    }
                }
            }
            Divider()
            Button(role: .destructive) {
                withAnimation(AppTheme.Motion.spring(reduceMotion: reduceMotion)) {
                    widgetStore.removeWidget(id: widget.id)
                }
                Haptics.impact(.medium)
            } label: {
                Label("Remove", systemImage: "trash")
            }
        }
        .draggable(widget.id) {
            Text(cmd?.commandName ?? "Signal")
                .font(.caption.weight(.medium))
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(AppTheme.Colors.card, in: RoundedRectangle(cornerRadius: AppTheme.Radius.chip, style: .continuous))
        }
        .dropDestination(for: String.self) { items, _ in
            guard let sourceId = items.first else { return false }
            withAnimation(AppTheme.Motion.spring(reduceMotion: reduceMotion)) {
                widgetStore.moveWidget(from: sourceId, to: widget.id)
            }
            Haptics.selection()
            return true
        }
    }

    private var offlineBanner: some View {
        VStack(alignment: .leading, spacing: AppTheme.Spacing.sm) {
            HStack(spacing: AppTheme.Spacing.sm) {
                Image(systemName: "antenna.radiowaves.left.and.right.slash")
                    .font(.body)
                    .foregroundStyle(AppTheme.Colors.offline)
                Text("Adapter offline")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.Colors.textPrimary)
                Spacer()
            }

            Text("Connect an OBD-II adapter or try demo mode to stream live vehicle signals.")
                .font(.caption)
                .foregroundStyle(AppTheme.Colors.textMuted)

            HStack(spacing: AppTheme.Spacing.sm) {
                Button {
                    Haptics.impact(.light)
                    showConnectionSheet = true
                } label: {
                    Text("Connect")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(AppTheme.Colors.accentForeground)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .background(AppTheme.Colors.accent, in: Capsule())
                }
                .frame(minHeight: 44)

                Button {
                    Haptics.impact(.light)
                    Task {
                        await engine.connectSimulated(
                            protocolNumber: signalStore.activeDefinition.protocolNumber,
                            commandsProvider: {
                                let ids = Set(widgetStore.widgets.map(\.signalSourceId))
                                return signalStore.allCommands.filter { ids.contains($0.id) }
                            }
                        )
                    }
                } label: {
                    Text("Try demo mode")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(AppTheme.Colors.accent)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .background(AppTheme.Colors.accentSoft, in: Capsule())
                }
                .frame(minHeight: 44)
            }
        }
        .padding(AppTheme.Spacing.md)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.Colors.card, in: RoundedRectangle(cornerRadius: AppTheme.Radius.tile, style: .continuous))
    }

    private var emptyWidgetsView: some View {
        VStack(spacing: AppTheme.Spacing.md) {
            Image(systemName: "gauge.with.dots.needle.33percent")
                .font(.largeTitle)
                .foregroundStyle(AppTheme.Colors.textMuted)
            Text("No signals on dashboard")
                .font(.headline)
                .foregroundStyle(AppTheme.Colors.textPrimary)
            Text("Pick signals from Commands to monitor live telemetry.")
                .font(.subheadline)
                .foregroundStyle(AppTheme.Colors.textMuted)
                .multilineTextAlignment(.center)
            Button {
                Haptics.impact(.light)
                onOpenCommands()
            } label: {
                Label("Add Signal", systemImage: "plus")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.Colors.accentForeground)
                    .padding(.horizontal, 18)
                    .padding(.vertical, 10)
                    .background(AppTheme.Colors.accent, in: Capsule())
            }
            .frame(minHeight: 44)
        }
        .padding(AppTheme.Spacing.xl)
        .frame(maxWidth: .infinity)
        .background(AppTheme.Colors.card, in: RoundedRectangle(cornerRadius: AppTheme.Radius.card, style: .continuous))
    }

    private var compactAddTile: some View {
        Button {
            Haptics.impact(.light)
            onOpenCommands()
        } label: {
            VStack(spacing: AppTheme.Spacing.xs) {
                Image(systemName: "plus")
                    .font(.title3.weight(.semibold))
                Text("Add Signal")
                    .font(.caption.weight(.medium))
            }
            .foregroundStyle(AppTheme.Colors.accent)
            .frame(maxWidth: .infinity)
            .frame(minHeight: 152)
            .background(AppTheme.Colors.elevated, in: RoundedRectangle(cornerRadius: AppTheme.Radius.tile, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Add signal to dashboard")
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
            if engine.isRecording {
                HStack(spacing: 4) {
                    Image(systemName: "stop.circle.fill")
                    Text(formatElapsed(engine.recordingElapsedSec))
                        .font(AppTheme.Fonts.tabularCaption.weight(.semibold))
                }
                .foregroundStyle(.white)
                .padding(.horizontal, 10)
                .padding(.vertical, 5)
                .background(AppTheme.Colors.critical, in: Capsule())
            } else {
                Image(systemName: "record.circle")
                    .foregroundStyle(AppTheme.Colors.critical)
                    .frame(minWidth: 44, minHeight: 44)
            }
        }
        .accessibilityLabel(engine.isRecording ? "Stop recording, elapsed \(formatElapsed(engine.recordingElapsedSec))" : "Start CSV recording")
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
