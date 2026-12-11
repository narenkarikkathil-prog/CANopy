import Foundation

actor ELMClient {
    static let allowedReadOnlyServices: Set<String> = ["01", "02", "09", "19", "21", "22"]

    private var transport: (any OBDTransport)?
    private var receiveBuffer = ""
    private var pendingCommand: String?
    private var pendingContinuation: CheckedContinuation<String, Error>?
    private var timeoutTask: Task<Void, Never>?
    private var isQueueBusy = false
    private var waiters: [CheckedContinuation<Void, Never>] = []

    private var logHandler: (@Sendable (ATLogDirection, String) -> Void)?

    func setLogHandler(_ handler: @escaping @Sendable (ATLogDirection, String) -> Void) {
        logHandler = handler
    }

    func attach(transport: any OBDTransport) async {
        self.transport = transport
        receiveBuffer = ""
        await transport.setReceiveHandler { [weak self] chunk in
            Task { await self?.handleIncomingChunk(chunk) }
        }
    }

    func detach() async {
        cancelPending(error: NSError(domain: "CANopy.ELM", code: 1, userInfo: [NSLocalizedDescriptionKey: "Disconnected"]))
        await transport?.disconnect()
        transport = nil
    }

    static func validateCommandSafety(_ cmd: String) -> (allowed: Bool, reason: String?) {
        let clean = cmd.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        if clean.isEmpty || clean.hasPrefix("AT") || clean.hasPrefix("ST") {
            return (true, nil)
        }
        let hex = clean.replacingOccurrences(of: " ", with: "")
        guard hex.count >= 2 else { return (false, "Invalid command") }
        let service = String(hex.prefix(2))
        if allowedReadOnlyServices.contains(service) {
            return (true, nil)
        }
        return (false, "Service \(service) blocked by read-only safety guard.")
    }

    func send(_ cmd: String, timeoutMs: Int = 2500) async throws -> String {
        let safety = Self.validateCommandSafety(cmd)
        guard safety.allowed else {
            let reason = safety.reason ?? "Blocked"
            logHandler?(.error, "[Safety] \(reason)")
            throw NSError(domain: "CANopy.ELM", code: 2, userInfo: [NSLocalizedDescriptionKey: reason])
        }

        await acquireQueueSlot()
        defer { releaseQueueSlot() }

        guard let transport, await transport.checkConnected() else {
            throw NSError(domain: "CANopy.ELM", code: 3, userInfo: [NSLocalizedDescriptionKey: "Adapter not connected"])
        }

        receiveBuffer = ""
        let trimmed = cmd.trimmingCharacters(in: .whitespacesAndNewlines)
        let wire = trimmed.isEmpty ? "\r" : "\(trimmed)\r"
        guard let data = wire.data(using: .utf8) else {
            throw NSError(domain: "CANopy.ELM", code: 4, userInfo: [NSLocalizedDescriptionKey: "Encoding error"])
        }

        return try await withCheckedThrowingContinuation { continuation in
            self.pendingCommand = trimmed
            self.pendingContinuation = continuation
            self.timeoutTask?.cancel()
            self.timeoutTask = Task { [weak self] in
                try? await Task.sleep(for: .milliseconds(timeoutMs))
                guard !Task.isCancelled else { return }
                await self?.handleTimeout(cmd: trimmed, timeoutMs: timeoutMs)
            }
            Task {
                do {
                    try await transport.write(data)
                } catch {
                    await self.cancelPending(error: error)
                }
            }
        }
    }

    func initializeAdapter(preferredProtocol: String = "6") async throws -> AdapterCapabilities {
        let start = Date()
        try? await Task.sleep(for: .milliseconds(150))
        receiveBuffer = ""

        // Wake & Sync: ATI wake probe then progressive \r retries
        var synced = false
        for timeout in [400, 600, 1000, 1500, 2000] {
            if let resp = try? await send("ATI", timeoutMs: timeout), !resp.isEmpty {
                logHandler?(.info, "[Wake] \(resp)")
                synced = true
                break
            }
            if (try? await send("", timeoutMs: timeout)) != nil {
                synced = true
                break
            }
        }
        guard synced else {
            throw NSError(domain: "CANopy.ELM", code: 5, userInfo: [NSLocalizedDescriptionKey: "Adapter failed to respond to wake probe."])
        }

        // Reset: AT WS fallback AT Z
        do {
            _ = try await send("AT WS", timeoutMs: 1500)
        } catch {
            _ = try? await send("AT Z", timeoutMs: 3000)
            try? await Task.sleep(for: .milliseconds(400))
            _ = try? await send("", timeoutMs: 400)
        }

        // Standard Config: AT E0, AT L0, AT S0, AT H1
        _ = try? await send("AT E0", timeoutMs: 1200)
        let l0 = (try? await send("AT L0", timeoutMs: 1000)).map { !$0.contains("?") } ?? false
        let s0 = (try? await send("AT S0", timeoutMs: 1000)).map { !$0.contains("?") } ?? false
        _ = try? await send("AT H1", timeoutMs: 1200)

        // Protocol Lock with 0100 verification + auto-detect fallback
        var proto = preferredProtocol.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        if proto.isEmpty { proto = "6" }
        let spResp = (try? await send("AT SP \(proto)", timeoutMs: 1500)) ?? ""
        let probeResp = (try? await send("0100", timeoutMs: 2500)) ?? ""
        let probeFailed = spResp.contains("?") || spResp.contains("ERROR") || probeResp.isEmpty || OBDbDecoder.isUnsupportedResponse(probeResp)

        if probeFailed {
            let savedProto = proto
            _ = try? await send("AT SP 0", timeoutMs: 1200)
            let autoProbe = (try? await send("0100", timeoutMs: 5000)) ?? ""
            if !autoProbe.isEmpty && !OBDbDecoder.isUnsupportedResponse(autoProbe),
               let dpn = try? await send("AT DPN", timeoutMs: 1200) {
                let clean = dpn.replacingOccurrences(of: "[^A-Za-z0-9]", with: "", options: .regularExpression)
                if let last = clean.last, "123456789ABC".contains(last.uppercased()) {
                    proto = String(last).uppercased()
                }
                _ = try? await send("AT SP \(proto)", timeoutMs: 1200)
                logHandler?(.info, "[Protocol] Auto-detected Proto \(proto) (0100 OK)")
            } else {
                // Restore preferred protocol (e.g. EVs that do not answer Mode 0100)
                proto = savedProto
                _ = try? await send("AT SP \(proto)", timeoutMs: 1200)
            }
        }

        // Capability Probe
        let identity = (try? await send("ATI", timeoutMs: 1200))?.components(separatedBy: .newlines).first ?? "ELM327 Compatible"
        let desc = try? await send("AT@1", timeoutMs: 1000)
        let sti = try? await send("STI", timeoutMs: 1000)
        let isSTN = sti?.range(of: "STN\\d+", options: .regularExpression) != nil
        let at2 = (try? await send("AT AT2", timeoutMs: 1000))?.contains("OK") ?? false

        let elapsed = Int(Date().timeIntervalSince(start) * 1000)
        logHandler?(.info, "[Init Complete] \(identity) | STN: \(isSTN) | Proto: \(proto) | \(elapsed)ms")

        return AdapterCapabilities(
            identity: identity,
            deviceDescription: desc?.contains("?") == true ? nil : desc,
            isSTN: isSTN,
            protocolNumber: proto,
            supportsAT2: at2,
            supportsL0: l0,
            supportsS0: s0,
            totalInitTimeMs: elapsed
        )
    }

    private func acquireQueueSlot() async {
        if !isQueueBusy {
            isQueueBusy = true
            return
        }
        await withCheckedContinuation { cont in
            waiters.append(cont)
        }
    }

    private func releaseQueueSlot() {
        if let next = waiters.first {
            waiters.removeFirst()
            next.resume()
        } else {
            isQueueBusy = false
        }
    }

    private func handleIncomingChunk(_ chunk: String) {
        receiveBuffer += chunk
        guard let promptRange = receiveBuffer.range(of: ">") else { return }
        let raw = String(receiveBuffer[..<promptRange.lowerBound])
        receiveBuffer = String(receiveBuffer[promptRange.upperBound...])

        timeoutTask?.cancel()
        timeoutTask = nil

        guard let cont = pendingContinuation else { return }
        let sent = pendingCommand
        pendingContinuation = nil
        pendingCommand = nil

        var lines = raw.replacingOccurrences(of: "\r", with: "\n")
            .components(separatedBy: .newlines)
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }
        if let sent, !sent.isEmpty, let first = lines.first, first.uppercased() == sent.uppercased() {
            lines.removeFirst()
        }
        cont.resume(returning: lines.joined(separator: "\r"))
    }

    private func handleTimeout(cmd: String, timeoutMs: Int) {
        let err = NSError(domain: "CANopy.ELM", code: 6, userInfo: [NSLocalizedDescriptionKey: "Timeout (\(timeoutMs)ms) for \(cmd)"])
        cancelPending(error: err)
    }

    private func cancelPending(error: Error) {
        timeoutTask?.cancel()
        timeoutTask = nil
        if let cont = pendingContinuation {
            pendingContinuation = nil
            pendingCommand = nil
            cont.resume(throwing: error)
        }
    }
}
