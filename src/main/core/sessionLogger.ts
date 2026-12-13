import { closeSync, mkdirSync, openSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import type { AlertOperator, LoggerConfig, LoggerStatus } from '../../shared/types';

export function evaluateOperator(val: number, op: AlertOperator, threshold: number): boolean {
  switch (op) {
    case '>': return val > threshold;
    case '<': return val < threshold;
    case '>=': return val >= threshold;
    case '<=': return val <= threshold;
    case '==': return Math.abs(val - threshold) < 1e-6;
  }
}

export class SessionLogger {
  private config: LoggerConfig;
  private fd: number | null = null;
  private currentFilePath: string | null = null;
  private startedAt: number | null = null;
  private partStartedAt: number | null = null;
  private sampleCount = 0;
  private bytesWritten = 0;
  private partIndex = 1;
  private isRecording = false;
  private isArmed = false;
  private channelOrder: string[] = [];
  private markers: Array<{ timestamp: number; label: string }> = [];
  private sessionBaseName = '';

  constructor(defaultOutputDir: string) {
    this.config = {
      outputDir: defaultOutputDir,
      format: 'csv',
      maxFileSizeMb: 50,
      maxDurationMin: 60,
      startTrigger: null,
      stopOnDisconnect: true,
    };
  }

  public setOutputDir(outputDir: string): void {
    this.config.outputDir = outputDir;
  }

  public getStatus(): LoggerStatus {
    return {
      isRecording: this.isRecording,
      isArmed: this.isArmed,
      currentFilePath: this.currentFilePath,
      startedAt: this.startedAt,
      sampleCount: this.sampleCount,
      bytesWritten: this.bytesWritten,
      partIndex: this.partIndex,
      markers: [...this.markers],
    };
  }

  public start(partialConfig?: Partial<LoggerConfig>): LoggerStatus {
    this.stop();
    if (partialConfig) {
      this.config = { ...this.config, ...partialConfig };
    }

    mkdirSync(this.config.outputDir, { recursive: true });
    this.sessionBaseName = `canopy-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    this.partIndex = 1;
    this.sampleCount = 0;
    this.bytesWritten = 0;
    this.markers = [];
    this.channelOrder = [];

    if (this.config.startTrigger) {
      this.isArmed = true;
      this.isRecording = false;
      return this.getStatus();
    }

    this.beginWriting(Date.now());
    return this.getStatus();
  }

  private beginWriting(now: number): void {
    this.isArmed = false;
    this.isRecording = true;
    this.startedAt = now;
    this.partStartedAt = now;
    this.openPartFile();
  }

  private openPartFile(): void {
    if (this.fd !== null) {
      try {
        closeSync(this.fd);
      } catch {
        // ignore
      }
      this.fd = null;
    }

    const ext = this.config.format === 'json' ? 'jsonl' : 'csv';
    const suffix = this.partIndex > 1 ? `-part${this.partIndex}` : '';
    const filePath = join(this.config.outputDir, `${this.sessionBaseName}${suffix}.${ext}`);
    this.currentFilePath = filePath;
    this.fd = openSync(filePath, 'a');
    this.bytesWritten = 0;

    if (this.config.format === 'csv' && this.channelOrder.length > 0) {
      this.writeCsvHeader();
    }
  }

  private writeCsvHeader(): void {
    const header = [
      'Timestamp (ISO)',
      'Elapsed Time (s)',
      'Timestamp (ms)',
      'Marker',
      ...this.channelOrder,
    ].join(',') + '\n';
    this.writeRaw(header);
  }

  private writeRaw(chunk: string): void {
    if (this.fd === null) return;
    const buf = Buffer.from(chunk, 'utf8');
    writeSync(this.fd, buf);
    this.bytesWritten += buf.length;
  }

  public recordSample(timestamp: number, values: Record<string, number>): void {
    if (this.isArmed && this.config.startTrigger) {
      const trig = this.config.startTrigger;
      const val = values[trig.signalId];
      if (val !== undefined && evaluateOperator(val, trig.operator, trig.threshold)) {
        this.beginWriting(timestamp);
      } else {
        return;
      }
    }

    if (!this.isRecording || this.fd === null) return;

    // Check auto-split thresholds
    const maxBytes = this.config.maxFileSizeMb * 1024 * 1024;
    const maxMs = this.config.maxDurationMin * 60 * 1000;
    if (
      (maxBytes > 0 && this.bytesWritten >= maxBytes) ||
      (maxMs > 0 && this.partStartedAt !== null && timestamp - this.partStartedAt >= maxMs)
    ) {
      this.partIndex += 1;
      this.partStartedAt = timestamp;
      this.openPartFile();
    }

    // Initialize channel columns on first sample if CSV
    if (this.channelOrder.length === 0) {
      this.channelOrder = Object.keys(values).sort();
      if (this.config.format === 'csv') {
        this.writeCsvHeader();
      }
    } else {
      for (const k of Object.keys(values)) {
        if (!this.channelOrder.includes(k)) {
          this.channelOrder.push(k);
        }
      }
    }

    const elapsedSec = this.startedAt ? ((timestamp - this.startedAt) / 1000).toFixed(3) : '0.000';
    const pendingMarker = this.markers.find(
      (m) => m.timestamp >= timestamp - 100 && m.timestamp <= timestamp + 100
    );

    if (this.config.format === 'json') {
      const line = JSON.stringify({
        timestamp,
        iso: new Date(timestamp).toISOString(),
        elapsedSec: parseFloat(elapsedSec),
        marker: pendingMarker?.label ?? null,
        values,
      }) + '\n';
      this.writeRaw(line);
    } else {
      const cols = [
        new Date(timestamp).toISOString(),
        elapsedSec,
        String(timestamp),
        pendingMarker ? `"${pendingMarker.label.replace(/"/g, '""')}"` : '',
        ...this.channelOrder.map((ch) => {
          const v = values[ch];
          return v === undefined || !Number.isFinite(v) ? '' : String(Math.round(v * 10000) / 10000);
        }),
      ];
      this.writeRaw(cols.join(',') + '\n');
    }

    this.sampleCount += 1;
  }

  public addMarker(label: string): LoggerStatus {
    const marker = { timestamp: Date.now(), label: label.trim() || 'Marker' };
    this.markers.push(marker);
    if (this.currentFilePath) {
      try {
        writeFileSync(
          `${this.currentFilePath}.markers.json`,
          JSON.stringify(this.markers, null, 2)
        );
      } catch {
        // ignore
      }
    }
    return this.getStatus();
  }

  public handleDisconnect(): void {
    if (this.config.stopOnDisconnect && (this.isRecording || this.isArmed)) {
      this.stop();
    }
  }

  public stop(): LoggerStatus {
    this.isRecording = false;
    this.isArmed = false;
    if (this.fd !== null) {
      try {
        closeSync(this.fd);
      } catch {
        // ignore
      }
      this.fd = null;
    }
    return this.getStatus();
  }
}
