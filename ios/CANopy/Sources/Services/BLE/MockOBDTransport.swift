import Foundation

actor MockOBDTransport: OBDTransport {
    private var isConnected = true
    nonisolated let deviceName = "OBDLink MX+ (Simulated)"

    func checkConnected() async -> Bool {
        isConnected
    }

    private var receiveHandler: (@Sendable (String) -> Void)?
    private var disconnectHandler: (@Sendable () -> Void)?
    private var startTime = Date()

    func setReceiveHandler(_ handler: @escaping @Sendable (String) -> Void) async {
        receiveHandler = handler
    }

    func setDisconnectHandler(_ handler: @escaping @Sendable () -> Void) async {
        disconnectHandler = handler
    }

    func disconnect() async {
        isConnected = false
        disconnectHandler?()
    }

    func write(_ data: Data) async throws {
        guard isConnected else {
            throw NSError(domain: "CANopy.Mock", code: 1, userInfo: [NSLocalizedDescriptionKey: "Simulated adapter disconnected"])
        }
        let cmd = (String(data: data, encoding: .utf8) ?? "").trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        try await Task.sleep(for: .milliseconds(18))

        let response = generateResponse(for: cmd)
        receiveHandler?(response + "\r>")
    }

    private func generateResponse(for cmd: String) -> String {
        let t = Date().timeIntervalSince(startTime)
        if cmd.isEmpty { return "" }
        if cmd == "ATI" { return "ELM327 v1.4b" }
        if cmd == "AT@1" { return "OBDLink MX+" }
        if cmd == "STI" { return "STN2255 v5.6.5" }
        if cmd == "AT DPN" { return "A6" }
        if cmd == "AT RV" { return String(format: "%.1fV", 13.8 + sin(t * 0.4) * 0.2) }
        if cmd.hasPrefix("AT") { return "OK" }
        if cmd == "0100" { return "7E8 06 41 00 BE 3F A8 13" }
        if cmd.hasPrefix("01 ") {
            let pids = cmd.dropFirst(3).split(separator: " ").map(String.init)
            var bytes = ["41"]
            for p in pids {
                bytes.append(p)
                bytes.append(contentsOf: simulatedMode01Bytes(for: p, t: t))
            }
            return "7E8 \(String(format: "%02X", bytes.count)) " + bytes.joined(separator: " ")
        }
        if cmd.hasPrefix("01") && cmd.count == 4 {
            let pid = String(cmd.dropFirst(2))
            let payload = simulatedMode01Bytes(for: pid, t: t)
            return "7E8 \(String(format: "%02X", 2 + payload.count)) 41 \(pid) " + payload.joined(separator: " ")
        }
        if cmd.hasPrefix("22") && cmd.count >= 6 {
            let did = String(cmd.dropFirst(2).prefix(4))
            let a = Int(140 + 40 * sin(t * 0.6)) & 0xFF
            let b = Int(100 + 50 * cos(t * 0.9)) & 0xFF
            return "7EC 05 62 \(did.prefix(2)) \(did.suffix(2)) \(String(format: "%02X %02X", a, b))"
        }
        if cmd.hasPrefix("21") && cmd.count >= 4 {
            let pid = String(cmd.dropFirst(2).prefix(2))
            let a = Int(120 + 40 * sin(t * 0.5)) & 0xFF
            let b = Int(90 + 30 * cos(t * 0.7)) & 0xFF
            return "7E8 04 61 \(pid) \(String(format: "%02X %02X", a, b))"
        }
        return "NO DATA"
    }

    private func simulatedMode01Bytes(for pid: String, t: Double) -> [String] {
        switch pid {
        case "0C": // RPM
            let rpm = Int((1600 + 950 * sin(t * 0.7)) * 4)
            return [String(format: "%02X", (rpm >> 8) & 0xFF), String(format: "%02X", rpm & 0xFF)]
        case "0D": // Speed km/h
            let spd = max(0, Int(65 + 30 * sin(t * 0.35)))
            return [String(format: "%02X", spd)]
        case "05": // Coolant temp
            return [String(format: "%02X", 128 + Int(3 * sin(t * 0.1)))]
        case "42": // Control module voltage
            let mv = Int((13.9 + 0.2 * sin(t * 0.5)) * 1000)
            return [String(format: "%02X", (mv >> 8) & 0xFF), String(format: "%02X", mv & 0xFF)]
        case "11": // Throttle %
            return [String(format: "%02X", Int(35 + 25 * abs(sin(t * 0.8))))]
        case "01": // Monitor status (4 bytes)
            return ["00", "07", "65", "00"]
        case "04", "0B", "0F", "2F", "46", "5C": // 1-byte Mode 01 PIDs
            let val = Int(100 + 40 * sin(t * 0.5)) & 0xFF
            return [String(format: "%02X", val)]
        default:
            let val = Int(120 + 60 * sin(t * 0.5)) & 0xFF
            return [String(format: "%02X", val), "5A"]
        }
    }
}
