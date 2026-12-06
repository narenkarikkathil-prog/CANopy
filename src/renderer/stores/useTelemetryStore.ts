import { create } from 'zustand';
import type {
  AlertEvent,
  AlertRule,
  LoggerConfig,
  LoggerStatus,
  SignalDefinition,
  StreamConfig,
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

  addAlertRule: (rule: AlertRule) => Promise<void>;
  removeAlertRule: (id: string) => Promise<void>;
  dismissAlert: (ruleId: string, timestamp: number) => void;

  startRecording: (config?: Partial<LoggerConfig>) => Promise<void>;
  stopRecording: () => Promise<void>;
  addMarker: (label: string) => Promise<void>;
  openLogsFolder: () => Promise<void>;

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
    udpPort: 9876,
  },

  initTelemetryListeners: () => {
    const api = window.canopy;
    if (!api) return () => {};

    void api.getLoggerStatus().then((loggerStatus) => set({ loggerStatus }));
    void api.getStreamConfig().then((streamConfig) => set({ streamConfig }));
    void api.setAlertRules(get().alertRules);

    const unsubBatch = api.onTelemetryBatch((batch) => {
      const tSec = batch.timestamp / 1000;
      set((prev) => {
        const nextHistory = { ...prev.history };
        for (const [sigId, val] of Object.entries(batch.values)) {
          const arr = nextHistory[sigId] ? [...nextHistory[sigId]] : [];
          arr.push({ t: tSec, v: val });
          if (arr.length > MAX_RING_POINTS) {
            arr.splice(0, arr.length - MAX_RING_POINTS);
          }
          nextHistory[sigId] = arr;
        }

        let nextAlerts = prev.recentAlerts;
        if (batch.alerts.length > 0) {
          const hasSound = batch.alerts.some((a) =>
            prev.alertRules.find((r) => r.id === a.ruleId)?.soundEnabled
          );
          if (hasSound) playAlertBeep();
          nextAlerts = [...batch.alerts, ...prev.recentAlerts].slice(0, 10);
        }

        return {
          values: { ...prev.values, ...batch.values },
          history: nextHistory,
          actualRateHz: batch.actualRateHz,
          recentAlerts: nextAlerts,
        };
      });
    });

    const unsubLogger = api.onLoggerStatus((loggerStatus) => set({ loggerStatus }));

    return () => {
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
