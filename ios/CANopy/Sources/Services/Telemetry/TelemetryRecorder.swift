import Foundation

actor TelemetryRecorder {
    private(set) var isRecording = false
    private(set) var fileURL: URL?
    private(set) var sampleCount = 0
    private(set) var startedAt: Date?

    private var fileHandle: FileHandle?
    private var channelOrder: [OBDCommand] = []
    private var isoFormatter: ISO8601DateFormatter = {
        let fmt = ISO8601DateFormatter()
        fmt.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return fmt
    }()

    func start(channels: [OBDCommand]) throws -> URL {
        awaitStopIfNeeded()
        let cacheDir = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first!
        let dateTag = ISO8601DateFormatter().string(from: Date()).replacingOccurrences(of: ":", with: "-")
        let url = cacheDir.appendingPathComponent("CANopy_\(dateTag).csv")

        channelOrder = channels
        let channelHeaders = channels.map { cmd in
            var label = cmd.commandName
            if !cmd.modePid.isEmpty { label += " (\(cmd.modePid))" }
            if !cmd.units.isEmpty { label += " [\(cmd.units)]" }
            return escapeCSV(label)
        }

        let headerLine = (["Timestamp (ISO)", "Elapsed Time (s)", "Timestamp (ms)", "Triggered Signal"] + channelHeaders)
            .joined(separator: ",") + "\r\n"

        FileManager.default.createFile(atPath: url.path, contents: headerLine.data(using: .utf8))
        let handle = try FileHandle(forWritingTo: url)
        try handle.seekToEnd()

        fileHandle = handle
        fileURL = url
        sampleCount = 0
        startedAt = Date()
        isRecording = true
        return url
    }

    func appendSample(command: OBDCommand, snapshot: [String: Double]) {
        guard isRecording, let fileHandle, let startedAt else { return }
        let now = Date()
        let elapsed = now.timeIntervalSince(startedAt)
        let epochMs = Int64(now.timeIntervalSince1970 * 1000)

        var cols: [String] = [
            escapeCSV(isoFormatter.string(from: now)),
            formatNumber(elapsed),
            "\(epochMs)",
            escapeCSV(command.commandName),
        ]

        for ch in channelOrder {
            if let val = snapshot[ch.id] {
                cols.append(formatNumber(val))
            } else {
                cols.append("")
            }
        }

        let row = cols.joined(separator: ",") + "\r\n"
        if let data = row.data(using: .utf8) {
            try? fileHandle.write(contentsOf: data)
            try? fileHandle.synchronize()
            sampleCount += 1
        }
    }

    func stop() -> URL? {
        let finishedURL = fileURL
        awaitStopIfNeeded()
        return finishedURL
    }

    private func awaitStopIfNeeded() {
        try? fileHandle?.synchronize()
        try? fileHandle?.close()
        fileHandle = nil
        isRecording = false
    }

    private func escapeCSV(_ value: String) -> String {
        if value.contains(",") || value.contains("\"") || value.contains("\n") || value.contains("\r") {
            return "\"\(value.replacingOccurrences(of: "\"", with: "\"\""))\""
        }
        return value
    }

    private func formatNumber(_ value: Double) -> String {
        guard value.isFinite else { return "" }
        if value.rounded() == value { return String(format: "%.0f", value) }
        return String(format: "%.4f", value)
            .replacingOccurrences(of: "0+$", with: "", options: .regularExpression)
            .replacingOccurrences(of: "\\.$", with: "", options: .regularExpression)
    }
}
