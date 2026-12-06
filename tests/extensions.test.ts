import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadExtensionsFromDir, validateSignalPack } from '../electron/core/extensionLoader';

describe('Extension Loader & Signal Pack Validation', () => {
  it('accepts valid read-only signal packs and rejects ECU-writing services', () => {
    const ok = validateSignalPack({
      schemaVersion: 1,
      vehicleName: 'Test Car',
      signals: [
        {
          id: 'custom-rpm',
          commandName: 'RPM',
          header: '7E0',
          modePid: '010C',
          formula: '((A*256)+B)/4',
          units: 'RPM',
          minVal: 0,
          maxVal: 8000,
        },
      ],
    });
    expect(ok.valid).toBe(true);
    expect(ok.signals).toHaveLength(1);

    const bad = validateSignalPack({
      schemaVersion: 1,
      vehicleName: 'Test Car',
      signals: [
        {
          id: 'bad-write',
          commandName: 'Flash Write',
          header: '7E0',
          modePid: '2EF190',
          formula: 'A',
          units: '',
          minVal: 0,
          maxVal: 255,
        },
      ],
    });
    expect(bad.valid).toBe(false);
    expect(bad.error).toContain('Blocked non-read-only');
  });

  it('loads valid sandboxed widget extensions and injects strict CSP', () => {
    const dir = mkdtempSync(join(tmpdir(), 'canopy-ext-'));
    try {
      const extDir = join(dir, 'sample-widget');
      mkdirSync(join(extDir, 'widget'), { recursive: true });
      writeFileSync(
        join(extDir, 'canopy-extension.json'),
        JSON.stringify({
          apiVersion: 1,
          id: 'sample-widget',
          name: 'Sample Shift Light',
          version: '1.0.0',
          type: 'widget',
          widgetEntry: 'widget/index.html',
        })
      );
      writeFileSync(
        join(extDir, 'widget', 'index.html'),
        '<html><head></head><body>Shift Light</body></html>'
      );

      const list = loadExtensionsFromDir(dir);
      expect(list).toHaveLength(1);
      expect(list[0].error).toBeUndefined();
      expect(list[0].widgetHtml).toContain('Content-Security-Policy');
      expect(list[0].widgetHtml).toContain("default-src 'none'");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
