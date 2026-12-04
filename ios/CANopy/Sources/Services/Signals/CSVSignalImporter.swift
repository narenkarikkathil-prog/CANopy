import Foundation

struct CSVImportResult: Sendable {
    let commands: [OBDCommand]
    let errors: [String]
}

enum CSVSignalImporter {
    static let requiredHeaders = [
        "VEHICLE_NAME", "COMMAND_NAME", "HEADER", "MODE_PID",
        "FORMULA", "UNITS", "MIN_VAL", "MAX_VAL",
    ]

    static func parse(csvText: String, fileName: String, csvId: String = UUID().uuidString) -> CSVImportResult {
        let rows = parseRows(csvText)
        guard let headerRow = rows.first else {
            return CSVImportResult(commands: [], errors: ["CSV file is empty."])
        }

        let normalized = headerRow.map { $0.uppercased().trimmingCharacters(in: .whitespaces) }
        var colIndex: [String: Int] = [:]
        for req in requiredHeaders {
            guard let idx = normalized.firstIndex(of: req) else {
                return CSVImportResult(commands: [], errors: ["Missing required column: \(req)"])
            }
            colIndex[req] = idx
        }

        var commands: [OBDCommand] = []
        var errors: [String] = []

        for (offset, row) in rows.dropFirst().enumerated() {
            let lineNum = offset + 2
            guard row.count >= requiredHeaders.count else {
                errors.append("Row \(lineNum): expected \(requiredHeaders.count) columns.")
                continue
            }
            let vehicle = row[colIndex["VEHICLE_NAME"]!]
            let name = row[colIndex["COMMAND_NAME"]!]
            let header = row[colIndex["HEADER"]!].uppercased()
            let pid = row[colIndex["MODE_PID"]!].uppercased().replacingOccurrences(of: " ", with: "")
            let formula = row[colIndex["FORMULA"]!]
            let units = row[colIndex["UNITS"]!]
            let minVal = Double(row[colIndex["MIN_VAL"]!]) ?? 0
            let maxVal = Double(row[colIndex["MAX_VAL"]!]) ?? 100

            guard !name.isEmpty, !pid.isEmpty else {
                errors.append("Row \(lineNum): COMMAND_NAME and MODE_PID cannot be empty.")
                continue
            }
            guard ELMClient.validateCommandSafety(pid).allowed else {
                errors.append("Row \(lineNum): blocked non-read-only service in \(pid).")
                continue
            }

            commands.append(OBDCommand(
                id: "csv_\(csvId)_\(offset)",
                vehicleName: vehicle.isEmpty ? "Custom" : vehicle,
                commandName: name,
                header: header.isEmpty ? "7E0" : header,
                modePid: pid,
                formula: formula.isEmpty ? "A" : formula,
                units: units,
                minVal: minVal,
                maxVal: maxVal,
                isCustom: true,
                sourceCsvId: csvId,
                sourceCsvName: fileName,
                category: "CSV Import"
            ))
        }
        return CSVImportResult(commands: commands, errors: errors)
    }

    private static func parseRows(_ text: String) -> [[String]] {
        let lines = text.replacingOccurrences(of: "\r\n", with: "\n")
            .replacingOccurrences(of: "\r", with: "\n")
            .components(separatedBy: "\n")
        return lines.compactMap { raw in
            let line = raw.trimmingCharacters(in: .whitespaces)
            guard !line.isEmpty else { return nil }
            var cells: [String] = []
            var current = ""
            var inQuotes = false
            for ch in line {
                if ch == "\"" {
                    inQuotes.toggle()
                } else if ch == "," && !inQuotes {
                    cells.append(current.trimmingCharacters(in: .whitespaces))
                    current = ""
                } else {
                    current.append(ch)
                }
            }
            cells.append(current.trimmingCharacters(in: .whitespaces))
            return cells
        }
    }
}
