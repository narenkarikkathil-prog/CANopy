import Foundation

enum UDPPayloadFormat: String, Codable, CaseIterable, Identifiable, Sendable {
    case binaryF64 = "binary_f64"
    case binaryF32 = "binary_f32"
    case json = "json"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .binaryF64: return "Binary 64-bit"
        case .binaryF32: return "Binary 32-bit"
        case .json: return "JSON"
        }
    }

    var detailLabel: String {
        switch self {
        case .binaryF64: return "float64 LE (Simulink / struct)"
        case .binaryF32: return "float32 LE (compact)"
        case .json: return "UTF-8 JSON object"
        }
    }

    var isBinary: Bool {
        self != .json
    }
}

struct UDPStreamConfig: Codable, Equatable, Sendable {
    var isEnabled: Bool = false
    var host: String = "192.168.1.100"
    var port: Int = 5000
    var format: UDPPayloadFormat = .binaryF64
    var rateHz: Int = 20
    var channelIds: [String] = []

    enum CodingKeys: String, CodingKey {
        case host, port, format, rateHz, channelIds
    }

    init(
        isEnabled: Bool = false,
        host: String = "192.168.1.100",
        port: Int = 5000,
        format: UDPPayloadFormat = .binaryF64,
        rateHz: Int = 20,
        channelIds: [String] = []
    ) {
        self.isEnabled = isEnabled
        self.host = host
        self.port = port
        self.format = format
        self.rateHz = max(1, min(60, rateHz))
        self.channelIds = channelIds
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        self.isEnabled = false
        self.host = try container.decodeIfPresent(String.self, forKey: .host) ?? "192.168.1.100"
        self.port = try container.decodeIfPresent(Int.self, forKey: .port) ?? 5000
        self.format = try container.decodeIfPresent(UDPPayloadFormat.self, forKey: .format) ?? .binaryF64
        let rawRate = try container.decodeIfPresent(Int.self, forKey: .rateHz) ?? 20
        self.rateHz = max(1, min(60, rawRate))
        self.channelIds = try container.decodeIfPresent([String].self, forKey: .channelIds) ?? []
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(host, forKey: .host)
        try container.encode(port, forKey: .port)
        try container.encode(format, forKey: .format)
        try container.encode(rateHz, forKey: .rateHz)
        try container.encode(channelIds, forKey: .channelIds)
    }
}

struct UDPStreamMetrics: Equatable, Sendable {
    var packetsPerSec: Int = 0
    var throughputKBps: Double = 0
    var totalPacketsSent: Int = 0
    var errors: Int = 0
    var lastPacketAt: Date?
    var lastErrorMessage: String?
    var lastPayloadPreview: String = ""
    var lastBinaryFloats: [Double] = []
    var connectionStateLabel: String = "Off"
}
