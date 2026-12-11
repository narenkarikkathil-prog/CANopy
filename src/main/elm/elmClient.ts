import { isUnsupportedResponse } from '../../shared/obdDecoder';
import type {
  ATLogDirection,
  ATLogEntry,
  AdapterCapabilities,
  DataRateBenchmark,
} from '../../shared/types';
import type { Transport } from '../transports/transport';

export type LogCallback = (entry: ATLogEntry) => void;

export class ElmClient {
  private transport: Transport;
  private rxBuffer = '';
  private queue: Promise<unknown> = Promise.resolve();
  private dirty = false;

  private pendingResolve: ((resp: string) => void) | null = null;
  private pendingReject: ((err: Error) => void) | null = null;
  private pendingTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingEchoStripping = '';

  private unsubscribeData: (() => void) | null = null;
  private logListeners = new Set<LogCallback>();
  private logCounter = 0;
  private capabilities: AdapterCapabilities | null = null;

  constructor(transport: Transport) {
    this.transport = transport;
    this.unsubscribeData = this.transport.onData((chunk) => this.handleChunk(chunk));
  }

  public destroy(): void {
    if (this.pendingTimer) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }
    if (this.pendingReject) {
      this.pendingReject(new Error('ELM client destroyed'));
      this.pendingResolve = null;
      this.pendingReject = null;
    }
    this.unsubscribeData?.();
    this.unsubscribeData = null;
  }

  public onLog(cb: LogCallback): () => void {
    this.logListeners.add(cb);
    return () => this.logListeners.delete(cb);
  }

  public getCapabilities(): AdapterCapabilities | null {
    return this.capabilities;
  }

  private emitLog(direction: ATLogDirection, text: string): void {
    const entry: ATLogEntry = {
      id: `${Date.now()}-${++this.logCounter}`,
      timestamp: new Date().toISOString().slice(11, 23),
      direction,
      text,
    };
    for (const cb of this.logListeners) {
      cb(entry);
    }
  }

  private handleChunk(chunk: string): void {
    this.rxBuffer += chunk;

    const promptIdx = this.rxBuffer.indexOf('>');
    if (promptIdx === -1) return;

    const rawFrame = this.rxBuffer.slice(0, promptIdx);
    this.rxBuffer = this.rxBuffer.slice(promptIdx + 1);

    if (!this.pendingResolve) {
      // Late '>' from a previously timed-out command
      this.dirty = false;
      return;
    }

    if (this.pendingTimer) {
      clearTimeout(this.pendingTimer);
      this.pendingTimer = null;
    }

    const resolve = this.pendingResolve;
    const echoCmd = this.pendingEchoStripping;
    this.pendingResolve = null;
    this.pendingReject = null;
    this.pendingEchoStripping = '';

    const cleaned = cleanElmResponse(rawFrame, echoCmd);
    resolve(cleaned);
  }

  public send(cmd: string, timeoutMs = 2000): Promise<string> {
    const task = this.queue.then(() => this.sendImmediate(cmd, timeoutMs));
    this.queue = task.catch(() => {});
    return task;
  }

  private async sendImmediate(cmd: string, timeoutMs: number): Promise<string> {
    if (!this.transport.isConnected()) {
      throw new Error('Adapter is not connected');
    }

    if (this.dirty) {
      this.rxBuffer = '';
      this.transport.flush();
      this.dirty = false;
    }

    const normalized = cmd === '\r' ? '\r' : `${cmd.trim()}\r`;
    const displayCmd = cmd === '\r' ? '\\r' : cmd.trim();
    this.emitLog('tx', displayCmd);

    return new Promise<string>((resolve, reject) => {
      this.pendingResolve = (resp: string) => {
        this.emitLog('rx', resp || '>');
        resolve(resp);
      };
      this.pendingReject = reject;
      this.pendingEchoStripping = cmd === '\r' ? '' : cmd.trim();

      this.pendingTimer = setTimeout(() => {
        this.pendingTimer = null;
        this.pendingResolve = null;
        this.pendingReject = null;
        this.pendingEchoStripping = '';
        this.dirty = true;
        this.emitLog('error', `Timeout (${timeoutMs}ms) waiting for '>' after ${displayCmd}`);
        reject(new Error(`Command "${displayCmd}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.transport.write(normalized).catch((err) => {
        if (this.pendingTimer) {
          clearTimeout(this.pendingTimer);
          this.pendingTimer = null;
        }
        this.pendingResolve = null;
        this.pendingReject = null;
        this.pendingEchoStripping = '';
        const error = err instanceof Error ? err : new Error(String(err));
        this.emitLog('error', error.message);
        reject(error);
      });
    });
  }

  /**
   * Executes the proven ELM/STN initialization sequence:
   * 1. Settle & flush
   * 2. Wake pulse retry (\r with progressive timeouts)
   * 3. ATI first (early identity probe)
   * 4. AT WS warm reset (fallback to AT Z)
   * 5. AT E0, AT L0, AT S0, AT H1
   * 6. Protocol lock-in (profileProtocol or AT SP 0 -> 0100 -> AT DPN)
   * 7. Capability probes (AT@1, STI, AT AT2) + STN high-speed baud upgrade on USB
   */
  public async initialize(profileProtocol?: string): Promise<AdapterCapabilities> {
    const tTotalStart = Date.now();
    const stageTimings: Record<string, number> = {};

    // 1. Settle & flush
    const tStab = Date.now();
    await sleep(150);
    this.rxBuffer = '';
    this.transport.flush();
    stageTimings.stabilization = Date.now() - tStab;

    // 2. Wake pulse retry
    const tSync = Date.now();
    const syncTimeouts = [400, 600, 1000, 1500, 2000, 2500];
    let synced = false;
    for (const timeout of syncTimeouts) {
      try {
        await this.send('\r', timeout);
        synced = true;
        break;
      } catch {
        this.rxBuffer = '';
        this.transport.flush();
      }
    }
    if (!synced) {
      throw new Error('Adapter failed to respond to wake/sync pulse');
    }
    stageTimings.sync = Date.now() - tSync;

    // 3. ATI first (early identity probe)
    let identity = 'ELM327 Compatible';
    try {
      const atiResp = await this.send('ATI', 1200);
      if (atiResp && !atiResp.includes('?')) {
        identity = atiResp.split(/[\r\n]+/)[0]?.trim() || identity;
      }
    } catch {
      // Best-effort
    }

    // 4. Reset: AT WS first, fallback to AT Z
    const tReset = Date.now();
    try {
      await this.send('AT WS', 1500);
    } catch {
      await this.send('AT Z', 3000);
      await sleep(400);
      this.rxBuffer = '';
      this.transport.flush();
      await this.send('\r', 500).catch(() => {});
    }
    stageTimings.reset = Date.now() - tReset;

    // 5. Standard ELM configuration
    const tConfig = Date.now();
    await this.send('AT E0', 1200).catch(() => this.send('AT E0', 1200));

    let supportsL0 = false;
    try {
      const l0 = await this.send('AT L0', 1000);
      supportsL0 = !l0.includes('?');
    } catch {
      // ignore
    }

    let supportsS0 = false;
    try {
      const s0 = await this.send('AT S0', 1000);
      supportsS0 = !s0.includes('?');
    } catch {
      // ignore
    }

    await this.send('AT H1', 1200);
    stageTimings.config = Date.now() - tConfig;

    // 6. Protocol lock-in with 0100 verification + auto-detect fallback
    const tProto = Date.now();
    let protocol = profileProtocol?.trim().toUpperCase() || '';
    if (protocol && protocol !== '0') {
      await this.send(`AT SP ${protocol}`, 1200).catch(() => {});
      const probe = await this.send('0100', 1500).catch(() => '');
      if (!probe || isUnsupportedResponse(probe)) {
        const saved = protocol;
        await this.send('AT SP 0', 1200).catch(() => {});
        const autoProbe = await this.send('0100', 2500).catch(() => '');
        if (autoProbe && !isUnsupportedResponse(autoProbe)) {
          protocol = await this.detectAndLockProtocol(saved);
          this.emitLog('info', `Auto-detected Protocol ${protocol} (0100 OK)`);
        } else {
          protocol = saved;
          await this.send(`AT SP ${protocol}`, 1200).catch(() => {});
        }
      }
    } else {
      protocol = await this.detectAndLockProtocol('6');
    }
    stageTimings.protocol = Date.now() - tProto;

    // 7. Capability probes
    const tCaps = Date.now();
    let deviceDescription: string | undefined;
    let isSTN = false;
    let stnVersion: string | undefined;
    let supportsAT2 = false;

    try {
      const at1 = await this.send('AT@1', 1000);
      if (at1 && !at1.includes('?')) {
        deviceDescription = at1.split(/[\r\n]+/)[0]?.trim();
      }
    } catch {
      // ignore
    }

    try {
      const sti = await this.send('STI', 1000);
      if (sti && !sti.includes('?') && /STN\d+/i.test(sti)) {
        isSTN = true;
        stnVersion = sti.split(/[\r\n]+/)[0]?.trim();
      }
    } catch {
      // ignore
    }

    try {
      const at2 = await this.send('AT AT2', 1000);
      supportsAT2 = Boolean(at2 && !at2.includes('?') && at2.toUpperCase().includes('OK'));
    } catch {
      // ignore
    }

    // STN high-speed baud switching on USB serial
    if (isSTN && this.transport.kind === 'usb' && this.transport.setBaudRate) {
      await this.tryStnBaudUpgrade(1000000);
    }

    stageTimings.capabilities = Date.now() - tCaps;

    const caps: AdapterCapabilities = {
      identity,
      deviceDescription,
      isSTN,
      stnVersion,
      protocol,
      baudRate: this.transport.getBaudRate?.(),
      supportsAT2,
      supportsCRA: isSTN,
      supportsL0,
      supportsS0,
      stageTimings,
      totalInitTimeMs: Date.now() - tTotalStart,
    };

    this.capabilities = caps;
    this.emitLog(
      'info',
      `Initialized ${caps.identity}${caps.isSTN ? ` (${caps.stnVersion})` : ''} | Protocol ${caps.protocol} in ${caps.totalInitTimeMs}ms`
    );
    return caps;
  }

  private async detectAndLockProtocol(fallback = '6'): Promise<string> {
    await this.send('AT SP 0', 1200).catch(() => {});
    await this.send('0100', 5000).catch(() => {});

    let detected = fallback;
    try {
      const dpn = await this.send('AT DPN', 1200);
      const clean = dpn.replace(/[^A-Za-z0-9]/g, '');
      const match = clean.match(/^[Aa]?([1-9A-Ca-c])$/);
      if (match?.[1]) {
        detected = match[1].toUpperCase();
      }
    } catch {
      detected = fallback;
    }

    await this.send(`AT SP ${detected}`, 1200).catch(() => {});
    return detected;
  }

  private async tryStnBaudUpgrade(targetBaud: number): Promise<void> {
    const current = this.transport.getBaudRate?.();
    if (!current || current >= targetBaud || !this.transport.setBaudRate) return;

    try {
      const resp = await this.send(`STBR ${targetBaud}`, 1000);
      if (!resp.includes('?')) {
        await this.transport.setBaudRate(targetBaud);
        await sleep(50);
        await this.send('\r', 500);
        this.emitLog('info', `STN baud rate upgraded to ${targetBaud} bps`);
      }
    } catch {
      // Keep original baud if upgrade fails
    }
  }

  /**
   * Benchmarks real round-trip requests/second using Mode 01 PID 00.
   */
  public async benchmark(sampleCount = 15): Promise<DataRateBenchmark> {
    const count = Math.max(5, Math.min(50, sampleCount));
    const latencies: number[] = [];

    for (let i = 0; i < count; i++) {
      const t0 = performance.now();
      await this.send('0100', 2000);
      latencies.push(performance.now() - t0);
    }

    const totalMs = latencies.reduce((acc, v) => acc + v, 0);
    const avgMs = totalMs / latencies.length;
    const minMs = Math.min(...latencies);
    const maxMs = Math.max(...latencies);
    const maxRateHz = avgMs > 0 ? Math.round((1000 / avgMs) * 10) / 10 : 1;
    const cap = this.capabilities?.isSTN ? 60 : 30;
    const recommendedRateHz = Math.max(1, Math.min(cap, Math.floor(maxRateHz * 0.8)));

    return {
      latencyMs: Math.round(avgMs * 10) / 10,
      minLatencyMs: Math.round(minMs * 10) / 10,
      maxLatencyMs: Math.round(maxMs * 10) / 10,
      maxRateHz,
      recommendedRateHz,
      sampleCount: count,
      testedAt: Date.now(),
    };
  }
}

export function cleanElmResponse(raw: string, echoCmd: string): string {
  const lines = raw
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (echoCmd && lines.length > 0) {
    const normalizedEcho = echoCmd.replace(/\s+/g, '').toUpperCase();
    if (lines[0].replace(/\s+/g, '').toUpperCase() === normalizedEcho) {
      lines.shift();
    }
  }
  return lines.join('\n').trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
