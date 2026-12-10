import Foundation
import Network

struct UDPPacketEncoder: Sendable {
    struct EncodedPacket: Sendable {
        let data: Data
        let preview: String
        let floats: [Double]
    }

    static func buildBinaryData(floats: [Double], isFloat64: Bool) -> Data {
        let elemSize = isFloat64 ? 8 : 4
        var data = Data(capacity: floats.count * elemSize)
        for value in floats {
            if isFloat64 {
                var le = value.bitPattern.littleEndian
                withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
            } else {
                var le = Float(value).bitPattern.littleEndian
                withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
            }
        }
        return data
    }

    static func encode(
        format: UDPPayloadFormat,
        timestamp: Date,
        streamStart: Date,
        vehicleName: String,
        channels: [(id: String, name: String)],
        values: [String: Double]
    ) -> EncodedPacket {
        if format == .json {
            var signals: [String: Double] = [:]
            if channels.isEmpty {
                for (key, val) in values {
                    signals[key] = val
                }
            } else {
                for ch in channels {
                    if let val = values[ch.id] {
                        signals[ch.name] = val
                    }
                }
            }

            let roundedTs = (timestamp.timeIntervalSince1970 * 10000).rounded() / 10000
            let payload: [String: Any] = [
                "timestamp": roundedTs,
                "vehicle": vehicleName.isEmpty ? "Unknown" : vehicleName,
                "signals": signals,
            ]
            if let data = try? JSONSerialization.data(withJSONObject: payload, options: [.sortedKeys]),
               let jsonString = String(data: data, encoding: .utf8) {
                return EncodedPacket(data: data, preview: jsonString, floats: [])
            }
            return EncodedPacket(data: Data("{}".utf8), preview: "{}", floats: [])
        }

        let isF64 = format == .binaryF64
        let relSec = max(0, timestamp.timeIntervalSince(streamStart))
        var floats: [Double] = [relSec]
        if channels.isEmpty {
            for key in values.keys.sorted() {
                floats.append(values[key] ?? 0)
            }
        } else {
            for ch in channels {
                floats.append(values[ch.id] ?? 0)
            }
        }

        let data = buildBinaryData(floats: floats, isFloat64: isF64)
        let prefixBytes = data.prefix(48)
        let hexPreview = prefixBytes.map { String(format: "%02x", $0) }.joined(separator: " ")
        let suffix = data.count > 48 ? " … (+\(data.count - 48)B)" : ""
        let typeLabel = isF64 ? "float64" : "float32"
        let preview = "\(data.count) bytes (\(floats.count) × \(typeLabel) LE)\nHEX: \(hexPreview)\(suffix)"
        return EncodedPacket(data: data, preview: preview, floats: floats)
    }
}

private actor UDPTransportActor {
    private var connection: NWConnection?
    private var activeHost: String = ""
    private var activePort: UInt16 = 0
    private let queue = DispatchQueue(label: "com.canopy.udp.transport", qos: .userInitiated)

    func configure(enabled: Bool, host: String, port: Int, onStateChange: @escaping @Sendable (String) -> Void) {
        let trimmedHost = host.trimmingCharacters(in: .whitespacesAndNewlines)
        guard enabled, !trimmedHost.isEmpty, let nwPort = NWEndpoint.Port(rawValue: UInt16(clamping: port)), port > 0, port <= 65535 else {
            stop()
            onStateChange(enabled ? "Invalid endpoint" : "Off")
            return
        }

        if connection != nil, activeHost == trimmedHost, activePort == nwPort.rawValue {
            return
        }

        stop()
        activeHost = trimmedHost
        activePort = nwPort.rawValue

        let params = NWParameters.udp
        params.allowLocalEndpointReuse = true
        let conn = NWConnection(host: NWEndpoint.Host(trimmedHost), port: nwPort, using: params)
        conn.stateUpdateHandler = { state in
            let label: String
            switch state {
            case .ready: label = "Streaming"
            case .preparing, .setup: label = "Connecting"
            case .waiting(let err): label = "Waiting (\(err.localizedDescription))"
            case .failed(let err): label = "Failed (\(err.localizedDescription))"
            case .cancelled: label = "Off"
            @unknown default: label = "Unknown"
            }
            onStateChange(label)
        }
        conn.start(queue: queue)
        connection = conn
    }

    func send(_ data: Data, onComplete: @escaping @Sendable (String?) -> Void) {
        guard let connection else {
            onComplete("UDP stream is not active")
            return
        }
        connection.send(content: data, completion: .contentProcessed { error in
            onComplete(error?.localizedDescription)
        })
    }

    func sendOneOff(_ data: Data, host: String, port: Int, onComplete: @escaping @Sendable (String?) -> Void) {
        let trimmedHost = host.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmedHost.isEmpty, port > 0, port <= 65535, let nwPort = NWEndpoint.Port(rawValue: UInt16(port)) else {
            onComplete("Enter a valid IP address and port (1–65535)")
            return
        }
        let conn = NWConnection(host: NWEndpoint.Host(trimmedHost), port: nwPort, using: .udp)
        conn.stateUpdateHandler = { state in
            if case .ready = state {
                conn.send(content: data, completion: .contentProcessed { error in
                    onComplete(error?.localizedDescription)
                    conn.cancel()
                })
            } else if case .failed(let err) = state {
                onComplete(err.localizedDescription)
                conn.cancel()
            }
        }
        conn.start(queue: queue)
    }

    func stop() {
        connection?.cancel()
        connection = nil
        activeHost = ""
        activePort = 0
    }
}

@Observable
@MainActor
final class UDPStreamService {
    private static let configFileName = "udp_stream_config.json"

    var config: UDPStreamConfig {
        didSet {
            let clampedRate = max(1, min(60, config.rateHz))
            if config.rateHz != clampedRate {
                config.rateHz = clampedRate
            }
            PersistenceStore.shared.save(config, fileName: Self.configFileName)
            reconfigureTransport()
        }
    }

    private(set) var metrics = UDPStreamMetrics()
    private(set) var syncedVehicleName: String = ""
    private(set) var syncedCommands: [OBDCommand] = []

    private let transport = UDPTransportActor()
    private var streamStart = Date()
    private var lastSentAt = Date.distantPast
    private var packetTimestamps: [Date] = []
    private var byteSamples: [(ts: Date, bytes: Int)] = []
    private var metricsRefreshTask: Task<Void, Never>?

    init() {
        self.config = PersistenceStore.shared.load(UDPStreamConfig.self, fileName: Self.configFileName) ?? UDPStreamConfig()
        startMetricsDecayTimer()
    }

    var isEndpointValid: Bool {
        let trimmed = config.host.trimmingCharacters(in: .whitespacesAndNewlines)
        return !trimmed.isEmpty && config.port > 0 && config.port <= 65535
    }

    func syncSignals(vehicleName: String, commands: [OBDCommand]) {
        syncedVehicleName = vehicleName
        syncedCommands = commands
    }

    func activeSelectedCommands() -> [OBDCommand] {
        guard config.isEnabled, !config.channelIds.isEmpty else { return [] }
        let ids = Set(config.channelIds)
        return syncedCommands.filter { ids.contains($0.id) }
    }

    func seedChannelsIfNeeded(dashboardIds: [String], availableCommands: [OBDCommand]) {
        let validIds = Set(availableCommands.map(\.id))
        let filtered = config.channelIds.filter { validIds.contains($0) }
        if filtered.count != config.channelIds.count {
            config.channelIds = filtered
        }
        if config.channelIds.isEmpty, !availableCommands.isEmpty {
            let uniqueDash = dashboardIds.reduce(into: [String]()) { acc, id in
                if validIds.contains(id), !acc.contains(id) { acc.append(id) }
            }
            if !uniqueDash.isEmpty {
                config.channelIds = Array(uniqueDash.prefix(8))
            } else {
                config.channelIds = Array(availableCommands.prefix(6).map(\.id))
            }
        }
    }

    func toggleChannel(_ id: String) {
        if let idx = config.channelIds.firstIndex(of: id) {
            config.channelIds.remove(at: idx)
        } else {
            config.channelIds.append(id)
        }
    }

    func moveChannels(from source: IndexSet, to destination: Int) {
        var updated = config.channelIds
        updated.move(fromOffsets: source, toOffset: destination)
        config.channelIds = updated
    }

    func removeChannels(at offsets: IndexSet) {
        var updated = config.channelIds
        updated.remove(atOffsets: offsets)
        config.channelIds = updated
    }

    func resetMetrics() {
        packetTimestamps.removeAll()
        byteSamples.removeAll()
        metrics.packetsPerSec = 0
        metrics.throughputKBps = 0
        metrics.totalPacketsSent = 0
        metrics.errors = 0
        metrics.lastErrorMessage = nil
    }

    func publishIfEnabled(values: [String: Double], vehicleName: String, availableCommands: [OBDCommand]) {
        guard config.isEnabled, isEndpointValid else { return }

        let now = Date()
        let minInterval = 1.0 / Double(max(1, min(60, config.rateHz)))
        guard now.timeIntervalSince(lastSentAt) >= minInterval - 0.002 else { return }
        lastSentAt = now

        let channels = resolvedChannels(from: availableCommands)
        let encoded = UDPPacketEncoder.encode(
            format: config.format,
            timestamp: now,
            streamStart: streamStart,
            vehicleName: vehicleName,
            channels: channels,
            values: values
        )

        metrics.lastPayloadPreview = encoded.preview
        metrics.lastBinaryFloats = encoded.floats
        let byteCount = encoded.data.count

        Task {
            await transport.send(encoded.data) { [weak self] errorMsg in
                Task { @MainActor [weak self] in
                    self?.recordOutcome(bytes: byteCount, errorMessage: errorMsg)
                }
            }
        }
    }

    func sendTestPacket(vehicleName: String, availableCommands: [OBDCommand]) {
        let now = Date()
        let channels = resolvedChannels(from: availableCommands)
        let effectiveChannels = channels.isEmpty
            ? [("sim_soc", "HV SoC"), ("sim_speed", "Vehicle Speed"), ("sim_pack_v", "HV Pack Voltage")]
            : channels

        var testValues: [String: Double] = [:]
        for (idx, ch) in effectiveChannels.enumerated() {
            let wave = sin(now.timeIntervalSince1970 * 2.0 + Double(idx)) * 3.0
            let raw = 42.5 + Double(idx) * 11.25 + wave
            testValues[ch.id] = (raw * 100).rounded() / 100
        }

        let encoded = UDPPacketEncoder.encode(
            format: config.format,
            timestamp: now,
            streamStart: streamStart,
            vehicleName: vehicleName,
            channels: effectiveChannels,
            values: testValues
        )

        metrics.lastPayloadPreview = encoded.preview
        metrics.lastBinaryFloats = encoded.floats
        let byteCount = encoded.data.count
        let host = config.host
        let port = config.port
        let useActive = config.isEnabled && isEndpointValid

        Task {
            if useActive {
                await transport.send(encoded.data) { [weak self] errorMsg in
                    Task { @MainActor [weak self] in
                        self?.recordOutcome(bytes: byteCount, errorMessage: errorMsg)
                    }
                }
            } else {
                await transport.sendOneOff(encoded.data, host: host, port: port) { [weak self] errorMsg in
                    Task { @MainActor [weak self] in
                        self?.recordOutcome(bytes: byteCount, errorMessage: errorMsg)
                    }
                }
            }
        }
    }

    func resolvedChannels(from availableCommands: [OBDCommand]) -> [(id: String, name: String)] {
        let map = Dictionary(uniqueKeysWithValues: availableCommands.map { ($0.id, $0.commandName) })
        return config.channelIds.compactMap { id in
            guard let name = map[id] else { return nil }
            return (id: id, name: name)
        }
    }

    private func reconfigureTransport() {
        let enabled = config.isEnabled
        let host = config.host
        let port = config.port
        if enabled {
            streamStart = Date()
        }
        Task {
            await transport.configure(enabled: enabled, host: host, port: port) { [weak self] stateLabel in
                Task { @MainActor [weak self] in
                    self?.metrics.connectionStateLabel = stateLabel
                }
            }
        }
    }

    private func recordOutcome(bytes: Int, errorMessage: String?) {
        let now = Date()
        if let errorMessage {
            metrics.errors += 1
            metrics.lastErrorMessage = errorMessage
        } else {
            metrics.lastErrorMessage = nil
            metrics.lastPacketAt = now
            metrics.totalPacketsSent += 1
            packetTimestamps.append(now)
            byteSamples.append((ts: now, bytes: bytes))
        }
        refreshRollingMetrics(now: now)
    }

    private func refreshRollingMetrics(now: Date = Date()) {
        let cutoff = now.addingTimeInterval(-1.0)
        packetTimestamps.removeAll { $0 < cutoff }
        byteSamples.removeAll { $0.ts < cutoff }
        let totalBytes = byteSamples.reduce(0) { $0 + $1.bytes }
        metrics.packetsPerSec = packetTimestamps.count
        metrics.throughputKBps = ((Double(totalBytes) / 1024.0) * 100).rounded() / 100
    }

    private func startMetricsDecayTimer() {
        metricsRefreshTask = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(500))
                self?.refreshRollingMetrics()
            }
        }
    }
}
