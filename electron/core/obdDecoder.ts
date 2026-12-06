import type { SignalDefinition, SignalFormatSpec } from '../shared/types';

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
    clean.includes('?') ||
    clean.includes('UNABLE')
  ) {
    return true;
  }
  const tokens = clean.split(/\s+/);
  const sevenFIdx = tokens.indexOf('7F');
  return sevenFIdx !== -1 && tokens.length > sevenFIdx + 2;
}

export function extractDataBytes(response: string, modePid: string): number[] {
  const clean = response.replace(/[>\r\n]/g, ' ').trim();
  if (!clean || isUnsupportedResponse(clean)) return [];

  let tokens = clean.split(/\s+/).filter((t) => /^[0-9A-Fa-f]{2,3}$/.test(t));
  if (tokens.length <= 1) {
    const hexOnly = clean.replace(/[^0-9A-Fa-f]/g, '');
    if (/^[7-9A-Fa-f][0-9A-Fa-f]{2}/.test(hexOnly) && hexOnly.length > 5) {
      tokens = [hexOnly.slice(0, 3)];
      for (let i = 3; i < hexOnly.length; i += 2) {
        tokens.push(hexOnly.slice(i, i + 2));
      }
    } else {
      tokens = [];
      for (let i = 0; i < hexOnly.length; i += 2) {
        tokens.push(hexOnly.slice(i, i + 2));
      }
    }
  }
  if (tokens.length === 0) return [];

  const cleanPid = modePid.replace(/\s+/g, '').toUpperCase();
  const mode = cleanPid.slice(0, 2);
  const expectedEcho = ((parseInt(mode, 16) + 0x40) & 0xff)
    .toString(16)
    .toUpperCase()
    .padStart(2, '0');

  const echoIdx = tokens.findIndex((t) => t.toUpperCase() === expectedEcho);
  if (echoIdx === -1) return [];

  const pidByteCount = Math.floor(cleanPid.slice(2).length / 2);
  const dataStartIndex = echoIdx + 1 + pidByteCount;
  return tokens.slice(dataStartIndex).map((h) => parseInt(h, 16));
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
    const signBit = 1 << (len - 1);
    if ((raw & signBit) !== 0) {
      raw = raw - (1 << len);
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
