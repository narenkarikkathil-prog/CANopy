import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type {
  ATLogEntry,
  AlertRule,
  CanopyBridgeAPI,
  ConnectRequest,
  ConnectionStatusSnapshot,
  DiscoveredDevice,
  LoggerConfig,
  LoggerStatus,
  RecentLogEntry,
  SignalDefinition,
  StreamConfig,
  TelemetryBatch,
  TransportError,
  TransportKind,
} from '../../shared/types';

function subscribe<T>(eventName: string, cb: (payload: T) => void): () => void {
  let active = true;
  let unlistenFn: (() => void) | null = null;

  void listen<T>(eventName, (event) => {
    if (active) cb(event.payload);
  }).then((unlisten) => {
    if (active) {
      unlistenFn = unlisten;
    } else {
      unlisten();
    }
  });

  return () => {
    active = false;
    if (unlistenFn) unlistenFn();
  };
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function createTauriBridge(): CanopyBridgeAPI {
  return {
    scanDevices: (transports?: TransportKind[]) => invoke('scan_devices', { transports }),
    connect: (req: ConnectRequest) => invoke('connect', { req }),
    disconnect: () => invoke('disconnect'),
    reconnectLast: () => invoke('reconnect_last'),
    getStatus: () => invoke('get_status'),
    sendCommand: (cmd: string, timeoutMs?: number) =>
      invoke('send_command', { cmd, timeoutMs }),
    runBenchmark: (sampleCount?: number) => invoke('run_benchmark', { sampleCount }),
    forgetRememberedDevice: () => invoke('forget_remembered_device'),
    openWindowsBluetoothSettings: () => invoke('open_windows_bluetooth_settings'),

    startPolling: (signals: SignalDefinition[], rateHz: number) =>
      invoke('start_polling', { signals, rateHz }),
    stopPolling: () => invoke('stop_polling'),
    setPollingRate: (rateHz: number) => invoke('set_polling_rate', { rateHz }),
    setAlertRules: (rules: AlertRule[]) => invoke('set_alert_rules', { rules }),

    runDiagnostics: () => invoke('run_diagnostics'),
    clearDtcs: (confirmToken: string) => invoke('clear_dtcs', { confirmToken }),
    readUdsDid: (header: string, didHex: string) =>
      invoke('read_uds_did', { header, didHex }),

    startRecording: (config: Partial<LoggerConfig>) => invoke('start_recording', { config }),
    stopRecording: () => invoke('stop_recording'),
    addLogMarker: (label: string) => invoke('add_log_marker', { label }),
    getLoggerStatus: () => invoke('get_logger_status'),
    openLogsFolder: () => invoke('open_logs_folder'),
    listRecentLogs: (): Promise<RecentLogEntry[]> => invoke('list_recent_logs'),
    readLogFile: (fileName: string): Promise<string> => invoke('read_log_file', { fileName }),

    setStreamConfig: (config: StreamConfig) => invoke('set_stream_config', { config }),
    getStreamConfig: () => invoke('get_stream_config'),
    getStreamMetrics: () => invoke('get_stream_metrics'),
    sendTestPacket: () => invoke('send_test_packet'),

    openPopoutWindow: (layoutId?: string) => invoke('open_popout_window', { layoutId }),
    listExtensions: () => invoke('list_extensions'),
    openExtensionsFolder: () => invoke('open_extensions_folder'),
    reportProblem: () => invoke('report_problem'),

    onStatusChange: (cb: (status: ConnectionStatusSnapshot) => void) =>
      subscribe('canopy:status', cb),
    onDevicesUpdated: (cb: (devices: DiscoveredDevice[]) => void) =>
      subscribe('canopy:devices', cb),
    onLogEntry: (cb: (entry: ATLogEntry) => void) => subscribe('canopy:log', cb),
    onError: (cb: (err: TransportError) => void) => subscribe('canopy:error', cb),
    onTelemetryBatch: (cb: (batch: TelemetryBatch) => void) =>
      subscribe('canopy:telemetry-batch', cb),
    onLoggerStatus: (cb: (status: LoggerStatus) => void) =>
      subscribe('canopy:logger-status', cb),
  };
}

export function initTauriBridge(): void {
  if (isTauriRuntime() && !window.canopy) {
    window.canopy = createTauriBridge();
  }
}
