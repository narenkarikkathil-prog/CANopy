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
  onStatusChange: (cb: (status: ConnectionStatusSnapshot) => void) => () => void;
  onDevicesUpdated: (cb: (devices: DiscoveredDevice[]) => void) => () => void;
  onLogEntry: (cb: (entry: ATLogEntry) => void) => () => void;
  onError: (cb: (err: TransportError) => void) => () => void;
}
