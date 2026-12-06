import { EventEmitter } from 'node:events';
import type { CanFrame, DbcDatabase } from '../../shared/types';
import { decodeCanFrameWithDbc } from '../../shared/dbcParser';

export class CanMonitor extends EventEmitter {
  private running = false;
  private dbc: DbcDatabase | null = null;
  private frameTable = new Map<string, CanFrame>();
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private simTimer: ReturnType<typeof setInterval> | null = null;
  private filterId = '';

  public setDbcDatabase(db: DbcDatabase | null): void {
    this.dbc = db;
  }

  public start(filterId = ''): void {
    this.stop();
    this.filterId = filterId.trim().toUpperCase();
    this.frameTable.clear();
    this.running = true;

    // Emit snapshots at ~15 Hz to keep the frame table smooth
    this.flushTimer = setInterval(() => {
      if (!this.running) return;
      const frames = Array.from(this.frameTable.values()).sort((a, b) => a.id.localeCompare(b.id));
      this.emit('frames', frames);
    }, 66);

    // Generate realistic simulated CAN bus traffic for offline monitor testing
    this.simTimer = setInterval(() => {
      if (!this.running) return;
      const now = Date.now();
      const t = now / 1000;
      const rpmRaw = Math.round((900 + 1200 * (0.5 + 0.5 * Math.sin(t))) * 4);
      const speedRaw = Math.round(60 + 25 * Math.sin(t * 0.4));

      this.ingestFrame('7E8', [0x04, 0x41, 0x0c, (rpmRaw >> 8) & 0xff, rpmRaw & 0xff, 0x00, 0x00, 0x00], now);
      this.ingestFrame('201', [(rpmRaw >> 8) & 0xff, rpmRaw & 0xff, speedRaw & 0xff, 0x10, 0x80, 0x00, 0x00, (now >> 4) & 0xff], now);
      this.ingestFrame('420', [0x58, 0x44, 0x00, 0x01, 0x2a, 0x00, 0x00, 0x00], now);
    }, 100);
  }

  public ingestRawLine(line: string, now = Date.now()): void {
    const clean = line.replace(/[>\r\n]/g, '').trim();
    const parts = clean.split(/\s+/);
    if (parts.length < 2) return;
    const id = parts[0].toUpperCase();
    if (!/^[0-9A-F]{3,8}$/.test(id)) return;
    const data = parts.slice(1).map((h) => parseInt(h, 16)).filter((n) => !Number.isNaN(n));
    this.ingestFrame(id, data, now);
  }

  public ingestFrame(id: string, data: number[], now = Date.now()): void {
    if (this.filterId && !id.includes(this.filterId)) return;

    const prev = this.frameTable.get(id);
    let changedMask = 0;
    if (prev) {
      for (let i = 0; i < Math.min(data.length, prev.data.length); i++) {
        if (data[i] !== prev.data[i]) {
          changedMask |= 1 << i;
        }
      }
    }

    const decodedSignals = this.dbc ? decodeCanFrameWithDbc(this.dbc, id, data) : undefined;

    this.frameTable.set(id, {
      id,
      dlc: data.length,
      data,
      timestamp: now,
      count: (prev?.count ?? 0) + 1,
      deltaMs: prev ? now - prev.timestamp : 0,
      changedMask,
      decodedSignals,
    });
  }

  public stop(): void {
    this.running = false;
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    if (this.simTimer) {
      clearInterval(this.simTimer);
      this.simTimer = null;
    }
  }
}
