import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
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
import { ElmClient } from '../elm/elmClient';
import { BleTransport, checkBleAvailability } from './bleTransport';
import { SerialTransport, listSerialDevices } from './serialTransport';
import { SIMULATOR_DEVICES, SimulatorTransport } from './simulatorTransport';
import type { Transport } from './transport';

export class TransportManager extends EventEmitter {
  private activeTransport: Transport | null = null;
  private elmClient: ElmClient | null = null;
  private bleTransport = new BleTransport();

  private state: ConnectionState = 'disconnected';
  private device: DiscoveredDevice | null = null;
  private capabilities: AdapterCapabilities | null = null;
  private lastError: TransportError | null = null;
  private rememberedDevice: DiscoveredDevice | null = null;
  private bleAvailable = false;
  private bleUnavailableReason: string | undefined;
  private settingsPath: string | null;

  constructor(settingsPath: string | null = null) {
    super();
    this.settingsPath = settingsPath;
    this.loadRememberedDevice();
  }

  public async init(): Promise<void> {
    const bleStatus = await checkBleAvailability();
    this.bleAvailable = bleStatus.available;
    this.bleUnavailableReason = bleStatus.reason;
    this.emitStatus();
  }

  public getStatus(): ConnectionStatusSnapshot {
    return {
      state: this.state,
      device: this.device,
      capabilities: this.capabilities,
      lastError: this.lastError,
      rememberedDevice: this.rememberedDevice,
      bleAvailable: this.bleAvailable,
      bleUnavailableReason: this.bleUnavailableReason,
    };
  }

  public async scanDevices(
    transports: TransportKind[] = ['ble', 'classic', 'usb', 'simulator']
  ): Promise<DiscoveredDevice[]> {
    const prevState = this.state;
    if (prevState === 'disconnected' || prevState === 'error') {
      this.state = 'scanning';
      this.emitStatus();
    }

    try {
      if (transports.includes('ble')) {
        const bleStatus = await checkBleAvailability();
        this.bleAvailable = bleStatus.available;
        this.bleUnavailableReason = bleStatus.reason;
      }

      const includeSerial = transports.includes('classic') || transports.includes('usb');
      const [serialList, bleList] = await Promise.all([
        includeSerial ? listSerialDevices().catch(() => []) : Promise.resolve([]),
        transports.includes('ble') && this.bleAvailable
          ? this.bleTransport.scan(4000).catch(() => [])
          : Promise.resolve([]),
      ]);

      const filteredSerial = serialList.filter((d) => transports.includes(d.transport));
      const simList = transports.includes('simulator') ? SIMULATOR_DEVICES : [];
      const combined = [...bleList, ...filteredSerial, ...simList];

      this.emit('devices', combined);
      return combined;
    } finally {
      if (this.state === 'scanning') {
        this.state = 'disconnected';
        this.emitStatus();
      }
    }
  }

  public async connect(req: ConnectRequest): Promise<AdapterCapabilities> {
    await this.disconnect();

    this.lastError = null;
    this.device = req.device;
    this.capabilities = null;
    this.state = 'connecting';
    this.emitStatus();

    const transport = this.createTransport(req);
    this.activeTransport = transport;

    transport.onState((nextState) => {
      if (nextState === 'reconnecting') {
        this.state = 'reconnecting';
        this.emitStatus();
      } else if (nextState === 'disconnected' && this.state !== 'disconnected') {
        this.state = 'disconnected';
        this.capabilities = null;
        this.emitStatus();
      }
    });

    transport.onError((err) => {
      this.lastError = err;
      this.emit('error', err);
      this.emitStatus();
    });

    try {
      await transport.connect(req.device);
      this.state = 'initializing';
      this.emitStatus();

      const client = new ElmClient(transport);
      client.onLog((entry: ATLogEntry) => this.emit('log', entry));
      this.elmClient = client;

      const caps = await client.initialize(req.profileProtocol);
      this.capabilities = caps;
      this.state = 'connected';
      this.saveRememberedDevice(req.device);
      this.emitStatus();
      return caps;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!this.lastError) {
        this.lastError = {
          code: 'INIT_FAILED',
          message: msg,
          suggestion:
            'Verify the vehicle ignition is ON (or accessory mode) and the adapter is firmly seated in the OBD-II port.',
          transport: req.device.transport,
          recoverable: true,
        };
      }
      this.state = 'error';
      await this.cleanupActive();
      this.emitStatus();
      throw err;
    }
  }

  public async reconnectLast(): Promise<AdapterCapabilities> {
    if (!this.rememberedDevice) {
      throw new Error('No remembered adapter found');
    }
    return this.connect({ device: this.rememberedDevice });
  }

  public async disconnect(): Promise<void> {
    await this.cleanupActive();
    this.state = 'disconnected';
    this.device = null;
    this.capabilities = null;
    this.emitStatus();
  }

  public isConnected(): boolean {
    return this.state === 'connected';
  }

  public getProtocol(): string | undefined {
    return this.elmClient?.getCapabilities()?.protocol;
  }

  public async sendCommand(cmd: string, timeoutMs?: number): Promise<string> {
    if (!this.elmClient || this.state !== 'connected') {
      throw new Error('Not connected to an OBD-II adapter');
    }
    return this.elmClient.send(cmd, timeoutMs);
  }

  public async runBenchmark(sampleCount = 15): Promise<DataRateBenchmark> {
    if (!this.elmClient || this.state !== 'connected') {
      throw new Error('Connect to an adapter before running a speed benchmark');
    }
    return this.elmClient.benchmark(sampleCount);
  }

  public forgetRememberedDevice(): void {
    this.rememberedDevice = null;
    if (this.settingsPath) {
      try {
        mkdirSync(dirname(this.settingsPath), { recursive: true });
        writeFileSync(this.settingsPath, JSON.stringify({ rememberedDevice: null }, null, 2));
      } catch {
        // ignore
      }
    }
    this.emitStatus();
  }

  private createTransport(req: ConnectRequest): Transport {
    switch (req.device.transport) {
      case 'ble':
        return this.bleTransport;
      case 'classic':
        return new SerialTransport('classic');
      case 'usb':
        return new SerialTransport('usb');
      case 'simulator':
        return new SimulatorTransport(req.simulatorConfig);
    }
  }

  private async cleanupActive(): Promise<void> {
    this.elmClient?.destroy();
    this.elmClient = null;
    if (this.activeTransport) {
      await this.activeTransport.disconnect().catch(() => {});
      this.activeTransport = null;
    }
  }

  private emitStatus(): void {
    this.emit('status', this.getStatus());
  }

  private loadRememberedDevice(): void {
    if (!this.settingsPath || !existsSync(this.settingsPath)) return;
    try {
      const raw = JSON.parse(readFileSync(this.settingsPath, 'utf8')) as {
        rememberedDevice?: DiscoveredDevice | null;
      };
      this.rememberedDevice = raw.rememberedDevice ?? null;
    } catch {
      this.rememberedDevice = null;
    }
  }

  private saveRememberedDevice(device: DiscoveredDevice): void {
    this.rememberedDevice = device;
    if (!this.settingsPath) return;
    try {
      mkdirSync(dirname(this.settingsPath), { recursive: true });
      writeFileSync(this.settingsPath, JSON.stringify({ rememberedDevice: device }, null, 2));
    } catch {
      // ignore
    }
  }
}
