export type TransportKind = 'ble' | 'classic' | 'usb' | 'simulator';

export type ConnectionState =
  | 'disconnected'
  | 'scanning'
  | 'connecting'
  | 'initializing'
  | 'connected'
  | 'reconnecting'
  | 'error';

export interface DiscoveredDevice {
  id: string;
  name: string;
  transport: TransportKind;
  rssi?: number;
  address?: string;
  portPath?: string;
  baudRate?: number;
  vendorId?: string;
  productId?: string;
  friendlyDetail?: string;
  isBluetoothClassic?: boolean;
  bluetoothDirectionHint?: 'outgoing' | 'incoming' | 'unknown';
}

export interface AdapterCapabilities {
  identity: string;
  deviceDescription?: string;
  isSTN: boolean;
  stnVersion?: string;
  protocol: string;
  baudRate?: number;
  supportsAT2: boolean;
  supportsCRA: boolean;
  supportsL0: boolean;
  supportsS0: boolean;
  stageTimings: Record<string, number>;
  totalInitTimeMs: number;
}

export interface TransportError {
  code: string;
  message: string;
  suggestion: string;
  transport: TransportKind;
  recoverable: boolean;
}

export type ATLogDirection = 'tx' | 'rx' | 'info' | 'error';

export interface ATLogEntry {
  id: string;
  timestamp: string;
  direction: ATLogDirection;
  text: string;
}

export interface DataRateBenchmark {
  latencyMs: number;
  minLatencyMs: number;
  maxLatencyMs: number;
  maxRateHz: number;
  recommendedRateHz: number;
  sampleCount: number;
  testedAt: number;
}

export interface SimulatorConfig {
  errorRate: number; // 0..1
  timeoutRate: number; // 0..1
  baseLatencyMs: number;
  adapterProfile: 'stn2255' | 'elm327';
}

export interface ConnectRequest {
  device: DiscoveredDevice;
  profileProtocol?: string;
  simulatorConfig?: SimulatorConfig;
}

export interface ConnectionStatusSnapshot {
  state: ConnectionState;
  device: DiscoveredDevice | null;
  capabilities: AdapterCapabilities | null;
  lastError: TransportError | null;
  rememberedDevice: DiscoveredDevice | null;
  bleAvailable: boolean;
  bleUnavailableReason?: string;
}

export type UnitSystem = 'metric' | 'imperial';

export interface SignalFormatSpec {
  bix?: number;
  len: number;
  blsb?: boolean;
  sign?: boolean;
  add?: number;
  mul?: number;
  map?: Record<string, string>;
  div?: number;
  min?: number;
  max?: number;
  unit?: string;
}

export interface SignalDefinition {
  id: string;
  vehicleName: string;
  commandName: string;
  header: string;
  modePid: string;
  formula: string;
  units: string;
  minVal: number;
  maxVal: number;
  category?: string;
  description?: string;
  isCustom?: boolean;
  obdbFmt?: SignalFormatSpec;
}

export interface DtcEntry {
  code: string;
  category: 'stored' | 'pending' | 'permanent';
  description: string;
}

export interface ReadinessMonitor {
  name: string;
  supported: boolean;
  complete: boolean;
}

export interface DiagnosticsSnapshot {
  vin: string | null;
  dtcs: DtcEntry[];
  freezeFrame: Record<string, number>;
  readiness: ReadinessMonitor[];
  supportedPids: string[];
  fetchedAt: number;
}

export type AlertOperator = '>' | '<' | '>=' | '<=' | '==';

export interface AlertRule {
  id: string;
  signalId: string;
  signalName: string;
  operator: AlertOperator;
  threshold: number;
  soundEnabled: boolean;
  enabled: boolean;
}

export interface AlertEvent {
  ruleId: string;
  signalId: string;
  signalName: string;
  value: number;
  threshold: number;
  operator: AlertOperator;
  timestamp: number;
}

export interface TelemetryBatch {
  timestamp: number;
  values: Record<string, number>;
  actualRateHz: number;
  alerts: AlertEvent[];
}

export interface LoggerConfig {
  outputDir: string;
  format: 'csv' | 'json';
  maxFileSizeMb: number;
  maxDurationMin: number;
  startTrigger?: { signalId: string; operator: AlertOperator; threshold: number } | null;
  stopOnDisconnect: boolean;
}

export interface LoggerStatus {
  isRecording: boolean;
  isArmed: boolean;
  currentFilePath: string | null;
  startedAt: number | null;
  sampleCount: number;
  bytesWritten: number;
  partIndex: number;
  markers: Array<{ timestamp: number; label: string }>;
}

export type UdpPayloadFormat = 'binary_f64' | 'binary_f32' | 'json';

export interface StreamChannelMeta {
  id: string;
  name: string;
  units: string;
}

export interface StreamConfig {
  wsEnabled: boolean;
  wsPort: number;
  udpEnabled: boolean;
  udpHost: string;
  udpPort: number;
  udpFormat: UdpPayloadFormat;
  udpRateHz: number;
  httpEnabled: boolean;
  httpPort: number;
  vehicleName: string;
  channelIds: string[];
  channelMeta?: StreamChannelMeta[];
}

export interface StreamMetricsSnapshot {
  packetsPerSec: number;
  throughputKBps: number;
  activeClients: number;
  errors: number;
  lastPacketAt: number | null;
  lastPayloadPreview: string;
  lastBinaryFloats?: number[];
}

export interface ExtensionManifest {
  apiVersion: 1;
  id: string;
  name: string;
  version: string;
  author?: string;
  type: 'signal-pack' | 'widget' | 'hybrid';
  signalsFile?: string;
  widgetEntry?: string;
  permissions?: {
    signals?: string[];
  };
}

export interface SignalPackV1 {
  schemaVersion: 1;
  vehicleName: string;
  protocol?: string;
  signals: Array<Omit<SignalDefinition, 'vehicleName'>>;
}

export interface LoadedExtension {
  manifest: ExtensionManifest;
  signals: SignalDefinition[];
  widgetHtml?: string;
  error?: string;
}

export interface RecentLogEntry {
  fileName: string;
  sizeBytes: number;
  modifiedAt: number;
  durationSec?: number;
  signalCount?: number;
}

export interface CanopyBridgeAPI {
  scanDevices: (transports?: TransportKind[]) => Promise<DiscoveredDevice[]>;
  connect: (req: ConnectRequest) => Promise<AdapterCapabilities>;
  disconnect: () => Promise<void>;
  reconnectLast: () => Promise<AdapterCapabilities>;
  getStatus: () => Promise<ConnectionStatusSnapshot>;
  sendCommand: (cmd: string, timeoutMs?: number) => Promise<string>;
  runBenchmark: (sampleCount?: number) => Promise<DataRateBenchmark>;
  forgetRememberedDevice: () => Promise<void>;
  openWindowsBluetoothSettings: () => Promise<void>;

  // Telemetry Polling & Alerts
  startPolling: (signals: SignalDefinition[], rateHz: number) => Promise<void>;
  stopPolling: () => Promise<void>;
  setPollingRate: (rateHz: number) => Promise<void>;
  setAlertRules: (rules: AlertRule[]) => Promise<void>;

  // Diagnostics
  runDiagnostics: () => Promise<DiagnosticsSnapshot>;
  clearDtcs: (confirmToken: string) => Promise<boolean>;
  readUdsDid: (header: string, didHex: string) => Promise<string>;

  // Recording & Logs
  startRecording: (config: Partial<LoggerConfig>) => Promise<LoggerStatus>;
  stopRecording: () => Promise<LoggerStatus>;
  addLogMarker: (label: string) => Promise<LoggerStatus>;
  getLoggerStatus: () => Promise<LoggerStatus>;
  openLogsFolder: () => Promise<void>;
  getLogsDir: () => Promise<string>;
  selectLogsDir: () => Promise<string | null>;
  resetLogsDir: () => Promise<string>;
  listRecentLogs: () => Promise<RecentLogEntry[]>;
  readLogFile: (fileName: string) => Promise<string>;

  // Live Stream (WebSocket / UDP / REST HTTP)
  setStreamConfig: (config: StreamConfig) => Promise<StreamConfig>;
  getStreamConfig: () => Promise<StreamConfig>;
  getStreamMetrics: () => Promise<StreamMetricsSnapshot>;
  sendTestPacket: () => Promise<StreamMetricsSnapshot>;

  // Multi-monitor pop-out window
  openPopoutWindow: (layoutId?: string) => Promise<void>;

  // Sandboxed Extensions
  listExtensions: () => Promise<LoadedExtension[]>;
  openExtensionsFolder: () => Promise<void>;
  reportProblem: () => Promise<void>;

  onStatusChange: (cb: (status: ConnectionStatusSnapshot) => void) => () => void;
  onDevicesUpdated: (cb: (devices: DiscoveredDevice[]) => void) => () => void;
  onLogEntry: (cb: (entry: ATLogEntry) => void) => () => void;
  onError: (cb: (err: TransportError) => void) => () => void;
  onTelemetryBatch: (cb: (batch: TelemetryBatch) => void) => () => void;
  onLoggerStatus: (cb: (status: LoggerStatus) => void) => () => void;
}
