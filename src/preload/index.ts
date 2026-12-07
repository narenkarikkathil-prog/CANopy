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
} from '../shared/types';

// Sandboxed preload scripts cannot require relative runtime modules; channel literals are kept local.
const CH = {
  SCAN: 'canopy:scan',
  CONNECT: 'canopy:connect',
  DISCONNECT: 'canopy:disconnect',
  RECONNECT_LAST: 'canopy:reconnect-last',
  STATUS: 'canopy:status',
  SEND_COMMAND: 'canopy:send-command',
  BENCHMARK: 'canopy:benchmark',
  FORGET_DEVICE: 'canopy:forget-device',
  OPEN_BT_SETTINGS: 'canopy:open-bt-settings',
  START_POLLING: 'canopy:start-polling',
  STOP_POLLING: 'canopy:stop-polling',
  SET_POLLING_RATE: 'canopy:set-polling-rate',
  SET_ALERT_RULES: 'canopy:set-alert-rules',
  START_CAN_MONITOR: 'canopy:start-can-monitor',
  STOP_CAN_MONITOR: 'canopy:stop-can-monitor',
  SET_DBC: 'canopy:set-dbc',
  RUN_DIAGNOSTICS: 'canopy:run-diagnostics',
  CLEAR_DTCS: 'canopy:clear-dtcs',
  READ_UDS_DID: 'canopy:read-uds-did',
  START_RECORDING: 'canopy:start-recording',
  STOP_RECORDING: 'canopy:stop-recording',
  ADD_LOG_MARKER: 'canopy:add-log-marker',
  LOGGER_STATUS: 'canopy:logger-status',
  OPEN_LOGS_FOLDER: 'canopy:open-logs-folder',
  SET_STREAM_CONFIG: 'canopy:set-stream-config',
  GET_STREAM_CONFIG: 'canopy:get-stream-config',
  OPEN_POPOUT: 'canopy:open-popout',
  LIST_EXTENSIONS: 'canopy:list-extensions',
  OPEN_EXTENSIONS_FOLDER: 'canopy:open-extensions-folder',
  EVENT_STATUS: 'canopy:status',
  EVENT_DEVICES: 'canopy:devices',
  EVENT_LOG: 'canopy:log',
  EVENT_ERROR: 'canopy:error',
  EVENT_TELEMETRY_BATCH: 'canopy:telemetry-batch',
  EVENT_CAN_FRAMES: 'canopy:can-frames',
  EVENT_LOGGER_STATUS: 'canopy:logger-status',
} as const;

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: CanopyBridgeAPI = {
  scanDevices: (transports?: TransportKind[]) => ipcRenderer.invoke(CH.SCAN, transports),
  connect: (req: ConnectRequest) => ipcRenderer.invoke(CH.CONNECT, req),
  disconnect: () => ipcRenderer.invoke(CH.DISCONNECT),
  reconnectLast: () => ipcRenderer.invoke(CH.RECONNECT_LAST),
  getStatus: () => ipcRenderer.invoke(CH.STATUS),
  sendCommand: (cmd: string, timeoutMs?: number) =>
    ipcRenderer.invoke(CH.SEND_COMMAND, cmd, timeoutMs),
  runBenchmark: (sampleCount?: number) => ipcRenderer.invoke(CH.BENCHMARK, sampleCount),
  forgetRememberedDevice: () => ipcRenderer.invoke(CH.FORGET_DEVICE),
  openWindowsBluetoothSettings: () => ipcRenderer.invoke(CH.OPEN_BT_SETTINGS),

  startPolling: (signals: SignalDefinition[], rateHz: number) =>
    ipcRenderer.invoke(CH.START_POLLING, signals, rateHz),
  stopPolling: () => ipcRenderer.invoke(CH.STOP_POLLING),
  setPollingRate: (rateHz: number) => ipcRenderer.invoke(CH.SET_POLLING_RATE, rateHz),
  setAlertRules: (rules: AlertRule[]) => ipcRenderer.invoke(CH.SET_ALERT_RULES, rules),

  startCanMonitor: (filterId?: string) =>
    ipcRenderer.invoke(CH.START_CAN_MONITOR, filterId),
  stopCanMonitor: () => ipcRenderer.invoke(CH.STOP_CAN_MONITOR),
  setDbcDatabase: (db: DbcDatabase | null) => ipcRenderer.invoke(CH.SET_DBC, db),

  runDiagnostics: () => ipcRenderer.invoke(CH.RUN_DIAGNOSTICS),
  clearDtcs: (confirmToken: string) => ipcRenderer.invoke(CH.CLEAR_DTCS, confirmToken),
  readUdsDid: (header: string, didHex: string) =>
    ipcRenderer.invoke(CH.READ_UDS_DID, header, didHex),

  startRecording: (config: Partial<LoggerConfig>) =>
    ipcRenderer.invoke(CH.START_RECORDING, config),
  stopRecording: () => ipcRenderer.invoke(CH.STOP_RECORDING),
  addLogMarker: (label: string) => ipcRenderer.invoke(CH.ADD_LOG_MARKER, label),
  getLoggerStatus: () => ipcRenderer.invoke(CH.LOGGER_STATUS),
  openLogsFolder: () => ipcRenderer.invoke(CH.OPEN_LOGS_FOLDER),

  setStreamConfig: (config: StreamConfig) =>
    ipcRenderer.invoke(CH.SET_STREAM_CONFIG, config),
  getStreamConfig: () => ipcRenderer.invoke(CH.GET_STREAM_CONFIG),

  openPopoutWindow: (layoutId?: string) => ipcRenderer.invoke(CH.OPEN_POPOUT, layoutId),
  listExtensions: () => ipcRenderer.invoke(CH.LIST_EXTENSIONS),
  openExtensionsFolder: () => ipcRenderer.invoke(CH.OPEN_EXTENSIONS_FOLDER),
  reportProblem: () => ipcRenderer.invoke('canopy:report-problem'),

  onStatusChange: (cb: (status: ConnectionStatusSnapshot) => void) =>
    subscribe(CH.EVENT_STATUS, cb),
  onDevicesUpdated: (cb: (devices: DiscoveredDevice[]) => void) =>
    subscribe(CH.EVENT_DEVICES, cb),
  onLogEntry: (cb: (entry: ATLogEntry) => void) => subscribe(CH.EVENT_LOG, cb),
  onError: (cb: (err: TransportError) => void) => subscribe(CH.EVENT_ERROR, cb),
  onTelemetryBatch: (cb: (batch: TelemetryBatch) => void) =>
    subscribe(CH.EVENT_TELEMETRY_BATCH, cb),
  onCanFrames: (cb: (frames: CanFrame[]) => void) => subscribe(CH.EVENT_CAN_FRAMES, cb),
  onLoggerStatus: (cb: (status: LoggerStatus) => void) =>
    subscribe(CH.EVENT_LOGGER_STATUS, cb),
};

contextBridge.exposeInMainWorld('canopy', api);
