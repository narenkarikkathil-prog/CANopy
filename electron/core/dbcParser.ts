import type { DbcDatabase, DbcMessage, DbcSignal } from '../shared/types';

const BO_REGEX = /^BO_\s+(\d+)\s+([A-Za-z0-9_]+)\s*:\s*(\d+)\s+([A-Za-z0-9_]+)/;
const SG_REGEX =
  /^\s*SG_\s+([A-Za-z0-9_]+)(?:\s+[Mm]\d*)?\s*:\s*(\d+)\|(\d+)@([01])([+-])\s*\(([^,]+),([^)]+)\)\s*\[([^|]+)\|([^\]]+)\]\s*"([^"]*)"/;

export function parseDbc(dbcText: string, fileName = 'imported.dbc'): DbcDatabase {
  const messages: DbcMessage[] = [];
  let currentMsg: DbcMessage | null = null;

  const lines = dbcText.replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    const boMatch = line.match(BO_REGEX);
    if (boMatch) {
      const rawId = parseInt(boMatch[1], 10);
      // Mask out extended-frame bit (bit 31: 0x80000000) for display ID
      const canId = rawId & 0x1fffffff;
      currentMsg = {
        id: canId,
        idHex: canId.toString(16).toUpperCase().padStart(3, '0'),
        name: boMatch[2],
        dlc: parseInt(boMatch[3], 10),
        sender: boMatch[4],
        signals: [],
      };
      messages.push(currentMsg);
      continue;
    }

    if (currentMsg) {
      const sgMatch = line.match(SG_REGEX);
      if (sgMatch) {
        const sig: DbcSignal = {
          name: sgMatch[1],
          startBit: parseInt(sgMatch[2], 10),
          length: parseInt(sgMatch[3], 10),
          littleEndian: sgMatch[4] === '1',
          signed: sgMatch[5] === '-',
          scale: parseFloat(sgMatch[6]),
          offset: parseFloat(sgMatch[7]),
          min: parseFloat(sgMatch[8]),
          max: parseFloat(sgMatch[9]),
          unit: sgMatch[10],
        };
        currentMsg.signals.push(sig);
      }
    }
  }

  return { fileName, messages };
}

/**
 * Extracts and scales a DBC signal from a CAN data payload (up to 8 bytes).
 * Supports both Intel (@1 little-endian) and Motorola (@0 big-endian) bit numbering.
 */
export function decodeDbcSignal(sig: DbcSignal, data: number[]): number {
  let raw = 0;

  if (sig.littleEndian) {
    for (let i = 0; i < sig.length; i++) {
      const bitPos = sig.startBit + i;
      const byteIdx = Math.floor(bitPos / 8);
      const bitInByte = bitPos % 8;
      const bit = ((data[byteIdx] ?? 0) >> bitInByte) & 1;
      raw += bit * Math.pow(2, i);
    }
  } else {
    // Motorola (DBC sawtooth bit numbering): startBit is MSB
    let byteIdx = Math.floor(sig.startBit / 8);
    let bitInByte = sig.startBit % 8;
    for (let i = 0; i < sig.length; i++) {
      const bit = ((data[byteIdx] ?? 0) >> bitInByte) & 1;
      raw = raw * 2 + bit;
      if (bitInByte === 0) {
        byteIdx += 1;
        bitInByte = 7;
      } else {
        bitInByte -= 1;
      }
    }
  }

  if (sig.signed && sig.length > 0 && sig.length <= 53) {
    const signThreshold = Math.pow(2, sig.length - 1);
    if (raw >= signThreshold) {
      raw -= Math.pow(2, sig.length);
    }
  }

  return raw * sig.scale + sig.offset;
}

export function decodeCanFrameWithDbc(
  db: DbcDatabase,
  idHex: string,
  data: number[]
): Record<string, number> | undefined {
  const targetId = parseInt(idHex, 16);
  const msg = db.messages.find((m) => m.id === targetId);
  if (!msg || msg.signals.length === 0) return undefined;

  const out: Record<string, number> = {};
  for (const sig of msg.signals) {
    const val = decodeDbcSignal(sig, data);
    if (Number.isFinite(val)) {
      out[sig.name] = Math.round(val * 1000) / 1000;
    }
  }
  return out;
}
