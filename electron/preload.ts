import { contextBridge, ipcRenderer } from 'electron';
import type {
  ATLogEntry,
  AlertRule,
  CanFrame,
  CanopyBridgeAPI,
  ConnectRequest,
  ConnectionStatusSnapshot,
  DbcDatabase,
  DiscoveredDevice,
  LoggerConfig,
  LoggerStatus,
  SignalDefinition,
  StreamConfig,
  TelemetryBatch,
  TransportError,
  TransportKind,
} from './shared/types';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: CanopyBridgeAPI = {
  scanDevices: (transports?: TransportKind[]) => ipcRenderer.invoke('canopy:scan', transports),
  connect: (req: ConnectRequest) => ipcRenderer.invoke('canopy:connect', req),
  disconnect: () => ipcRenderer.invoke('canopy:disconnect'),
  reconnectLast: () => ipcRenderer.invoke('canopy:reconnect-last'),
  getStatus: () => ipcRenderer.invoke('canopy:status'),
  sendCommand: (cmd: string, timeoutMs?: number) =>
    ipcRenderer.invoke('canopy:send-command', cmd, timeoutMs),
  runBenchmark: (sampleCount?: number) => ipcRenderer.invoke('canopy:benchmark', sampleCount),
  forgetRememberedDevice: () => ipcRenderer.invoke('canopy:forget-device'),
  openWindowsBluetoothSettings: () => ipcRenderer.invoke('canopy:open-bt-settings'),

  startPolling: (signals: SignalDefinition[], rateHz: number) =>
    ipcRenderer.invoke('canopy:start-polling', signals, rateHz),
  stopPolling: () => ipcRenderer.invoke('canopy:stop-polling'),
  setPollingRate: (rateHz: number) => ipcRenderer.invoke('canopy:set-polling-rate', rateHz),
  setAlertRules: (rules: AlertRule[]) => ipcRenderer.invoke('canopy:set-alert-rules', rules),

  startCanMonitor: (filterId?: string) => ipcRenderer.invoke('canopy:start-can-monitor', filterId),
  stopCanMonitor: () => ipcRenderer.invoke('canopy:stop-can-monitor'),
  setDbcDatabase: (db: DbcDatabase | null) => ipcRenderer.invoke('canopy:set-dbc', db),

  runDiagnostics: () => ipcRenderer.invoke('canopy:run-diagnostics'),
  clearDtcs: (confirmToken: string) => ipcRenderer.invoke('canopy:clear-dtcs', confirmToken),
  readUdsDid: (header: string, didHex: string) =>
    ipcRenderer.invoke('canopy:read-uds-did', header, didHex),

  startRecording: (config: Partial<LoggerConfig>) =>
    ipcRenderer.invoke('canopy:start-recording', config),
  stopRecording: () => ipcRenderer.invoke('canopy:stop-recording'),
  addLogMarker: (label: string) => ipcRenderer.invoke('canopy:add-log-marker', label),
  getLoggerStatus: () => ipcRenderer.invoke('canopy:logger-status'),
  openLogsFolder: () => ipcRenderer.invoke('canopy:open-logs-folder'),

  setStreamConfig: (config: StreamConfig) => ipcRenderer.invoke('canopy:set-stream-config', config),
  getStreamConfig: () => ipcRenderer.invoke('canopy:get-stream-config'),

  openPopoutWindow: (layoutId?: string) => ipcRenderer.invoke('canopy:open-popout', layoutId),

  listExtensions: () => ipcRenderer.invoke('canopy:list-extensions'),
  openExtensionsFolder: () => ipcRenderer.invoke('canopy:open-extensions-folder'),

  onStatusChange: (cb: (status: ConnectionStatusSnapshot) => void) =>
    subscribe('canopy:status', cb),
  onDevicesUpdated: (cb: (devices: DiscoveredDevice[]) => void) => subscribe('canopy:devices', cb),
  onLogEntry: (cb: (entry: ATLogEntry) => void) => subscribe('canopy:log', cb),
  onError: (cb: (err: TransportError) => void) => subscribe('canopy:error', cb),
  onTelemetryBatch: (cb: (batch: TelemetryBatch) => void) =>
    subscribe('canopy:telemetry-batch', cb),
  onCanFrames: (cb: (frames: CanFrame[]) => void) => subscribe('canopy:can-frames', cb),
  onLoggerStatus: (cb: (status: LoggerStatus) => void) => subscribe('canopy:logger-status', cb),
};

contextBridge.exposeInMainWorld('canopy', api);
