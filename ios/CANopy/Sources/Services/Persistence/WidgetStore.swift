import Foundation

@Observable
final class WidgetStore {
    static let maxWidgets = 8

    private(set) var widgets: [WidgetConfig] = []
    private var activeVehicleKey: String = "default"

    init() {
        self.widgets = PersistenceStore.shared.load([WidgetConfig].self, fileName: "widgets.json") ?? []
    }

    private func fileName(for vehicleName: String) -> String {
        let safe = vehicleName
            .lowercased()
            .replacingOccurrences(of: "[^a-z0-9]+", with: "_", options: .regularExpression)
            .trimmingCharacters(in: CharacterSet(charactersIn: "_"))
        return "widgets_\(safe.isEmpty ? "default" : safe).json"
    }

    func switchVehicle(to vehicleName: String, defaultCommands: [OBDCommand]) {
        activeVehicleKey = vehicleName
        let perVehicleFile = fileName(for: vehicleName)
        let validIds = Set(defaultCommands.map(\.id))

        if let saved = PersistenceStore.shared.load([WidgetConfig].self, fileName: perVehicleFile),
           saved.contains(where: { validIds.contains($0.signalSourceId) }) {
            widgets = saved
            return
        }

        // Migrate legacy widgets.json if its signals match this vehicle
        if let legacy = PersistenceStore.shared.load([WidgetConfig].self, fileName: "widgets.json"),
           legacy.contains(where: { validIds.contains($0.signalSourceId) }) {
            widgets = legacy
            save()
            return
        }

        widgets = []
        ensureDefaultWidgets(for: defaultCommands)
    }

    func ensureDefaultWidgets(for commands: [OBDCommand]) {
        guard widgets.isEmpty, !commands.isEmpty else { return }
        // Prefer common numeric telemetry PIDs when available (RPM, Speed, Coolant, Load, SoC, Voltage)
        let preferredPids = ["010C", "010D", "0105", "0104", "0111", "0142", "224801", "22480D"]
        var chosen: [OBDCommand] = []
        for pid in preferredPids {
            if let match = commands.first(where: { cmd in cmd.modePid == pid && !chosen.contains(where: { $0.id == cmd.id }) }) {
                chosen.append(match)
            }
            if chosen.count >= 6 { break }
        }
        if chosen.count < 6 {
            for cmd in commands where !chosen.contains(where: { $0.id == cmd.id }) {
                chosen.append(cmd)
                if chosen.count >= 6 { break }
            }
        }
        widgets = chosen.enumerated().map { idx, cmd in
            WidgetConfig(
                slotIndex: idx,
                type: idx < 2 ? .gauge : .lineGraph,
                signalSourceId: cmd.id,
                accentColor: idx == 0 ? .tan : (idx == 1 ? .green : .tan)
            )
        }
        save()
    }

    func addWidget(for command: OBDCommand, type: WidgetType = .lineGraph) {
        guard widgets.count < Self.maxWidgets else { return }
        let widget = WidgetConfig(slotIndex: widgets.count, type: type, signalSourceId: command.id)
        widgets.append(widget)
        save()
    }

    func removeWidget(id: String) {
        widgets.removeAll { $0.id == id }
        reindex()
        save()
    }

    func updateWidget(_ updated: WidgetConfig) {
        guard let idx = widgets.firstIndex(where: { $0.id == updated.id }) else { return }
        widgets[idx] = updated
        save()
    }

    func clearAllUnitOverrides() {
        var changed = false
        for idx in widgets.indices where widgets[idx].unitOverride != nil {
            widgets[idx].unitOverride = nil
            changed = true
        }
        if changed {
            save()
        }
    }

    func moveWidget(from sourceId: String, to targetId: String) {
        guard let fromIdx = widgets.firstIndex(where: { $0.id == sourceId }),
              let toIdx = widgets.firstIndex(where: { $0.id == targetId }),
              fromIdx != toIdx else { return }
        let item = widgets.remove(at: fromIdx)
        widgets.insert(item, at: toIdx)
        reindex()
        save()
    }

    private func reindex() {
        for idx in widgets.indices {
            widgets[idx].slotIndex = idx
        }
    }

    private func save() {
        PersistenceStore.shared.save(widgets, fileName: fileName(for: activeVehicleKey))
    }
}
