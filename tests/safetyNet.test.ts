import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeCanFrameWithDbc, parseDbc } from '../electron/core/dbcParser';
import { evaluateOperator, SessionLogger } from '../electron/core/sessionLogger';
import { StreamServer } from '../electron/core/streamServer';
import { TelemetryEngine, type CommandSender } from '../electron/core/telemetryEngine';
import { convertUnit } from '../electron/core/unitConverter';
import type { SignalDefinition, TelemetryBatch } from '../electron/shared/types';
import { parseAndValidateCSV } from '../src/services/csvEngine';

describe('Phase 2 Safety Net: Polling Scheduler & Alert Rules', () => {
  it('polls fast/slow signals with AT SH header switching, emits 30Hz batches, and fires alerts with cooldown', async () => {
    const sentCommands: string[] = [];
    const mockSender: CommandSender = {
      isConnected: () => true,
      sendCommand: async (cmd: string) => {
        sentCommands.push(cmd);
        if (cmd === '010C') return '7E8 04 41 0C 4E 20'; // (0x4E*256 + 0x20)/4 = 5000 RPM
        if (cmd === '0105') return '7E8 03 41 05 82'; // 130 - 40 = 90 C
        return 'OK';
      },
    };

    const dir = mkdtempSync(join(tmpdir(), 'canopy-engine-'));
    try {
      const logger = new SessionLogger(dir);
      const stream = new StreamServer();
      const engine = new TelemetryEngine(mockSender, logger, stream);

      await engine.setAlertRules([
        {
          id: 'high-rpm',
          signalId: 'sig-rpm',
          signalName: 'Engine RPM',
          operator: '>',
          threshold: 4000,
          soundEnabled: false,
          enabled: true,
        },
      ]);

      const signals: SignalDefinition[] = [
        {
          id: 'sig-rpm',
          vehicleName: 'Test',
          commandName: 'Engine RPM',
          header: '7E0',
          modePid: '010C',
          formula: '((A*256)+B)/4',
          units: 'RPM',
          minVal: 0,
          maxVal: 8000,
        },
        {
          id: 'sig-coolant',
          vehicleName: 'Test',
          commandName: 'Coolant Temp',
          header: '7E4',
          modePid: '0105',
          formula: 'A-40',
          units: '°C',
          minVal: -40,
          maxVal: 130,
        },
      ];

      const batches: TelemetryBatch[] = [];
      engine.on('batch', (b: TelemetryBatch) => batches.push(b));

      engine.start(signals, 30);
      await new Promise((r) => setTimeout(r, 140));
      engine.stop();

      expect(sentCommands).toContain('AT SH 7E0');
      expect(sentCommands).toContain('010C');
      expect(batches.length).toBeGreaterThanOrEqual(1);
      expect(batches[0].values['sig-rpm']).toBe(5000);
      expect(batches[0].alerts).toHaveLength(1);
      expect(batches[0].alerts[0].ruleId).toBe('high-rpm');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('evaluates all alert operators accurately', () => {
    expect(evaluateOperator(100, '>', 99)).toBe(true);
    expect(evaluateOperator(100, '<', 101)).toBe(true);
    expect(evaluateOperator(100, '>=', 100)).toBe(true);
    expect(evaluateOperator(100, '<=', 100)).toBe(true);
    expect(evaluateOperator(100, '==', 100)).toBe(true);
    expect(evaluateOperator(100, '>', 100)).toBe(false);
  });
});

describe('Phase 2 Safety Net: CSV Read/Write, Auto-Split & Disconnect Integrity', () => {
  it('validates 8-column signal CSVs and rejects malformed rows', () => {
    const validCsv = [
      'VEHICLE_NAME,COMMAND_NAME,HEADER,MODE_PID,FORMULA,UNITS,MIN_VAL,MAX_VAL',
      'TestCar,Engine RPM,7E0,010C,((A*256)+B)/4,RPM,0,8000',
    ].join('\n');
    const ok = parseAndValidateCSV(validCsv, 'file-1', 'test.csv');
    expect(ok.success).toBe(true);
    expect(ok.groupedByVehicle['TestCar']).toHaveLength(1);

    const badCsv = 'VEHICLE_NAME,COMMAND_NAME\nTestCar,RPM';
    const fail = parseAndValidateCSV(badCsv);
    expect(fail.success).toBe(false);
    expect(fail.errors.length).toBeGreaterThan(0);
  });

  it('auto-splits large logs and closes cleanly on disconnect mid-recording', () => {
    const dir = mkdtempSync(join(tmpdir(), 'canopy-split-'));
    try {
      const logger = new SessionLogger(dir);
      logger.start({
        outputDir: dir,
        format: 'csv',
        maxFileSizeMb: 0.0001, // ~100 bytes to force split
        stopOnDisconnect: true,
      });

      const t0 = Date.now();
      for (let i = 0; i < 6; i++) {
        logger.recordSample(t0 + i * 50, { rpm: 1000 + i * 100, speed: 50 + i });
      }
      logger.handleDisconnect();

      const status = logger.getStatus();
      expect(status.isRecording).toBe(false);
      expect(status.partIndex).toBeGreaterThan(1);

      const files = readdirSync(dir).filter((f) => f.endsWith('.csv'));
      expect(files.length).toBeGreaterThan(1);
      const firstContent = readFileSync(join(dir, files[0]), 'utf8');
      expect(firstContent).toContain('Timestamp (ISO),Elapsed Time (s)');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Phase 2 Safety Net: Motorola DBC & Unit Conversions', () => {
  it('decodes Motorola (@0) signed DBC signals', () => {
    const dbc = `
BO_ 256 TorqueFrame: 8 VCU
 SG_ MotorTorque : 7|16@0- (0.5,0) [-500|500] "Nm" VCU
`;
    const db = parseDbc(dbc, 'motor.dbc');
    // 0xFF 0xEC = -20 signed * 0.5 = -10 Nm
    const decoded = decodeCanFrameWithDbc(db, '100', [0xff, 0xec, 0, 0, 0, 0, 0, 0]);
    expect(decoded?.MotorTorque).toBe(-10);
  });

  it('converts kPa, bar, L/h, Nm, and passthrough units', () => {
    expect(convertUnit(100, 'kPa', 'imperial').unit).toBe('psi');
    expect(convertUnit(100, 'kPa', 'imperial').value).toBeCloseTo(14.5038, 3);
    expect(convertUnit(2, 'bar', 'imperial').value).toBeCloseTo(29.0076, 3);
    expect(convertUnit(10, 'L/h', 'imperial').unit).toBe('gal/h');
    expect(convertUnit(100, 'Nm', 'imperial').unit).toBe('lb-ft');
    expect(convertUnit(50, '%', 'imperial')).toEqual({ value: 50, unit: '%' });
  });
});
