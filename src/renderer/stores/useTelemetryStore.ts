import { create } from 'zustand';
import type { UnitCategory } from '../../shared/unitConverter';
import type {
  AlertEvent,
  AlertRule,
  LoggerConfig,
  LoggerStatus,
  SignalDefinition,
  StreamConfig,
  TelemetryBatch,
  UnitSystem,
} from '../../shared/types';

export interface HistoryPoint {
  t: number; // epoch seconds for uPlot
  v: number;
}

const MAX_RING_POINTS = 1800; // 60s @ 30 Hz

function playAlertBeep(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
  } catch {
    // ignore audio policy errors
  }
}

interface TelemetryStoreState {
  isPolling: boolean;
  pollingRateHz: number;
  actualRateHz: number;
  unitSystem: UnitSystem;
  customCategoryUnits: Partial<Record<UnitCategory, string>>;
  signalUnitOverrides: Record<string, string>;
  exportInDisplayUnits: boolean;
  values: Record<string, number>;
  history: Record<string, HistoryPoint[]>;

  alertRules: AlertRule[];
  recentAlerts: AlertEvent[];

  loggerStatus: LoggerStatus;
  streamConfig: StreamConfig;

  initTelemetryListeners: () => () => void;
  startPolling: (signals: SignalDefinition[]) => Promise<void>;
  stopPolling: () => Promise<void>;
  setPollingRateHz: (rate: number) => Promise<void>;
  setUnitSystem: (sys: UnitSystem) => void;
  setCustomCategoryUnit: (cat: UnitCategory, unit: string) => void;
  setSignalUnitOverride: (signalId: string, unit: string) => void;
  setExportInDisplayUnits: (enabled: boolean) => void;

  addAlertRule: (rule: AlertRule) => Promise<void>;
  removeAlertRule: (id: string) => Promise<void>;
  dismissAlert: (ruleId: string, timestamp: number) => void;

  startRecording: (config?: Partial<LoggerConfig>) => Promise<void>;
  stopRecording: () => Promise<void>;
  addMarker: (label: string) => Promise<void>;
  openLogsFolder: () => Promise<void>;
  logsDir: string | null;
  fetchLogsDir: () => Promise<void>;
  selectLogsDir: () => Promise<string | null>;
  resetLogsDir: () => Promise<void>;

  updateStreamConfig: (cfg: StreamConfig) => Promise<void>;
}

function loadAlertRules(): AlertRule[] {
  try {
    const raw = localStorage.getItem('canopy_alert_rules');
    if (raw) {
      const parsed = JSON.parse(raw) as AlertRule[];
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function saveAlertRules(rules: AlertRule[]): void {
  try {
    localStorage.setItem('canopy_alert_rules', JSON.stringify(rules));
  } catch {
    // ignore
  }
}

export const useTelemetryStore = create<TelemetryStoreState>((set, get) => ({
  isPolling: false,
  pollingRateHz: 20,
  actualRateHz: 0,
  unitSystem: (localStorage.getItem('canopy_unit_system') as UnitSystem) || 'metric',
  customCategoryUnits: (() => {
    try {
      const r = localStorage.getItem('canopy_custom_units');
      return r ? (JSON.parse(r) as Partial<Record<UnitCategory, string>>) : {};
    } catch {
      return {};
    }
  })(),
  signalUnitOverrides: (() => {
    try {
      const r = localStorage.getItem('canopy_signal_unit_overrides');
      return r ? (JSON.parse(r) as Record<string, string>) : {};
    } catch {
      return {};
    }
  })(),
  exportInDisplayUnits: localStorage.getItem('canopy_export_display_units') === '1',
  values: {},
  history: {},

  alertRules: loadAlertRules(),
  recentAlerts: [],

  loggerStatus: {
    isRecording: false,
    isArmed: false,
    currentFilePath: null,
    startedAt: null,
    sampleCount: 0,
    bytesWritten: 0,
    partIndex: 1,
    markers: [],
  },
  streamConfig: {
    wsEnabled: false,
    wsPort: 8765,
    udpEnabled: false,
    udpHost: '127.0.0.1',
    udpPort: 5000,
    udpFormat: 'binary_f64',
    udpRateHz: 20,
    httpEnabled: false,
    httpPort: 8080,
    vehicleName: 'Ford Mustang Mach-E',
    channelIds: [],
    channelMeta: [],
  },

  initTelemetryListeners: () => {
    const api = window.canopy;
    if (!api) return () => {};

    void api.getLoggerStatus().then((loggerStatus) => set({ loggerStatus }));
    void api.getLogsDir?.().then((logsDir) => set({ logsDir }));
    void api.getStreamConfig().then((streamConfig) => set({ streamConfig }));
    void api.setAlertRules(get().alertRules);

    let pendingBatches: TelemetryBatch[] = [];
    let rafId: number | null = null;

    const flushBatches = () => {
      rafId = null;
      if (pendingBatches.length === 0) return;
      const batches = pendingBatches;
      pendingBatches = [];

      set((prev) => {
        const nextHistory = { ...prev.history };
        let nextValues = prev.values;
        let latestRate = prev.actualRateHz;
        let nextAlerts = prev.recentAlerts;

        for (const batch of batches) {
          const tSec = batch.timestamp / 1000;
          nextValues = { ...nextValues, ...batch.values };
          latestRate = batch.actualRateHz;

          for (const [sigId, val] of Object.entries(batch.values)) {
            let arr = nextHistory[sigId];
            if (!arr) {
              arr = [];
              nextHistory[sigId] = arr;
            } else {
              arr = [...arr];
              nextHistory[sigId] = arr;
            }
            arr.push({ t: tSec, v: val });
            if (arr.length > MAX_RING_POINTS) {
              arr.shift();
            }
          }

          if (batch.alerts.length > 0) {
            const hasSound = batch.alerts.some((a) =>
              prev.alertRules.find((r) => r.id === a.ruleId)?.soundEnabled
            );
            if (hasSound) playAlertBeep();
            nextAlerts = [...batch.alerts, ...nextAlerts].slice(0, 10);
          }
        }

        return {
          values: nextValues,
          history: nextHistory,
          actualRateHz: latestRate,
          recentAlerts: nextAlerts,
        };
      });
    };

    const unsubBatch = api.onTelemetryBatch((batch) => {
      pendingBatches.push(batch);
      if (rafId === null) {
        if (typeof requestAnimationFrame === 'function') {
          rafId = requestAnimationFrame(flushBatches);
        } else {
          flushBatches();
        }
      }
    });

    const unsubLogger = api.onLoggerStatus((loggerStatus) => set({ loggerStatus }));

    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      unsubBatch();
      unsubLogger();
    };
  },

  startPolling: async (signals) => {
    const api = window.canopy;
    if (!api) return;
    await api.startPolling(signals, get().pollingRateHz);
    set({ isPolling: true });
  },

  stopPolling: async () => {
    const api = window.canopy;
    if (!api) return;
    await api.stopPolling();
    set({ isPolling: false, actualRateHz: 0 });
  },

  setPollingRateHz: async (rate) => {
    const clamped = Math.max(1, Math.min(60, Math.round(rate)));
    set({ pollingRateHz: clamped });
    await window.canopy?.setPollingRate(clamped);
  },

  setUnitSystem: (unitSystem) => {
    localStorage.setItem('canopy_unit_system', unitSystem);
    set({ unitSystem });
  },

  setCustomCategoryUnit: (cat, unit) => {
    const next = { ...get().customCategoryUnits };
    if (!unit || unit === 'follow') delete next[cat];
    else next[cat] = unit;
    localStorage.setItem('canopy_custom_units', JSON.stringify(next));
    set({ customCategoryUnits: next });
  },

  setSignalUnitOverride: (signalId, unit) => {
    const next = { ...get().signalUnitOverrides };
    if (!unit || unit === 'follow') delete next[signalId];
    else next[signalId] = unit;
    localStorage.setItem('canopy_signal_unit_overrides', JSON.stringify(next));
    set({ signalUnitOverrides: next });
  },

  setExportInDisplayUnits: (exportInDisplayUnits) => {
    localStorage.setItem('canopy_export_display_units', exportInDisplayUnits ? '1' : '0');
    set({ exportInDisplayUnits });
  },

  addAlertRule: async (rule) => {
    const next = [...get().alertRules, rule];
    saveAlertRules(next);
    set({ alertRules: next });
    await window.canopy?.setAlertRules(next);
  },

  removeAlertRule: async (id) => {
    const next = get().alertRules.filter((r) => r.id !== id);
    saveAlertRules(next);
    set({ alertRules: next });
    await window.canopy?.setAlertRules(next);
  },

  dismissAlert: (ruleId, timestamp) => {
    set((prev) => ({
      recentAlerts: prev.recentAlerts.filter(
        (a) => !(a.ruleId === ruleId && a.timestamp === timestamp)
      ),
    }));
  },

  startRecording: async (config) => {
    const api = window.canopy;
    if (!api) return;
    const status = await api.startRecording(config ?? {});
    set({ loggerStatus: status });
  },

  stopRecording: async () => {
    const api = window.canopy;
    if (!api) return;
    const status = await api.stopRecording();
    set({ loggerStatus: status });
  },

  addMarker: async (label) => {
    const api = window.canopy;
    if (!api) return;
    const status = await api.addLogMarker(label);
    set({ loggerStatus: status });
  },

  logsDir: null,

  fetchLogsDir: async () => {
    const dir = await window.canopy?.getLogsDir?.();
    if (typeof dir === 'string') set({ logsDir: dir });
  },

  selectLogsDir: async () => {
    const dir = await window.canopy?.selectLogsDir?.();
    if (typeof dir === 'string') {
      set({ logsDir: dir });
      return dir;
    }
    return null;
  },

  resetLogsDir: async () => {
    const dir = await window.canopy?.resetLogsDir?.();
    if (typeof dir === 'string') set({ logsDir: dir });
  },

  openLogsFolder: async () => {
    await window.canopy?.openLogsFolder();
  },

  updateStreamConfig: async (cfg) => {
    const api = window.canopy;
    if (!api) return;
    const saved = await api.setStreamConfig(cfg);
    set({ streamConfig: saved });
  },
}));
