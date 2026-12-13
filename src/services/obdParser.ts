import { evaluateFormula } from './formulaParser';
import { decodeOBDbSignal, type OBDbSignalFmt } from './obdbParser';

const ECHO_HEADERS = new Set(['41', '42', '49', '59', '61', '62']);

/**
 * Checks if a response indicates the signal or PID is unsupported by the ECU.
 */
export function isUnsupportedResponse(response: string): boolean {
  const clean = response.trim().toUpperCase();
  if (
    clean.includes('NO DATA') ||
    clean.includes('ERROR') ||
    clean.includes('?') ||
    clean.includes('UNABLE') ||
    clean.includes('STOPPED') ||
    clean.includes('BUFFER FULL') ||
    clean.includes('BUS INIT: ERROR')
  ) {
    return true;
  }

  // Check 7F negative response (both spaced and unspaced AT S0)
  if (/(?:^|\s|7E[0-9A-F])7F\s*[0-9A-F]{2}\s*(11|12|31)/i.test(clean)) {
    return true;
  }
  const tokens = clean.split(/\s+/);
  const sevenFIdx = tokens.indexOf('7F');
  if (sevenFIdx !== -1 && tokens.length > sevenFIdx + 2) {
    return true;
  }

  return false;
}

/**
 * Tokenizes a single response line into an optional CAN header (11-bit 3-hex or 29-bit 8-hex)
 * and an array of 2-character uppercase hex byte strings.
 * Supports both spaced (`7E8 04 41 0C 1A F8`) and unspaced (`7E804410C1AF8` from `AT S0`) formats.
 */
export function tokenizeLine(line: string): { header: string | null; bytes: string[] } | null {
  const trimmed = line.replace(/>/g, '').trim();
  if (!trimmed) return null;

  const spacedTokens = trimmed.split(/\s+/).map((t) => t.toUpperCase());
  if (spacedTokens.length >= 2) {
    const validSpaced = spacedTokens.every((t) => /^[0-9A-F]{2,3}$|^[0-9A-F]{8}$/.test(t));
    if (validSpaced) {
      const bytes = [...spacedTokens];
      let header: string | null = null;
      if (bytes[0] && (bytes[0].length === 3 || bytes[0].length === 8)) {
        header = bytes.shift() || null;
      }
      if (bytes.length > 0 && bytes.every((b) => b.length === 2)) {
        return { header, bytes };
      }
    }
  }

  // Unspaced format (AT S0) or single-token hex string
  const upper = trimmed.toUpperCase();
  if (!/^[0-9A-F]+$/.test(upper) || upper.length < 4) {
    return null;
  }

  let header: string | null = null;
  let payloadHex = upper;

  if (upper.length % 2 === 1 && upper.length >= 5) {
    header = upper.slice(0, 3);
    payloadHex = upper.slice(3);
  } else if (upper.length >= 12 && (upper.startsWith('18DA') || upper.startsWith('18DB'))) {
    header = upper.slice(0, 8);
    payloadHex = upper.slice(8);
  }

  const bytes: string[] = [];
  for (let i = 0; i + 1 < payloadHex.length; i += 2) {
    bytes.push(payloadHex.slice(i, i + 2));
  }
  return bytes.length > 0 ? { header, bytes } : null;
}

/**
 * Reassembles ISO-TP single-frame and multi-frame responses (grouped by CAN header)
 * into clean OBD payload byte arrays (with CAN headers, PCI bytes, and CAN padding stripped).
 */
export function extractPayloads(response: string): string[][] {
  const lines = response
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const completed: string[][] = [];
  const inProgress = new Map<string, { totalLength: number; bytes: string[] }>();

  for (const line of lines) {
    const parsed = tokenizeLine(line);
    if (!parsed || parsed.bytes.length === 0) continue;

    const { header, bytes } = parsed;
    const frameKey = header ?? '_NO_HDR_';
    const pci = bytes[0];

    if (
      header !== null ||
      (pci.startsWith('0') && bytes.length >= 2 && ECHO_HEADERS.has(bytes[1]))
    ) {
      if (pci.startsWith('0')) {
        const len = parseInt(pci, 16);
        if (!Number.isNaN(len) && len >= 1 && len <= 7) {
          completed.push(bytes.slice(1, Math.min(1 + len, bytes.length)));
          continue;
        }
      }
      if (pci.startsWith('1') && bytes.length >= 2) {
        const pciVal = parseInt(pci, 16);
        const lenLow = parseInt(bytes[1], 16);
        if (!Number.isNaN(pciVal) && !Number.isNaN(lenLow)) {
          const totalLength = ((pciVal & 0x0f) << 8) | lenLow;
          const initialPayload = bytes.slice(2);
          if (initialPayload.length >= totalLength) {
            completed.push(initialPayload.slice(0, totalLength));
          } else {
            inProgress.set(frameKey, { totalLength, bytes: initialPayload });
          }
          continue;
        }
      }
      if (pci.startsWith('2')) {
        const assembly = inProgress.get(frameKey);
        if (assembly) {
          assembly.bytes.push(...bytes.slice(1));
          if (assembly.bytes.length >= assembly.totalLength) {
            completed.push(assembly.bytes.slice(0, assembly.totalLength));
            inProgress.delete(frameKey);
          }
          continue;
        }
      }
    }

    completed.push(bytes);
  }

  for (const assembly of inProgress.values()) {
    if (assembly.bytes.length > 0) {
      completed.push(assembly.bytes);
    }
  }

  return completed;
}

/**
 * Extracts data bytes (A, B, C, ...) from an ELM327 CAN/OBD response.
 */
export function extractDataBytes(response: string, modePid: string): number[] {
  if (!response.trim() || isUnsupportedResponse(response)) {
    return [];
  }

  const cleanPid = modePid.replace(/\s+/g, '').toUpperCase();
  if (cleanPid.length < 2) return [];

  const service = cleanPid.slice(0, 2);
  const expectedEcho = (parseInt(service, 16) + 0x40)
    .toString(16)
    .toUpperCase()
    .padStart(2, '0');
  const pidTail = cleanPid.slice(2);
  const pidByteCount = Math.floor(pidTail.length / 2);

  const expectedPidBytes: string[] = [];
  for (let i = 0; i + 1 < pidTail.length; i += 2) {
    expectedPidBytes.push(pidTail.slice(i, i + 2));
  }

  const payloads = extractPayloads(response);
  for (const tokens of payloads) {
    const echoIdx = tokens.indexOf(expectedEcho);
    if (echoIdx === -1) continue;

    let dataStart = echoIdx + 1;
    if (pidByteCount > 0) {
      if (dataStart + pidByteCount > tokens.length) continue;
      let pidMatches = true;
      for (let i = 0; i < pidByteCount; i++) {
        if (tokens[dataStart + i] !== expectedPidBytes[i]) {
          pidMatches = false;
          break;
        }
      }
      if (!pidMatches) continue;
      dataStart += pidByteCount;
    }

    if (dataStart < tokens.length) {
      return tokens.slice(dataStart).map((h) => parseInt(h, 16));
    }
  }

  return [];
}

/**
 * Parses response and computes the final numeric value using either the OBDb format specification
 * (with bit-level extraction and scaling) or the algebraic formula.
 */
export function parseAndEvaluateResponse(
  response: string,
  modePid: string,
  formula: string,
  obdbFmt?: OBDbSignalFmt
): number | null {
  try {
    if (isUnsupportedResponse(response)) return null;

    const bytes = extractDataBytes(response, modePid);
    if (bytes.length === 0) return null;

    if (obdbFmt) {
      const decoded = decodeOBDbSignal(obdbFmt, bytes);
      return isNaN(decoded.value) || !isFinite(decoded.value) ? null : decoded.value;
    }

    const value = evaluateFormula(formula, bytes);
    return isNaN(value) || !isFinite(value) ? null : value;
  } catch (err) {
    console.warn(`Error evaluating response "${response}" for PID "${modePid}":`, err);
    return null;
  }
}
