import { EventEmitter } from 'node:events';
import type {
  AlertEvent,
  AlertRule,
  SignalDefinition,
  TelemetryBatch,
} from '../../shared/types';
import { decodeSignalResponse, isReadOnlyModePid } from '../../shared/obdDecoder';
import { evaluateOperator, SessionLogger } from './sessionLogger';
import { StreamServer } from './streamServer';

export interface CommandSender {
  sendCommand(cmd: string, timeoutMs?: number): Promise<string>;
  isConnected(): boolean;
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

  private async pollLoop(gen: number): Promise<void> {
    let cycle = 0;

    while (this.polling && gen === this.pollGeneration && this.sender.isConnected()) {
      const cycleStart = Date.now();
      const dueSignals = this.signals.filter((s) => isFastSignal(s) || cycle % 3 === 0);
      const list = dueSignals.length > 0 ? dueSignals : this.signals;

      for (const sig of list) {
        if (!this.polling || !this.sender.isConnected()) break;

        const targetHeader = (sig.header || '7DF').trim().toUpperCase();
        if (targetHeader && targetHeader !== this.activeHeader) {
          try {
            await this.sender.sendCommand(`AT SH ${targetHeader}`, 800);
            this.activeHeader = targetHeader;
          } catch {
            // Continue even if header switch fails
          }
        }

        const cmd = sig.modePid.replace(/\s+/g, '').toUpperCase();
        try {
          const resp = await this.sender.sendCommand(cmd, 1200);
          const now = Date.now();
          this.requestTimestamps.push(now);
          const val = decodeSignalResponse(sig, resp);
          if (val !== null) {
            this.latestValues[sig.id] = val;
            this.dirtyForUi = true;
            this.logger.recordSample(now, this.latestValues);
          }
        } catch {
          // Skip transient timeout/error in loop
        }

        const minIntervalMs = 1000 / this.targetRateHz;
        const elapsed = Date.now() - cycleStart;
        if (elapsed < minIntervalMs) {
          await sleep(Math.min(50, minIntervalMs - elapsed));
        }
      }

      cycle += 1;
      if (list.length === 0) {
        await sleep(50);
      }
    }
  }

  private computeActualRateHz(now: number): number {
    this.requestTimestamps = this.requestTimestamps.filter((t) => now - t <= 2000);
    return Math.round((this.requestTimestamps.length / 2) * 10) / 10;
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
