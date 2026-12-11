import type { SignalDefinition, SignalFormatSpec } from './types';

export const ALLOWED_READONLY_SERVICES = new Set(['01', '02', '09', '19', '21', '22']);

export function isReadOnlyModePid(modePid: string): boolean {
  const clean = modePid.replace(/\s+/g, '').toUpperCase();
  if (clean.length < 2) return false;
  return ALLOWED_READONLY_SERVICES.has(clean.slice(0, 2));
}

export function isUnsupportedResponse(response: string): boolean {
  const clean = response.trim().toUpperCase();
  if (
    !clean ||
    clean.includes('NO DATA') ||
    clean.includes('ERROR') ||
    clean.includes('STOPPED') ||
    clean.includes('BUFFER FULL') ||
    clean.includes('?') ||
    clean.includes('UNABLE')
  ) {
    return true;
  }
  return /(?:^|\s|7E[0-9A-F])7F\s*[0-9A-F]{2}\s*(?:11|12|31)\b/.test(clean);
}

const ECHO_SERVICES = new Set(['41', '42', '49', '59', '61', '62']);

export function tokenizeElmLine(line: string): { header?: string; bytes: string[] } | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  const spaced = trimmed.split(/\s+/).map((t) => t.toUpperCase());
  if (spaced.length >= 2 && spaced.every((t) => /^[0-9A-F]{2,3}$|^[0-9A-F]{8}$/.test(t))) {
    const bytes = [...spaced];
    let header: string | undefined;
    if (bytes[0].length === 3 || bytes[0].length === 8) {
      header = bytes.shift();
    }
    if (bytes.every((b) => b.length === 2)) {
      return { header, bytes };
    }
  }

  const upper = trimmed.replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
  if (upper.length < 4) return null;

  let header: string | undefined;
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

export function extractIsoTpPayloads(response: string): string[][] {
  const lines = response
    .replace(/[>\r]/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const completed: string[][] = [];
  const inProgress = new Map<string, { totalLength: number; bytes: string[] }>();

  for (const line of lines) {
    const tokenized = tokenizeElmLine(line);
    if (!tokenized || tokenized.bytes.length === 0) continue;

    const { header, bytes } = tokenized;
    const frameKey = header ?? '_NO_HDR_';
    const pci = bytes[0];

    if (header !== undefined || (pci.startsWith('0') && bytes.length >= 2 && ECHO_SERVICES.has(bytes[1]))) {
      if (pci.startsWith('0')) {
        const len = parseInt(pci, 16);
        if (len >= 1 && len <= 7) {
          completed.push(bytes.slice(1, Math.min(1 + len, bytes.length)));
          continue;
        }
      }
      if (pci.startsWith('1') && bytes.length >= 2) {
        const totalLen = ((parseInt(pci, 16) & 0x0f) << 8) | parseInt(bytes[1], 16);
        const initial = bytes.slice(2);
        if (initial.length >= totalLen) {
          completed.push(initial.slice(0, totalLen));
        } else {
          inProgress.set(frameKey, { totalLength: totalLen, bytes: initial });
        }
        continue;
      }
      if (pci.startsWith('2')) {
        const asm = inProgress.get(frameKey);
        if (asm) {
          asm.bytes.push(...bytes.slice(1));
          if (asm.bytes.length >= asm.totalLength) {
            completed.push(asm.bytes.slice(0, asm.totalLength));
            inProgress.delete(frameKey);
          }
          continue;
        }
      }
    }

    completed.push(bytes);
  }

  for (const asm of inProgress.values()) {
    if (asm.bytes.length > 0) completed.push(asm.bytes);
  }
  return completed;
}

export function extractDataBytes(response: string, modePid: string): number[] {
  const clean = response.replace(/[>\r\n]/g, ' ').trim();
  if (!clean || isUnsupportedResponse(clean)) return [];

  const cleanPid = modePid.replace(/\s+/g, '').toUpperCase();
  if (cleanPid.length < 2) return [];

  const mode = cleanPid.slice(0, 2);
  const expectedEcho = ((parseInt(mode, 16) + 0x40) & 0xff)
    .toString(16)
    .toUpperCase()
    .padStart(2, '0');

  const pidTail = cleanPid.slice(2);
  const pidByteCount = Math.floor(pidTail.length / 2);
  const expectedPidBytes: string[] = [];
  for (let i = 0; i + 1 < pidTail.length; i += 2) {
    expectedPidBytes.push(pidTail.slice(i, i + 2));
  }

  const payloads = extractIsoTpPayloads(response);
  for (const tokens of payloads) {
    const echoIdx = tokens.indexOf(expectedEcho);
    if (echoIdx === -1) continue;
    const dataStart = echoIdx + 1;
    if (pidByteCount > 0) {
      if (dataStart + pidByteCount > tokens.length) continue;
      const echoedPid = tokens.slice(dataStart, dataStart + pidByteCount);
      if (echoedPid.some((b, i) => b !== expectedPidBytes[i])) continue;
    }
    return tokens.slice(dataStart + pidByteCount).map((h) => parseInt(h, 16));
  }

  return [];
}

type Token =
  | { type: 'NUMBER'; value: number }
  | { type: 'VAR'; value: string }
  | { type: 'OP'; value: string }
  | { type: 'LPAREN' }
  | { type: 'RPAREN' }
  | { type: 'FUNC'; value: string };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  const s = expr.replace(/\s+/g, '');
  let i = 0;

  while (i < s.length) {
    const ch = s[i];
    if (/[0-9.]/.test(ch)) {
      let num = '';
      while (i < s.length && /[0-9.]/.test(s[i])) num += s[i++];
      tokens.push({ type: 'NUMBER', value: parseFloat(num) });
      continue;
    }
    if (s.slice(i, i + 6).toLowerCase() === 'signed') {
      tokens.push({ type: 'FUNC', value: 'signed' });
      i += 6;
      continue;
    }
    if (/[A-Za-z]/.test(ch)) {
      tokens.push({ type: 'VAR', value: ch.toUpperCase() });
      i++;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'LPAREN' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'RPAREN' });
      i++;
      continue;
    }
    if ('+-*/%'.includes(ch)) {
      tokens.push({ type: 'OP', value: ch });
      i++;
      continue;
    }
    throw new Error(`Unexpected character '${ch}' in formula`);
  }
  return tokens;
}

export function evaluateFormula(formula: string, bytes: number[]): number {
  if (!formula || !formula.trim()) return 0;
  const tokens = tokenize(formula);
  const output: Token[] = [];
  const ops: Token[] = [];
  const prec: Record<string, number> = { '+': 1, '-': 1, '*': 2, '/': 2, '%': 2 };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'NUMBER' || tok.type === 'VAR') {
      output.push(tok);
    } else if (tok.type === 'FUNC') {
      ops.push(tok);
    } else if (tok.type === 'OP') {
      if (
        tok.value === '-' &&
        (i === 0 || tokens[i - 1].type === 'LPAREN' || tokens[i - 1].type === 'OP')
      ) {
        output.push({ type: 'NUMBER', value: 0 });
      }
      while (
        ops.length > 0 &&
        ops[ops.length - 1].type === 'OP' &&
        prec[(ops[ops.length - 1] as { type: 'OP'; value: string }).value] >= prec[tok.value]
      ) {
        output.push(ops.pop()!);
      }
      ops.push(tok);
    } else if (tok.type === 'LPAREN') {
      ops.push(tok);
    } else if (tok.type === 'RPAREN') {
      while (ops.length > 0 && ops[ops.length - 1].type !== 'LPAREN') {
        output.push(ops.pop()!);
      }
      if (ops.length === 0) throw new Error('Mismatched parentheses');
      ops.pop();
      if (ops.length > 0 && ops[ops.length - 1].type === 'FUNC') {
        output.push(ops.pop()!);
      }
    }
  }

  while (ops.length > 0) {
    const top = ops.pop()!;
    if (top.type === 'LPAREN') throw new Error('Mismatched parentheses');
    output.push(top);
  }

  const stack: number[] = [];
  for (const tok of output) {
    if (tok.type === 'NUMBER') {
      stack.push(tok.value);
    } else if (tok.type === 'VAR') {
      const idx = tok.value.charCodeAt(0) - 65;
      stack.push(bytes[idx] ?? 0);
    } else if (tok.type === 'FUNC' && tok.value === 'signed') {
      const v = stack.pop() ?? 0;
      if (v > 32767 && v <= 65535) stack.push(v - 65536);
      else if (v > 127 && v <= 255) stack.push(v - 256);
      else stack.push(v);
    } else if (tok.type === 'OP') {
      const b = stack.pop() ?? 0;
      const a = stack.pop() ?? 0;
      switch (tok.value) {
        case '+': stack.push(a + b); break;
        case '-': stack.push(a - b); break;
        case '*': stack.push(a * b); break;
        case '/': stack.push(b === 0 ? 0 : a / b); break;
        case '%': stack.push(b === 0 ? 0 : a % b); break;
      }
    }
  }
  return stack[0] ?? 0;
}

export function decodeObdbFmt(fmt: SignalFormatSpec, bytes: number[]): number {
  const bix = fmt.bix ?? 0;
  const len = fmt.len;
  let raw = 0;

  if (fmt.blsb) {
    // Little-endian byte order
    for (let i = 0; i < len; i++) {
      const bitPos = bix + i;
      const byteIdx = Math.floor(bitPos / 8);
      const bitInByte = bitPos % 8;
      const bit = ((bytes[byteIdx] ?? 0) >> bitInByte) & 1;
      raw |= bit << i;
    }
  } else {
    // Big-endian bit stream
    for (let i = 0; i < len; i++) {
      const bitPos = bix + i;
      const byteIdx = Math.floor(bitPos / 8);
      const bitInByte = 7 - (bitPos % 8);
      const bit = ((bytes[byteIdx] ?? 0) >> bitInByte) & 1;
      raw = (raw << 1) | bit;
    }
  }

  if (fmt.sign && len > 0 && len <= 32) {
    const signBit = 2 ** (len - 1);
    const unsigned = raw >>> 0;
    if (unsigned >= signBit) {
      raw = unsigned - 2 ** len;
    } else {
      raw = unsigned;
    }
  }

  const mul = fmt.mul ?? 1;
  const div = fmt.div ?? 1;
  const add = fmt.add ?? 0;
  return (raw * mul) / (div === 0 ? 1 : div) + add;
}

export function decodeSignalResponse(signal: SignalDefinition, response: string): number | null {
  try {
    if (isUnsupportedResponse(response)) return null;
    const bytes = extractDataBytes(response, signal.modePid);
    if (bytes.length === 0) return null;

    const val = signal.obdbFmt
      ? decodeObdbFmt(signal.obdbFmt, bytes)
      : evaluateFormula(signal.formula, bytes);

    return Number.isFinite(val) ? val : null;
  } catch {
    return null;
  }
}

const MODE01_LENGTHS: Record<string, number> = {
  '01': 4,
  '02': 2,
  '03': 2,
  '04': 1,
  '05': 1,
  '0B': 1,
  '0C': 2,
  '0D': 1,
  '0F': 1,
  '10': 2,
  '11': 1,
  '1F': 2,
  '2F': 1,
  '42': 2,
  '46': 1,
  '5C': 1,
};

export function decodeMode01BatchResponse(
  signals: SignalDefinition[],
  response: string
): Map<string, number> {
  const decoded = new Map<string, number>();
  if (isUnsupportedResponse(response)) return decoded;

  const payloads = extractIsoTpPayloads(response);
  for (const tokens of payloads) {
    const echoIdx = tokens.indexOf('41');
    if (echoIdx === -1) continue;

    let pos = echoIdx + 1;
    while (pos < tokens.length) {
      const pid = tokens[pos];
      const len = MODE01_LENGTHS[pid] ?? 1;
      const sig = signals.find(
        (s) => s.modePid.replace(/\s+/g, '').toUpperCase().slice(2) === pid
      );
      if (sig && pos + len < tokens.length) {
        const bytes = tokens.slice(pos + 1, pos + 1 + len).map((t) => parseInt(t, 16));
        if (bytes.every((b) => !Number.isNaN(b))) {
          try {
            const val = sig.obdbFmt
              ? decodeObdbFmt(sig.obdbFmt, bytes)
              : evaluateFormula(sig.formula, bytes);
            if (Number.isFinite(val)) {
              decoded.set(sig.id, val);
            }
          } catch {
            // skip
          }
        }
      }
      pos += 1 + len;
    }
  }
  return decoded;
}
