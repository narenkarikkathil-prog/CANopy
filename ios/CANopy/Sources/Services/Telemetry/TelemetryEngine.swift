import Foundation
import UIKit

enum ConnectionInitStage: String, Sendable {
    case findingAdapter = "Finding adapter"
    case waking = "Waking"
    case configuring = "Configuring"
    case startingTelemetry = "Starting telemetry"

    var stepIndex: Int {
        switch self {
        case .findingAdapter: return 0
        case .waking: return 1
        case .configuring: return 2
        case .startingTelemetry: return 3
        }
    }
}

@Observable
final class TelemetryEngine: @unchecked Sendable {
    private(set) var connectionStatus: BLEConnectionStatus = .disconnected
    private(set) var initStage: ConnectionInitStage?
    private(set) var lastUpdatedAt: Date?
    private(set) var isSimulated = false
    private(set) var connectedDeviceName: String?
    private(set) var capabilities: AdapterCapabilities?
    private(set) var lastBenchmark: DataRateBenchmark?
    private(set) var actualRateHz: Double = 0
    private(set) var atLogs: [ATLogEntry] = []

    private(set) var liveValues: [String: Double] = [:]
    private(set) var historyBuffers: [String: [TelemetryPoint]] = [:]

    private(set) var isRecording = false
    private(set) var recordingElapsedSec: Int = 0
    private(set) var exportedCSVURL: URL?

    var pollingRateHz: Int {
        didSet {
            let clamped = max(1, min(30, pollingRateHz))
            if pollingRateHz != clamped { pollingRateHz = clamped }
            UserDefaults.standard.set(clamped, forKey: "canopy_polling_rate_hz")
        }
    }

    let bleManager = BLEManager()
    private let elmClient = ELMClient()
    private let recorder = TelemetryRecorder()

    private var pollTask: Task<Void, Never>?
    private var recordingTimerTask: Task<Void, Never>?
    private var recordingChannels: [OBDCommand] = []
    private var stagedValues: [String: Double] = [:]
    private var stagedHistory: [String: [TelemetryPoint]] = [:]
    private var lastUIFlush = Date.distantPast
    private var activeHeader: String?
    private var requestTimestamps: [Date] = []

    var onValuesSnapshot: (@Sendable ([String: Double]) -> Void)?
    var extraChannelsProvider: (@Sendable () async -> [OBDCommand])?

    private static let mode01Lengths: [String: Int] = [
        "01": 4, "02": 2, "03": 2, "04": 1, "05": 1, "0B": 1, "0C": 2, "0D": 1, "0F": 1,
        "10": 2, "11": 1, "1F": 2, "2F": 1, "42": 2, "46": 1, "5C": 1,
    ]

    init() {
        let savedRate = UserDefaults.standard.integer(forKey: "canopy_polling_rate_hz")
        self.pollingRateHz = savedRate > 0 ? max(1, min(30, savedRate)) : 10
        Task {
            await elmClient.setLogHandler { [weak self] dir, text in
                Task { @MainActor in
                    self?.appendLog(dir, text)
                }
            }
        }
    }

    func connectSimulated(protocolNumber: String, commandsProvider: @escaping @Sendable () -> [OBDCommand]) async {
        await disconnect()
        isSimulated = true
        connectionStatus = .connecting
        initStage = .findingAdapter
        let mock = MockOBDTransport()
        await elmClient.attach(transport: mock)
        initStage = .waking
        await finishConnect(deviceName: mock.deviceName, protocolNumber: protocolNumber, commandsProvider: commandsProvider)
    }

    func connectBLE(peripheralId: UUID, protocolNumber: String, commandsProvider: @escaping @Sendable () -> [OBDCommand]) async throws {
        await disconnect()
        isSimulated = false
        connectionStatus = .connecting
        initStage = .findingAdapter
        try await bleManager.connect(to: peripheralId)
        await elmClient.attach(transport: bleManager)
        initStage = .waking
        await finishConnect(deviceName: bleManager.deviceName, protocolNumber: protocolNumber, commandsProvider: commandsProvider)
    }

    private func finishConnect(deviceName: String, protocolNumber: String, commandsProvider: @escaping @Sendable () -> [OBDCommand]) async {
        do {
            await MainActor.run { self.initStage = .configuring }
            let caps = try await elmClient.initializeAdapter(preferredProtocol: protocolNumber)
            await MainActor.run {
                self.initStage = .startingTelemetry
                self.capabilities = caps
                self.connectedDeviceName = deviceName
                self.connectionStatus = .connected
                self.initStage = nil
                UIApplication.shared.isIdleTimerDisabled = true
                if UserDefaults.standard.integer(forKey: "canopy_polling_rate_hz") == 0 {
                    self.pollingRateHz = caps.isSTN ? 20 : (caps.supportsAT2 ? 12 : 10)
                }
            }
            startPolling(commandsProvider: commandsProvider)
        } catch {
            await MainActor.run {
                self.appendLog(.error, error.localizedDescription)
                self.connectionStatus = .disconnected
                self.initStage = nil
            }
            await elmClient.detach()
        }
    }

    func disconnect() async {
        pollTask?.cancel()
        pollTask = nil
        if isRecording { _ = await stopRecording() }
        await elmClient.detach()
        await MainActor.run {
            self.connectionStatus = .disconnected
            self.initStage = nil
            self.isSimulated = false
            self.connectedDeviceName = nil
            self.capabilities = nil
            self.actualRateHz = 0
            self.activeHeader = nil
            UIApplication.shared.isIdleTimerDisabled = false
        }
    }

    func sendManualCommand(_ cmd: String) async -> String {
        appendLog(.tx, cmd)
        do {
            let resp = try await elmClient.send(cmd, timeoutMs: 2500)
            appendLog(.rx, resp.isEmpty ? "OK" : resp)
            return resp
        } catch {
            appendLog(.error, error.localizedDescription)
            return error.localizedDescription
        }
    }

    func runBenchmark() async -> DataRateBenchmark? {
        guard connectionStatus == .connected else { return nil }
        var latencies: [Double] = []
        for _ in 0..<3 {
            let t0 = Date()
            if (try? await elmClient.send("AT RV", timeoutMs: 1200)) != nil {
                latencies.append(Date().timeIntervalSince(t0) * 1000)
            }
            try? await Task.sleep(for: .milliseconds(15))
        }
        guard !latencies.isEmpty else { return nil }
        let avg = max(1, Int((latencies.reduce(0, +) / Double(latencies.count)).rounded()))
        let maxHz = min(40, max(1, 1000 / avg))
        let recHz = max(2, min(30, Int(Double(maxHz) * 0.75)))
        let result = DataRateBenchmark(latencyMs: avg, maxRateHz: maxHz, recommendedRateHz: recHz, testedAt: Date())
        await MainActor.run {
            self.lastBenchmark = result
            self.appendLog(.info, "[Benchmark] Avg \(avg)ms | Max \(maxHz) Hz | Recommended \(recHz) Hz")
        }
        return result
    }

    func startRecording(channels: [OBDCommand]) async {
        guard !isRecording else { return }
        recordingChannels = channels
        if let url = try? await recorder.start(channels: channels) {
            let start = Date()
            await MainActor.run {
                self.exportedCSVURL = url
                self.isRecording = true
                self.recordingElapsedSec = 0
            }
            recordingTimerTask = Task {
                while !Task.isCancelled {
                    try? await Task.sleep(for: .seconds(1))
                    await MainActor.run {
                        self.recordingElapsedSec = Int(Date().timeIntervalSince(start))
                    }
                }
            }
        }
    }

    func stopRecording() async -> URL? {
        recordingTimerTask?.cancel()
        recordingTimerTask = nil
        recordingChannels = []
        let url = await recorder.stop()
        await MainActor.run {
            self.isRecording = false
            self.exportedCSVURL = url
        }
        return url
    }

    func clearLogs() {
        atLogs.removeAll()
    }

    private func appendLog(_ dir: ATLogDirection, _ text: String) {
        atLogs.append(ATLogEntry(direction: dir, text: text))
        if atLogs.count > 250 {
            atLogs.removeFirst(atLogs.count - 250)
        }
    }

    private func startPolling(commandsProvider: @escaping @Sendable () -> [OBDCommand]) {
        pollTask?.cancel()
        pollTask = Task.detached(priority: .userInitiated) { [weak self] in
            guard let self else { return }
            var batchSupported = true
            var consecutiveTimeouts = 0
            var useFunctionalMode01Header = false
            var diagLogsRemaining = 8

            while !Task.isCancelled {
                var cmds = commandsProvider()
                if self.isRecording && !self.recordingChannels.isEmpty {
                    let existingIds = Set(cmds.map(\.id))
                    for ch in self.recordingChannels where !existingIds.contains(ch.id) {
                        cmds.append(ch)
                    }
                }
                if let provider = self.extraChannelsProvider {
                    let extra = await provider()
                    if !extra.isEmpty {
                        let existingIds = Set(cmds.map(\.id))
                        for ch in extra where !existingIds.contains(ch.id) {
                            cmds.append(ch)
                        }
                    }
                }
                if cmds.isEmpty {
                    try? await Task.sleep(for: .milliseconds(250))
                    continue
                }

                var handled = Set<String>()
                var decodedAnyMode01 = false
                let is29BitCAN = ["7", "9", "B", "C"].contains(self.capabilities?.protocolNumber.uppercased() ?? "")
                let mode01Header: String
                if is29BitCAN {
                    mode01Header = useFunctionalMode01Header ? "18DA10F1" : "18DB33F1"
                } else {
                    mode01Header = useFunctionalMode01Header ? "7DF" : "7E0"
                }
                let mode01 = cmds.filter { $0.header == "7E0" && $0.modePid.range(of: "^01[0-9A-F]{2}$", options: .regularExpression) != nil }

                if batchSupported && mode01.count >= 2 {
                    let slice = Array(mode01.prefix(6))
                    let wire = "01 " + slice.map { String($0.modePid.dropFirst(2)) }.joined(separator: " ")
                    if await self.ensureHeader(mode01Header), let resp = try? await self.elmClient.send(wire, timeoutMs: 1500) {
                        consecutiveTimeouts = 0
                        if OBDbDecoder.isUnsupportedResponse(resp) {
                            batchSupported = false
                            if diagLogsRemaining > 0 {
                                diagLogsRemaining -= 1
                                await MainActor.run { self.appendLog(.info, "[Poll \(mode01Header)] \(wire) -> \(resp)") }
                            }
                        } else {
                            await self.parseBatchResponse(resp, commands: slice, handled: &handled)
                            if handled.isEmpty {
                                batchSupported = false
                                if diagLogsRemaining > 0 {
                                    diagLogsRemaining -= 1
                                    await MainActor.run { self.appendLog(.info, "[Poll \(mode01Header)] \(wire) unparsed -> \(resp)") }
                                }
                            } else {
                                decodedAnyMode01 = true
                            }
                        }
                    }
                }

                for cmd in cmds where !handled.contains(cmd.id) && !Task.isCancelled {
                    let isMode01 = cmd.header == "7E0" && cmd.modePid.range(of: "^01[0-9A-F]{2}$", options: .regularExpression) != nil
                    let targetHeader = isMode01 ? mode01Header : cmd.header
                    _ = await self.ensureHeader(targetHeader)
                    do {
                        let resp = try await self.elmClient.send(cmd.modePid, timeoutMs: 1500)
                        consecutiveTimeouts = 0
                        if !OBDbDecoder.isUnsupportedResponse(resp),
                           let bytes = OBDbDecoder.extractDataBytes(from: resp, modePid: cmd.modePid) {
                            let val = cmd.obdbFmt.flatMap { OBDbDecoder.decode(format: $0, bytes: bytes) }
                                ?? FormulaEvaluator.evaluate(cmd.formula, bytes: bytes)
                            if let val {
                                if isMode01 { decodedAnyMode01 = true }
                                await self.recordDecodedValue(command: cmd, value: val)
                            } else if diagLogsRemaining > 0 {
                                diagLogsRemaining -= 1
                                await MainActor.run { self.appendLog(.info, "[Decode nil] \(targetHeader) \(cmd.modePid) -> \(resp)") }
                            }
                        } else if diagLogsRemaining > 0 {
                            diagLogsRemaining -= 1
                            await MainActor.run { self.appendLog(.info, "[Poll \(targetHeader)] \(cmd.modePid) -> \(resp)") }
                        }
                    } catch {
                        consecutiveTimeouts += 1
                        if diagLogsRemaining > 0 {
                            diagLogsRemaining -= 1
                            await MainActor.run { self.appendLog(.error, "[Poll \(targetHeader)] \(cmd.modePid): \(error.localizedDescription)") }
                        }
                        if consecutiveTimeouts >= 3 {
                            _ = try? await self.elmClient.send("", timeoutMs: 1000)
                            consecutiveTimeouts = 0
                        }
                    }
                    let intervalMs = max(15, 1000 / max(1, self.pollingRateHz))
                    try? await Task.sleep(for: .milliseconds(intervalMs))
                }

                if !mode01.isEmpty && !decodedAnyMode01 && !Task.isCancelled {
                    useFunctionalMode01Header.toggle()
                }

                if handled.count == cmds.count && !Task.isCancelled {
                    let intervalMs = max(15, 1000 / max(1, self.pollingRateHz))
                    try? await Task.sleep(for: .milliseconds(intervalMs))
                }
            }
        }
    }

    private func ensureHeader(_ target: String) async -> Bool {
        guard activeHeader != target else { return true }
        if target.count == 8 {
            let priority = String(target.prefix(2))
            let addr = String(target.dropFirst(2))
            _ = try? await elmClient.send("AT CP \(priority)", timeoutMs: 1000)
            if (try? await elmClient.send("AT SH \(addr)", timeoutMs: 1000)) != nil {
                activeHeader = target
                return true
            }
            return false
        }
        if (try? await elmClient.send("AT SH \(target)", timeoutMs: 1000)) != nil {
            activeHeader = target
            return true
        }
        return false
    }

    private func parseBatchResponse(_ resp: String, commands: [OBDCommand], handled: inout Set<String>) async {
        let payloads = OBDbDecoder.extractPayloads(from: resp)
        for tokens in payloads {
            guard let echoIdx = tokens.firstIndex(of: "41") else { continue }
            var pos = echoIdx + 1
            while pos < tokens.count {
                let pid = tokens[pos]
                let len = Self.mode01Lengths[pid] ?? 1
                if let cmd = commands.first(where: { $0.modePid.dropFirst(2) == pid }), pos + len < tokens.count {
                    let bytes = tokens[(pos + 1)...(pos + len)].compactMap { Int($0, radix: 16) }
                    let val = cmd.obdbFmt.flatMap { OBDbDecoder.decode(format: $0, bytes: bytes) }
                        ?? FormulaEvaluator.evaluate(cmd.formula, bytes: bytes)
                    if let val {
                        await recordDecodedValue(command: cmd, value: val)
                        handled.insert(cmd.id)
                    }
                }
                pos += 1 + len
            }
        }
    }

    private func recordDecodedValue(command: OBDCommand, value: Double) async {
        let now = Date()
        stagedValues[command.id] = value
        var buf = stagedHistory[command.id] ?? []
        buf.append(TelemetryPoint(timestamp: now, value: value))
        if buf.count > 120 { buf.removeFirst(buf.count - 120) }
        stagedHistory[command.id] = buf

        requestTimestamps.append(now)
        requestTimestamps.removeAll { now.timeIntervalSince($0) > 1.5 }

        if await recorder.isRecording {
            await recorder.appendSample(command: command, snapshot: stagedValues)
        }

        onValuesSnapshot?(stagedValues)

        // Throttle UI state refreshes to ~12 fps (80ms)
        if now.timeIntervalSince(lastUIFlush) >= 0.08 {
            lastUIFlush = now
            let valuesCopy = stagedValues
            let historyCopy = stagedHistory
            let rate = Double(requestTimestamps.count) / 1.5
            await MainActor.run {
                self.liveValues = valuesCopy
                self.historyBuffers = historyCopy
                self.actualRateHz = rate
                self.lastUpdatedAt = now
            }
        }
    }
}
