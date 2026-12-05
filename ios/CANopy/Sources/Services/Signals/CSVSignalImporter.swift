import Foundation

struct CSVImportError: Identifiable, Hashable, Sendable {
    let id = UUID()
    let row: Int?
    let column: String?
    let message: String

    var formatted: String {
        switch (row, column) {
        case let (.some(r), .some(col)):
            return "Row \(r) (\(col)): \(message)"
        case let (.some(r), .none):
            return "Row \(r): \(message)"
        case let (.none, .some(col)):
            return "\(col): \(message)"
        case (.none, .none):
            return message
        }
    }
}

struct CSVImportResult: Sendable {
    let commands: [OBDCommand]
    let structuredErrors: [CSVImportError]

    var errors: [String] {
        structuredErrors.map(\.formatted)
    }

    init(commands: [OBDCommand], structuredErrors: [CSVImportError]) {
        self.commands = commands
        self.structuredErrors = structuredErrors
    }

    init(commands: [OBDCommand], errors: [String]) {
        self.commands = commands
        self.structuredErrors = errors.map { CSVImportError(row: nil, column: nil, message: $0) }
    }
}

enum CSVSignalImporter {
    static let requiredHeaders = [
        "VEHICLE_NAME", "COMMAND_NAME", "HEADER", "MODE_PID",
        "FORMULA", "UNITS", "MIN_VAL", "MAX_VAL",
    ]

    static func bundledTemplateURL() -> URL? {
        Bundle.main.url(forResource: "canopy_template", withExtension: "csv")
    }

    static func bundledTemplateText() -> String? {
        guard let url = bundledTemplateURL() else { return nil }
        return try? String(contentsOf: url, encoding: .utf8)
    }

    static func parse(csvText: String, fileName: String, csvId: String = UUID().uuidString) -> CSVImportResult {
        let rows = parseRows(csvText)
        guard let headerRow = rows.first else {
            return CSVImportResult(
                commands: [],
                structuredErrors: [CSVImportError(row: nil, column: nil, message: "CSV file is empty.")]
            )
        }

        let normalized = headerRow.map { $0.uppercased().trimmingCharacters(in: .whitespaces) }
        var colIndex: [String: Int] = [:]
        for req in requiredHeaders {
            guard let idx = normalized.firstIndex(of: req) else {
                return CSVImportResult(
                    commands: [],
                    structuredErrors: [CSVImportError(row: 1, column: req, message: "Missing required header column.")]
                )
            }
            colIndex[req] = idx
        }

        var commands: [OBDCommand] = []
        var errors: [CSVImportError] = []

        for (offset, row) in rows.dropFirst().enumerated() {
            let lineNum = offset + 2
            guard row.count >= requiredHeaders.count else {
                errors.append(CSVImportError(
                    row: lineNum,
                    column: nil,
                    message: "Expected \(requiredHeaders.count) columns, found \(row.count)."
                ))
                continue
            }

            let vehicle = row[colIndex["VEHICLE_NAME"]!]
            let name = row[colIndex["COMMAND_NAME"]!]
            let header = row[colIndex["HEADER"]!].uppercased()
            let pid = row[colIndex["MODE_PID"]!].uppercased().replacingOccurrences(of: " ", with: "")
            let formula = row[colIndex["FORMULA"]!]
            let units = row[colIndex["UNITS"]!]
            let minRaw = row[colIndex["MIN_VAL"]!]
            let maxRaw = row[colIndex["MAX_VAL"]!]

            if name.isEmpty {
                errors.append(CSVImportError(row: lineNum, column: "COMMAND_NAME", message: "Signal name cannot be empty."))
                continue
            }
            if pid.isEmpty {
                errors.append(CSVImportError(row: lineNum, column: "MODE_PID", message: "Mode/PID cannot be empty."))
                continue
            }
            let safety = ELMClient.validateCommandSafety(pid)
            if !safety.allowed {
                errors.append(CSVImportError(
                    row: lineNum,
                    column: "MODE_PID",
                    message: safety.reason ?? "Blocked non-read-only service in \(pid)."
                ))
                continue
            }

            let resolvedFormula = formula.isEmpty ? "A" : formula
            if FormulaEvaluator.evaluate(resolvedFormula, bytes: [1, 2, 3, 4, 5, 6, 7, 8]) == nil {
                errors.append(CSVImportError(
                    row: lineNum,
                    column: "FORMULA",
                    message: "Invalid formula '\(resolvedFormula)'. Use bytes A–Z and +, -, *, /, ( )."
                ))
                continue
            }

            let minVal: Double
            if minRaw.isEmpty {
                minVal = 0
            } else if let parsedMin = Double(minRaw) {
                minVal = parsedMin
            } else {
                errors.append(CSVImportError(row: lineNum, column: "MIN_VAL", message: "'\(minRaw)' is not a valid number."))
                continue
            }

            let maxVal: Double
            if maxRaw.isEmpty {
                maxVal = 100
            } else if let parsedMax = Double(maxRaw) {
                maxVal = parsedMax
            } else {
                errors.append(CSVImportError(row: lineNum, column: "MAX_VAL", message: "'\(maxRaw)' is not a valid number."))
                continue
            }

            commands.append(OBDCommand(
                id: "csv_\(csvId)_\(offset)",
                vehicleName: vehicle.isEmpty ? "Custom" : vehicle,
                commandName: name,
                header: header.isEmpty ? "7E0" : header,
                modePid: pid,
                formula: resolvedFormula,
                units: units,
                minVal: minVal,
                maxVal: maxVal,
                isCustom: true,
                sourceCsvId: csvId,
                sourceCsvName: fileName,
                category: "CSV Import"
            ))
        }
        return CSVImportResult(commands: commands, structuredErrors: errors)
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
