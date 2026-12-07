import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeCanFrameWithDbc, parseDbc } from '../src/shared/dbcParser';
import {
  parseDtcBytes,
  parseReadinessMonitors,
  parseSupportedPidBitmap,
} from '../src/main/core/diagnostics';
import {
  decodeObdbFmt,
  evaluateFormula,
  extractDataBytes,
  isReadOnlyModePid,
} from '../src/shared/obdDecoder';
import { SessionLogger } from '../src/main/core/sessionLogger';
import { convertUnit } from '../src/shared/unitConverter';

describe('OBD Decoder & Safety Allowlist', () => {
  it('evaluates RPN formulas and signed two-complement values', () => {
    expect(evaluateFormula('((A*256)+B)/4', [0x1a, 0xf8])).toBe(1726);
    expect(evaluateFormula('A-40', [128])).toBe(88);
    expect(evaluateFormula('signed(A*256+B)*0.1', [0xff, 0xf6])).toBeCloseTo(-1, 5);
  });

  it('extracts bytes from spaced, unspaced AT S0, 29-bit, and ISO-TP multi-frame responses', () => {
    expect(extractDataBytes('7E8 04 41 0C 1A F8', '010C')).toEqual([0x1a, 0xf8]);
    expect(extractDataBytes('7E804410C1AF8', '010C')).toEqual([0x1a, 0xf8]);
    expect(extractDataBytes('18DAF11004410C1AF8', '010C')).toEqual([0x1a, 0xf8]);
    const vinMulti = ['7E81014490201314641', '7E82136503843463548', '7E82235313233343536'].join('\n');
    const vinBytes = extractDataBytes(vinMulti, '0902');
    expect(String.fromCharCode(...vinBytes.slice(1))).toBe('1FA6P8CF5H5123456');
    expect(extractDataBytes('NO DATA', '010C')).toEqual([]);
  });

  it('decodes OBDb bit-level format specs', () => {
    const val = decodeObdbFmt({ bix: 0, len: 16, mul: 1, div: 4, add: 0 }, [0x1a, 0xf8]);
    expect(val).toBe(1726);
  });

  it('enforces read-only service allowlist', () => {
    expect(isReadOnlyModePid('010C')).toBe(true);
    expect(isReadOnlyModePid('22F190')).toBe(true);
    expect(isReadOnlyModePid('2EF190')).toBe(false);
    expect(isReadOnlyModePid('3101')).toBe(false);
    expect(isReadOnlyModePid('14')).toBe(false);
  });
});

describe('DBC Parser & Frame Decoder', () => {
  const sampleDbc = `
BO_ 513 EngineData: 8 ECM
 SG_ EngineRPM : 0|16@1+ (0.25,0) [0|8000] "rpm" Vector__XXX
 SG_ VehicleSpeed : 16|8@1+ (1,0) [0|255] "km/h" Vector__XXX
`;

  it('parses DBC messages and decodes raw CAN frames', () => {
    const db = parseDbc(sampleDbc, 'test.dbc');
    expect(db.messages).toHaveLength(1);
    expect(db.messages[0].idHex).toBe('201');

    // RPM = 2000 -> raw = 8000 = 0x1F40 (little-endian: 0x40, 0x1F); Speed = 85 = 0x55
    const decoded = decodeCanFrameWithDbc(db, '201', [0x40, 0x1f, 0x55, 0, 0, 0, 0, 0]);
    expect(decoded).toEqual({
      EngineRPM: 2000,
      VehicleSpeed: 85,
    });
  });
});

describe('Unit Converter & Diagnostics Parsers', () => {
  it('converts metric <-> imperial units', () => {
    const mph = convertUnit(100, 'km/h', 'imperial');
    expect(mph.unit).toBe('mph');
    expect(mph.value).toBeCloseTo(62.137, 2);

    const fahr = convertUnit(100, '°C', 'imperial');
    expect(fahr.unit).toBe('°F');
    expect(fahr.value).toBeCloseTo(212, 2);
  });

  it('parses DTC codes, readiness monitors, and supported PID bitmaps', () => {
    expect(parseDtcBytes([0x01, 0x33, 0xc1, 0x00], 'stored').map((d) => d.code)).toEqual([
      'P0133',
      'U0100',
    ]);
    const monitors = parseReadinessMonitors([0x00, 0x07, 0x01, 0x00]);
    expect(monitors.length).toBeGreaterThanOrEqual(3);
    expect(parseSupportedPidBitmap(0x00, [0x80, 0x00, 0x00, 0x01])).toEqual(['0101', '0120']);
  });
});

describe('Crash-Safe SessionLogger', () => {
  it('writes incremental CSV samples and markers to disk', () => {
    const dir = mkdtempSync(join(tmpdir(), 'canopy-log-'));
    try {
      const logger = new SessionLogger(dir);
      const status = logger.start({ outputDir: dir, format: 'csv' });
      expect(status.isRecording).toBe(true);

      const t0 = Date.now();
      logger.recordSample(t0, { rpm: 1500, speed: 45 });
      logger.addMarker('WOT Pull');
      logger.recordSample(t0 + 100, { rpm: 4200, speed: 80 });
      const finalStatus = logger.stop();

      expect(finalStatus.sampleCount).toBe(2);
      expect(finalStatus.currentFilePath).toBeTruthy();

      const csv = readFileSync(finalStatus.currentFilePath!, 'utf8');
      expect(csv).toContain('Timestamp (ISO),Elapsed Time (s),Timestamp (ms),Marker,rpm,speed');
      expect(csv).toContain('1500,45');
      expect(csv).toContain('WOT Pull');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
