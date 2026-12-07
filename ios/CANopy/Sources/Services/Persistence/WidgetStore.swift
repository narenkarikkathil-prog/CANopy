import Foundation

@Observable
final class WidgetStore {
    static let maxWidgets = 8

    private(set) var widgets: [WidgetConfig] = []

    init() {
        self.widgets = PersistenceStore.shared.load([WidgetConfig].self, fileName: "widgets.json") ?? []
    }

    func ensureDefaultWidgets(for commands: [OBDCommand]) {
        guard widgets.isEmpty, !commands.isEmpty else { return }
        let preferred = Array(commands.prefix(6))
        widgets = preferred.enumerated().map { idx, cmd in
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
        PersistenceStore.shared.save(widgets, fileName: "widgets.json")
    }
}
