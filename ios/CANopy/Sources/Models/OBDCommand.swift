import Foundation

struct OBDbEnumEntry: Codable, Hashable, Sendable {
    let value: String
    let description: String?
}

struct OBDbSignalFormat: Codable, Hashable, Sendable {
    let bix: Int?
    let len: Int
    let blsb: Bool?
    let sign: Bool?
    let min: Double?
    let max: Double?
    let add: Double?
    let mul: Double?
    let div: Double?
    let unit: String?
    let map: [String: OBDbEnumEntry]?
}

struct OBDCommand: Identifiable, Codable, Hashable, Sendable {
    var id: String
    var vehicleName: String
    var commandName: String
    var header: String
    var modePid: String
    var formula: String
    var units: String
    var minVal: Double
    var maxVal: Double
    var isCustom: Bool
    var sourceCsvId: String?
    var sourceCsvName: String?
    var category: String?
    var description: String?
    var suggestedMetric: String?
    var obdbFmt: OBDbSignalFormat?
    var serviceId: String?
    var pid: String?

    init(
        id: String,
        vehicleName: String,
        commandName: String,
        header: String = "7E0",
        modePid: String,
        formula: String = "A",
        units: String = "",
        minVal: Double = 0,
        maxVal: Double = 100,
        isCustom: Bool = false,
        sourceCsvId: String? = nil,
        sourceCsvName: String? = nil,
        category: String? = nil,
        description: String? = nil,
        suggestedMetric: String? = nil,
        obdbFmt: OBDbSignalFormat? = nil,
        serviceId: String? = nil,
        pid: String? = nil
    ) {
        self.id = id
        self.vehicleName = vehicleName
        self.commandName = commandName
        self.header = header
        self.modePid = modePid
        self.formula = formula
        self.units = units
        self.minVal = minVal
        self.maxVal = maxVal
        self.isCustom = isCustom
        self.sourceCsvId = sourceCsvId
        self.sourceCsvName = sourceCsvName
        self.category = category
        self.description = description
        self.suggestedMetric = suggestedMetric
        self.obdbFmt = obdbFmt
        self.serviceId = serviceId
        self.pid = pid
    }
}

struct VehicleProfile: Identifiable, Codable, Hashable, Sendable {
    var id: String { name }
    var name: String
    var commands: [OBDCommand]
    var isDefault: Bool
    var protocolNumber: String
}

enum VehiclePowertrain: String, Codable, Sendable {
    case ev
    case hybrid
    case ice
}

struct VehicleDefinition: Identifiable, Hashable, Sendable {
    var id: String { name }
    let name: String
    let isDefault: Bool
    let years: [Int]
    let repos: [String]
    let protocolNumber: String
    let powertrain: VehiclePowertrain
}

struct UploadedCSVFile: Identifiable, Codable, Hashable, Sendable {
    let id: String
    let fileName: String
    let uploadedAt: Date
    let rowCount: Int
    let commandCount: Int
    let vehicleNames: [String]
}
