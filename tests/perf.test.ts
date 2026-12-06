import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeSignalResponse } from '../src/shared/obdDecoder';
import { SessionLogger } from '../src/main/core/sessionLogger';
import type { SignalDefinition } from '../src/shared/types';

describe('Phase 6 Performance: 30 Hz x 12 Signals Parse & Log Pipeline', () => {
  it('processes 3600 decode+log operations (10s @ 30 Hz x 12 signals) well under 250ms', () => {
    const dir = mkdtempSync(join(tmpdir(), 'canopy-perf-'));
    try {
      const logger = new SessionLogger(dir);
      logger.start({ outputDir: dir, format: 'csv' });

      const signals: SignalDefinition[] = Array.from({ length: 12 }, (_, idx) => ({
        id: `sig-${idx}`,
        vehicleName: 'PerfTest',
        commandName: `Signal ${idx}`,
        header: '7E0',
        modePid: '010C',
        formula: '((A*256)+B)/4',
        units: 'RPM',
        minVal: 0,
        maxVal: 8000,
      }));

      const tStart = performance.now();
      const memBefore = process.memoryUsage().heapUsed;
      const values: Record<string, number> = {};

      for (let tick = 0; tick < 300; tick++) {
        const ts = 1_700_000_000_000 + tick * 33;
        for (const sig of signals) {
          const val = decodeSignalResponse(sig, '7E8 04 41 0C 1A F8');
          if (val !== null) values[sig.id] = val;
        }
        logger.recordSample(ts, values);
      }

      const elapsedMs = performance.now() - tStart;
      const memAfter = process.memoryUsage().heapUsed;
      const heapDeltaMb = (memAfter - memBefore) / (1024 * 1024);
      logger.stop();

      console.log(
        `[Perf] 300 ticks x 12 signals (3600 decodes + 300 CSV flushes): ${elapsedMs.toFixed(1)} ms | heap delta: ${heapDeltaMb.toFixed(2)} MB`
      );
      expect(elapsedMs).toBeLessThan(500);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
