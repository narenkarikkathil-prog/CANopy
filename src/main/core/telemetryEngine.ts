import { EventEmitter } from 'node:events';
import type {
  AlertEvent,
  AlertRule,
  SignalDefinition,
  TelemetryBatch,
} from '../../shared/types';
import {
  decodeMode01BatchResponse,
  decodeSignalResponse,
  isReadOnlyModePid,
  isUnsupportedResponse,
} from '../../shared/obdDecoder';
import { evaluateOperator, SessionLogger } from './sessionLogger';
import { StreamServer } from './streamServer';

export interface CommandSender {
  sendCommand(cmd: string, timeoutMs?: number): Promise<string>;
  isConnected(): boolean;
  getProtocol?(): string | undefined;
}

function isFastSignal(sig: SignalDefinition): boolean {
  const txt = `${sig.commandName} ${sig.units} ${sig.modePid}`.toLowerCase();
  return (
    txt.includes('rpm') ||
    txt.includes('speed') ||
    txt.includes('throttle') ||
    txt.includes('pedal') ||
    txt.includes('load') ||
    txt.includes('boost')
  );
}

export class TelemetryEngine extends EventEmitter {
  private sender: CommandSender;
  private logger: SessionLogger;
  private streamServer: StreamServer;

  private polling = false;
  private pollGeneration = 0;
  private signals: SignalDefinition[] = [];
  private targetRateHz = 20;
  private alertRules: AlertRule[] = [];
  private lastAlertFiredAt = new Map<string, number>();

  private latestValues: Record<string, number> = {};
  private dirtyForUi = false;
  private uiFlushTimer: ReturnType<typeof setInterval> | null = null;
  private requestTimestamps: number[] = [];
  private activeHeader = '7DF';

  constructor(sender: CommandSender, logger: SessionLogger, streamServer: StreamServer) {
    super();
    this.sender = sender;
    this.logger = logger;
    this.streamServer = streamServer;
  }

  public setAlertRules(rules: AlertRule[]): void {
    this.alertRules = rules;
  }

  public setPollingRate(rateHz: number): void {
    this.targetRateHz = Math.max(1, Math.min(60, Math.round(rateHz)));
  }

  public start(signals: SignalDefinition[], rateHz: number): void {
    this.stop();
    this.signals = signals.filter((s) => isReadOnlyModePid(s.modePid));
    this.setPollingRate(rateHz);
    if (this.signals.length === 0 || !this.sender.isConnected()) return;

    this.polling = true;
    const gen = ++this.pollGeneration;
    this.activeHeader = '';
    this.requestTimestamps = [];

    // Batched 30 Hz UI flush (prevents IPC flooding)
    this.uiFlushTimer = setInterval(() => {
      if (!this.dirtyForUi) return;
      this.dirtyForUi = false;
      const now = Date.now();
      const batch: TelemetryBatch = {
        timestamp: now,
        values: { ...this.latestValues },
        actualRateHz: this.computeActualRateHz(now),
        alerts: this.evaluateAlerts(now),
      };
      this.emit('batch', batch);
      this.streamServer.publish(batch);
    }, 33);

    void this.pollLoop(gen);
  }

  public stop(): void {
    this.polling = false;
    this.pollGeneration += 1;
    if (this.uiFlushTimer) {
      clearInterval(this.uiFlushTimer);
      this.uiFlushTimer = null;
    }
  }

  private async ensureHeader(targetHeader: string): Promise<boolean> {
    if (!targetHeader || targetHeader === this.activeHeader) return true;
    try {
      if (targetHeader.length === 8) {
        const priority = targetHeader.slice(0, 2);
        const addr = targetHeader.slice(2);
        await this.sender.sendCommand(`AT CP ${priority}`, 800).catch(() => {});
        await this.sender.sendCommand(`AT SH ${addr}`, 800);
      } else {
        await this.sender.sendCommand(`AT SH ${targetHeader}`, 800);
      }
      this.activeHeader = targetHeader;
      return true;
    } catch {
      return false;
    }
  }

  private async pollLoop(gen: number): Promise<void> {
    let cycle = 0;
    let batchSupported = true;
    let useFunctionalMode01Header = false;

    while (this.polling && gen === this.pollGeneration && this.sender.isConnected()) {
      const dueSignals = this.signals.filter((s) => isFastSignal(s) || cycle % 3 === 0);
      const list = dueSignals.length > 0 ? dueSignals : this.signals;

      const proto = (this.sender.getProtocol?.() || '').toUpperCase();
      const is29BitCAN = proto === '7' || proto === '9' || proto === 'B' || proto === 'C';
      const mode01Header = is29BitCAN
        ? useFunctionalMode01Header
          ? '18DA10F1'
          : '18DB33F1'
        : useFunctionalMode01Header
          ? '7DF'
          : '7E0';

      const isMode01Sig = (s: SignalDefinition): boolean => {
        const hdr = (s.header || '7E0').trim().toUpperCase();
        const pid = s.modePid.replace(/\s+/g, '').toUpperCase();
        return hdr === '7E0' && /^01[0-9A-F]{2}$/.test(pid);
      };

      const handled = new Set<string>();
      let decodedAnyMode01 = false;
      const mode01Signals = list.filter(isMode01Sig);

      if (batchSupported && mode01Signals.length >= 2) {
        const slice = mode01Signals.slice(0, 6);
        const wire =
          '01 ' +
          slice.map((s) => s.modePid.replace(/\s+/g, '').toUpperCase().slice(2)).join(' ');
        if (await this.ensureHeader(mode01Header)) {
          try {
            const resp = await this.sender.sendCommand(wire, 1500);
            if (isUnsupportedResponse(resp)) {
              batchSupported = false;
            } else {
              const decoded = decodeMode01BatchResponse(slice, resp);
              if (decoded.size === 0) {
                batchSupported = false;
              } else {
                const now = Date.now();
                decodedAnyMode01 = true;
                for (const [sigId, val] of decoded) {
                  this.requestTimestamps.push(now);
                  this.latestValues[sigId] = val;
                  this.dirtyForUi = true;
                  handled.add(sigId);
                }
                this.logger.recordSample(now, this.latestValues);
              }
            }
          } catch {
            // fall back to individual polling below
          }
        }
      }

      for (const sig of list) {
        if (handled.has(sig.id)) continue;
        if (!this.polling || gen !== this.pollGeneration || !this.sender.isConnected()) break;
        const reqStart = Date.now();

        const targetHeader = isMode01Sig(sig)
          ? mode01Header
          : (sig.header || '7DF').trim().toUpperCase();
        await this.ensureHeader(targetHeader);

        const cmd = sig.modePid.replace(/\s+/g, '').toUpperCase();
        try {
          const resp = await this.sender.sendCommand(cmd, 1200);
          const now = Date.now();
          this.requestTimestamps.push(now);
          const val = decodeSignalResponse(sig, resp);
          if (val !== null) {
            if (isMode01Sig(sig)) decodedAnyMode01 = true;
            this.latestValues[sig.id] = val;
            this.dirtyForUi = true;
            this.logger.recordSample(now, this.latestValues);
          }
        } catch {
          // Skip transient timeout/error in loop
        }

        const minIntervalMs = 1000 / this.targetRateHz;
        const waitMs = minIntervalMs - (Date.now() - reqStart);
        if (waitMs > 1) {
          await sleep(waitMs);
        }
      }

      if (mode01Signals.length > 0 && !decodedAnyMode01) {
        useFunctionalMode01Header = !useFunctionalMode01Header;
      }

      if (handled.size === list.length && list.length > 0) {
        const minIntervalMs = 1000 / this.targetRateHz;
        if (minIntervalMs > 1) {
          await sleep(minIntervalMs);
        }
      }

      cycle += 1;
      if (list.length === 0) {
        await sleep(50);
      }
    }
  }

  private computeActualRateHz(now: number): number {
    this.requestTimestamps = this.requestTimestamps.filter((t) => now - t <= 1000);
    return Math.round(this.requestTimestamps.length * 10) / 10;
  }

  private evaluateAlerts(now: number): AlertEvent[] {
    const fired: AlertEvent[] = [];
    for (const rule of this.alertRules) {
      if (!rule.enabled) continue;
      const val = this.latestValues[rule.signalId];
      if (val === undefined) continue;
      if (evaluateOperator(val, rule.operator, rule.threshold)) {
        const last = this.lastAlertFiredAt.get(rule.id) ?? 0;
        if (now - last >= 3000) {
          this.lastAlertFiredAt.set(rule.id, now);
          fired.push({
            ruleId: rule.id,
            signalId: rule.signalId,
            signalName: rule.signalName,
            value: val,
            threshold: rule.threshold,
            operator: rule.operator,
            timestamp: now,
          });
        }
      }
    }
    return fired;
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
