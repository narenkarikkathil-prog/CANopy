import Foundation

enum BLEConnectionStatus: String, Sendable {
    case disconnected
    case scanning
    case connecting
    case connected

    var label: String {
        switch self {
        case .disconnected: return "Disconnected"
        case .scanning: return "Scanning…"
        case .connecting: return "Connecting…"
        case .connected: return "Connected"
        }
    }
}

struct DiscoveredPeripheral: Identifiable, Hashable, Sendable {
    let id: UUID
    let name: String
    let rssi: Int
}

enum ATLogDirection: String, Sendable {
    case tx
    case rx
    case info
    case error
}

struct ATLogEntry: Identifiable, Hashable, Sendable {
    let id: UUID
    let timestamp: String
    let direction: ATLogDirection
    let text: String

    init(direction: ATLogDirection, text: String, timestamp: String = Self.nowString()) {
        self.id = UUID()
        self.timestamp = timestamp
        self.direction = direction
        self.text = text
    }

    private static func nowString() -> String {
        let formatter = DateFormatter()
        formatter.dateFormat = "HH:mm:ss.SSS"
        return formatter.string(from: Date())
    }
}

struct AdapterCapabilities: Sendable, Hashable {
    let identity: String
    let deviceDescription: String?
    let isSTN: Bool
    let protocolNumber: String
    let supportsAT2: Bool
    let supportsL0: Bool
    let supportsS0: Bool
    let totalInitTimeMs: Int
}

struct DataRateBenchmark: Sendable, Hashable {
    let latencyMs: Int
    let maxRateHz: Int
    let recommendedRateHz: Int
    let testedAt: Date
}

protocol OBDTransport: AnyObject, Sendable {
    func checkConnected() async -> Bool
    var deviceName: String { get }
    func write(_ data: Data) async throws
    func setReceiveHandler(_ handler: @escaping @Sendable (String) -> Void) async
    func setDisconnectHandler(_ handler: @escaping @Sendable () -> Void) async
    func disconnect() async
}
