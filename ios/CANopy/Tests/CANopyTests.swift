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
}
