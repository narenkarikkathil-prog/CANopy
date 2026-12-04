import Foundation

enum OBDbDecoder {
    static func isUnsupportedResponse(_ response: String) -> Bool {
        let upper = response.uppercased()
        if upper.contains("NO DATA") || upper.contains("UNABLE TO CONNECT") || upper.contains("ERROR") || upper.contains("?") {
            return true
        }
        return upper.range(of: "\\b7F\\s+[0-9A-F]{2}\\s+(11|12|31)\\b", options: .regularExpression) != nil
    }

    static func extractDataBytes(from response: String, modePid: String) -> [Int]? {
        let cleanPid = modePid.replacingOccurrences(of: " ", with: "").uppercased()
        guard cleanPid.count >= 2 else { return nil }
        let service = String(cleanPid.prefix(2))
        let expectedEcho = String(format: "%02X", (Int(service, radix: 16) ?? 0) + 0x40)
        let pidTail = String(cleanPid.dropFirst(2))

        let lines = response
            .replacingOccurrences(of: "\r", with: "\n")
            .components(separatedBy: .newlines)
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }

        for line in lines {
            var tokens = line.split(whereSeparator: { $0.isWhitespace })
                .map { String($0).uppercased() }
                .filter { $0.range(of: "^[0-9A-F]{2,3}$", options: .regularExpression) != nil }

            // Strip 3-char CAN header (e.g. 7E8, 7EC)
            if let first = tokens.first, first.count == 3 {
                tokens.removeFirst()
            }
            // Strip ISO-TP single-frame PCI byte if next token is expectedEcho
            if tokens.count >= 2, tokens[1] == expectedEcho {
                tokens.removeFirst()
            }
            guard let echoIdx = tokens.firstIndex(of: expectedEcho) else { continue }
            var dataStart = echoIdx + 1

            let pidByteCount = pidTail.count / 2
            if pidByteCount > 0 && dataStart + pidByteCount <= tokens.count {
                dataStart += pidByteCount
            }
            guard dataStart < tokens.count else { continue }
            return tokens[dataStart...].compactMap { Int($0, radix: 16) }
        }
        return nil
    }

    static func decode(format: OBDbSignalFormat, bytes: [Int]) -> Double? {
        guard !bytes.isEmpty else { return nil }
        let bix = format.bix ?? 0
        let len = format.len
        guard len > 0 else { return nil }

        var raw = extractBits(bytes: bytes, bitOffset: bix, bitLength: len, lsbFirst: format.blsb ?? false)
        if format.sign == true {
            raw = twosComplement(raw, bits: len)
        }

        let mul = format.mul ?? 1.0
        let div = (format.div ?? 1.0) == 0 ? 1.0 : (format.div ?? 1.0)
        let add = format.add ?? 0.0
        var value = (Double(raw) * mul) / div + add

        if let minV = format.min, let maxV = format.max, maxV > minV {
            value = Swift.max(minV, Swift.min(value, maxV))
        }
        return value.isFinite ? value : nil
    }

    static func extractBits(bytes: [Int], bitOffset: Int, bitLength: Int, lsbFirst: Bool) -> Int {
        if lsbFirst && bitLength % 8 == 0 && bitOffset % 8 == 0 {
            let startByte = bitOffset / 8
            let byteCount = bitLength / 8
            var result = 0
            for i in 0..<byteCount where startByte + i < bytes.count {
                result |= (bytes[startByte + i] & 0xFF) << (i * 8)
            }
            return result
        }

        var result = 0
        for i in 0..<bitLength {
            let totalBit = bitOffset + i
            let byteIdx = totalBit / 8
            let bitInByte = 7 - (totalBit % 8)
            let bit = byteIdx < bytes.count ? ((bytes[byteIdx] >> bitInByte) & 1) : 0
            result = (result << 1) | bit
        }
        return result
    }

    static func twosComplement(_ value: Int, bits: Int) -> Int {
        guard bits > 0, bits < 63 else { return value }
        let signBit = 1 << (bits - 1)
        return (value & signBit) != 0 ? value - (1 << bits) : value
    }

    static func formatUnit(_ raw: String?) -> String {
        switch raw {
        case "celsius": return "°C"
        case "fahrenheit": return "°F"
        case "kilometersPerHour": return "km/h"
        case "milesPerHour": return "mph"
        case "revolutionsPerMinute", "rpm": return "RPM"
        case "volts": return "V"
        case "millivolts": return "mV"
        case "kilovolts": return "kV"
        case "amps": return "A"
        case "milliamps": return "mA"
        case "percent": return "%"
        case "kilowatts": return "kW"
        case "kilowattHours": return "kWh"
        case "kilopascals": return "kPa"
        default: return raw ?? ""
        }
    }
}
