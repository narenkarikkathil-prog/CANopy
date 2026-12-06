import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import type {
  ExtensionManifest,
  LoadedExtension,
  SignalDefinition,
  SignalPackV1,
} from '../../shared/types';
import { isReadOnlyModePid } from '../../shared/obdDecoder';

const WIDGET_CSP =
  '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\';">';

function isInsideDir(parentDir: string, targetPath: string): boolean {
  const parent = resolve(parentDir);
  const target = resolve(targetPath);
  return target === parent || target.startsWith(parent + sep);
}

export function validateSignalPack(raw: unknown): {
  valid: boolean;
  signals: SignalDefinition[];
  error?: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { valid: false, signals: [], error: 'Signal pack must be a JSON object' };
  }
  const pack = raw as Partial<SignalPackV1>;
  if (pack.schemaVersion !== 1 || !pack.vehicleName || !Array.isArray(pack.signals)) {
    return { valid: false, signals: [], error: 'Invalid signal pack schemaVersion or fields' };
  }

  const out: SignalDefinition[] = [];
  for (const sig of pack.signals) {
    if (!sig.id || !sig.commandName || !sig.modePid || !sig.formula) {
      return { valid: false, signals: [], error: `Signal "${sig.id || '?'}" is missing required fields` };
    }
    if (!isReadOnlyModePid(sig.modePid)) {
      return {
        valid: false,
        signals: [],
        error: `Blocked non-read-only service in signal "${sig.id}" (${sig.modePid})`,
      };
    }
    out.push({ ...sig, vehicleName: pack.vehicleName, isCustom: true });
  }

  return { valid: true, signals: out };
}

export function loadExtensionsFromDir(extensionsDir: string): LoadedExtension[] {
  mkdirSync(extensionsDir, { recursive: true });
  const entries = readdirSync(extensionsDir);
  const loaded: LoadedExtension[] = [];

  for (const name of entries) {
    const extDir = join(extensionsDir, name);
    if (!statSync(extDir).isDirectory()) continue;

    const manifestPath = join(extDir, 'canopy-extension.json');
    if (!existsSync(manifestPath)) continue;

    try {
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as ExtensionManifest;
      if (manifest.apiVersion !== 1 || !manifest.id || !manifest.name || !manifest.version) {
        loaded.push({
          manifest: {
            apiVersion: 1,
            id: name,
            name,
            version: '0.0.0',
            type: 'widget',
          },
          signals: [],
          error: 'Unsupported apiVersion or missing manifest fields (expected apiVersion: 1)',
        });
        continue;
      }

      let signals: SignalDefinition[] = [];
      if (manifest.signalsFile) {
        const sigPath = join(extDir, manifest.signalsFile);
        if (!isInsideDir(extDir, sigPath) || !existsSync(sigPath)) {
          throw new Error(`Invalid signalsFile path: ${manifest.signalsFile}`);
        }
        const packRes = validateSignalPack(JSON.parse(readFileSync(sigPath, 'utf8')));
        if (!packRes.valid) {
          throw new Error(packRes.error || 'Invalid signal pack');
        }
        signals = packRes.signals;
      }

      let widgetHtml: string | undefined;
      if (manifest.widgetEntry) {
        const htmlPath = join(extDir, manifest.widgetEntry);
        if (!isInsideDir(extDir, htmlPath) || !existsSync(htmlPath)) {
          throw new Error(`Invalid widgetEntry path: ${manifest.widgetEntry}`);
        }
        const rawHtml = readFileSync(htmlPath, 'utf8');
        widgetHtml = rawHtml.includes('<head>')
          ? rawHtml.replace('<head>', `<head>${WIDGET_CSP}`)
          : `${WIDGET_CSP}${rawHtml}`;
      }

      loaded.push({ manifest, signals, widgetHtml });
    } catch (err) {
      loaded.push({
        manifest: {
          apiVersion: 1,
          id: name,
          name,
          version: '0.0.0',
          type: 'widget',
        },
        signals: [],
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return loaded;
}
