import Foundation

enum OBDbDecoder {
    static func isUnsupportedResponse(_ response: String) -> Bool {
        let upper = response.uppercased()
        if upper.contains("NO DATA")
            || upper.contains("UNABLE TO CONNECT")
            || upper.contains("ERROR")
            || upper.contains("STOPPED")
            || upper.contains("BUFFER FULL")
            || upper.contains("?") {
            return true
        }
        return upper.range(of: "(?:\\b|7E[0-9A-F])7F\\s*[0-9A-F]{2}\\s*(11|12|31)", options: .regularExpression) != nil
    }

    /// Tokenizes a single response line into an optional CAN header (11-bit 3-hex or 29-bit 8-hex)
    /// and an array of 2-character uppercase hex byte strings.
    /// Supports both spaced (`7E8 04 41 0C 1A F8`) and unspaced (`7E804410C1AF8` from `AT S0`) formats.
    static func tokenizeLine(_ line: String) -> (header: String?, bytes: [String])? {
        let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return nil }

        let spacedTokens = trimmed.split(whereSeparator: { $0.isWhitespace })
            .map { String($0).uppercased() }

        // Spaced format: every token is a 2-3 char hex token (or an 8-char 29-bit CAN header)
        if spacedTokens.count >= 2 {
            let validSpaced = spacedTokens.allSatisfy {
                $0.range(of: "^[0-9A-F]{2,3}$|^[0-9A-F]{8}$", options: .regularExpression) != nil
            }
            if validSpaced {
                var bytes = spacedTokens
                var header: String?
                if let first = bytes.first, first.count == 3 || first.count == 8 {
                    header = bytes.removeFirst()
                }
                guard bytes.allSatisfy({ $0.count == 2 }) else { return nil }
                return (header, bytes)
            }
        }

        // Unspaced format (AT S0) or single-token hex string
        let upper = trimmed.uppercased()
        guard upper.range(of: "^[0-9A-F]+$", options: .regularExpression) != nil,
              upper.count >= 4 else {
            return nil
        }

        var header: String?
        var payloadHex = upper

        if upper.count % 2 == 1, upper.count >= 5 {
            // Odd hex length = 3-char 11-bit CAN header (e.g. 7E8, 7EC) + N*2 byte chars
            header = String(upper.prefix(3))
            payloadHex = String(upper.dropFirst(3))
        } else if upper.count >= 12,
                  (upper.hasPrefix("18DA") || upper.hasPrefix("18DB")) {
            // 29-bit CAN physical/functional response header (8 hex chars) + N*2 byte chars
            header = String(upper.prefix(8))
            payloadHex = String(upper.dropFirst(8))
        }

        var bytes: [String] = []
        bytes.reserveCapacity(payloadHex.count / 2)
        var idx = payloadHex.startIndex
        while idx < payloadHex.endIndex {
            let next = payloadHex.index(idx, offsetBy: 2, limitedBy: payloadHex.endIndex) ?? payloadHex.endIndex
            let pair = String(payloadHex[idx..<next])
            if pair.count == 2 {
                bytes.append(pair)
            }
            idx = next
        }
        return bytes.isEmpty ? nil : (header, bytes)
    }

    /// Reassembles ISO-TP single-frame and multi-frame responses (grouped by CAN header)
    /// into clean OBD payload byte arrays (with CAN headers, PCI bytes, and CAN padding stripped).
    static func extractPayloads(from response: String) -> [[String]] {
        let lines = response
            .replacingOccurrences(of: "\r", with: "\n")
            .components(separatedBy: .newlines)
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }

        struct MultiFrameAssembly {
            let totalLength: Int
            var bytes: [String]
        }

        var completed: [[String]] = []
        var inProgress: [String: MultiFrameAssembly] = [:]

        for line in lines {
            guard let (header, bytes) = tokenizeLine(line), !bytes.isEmpty else { continue }
            let frameKey = header ?? "_NO_HDR_"
            let pci = bytes[0]

            if header != nil || (pci.hasPrefix("0") && bytes.count >= 2 && ["41", "42", "49", "59", "61", "62"].contains(bytes[1])) {
                if pci.hasPrefix("0"), let len = Int(pci, radix: 16), len >= 1, len <= 7 {
                    // ISO-TP Single Frame: 0L <payload...>
                    let end = min(1 + len, bytes.count)
                    completed.append(Array(bytes[1..<end]))
                    continue
                }
                if pci.hasPrefix("1"), bytes.count >= 2,
                   let pciVal = Int(pci, radix: 16),
                   let lenLow = Int(bytes[1], radix: 16) {
                    // ISO-TP First Frame: 1H LL <payload...>
                    let totalLen = ((pciVal & 0x0F) << 8) | lenLow
                    let initialPayload = Array(bytes.dropFirst(2))
                    if initialPayload.count >= totalLen {
                        completed.append(Array(initialPayload.prefix(totalLen)))
                    } else {
                        inProgress[frameKey] = MultiFrameAssembly(totalLength: totalLen, bytes: initialPayload)
                    }
                    continue
                }
                if pci.hasPrefix("2"), var assembly = inProgress[frameKey] {
                    // ISO-TP Consecutive Frame: 2N <payload...>
                    assembly.bytes.append(contentsOf: bytes.dropFirst(1))
                    if assembly.bytes.count >= assembly.totalLength {
                        completed.append(Array(assembly.bytes.prefix(assembly.totalLength)))
                        inProgress.removeValue(forKey: frameKey)
                    } else {
                        inProgress[frameKey] = assembly
                    }
                    continue
                }
            }

            // Raw / unframed payload (e.g. AT H0 with AT CAF1)
            completed.append(bytes)
        }

        // Flush any partial multi-frame assemblies if no more frames arrived
        for assembly in inProgress.values where !assembly.bytes.isEmpty {
            completed.append(assembly.bytes)
        }

        return completed
    }

    static func extractDataBytes(from response: String, modePid: String) -> [Int]? {
        let cleanPid = modePid.replacingOccurrences(of: " ", with: "").uppercased()
        guard cleanPid.count >= 2 else { return nil }
        let service = String(cleanPid.prefix(2))
        let expectedEcho = String(format: "%02X", (Int(service, radix: 16) ?? 0) + 0x40)
        let pidTail = String(cleanPid.dropFirst(2))
        let pidByteCount = pidTail.count / 2

        var expectedPidBytes: [String] = []
        var idx = pidTail.startIndex
        while idx < pidTail.endIndex {
            let next = pidTail.index(idx, offsetBy: 2, limitedBy: pidTail.endIndex) ?? pidTail.endIndex
            let pair = String(pidTail[idx..<next])
            if pair.count == 2 { expectedPidBytes.append(pair) }
            idx = next
        }

        let payloads = extractPayloads(from: response)
        for tokens in payloads {
            guard let echoIdx = tokens.firstIndex(of: expectedEcho) else { continue }
            var dataStart = echoIdx + 1

            if pidByteCount > 0 {
                guard dataStart + pidByteCount <= tokens.count else { continue }
                let echoedPid = Array(tokens[dataStart..<(dataStart + pidByteCount)])
                if echoedPid != expectedPidBytes {
                    continue
                }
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
        case "ampereHours": return "Ah"
        case "percent": return "%"
        case "watts": return "W"
        case "kilowatts": return "kW"
        case "kilowattHours": return "kWh"
        case "kilopascals", "kilopascal": return "kPa"
        case "bars", "bar": return "bar"
        case "psi": return "psi"
        case "newtonMeters": return "Nm"
        case "kilometers": return "km"
        case "miles": return "mi"
        case "millimeters": return "mm"
        case "liters": return "L"
        case "gallons": return "gal"
        case "litersPerHour": return "L/h"
        case "gramsPerSecond": return "g/s"
        case "kilogramsPerHour": return "kg/h"
        case "metersPerSecondSquared": return "m/s²"
        case "gravity": return "g"
        case "hertz": return "Hz"
        case "degrees": return "°"
        case "seconds": return "s"
        case "milliseconds": return "ms"
        case "minutes": return "min"
        case "hours": return "h"
        case "milliohms": return "mΩ"
        case "megaohms": return "MΩ"
        case "scalar", "unknown", "hex", "noyes", "yesno", "offon", "onoff": return ""
        default: return raw ?? ""
        }
    }
}
