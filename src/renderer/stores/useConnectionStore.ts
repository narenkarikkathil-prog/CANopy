import { create } from 'zustand';
import type {
  ATLogEntry,
  AdapterCapabilities,
  ConnectRequest,
  ConnectionState,
  ConnectionStatusSnapshot,
  DataRateBenchmark,
  DiscoveredDevice,
  TransportError,
  TransportKind,
} from '../../shared/types';

const MAX_LOG_ENTRIES = 300;

interface ConnectionStoreState {
  state: ConnectionState;
  device: DiscoveredDevice | null;
  capabilities: AdapterCapabilities | null;
  lastError: TransportError | null;
  rememberedDevice: DiscoveredDevice | null;
  bleAvailable: boolean;
  bleUnavailableReason?: string;

  devices: DiscoveredDevice[];
  isScanning: boolean;
  logs: ATLogEntry[];
  lastBenchmark: DataRateBenchmark | null;
  isBenchmarking: boolean;
  initialized: boolean;

  initListeners: () => () => void;
  scanDevices: (transports?: TransportKind[]) => Promise<void>;
  connect: (req: ConnectRequest) => Promise<void>;
  disconnect: () => Promise<void>;
  reconnectLast: () => Promise<void>;
  sendCommand: (cmd: string) => Promise<string>;
  runBenchmark: (sampleCount?: number) => Promise<void>;
  forgetRememberedDevice: () => Promise<void>;
  openWindowsBluetoothSettings: () => Promise<void>;
  clearLogs: () => void;
}

let listenerRefCount = 0;
let activeIpcUnsub: (() => void) | null = null;

function applySnapshot(snapshot: ConnectionStatusSnapshot) {
  return {
    state: snapshot.state,
    device: snapshot.device,
    capabilities: snapshot.capabilities,
    lastError: snapshot.lastError,
    rememberedDevice: snapshot.rememberedDevice,
    bleAvailable: snapshot.bleAvailable,
    bleUnavailableReason: snapshot.bleUnavailableReason,
    ...(snapshot.state === 'disconnected' ? { lastBenchmark: null } : {}),
  };
}

export const useConnectionStore = create<ConnectionStoreState>((set, get) => ({
  state: 'disconnected',
  device: null,
  capabilities: null,
  lastError: null,
  rememberedDevice: null,
  bleAvailable: false,
  bleUnavailableReason: undefined,

  devices: [],
  isScanning: false,
  logs: [],
  lastBenchmark: null,
  isBenchmarking: false,
  initialized: false,

  initListeners: () => {
    const api = window.canopy;
    if (!api) return () => {};

    listenerRefCount += 1;
    if (listenerRefCount === 1) {
      if (!get().initialized) {
        set({ initialized: true });
        void api.getStatus().then((snapshot) => set(applySnapshot(snapshot)));
      }

      const unsubStatus = api.onStatusChange((snapshot) => {
        set(applySnapshot(snapshot));
      });

      const unsubDevices = api.onDevicesUpdated((devices) => {
        set({ devices });
      });

      const unsubLog = api.onLogEntry((entry) => {
        set((prev) => {
          const last = prev.logs[prev.logs.length - 1];
          if (
            last &&
            last.timestamp === entry.timestamp &&
            last.direction === entry.direction &&
            last.text === entry.text
          ) {
            return prev;
          }
          const next = [...prev.logs, entry];
          return { logs: next.length > MAX_LOG_ENTRIES ? next.slice(-MAX_LOG_ENTRIES) : next };
        });
      });

      const unsubError = api.onError((err) => {
        set({ lastError: err });
      });

      activeIpcUnsub = () => {
        unsubStatus();
        unsubDevices();
        unsubLog();
        unsubError();
      };
    }

    return () => {
      listenerRefCount = Math.max(0, listenerRefCount - 1);
      if (listenerRefCount === 0 && activeIpcUnsub) {
        activeIpcUnsub();
        activeIpcUnsub = null;
      }
    };
  },

  scanDevices: async (transports) => {
    const api = window.canopy;
    if (!api) return;
    set({ isScanning: true, lastError: null });
    try {
      const devices = await api.scanDevices(transports);
      set({ devices });
    } finally {
      set({ isScanning: false });
    }
  },

  connect: async (req) => {
    const api = window.canopy;
    if (!api) return;
    set({ lastError: null });
    try {
      await api.connect(req);
    } catch (err) {
      if (!get().lastError) {
        set({
          lastError: {
            code: 'CONNECT_FAILED',
            message: err instanceof Error ? err.message : String(err),
            suggestion: 'Check adapter power and vehicle ignition, then retry.',
            transport: req.device.transport,
            recoverable: true,
          },
        });
      }
    }
  },

  disconnect: async () => {
    const api = window.canopy;
    if (!api) return;
    await api.disconnect();
  },

  reconnectLast: async () => {
    const api = window.canopy;
    if (!api) return;
    set({ lastError: null });
    try {
      await api.reconnectLast();
    } catch (err) {
      if (!get().lastError) {
        set({
          lastError: {
            code: 'RECONNECT_FAILED',
            message: err instanceof Error ? err.message : String(err),
            suggestion: 'Try scanning for the adapter again.',
            transport: get().rememberedDevice?.transport ?? 'usb',
            recoverable: true,
          },
        });
      }
    }
  },

  sendCommand: async (cmd) => {
    const api = window.canopy;
    if (!api) throw new Error('Desktop bridge unavailable');
    return api.sendCommand(cmd);
  },

  runBenchmark: async (sampleCount = 15) => {
    const api = window.canopy;
    if (!api) return;
    set({ isBenchmarking: true });
    try {
      const result = await api.runBenchmark(sampleCount);
      set({ lastBenchmark: result });
    } finally {
      set({ isBenchmarking: false });
    }
  },

  forgetRememberedDevice: async () => {
    const api = window.canopy;
    if (!api) return;
    await api.forgetRememberedDevice();
  },

  openWindowsBluetoothSettings: async () => {
    const api = window.canopy;
    if (!api) return;
    await api.openWindowsBluetoothSettings();
  },

  clearLogs: () => set({ logs: [] }),
}));
