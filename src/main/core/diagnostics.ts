import type { DiagnosticsSnapshot, DtcEntry, ReadinessMonitor } from '../../shared/types';
import { extractDataBytes, isUnsupportedResponse } from '../../shared/obdDecoder';
import type { CommandSender } from './telemetryEngine';

const DTC_PREFIX = ['P', 'C', 'B', 'U'] as const;

const COMMON_DTC_DESCRIPTIONS: Record<string, string> = {
  P0133: 'O2 Sensor Circuit Slow Response (Bank 1 Sensor 1)',
  P0171: 'System Too Lean (Bank 1)',
  P0172: 'System Too Rich (Bank 1)',
  P0300: 'Random/Multiple Cylinder Misfire Detected',
  P0420: 'Catalyst System Efficiency Below Threshold (Bank 1)',
  P0442: 'Evaporative Emission System Leak Detected (Small Leak)',
  U0100: 'Lost Communication With ECM/PCM "A"',
};

export function parseDtcBytes(bytes: number[], category: DtcEntry['category']): DtcEntry[] {
  const dtcs: DtcEntry[] = [];
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const b1 = bytes[i];
    const b2 = bytes[i + 1];
    if (b1 === 0 && b2 === 0) continue;

    const prefix = DTC_PREFIX[(b1 >> 6) & 0x03];
    const d1 = (b1 >> 4) & 0x03;
    const d2 = b1 & 0x0f;
    const d3 = (b2 >> 4) & 0x0f;
    const d4 = b2 & 0x0f;
    const code = `${prefix}${d1}${d2.toString(16).toUpperCase()}${d3.toString(16).toUpperCase()}${d4.toString(16).toUpperCase()}`;

    dtcs.push({
      code,
      category,
      description: COMMON_DTC_DESCRIPTIONS[code] ?? 'Diagnostic Trouble Code',
    });
  }
  return dtcs;
}

export function parseReadinessMonitors(bytes: number[]): ReadinessMonitor[] {
  if (bytes.length < 4) return [];
  const b1 = bytes[1];
  const b2 = bytes[2];
  const b3 = bytes[3];

  const monitors: ReadinessMonitor[] = [
    { name: 'Misfire', supported: Boolean(b1 & 0x01), complete: !(b1 & 0x10) },
    { name: 'Fuel System', supported: Boolean(b1 & 0x02), complete: !(b1 & 0x20) },
    { name: 'Components', supported: Boolean(b1 & 0x04), complete: !(b1 & 0x40) },
    { name: 'Catalyst', supported: Boolean(b2 & 0x01), complete: !(b3 & 0x01) },
    { name: 'Heated Catalyst', supported: Boolean(b2 & 0x02), complete: !(b3 & 0x02) },
    { name: 'EVAP System', supported: Boolean(b2 & 0x04), complete: !(b3 & 0x04) },
    { name: 'Secondary Air', supported: Boolean(b2 & 0x08), complete: !(b3 & 0x08) },
    { name: 'O2 Sensor', supported: Boolean(b2 & 0x20), complete: !(b3 & 0x20) },
    { name: 'O2 Sensor Heater', supported: Boolean(b2 & 0x40), complete: !(b3 & 0x40) },
    { name: 'EGR / VVT', supported: Boolean(b2 & 0x80), complete: !(b3 & 0x80) },
  ];
  return monitors.filter((m) => m.supported);
}

export function parseSupportedPidBitmap(basePid: number, bytes: number[]): string[] {
  const supported: string[] = [];
  for (let byteIdx = 0; byteIdx < Math.min(4, bytes.length); byteIdx++) {
    const val = bytes[byteIdx];
    for (let bit = 7; bit >= 0; bit--) {
      if ((val >> bit) & 1) {
        const pidNum = basePid + byteIdx * 8 + (8 - bit);
        supported.push(`01${pidNum.toString(16).toUpperCase().padStart(2, '0')}`);
      }
    }
  }
  return supported;
}

export async function runFullDiagnostics(sender: CommandSender): Promise<DiagnosticsSnapshot> {
  let vin: string | null = null;
  try {
    const vinResp = await sender.sendCommand('0902', 2000);
    const vinBytes = extractDataBytes(vinResp, '0902');
    const asciiBytes = vinBytes.filter((b) => b >= 0x30 && b <= 0x5a);
    if (asciiBytes.length >= 10) {
      vin = String.fromCharCode(...asciiBytes).slice(0, 17);
    }
  } catch {
    vin = null;
  }

  const dtcs: DtcEntry[] = [];
  for (const [cmd, cat] of [
    ['03', 'stored'],
    ['07', 'pending'],
    ['0A', 'permanent'],
  ] as const) {
    try {
      const resp = await sender.sendCommand(cmd, 2000);
      if (!isUnsupportedResponse(resp)) {
        const bytes = extractDataBytes(resp, cmd);
        // Mode 03/07/0A: first byte may be count on some ECUs, or direct pairs
        const start = bytes.length % 2 === 1 ? 1 : 0;
        dtcs.push(...parseDtcBytes(bytes.slice(start), cat));
      }
    } catch {
      // ignore
    }
  }

  let readiness: ReadinessMonitor[] = [];
  try {
    const rResp = await sender.sendCommand('0101', 1500);
    const rBytes = extractDataBytes(rResp, '0101');
    readiness = parseReadinessMonitors(rBytes);
  } catch {
    // ignore
  }

  const supportedPids: string[] = [];
  for (const baseHex of ['00', '20', '40']) {
    try {
      const pResp = await sender.sendCommand(`01${baseHex}`, 1500);
      const pBytes = extractDataBytes(pResp, `01${baseHex}`);
      if (pBytes.length >= 4) {
        supportedPids.push(...parseSupportedPidBitmap(parseInt(baseHex, 16), pBytes));
      }
    } catch {
      // ignore
    }
  }

  return {
    vin,
    dtcs,
    freezeFrame: {},
    readiness,
    supportedPids,
    fetchedAt: Date.now(),
  };
}

export async function clearDtcsWithConfirmation(
  sender: CommandSender,
  confirmToken: string
): Promise<boolean> {
  if (confirmToken !== 'CONFIRM_CLEAR_DTCS') {
    throw new Error('Explicit safety confirmation required before clearing DTCs');
  }
  const resp = await sender.sendCommand('04', 2500);
  return !isUnsupportedResponse(resp);
}

export async function readUdsDataByIdentifier(
  sender: CommandSender,
  header: string,
  didHex: string
): Promise<string> {
  const cleanDid = didHex.replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
  if (cleanDid.length !== 4) {
    throw new Error('UDS DID must be a 4-digit hex identifier (e.g. F190)');
  }
  if (header.trim()) {
    await sender.sendCommand(`AT SH ${header.trim().toUpperCase()}`, 1000);
  }
  return sender.sendCommand(`22${cleanDid}`, 2000);
}
