import Foundation

private struct RawOBDbDataset: Decodable {
    let commands: [RawOBDbCommand]
}

private struct RawOBDbCommand: Decodable {
    let hdr: String?
    let cmd: [String: String]
    let filter: RawOBDbFilter?
    let signals: [RawOBDbSignal]
}

private struct RawOBDbFilter: Decodable {
    let from: Int?
    let to: Int?
    let years: [Int]?
}

private struct RawOBDbSignal: Decodable {
    let id: String
    let name: String
    let description: String?
    let hidden: Bool?
    let path: String?
    let suggestedMetric: String?
    let fmt: OBDbSignalFormat
}

@Observable
final class SignalStore {
    static let vehicleCatalog: [VehicleDefinition] = [
        VehicleDefinition(name: "Ford Mustang Mach-E", isDefault: true, years: [2025, 2024, 2023, 2022, 2021], repos: ["Ford-Mustang-Mach-E"], protocolNumber: "6", powertrain: .ev),
        VehicleDefinition(name: "Ford Fusion Hybrid", isDefault: false, years: [2020, 2019, 2018, 2017, 2016, 2015, 2014, 2013], repos: ["Ford-Fusion-Hybrid", "Ford-Fusion-Energi", "Ford-Fusion", "Ford", "SAEJ1979"], protocolNumber: "6", powertrain: .hybrid),
        VehicleDefinition(name: "Toyota Highlander", isDefault: false, years: [2024, 2023, 2022, 2021, 2020, 2019, 2018, 2017, 2016, 2015, 2014], repos: ["Toyota-Highlander", "Toyota-Grand-Highlander-Hybrid", "Toyota-Grand-Highlander", "Toyota", "SAEJ1979"], protocolNumber: "6", powertrain: .ice),
        VehicleDefinition(name: "Standard OBD-II (J1979)", isDefault: false, years: [], repos: ["SAEJ1979"], protocolNumber: "6", powertrain: .ice),
    ]

    var activeVehicleName: String {
        didSet {
            UserDefaults.standard.set(activeVehicleName, forKey: "canopy_active_vehicle")
            selectedYear = nil
            reloadSignals()
        }
    }

    var selectedYear: Int? {
        didSet {
            if let selectedYear {
                UserDefaults.standard.set(selectedYear, forKey: "canopy_selected_year")
            } else {
                UserDefaults.standard.removeObject(forKey: "canopy_selected_year")
            }
            reloadSignals()
        }
    }

    private(set) var libraryCommands: [OBDCommand] = []
    private(set) var customCommands: [OBDCommand] = []
    private(set) var importedFiles: [UploadedCSVFile] = []

    var allCommands: [OBDCommand] {
        libraryCommands + customCommands
    }

    var activeDefinition: VehicleDefinition {
        Self.vehicleCatalog.first(where: { $0.name == activeVehicleName }) ?? Self.vehicleCatalog[0]
    }

    init() {
        let savedVehicle = UserDefaults.standard.string(forKey: "canopy_active_vehicle")
        self.activeVehicleName = savedVehicle ?? Self.vehicleCatalog[0].name
        let savedYear = UserDefaults.standard.integer(forKey: "canopy_selected_year")
        self.selectedYear = savedYear > 0 ? savedYear : nil
        self.customCommands = PersistenceStore.shared.load([OBDCommand].self, fileName: "custom_commands.json") ?? []
        self.importedFiles = PersistenceStore.shared.load([UploadedCSVFile].self, fileName: "uploaded_csvs.json") ?? []
        reloadSignals()
    }

    func reloadSignals() {
        let def = activeDefinition
        var loaded: [OBDCommand] = []
        var seenIds = Set<String>()

        for repo in def.repos {
            guard let url = Bundle.main.url(forResource: "default", withExtension: "json", subdirectory: "obdb/\(repo)/signalsets/v3"),
                  let data = try? Data(contentsOf: url),
                  let dataset = try? JSONDecoder().decode(RawOBDbDataset.self, from: data) else {
                continue
            }

            for rawCmd in dataset.commands {
                if let year = selectedYear, let filter = rawCmd.filter {
                    if let from = filter.from, year < from { continue }
                    if let to = filter.to, year > to { continue }
                    if let years = filter.years, !years.isEmpty, !years.contains(year) { continue }
                }

                guard let (service, pid) = rawCmd.cmd.first(where: { ELMClient.allowedReadOnlyServices.contains($0.key.uppercased()) }) else {
                    continue
                }

                let header = (rawCmd.hdr ?? "7E0").uppercased()
                let modePid = (service + pid).uppercased()

                for sig in rawCmd.signals where sig.hidden != true {
                    let uniqueId = "\(def.name)_\(sig.id)_\(modePid)"
                    guard seenIds.insert(uniqueId).inserted else { continue }
                    let minV = sig.fmt.min ?? 0
                    let maxV = sig.fmt.max ?? 100
                    loaded.append(OBDCommand(
                        id: uniqueId,
                        vehicleName: def.name,
                        commandName: sig.name,
                        header: header,
                        modePid: modePid,
                        formula: "OBDb",
                        units: OBDbDecoder.formatUnit(sig.fmt.unit),
                        minVal: minV,
                        maxVal: maxV > minV ? maxV : minV + 100,
                        isCustom: false,
                        category: sig.path ?? "General",
                        description: sig.description,
                        suggestedMetric: sig.suggestedMetric,
                        obdbFmt: sig.fmt,
                        serviceId: service.uppercased(),
                        pid: pid.uppercased()
                    ))
                }
            }
        }
        libraryCommands = loaded
    }

    func addCustomCommand(_ command: OBDCommand) {
        customCommands.append(command)
        PersistenceStore.shared.save(customCommands, fileName: "custom_commands.json")
    }

    func deleteCustomCommand(id: String) {
        customCommands.removeAll { $0.id == id }
        PersistenceStore.shared.save(customCommands, fileName: "custom_commands.json")
    }

    func deleteImportedFile(id: String) {
        importedFiles.removeAll { $0.id == id }
        customCommands.removeAll { $0.sourceCsvId == id }
        PersistenceStore.shared.save(importedFiles, fileName: "uploaded_csvs.json")
        PersistenceStore.shared.save(customCommands, fileName: "custom_commands.json")
    }

    func importCSV(text: String, fileName: String) -> CSVImportResult {
        let csvId = UUID().uuidString
        let result = CSVSignalImporter.parse(csvText: text, fileName: fileName, csvId: csvId)
        guard !result.commands.isEmpty else { return result }

        customCommands.append(contentsOf: result.commands)
        PersistenceStore.shared.save(customCommands, fileName: "custom_commands.json")

        let vehicles = Array(Set(result.commands.map(\.vehicleName)))
        importedFiles.append(UploadedCSVFile(
            id: csvId,
            fileName: fileName,
            uploadedAt: Date(),
            rowCount: result.commands.count,
            commandCount: result.commands.count,
            vehicleNames: vehicles
        ))
        PersistenceStore.shared.save(importedFiles, fileName: "uploaded_csvs.json")
        return result
    }
}
