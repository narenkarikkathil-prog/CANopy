import XCTest
@testable import CANopy

final class CANopyTests: XCTestCase {
    func testFormulaEvaluatorRPM() {
        // 0x1A 0xF8 = 6904 -> 6904 / 4 = 1726 RPM
        let val = FormulaEvaluator.evaluate("((A*256)+B)/4", bytes: [0x1A, 0xF8])
        XCTAssertEqual(val, 1726.0)
    }

    func testFormulaEvaluatorDivisionByZero() {
        XCTAssertNil(FormulaEvaluator.evaluate("A/0", bytes: [10]))
    }

    func testOBDbDecoderExtractAndDecode() {
        let bytes = OBDbDecoder.extractDataBytes(from: "7E8 04 41 0C 1A F8", modePid: "010C")
        XCTAssertEqual(bytes, [0x1A, 0xF8])

        let fmt = OBDbSignalFormat(bix: 0, len: 16, blsb: false, sign: false, min: 0, max: 8000, add: 0, mul: 1, div: 4, unit: "rpm", map: nil)
        let rpm = OBDbDecoder.decode(format: fmt, bytes: bytes ?? [])
        XCTAssertEqual(rpm, 1726.0)
    }

    func testOBDbDecoderUnspacedATS0AndMultiFrame() {
        // Unspaced Mode 01 (AT S0 + AT H1)
        let rpmBytes = OBDbDecoder.extractDataBytes(from: "7E804410C1AF8", modePid: "010C")
        XCTAssertEqual(rpmBytes, [0x1A, 0xF8])

        // Unspaced Mode 22 with CAN padding bytes
        let socBytes = OBDbDecoder.extractDataBytes(from: "7EC0562480103E80000", modePid: "224801")
        XCTAssertEqual(socBytes, [0x03, 0xE8])

        // Multi-frame ISO-TP Mode 22 (AT S0 + AT H1)
        let multiFrame = "SEARCHING...\r7EC100B624801112233\r7EC21445566778899AA"
        let multiBytes = OBDbDecoder.extractDataBytes(from: multiFrame, modePid: "224801")
        XCTAssertEqual(multiBytes, [0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88])

        // 29-bit CAN header unspaced
        let extBytes = OBDbDecoder.extractDataBytes(from: "18DAF11004410C1AF8", modePid: "010C")
        XCTAssertEqual(extBytes, [0x1A, 0xF8])

        // Headerless unspaced
        let rawBytes = OBDbDecoder.extractDataBytes(from: "410C1AF8", modePid: "010C")
        XCTAssertEqual(rawBytes, [0x1A, 0xF8])

        // Batch Mode 01 payload extraction
        let batchPayloads = OBDbDecoder.extractPayloads(from: "7E806410C1AF80D32")
        XCTAssertEqual(batchPayloads.first, ["41", "0C", "1A", "F8", "0D", "32"])
    }

    func testSafetyAllowlistBlocksWriteServices() {
        XCTAssertTrue(ELMClient.validateCommandSafety("010C").allowed)
        XCTAssertTrue(ELMClient.validateCommandSafety("224801").allowed)
        XCTAssertTrue(ELMClient.validateCommandSafety("AT RV").allowed)
        XCTAssertFalse(ELMClient.validateCommandSafety("14").allowed)
        XCTAssertFalse(ELMClient.validateCommandSafety("2E F1 90").allowed)
    }

    func testCSVImporter() {
        let csv = """
        VEHICLE_NAME,COMMAND_NAME,HEADER,MODE_PID,FORMULA,UNITS,MIN_VAL,MAX_VAL
        Mach-E,HV SoC,7E4,224801,((A*256)+B)/500,%,0,100
        """
        let result = CSVSignalImporter.parse(csvText: csv, fileName: "test.csv")
        XCTAssertEqual(result.commands.count, 1)
        XCTAssertEqual(result.commands.first?.commandName, "HV SoC")
        XCTAssertTrue(result.errors.isEmpty)
    }

    func testBundledCSVTemplateImportsWithoutErrors() throws {
        let templateURL = try XCTUnwrap(
            CSVSignalImporter.bundledTemplateURL(),
            "Bundled canopy_template.csv must exist in app bundle"
        )
        let csvText = try String(contentsOf: templateURL, encoding: .utf8)
        let result = CSVSignalImporter.parse(csvText: csvText, fileName: "canopy_template.csv")

        XCTAssertTrue(result.structuredErrors.isEmpty, "Bundled template errors: \(result.errors)")
        XCTAssertTrue(result.errors.isEmpty)
        XCTAssertGreaterThanOrEqual(result.commands.count, 3)

        for cmd in result.commands {
            let evaluated = FormulaEvaluator.evaluate(cmd.formula, bytes: [0x12, 0x34, 0x56, 0x78])
            XCTAssertNotNil(evaluated, "Formula failed for \(cmd.commandName): \(cmd.formula)")
            XCTAssertTrue(ELMClient.validateCommandSafety(cmd.modePid).allowed)
        }
    }

    func testCSVImporterStructuredRowAndColumnErrors() {
        let csv = """
        VEHICLE_NAME,COMMAND_NAME,HEADER,MODE_PID,FORMULA,UNITS,MIN_VAL,MAX_VAL
        Mach-E,,7E0,010C,A,RPM,0,8000
        Mach-E,Clear DTC,7E0,14,A,,0,1
        Mach-E,Bad Formula,7E0,010C,signed(A),RPM,0,8000
        Mach-E,Bad Min,7E0,010C,A,RPM,abc,8000
        """
        let result = CSVSignalImporter.parse(csvText: csv, fileName: "bad.csv")
        XCTAssertTrue(result.commands.isEmpty)
        XCTAssertEqual(result.structuredErrors.count, 4)
        XCTAssertEqual(result.structuredErrors[0].row, 2)
        XCTAssertEqual(result.structuredErrors[0].column, "COMMAND_NAME")
        XCTAssertEqual(result.structuredErrors[1].row, 3)
        XCTAssertEqual(result.structuredErrors[1].column, "MODE_PID")
        XCTAssertEqual(result.structuredErrors[2].row, 4)
        XCTAssertEqual(result.structuredErrors[2].column, "FORMULA")
        XCTAssertEqual(result.structuredErrors[3].row, 5)
        XCTAssertEqual(result.structuredErrors[3].column, "MIN_VAL")
    }
}
