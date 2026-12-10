import type { DiscoveredDevice, TransportError } from '../../shared/types';
import { BaseTransport } from './transport';

// Normalized UUIDs (lowercase, no dashes) for noble matching
export const OBD_BLE_SERVICE_UUIDS = [
  '6e400001b5a3f393e0a9e50e24dcca9e', // Nordic UART (NUS)
  'fff0', // Microchip / OBDLink CX / Veepeak
  '0000fff000001000800000805f9b34fb',
  'ffe0', // TI CC2540 / HM-10 / Vgate
  '0000ffe000001000800000805f9b34fb',
  '18f0', // Carista / LELink
  '000018f000001000800000805f9b34fb',
  'fee7', // Generic OBD BLE
  '0000fee700001000800000805f9b34fb',
  'e781', // OBDLink
  '0000e78100001000800000805f9b34fb',
  '49535343fe7d4ae58fa99fafd205e455', // ISSC Transparent Serial
] as const;

const KNOWN_BLE_NAME_PATTERN =
  /obd|elm327|vlinker|veepeak|vgate|carista|lelink|konnwei|bimmer|scan|ios-vlink/i;

export function normalizeUuid(uuid: string): string {
  return uuid.replace(/-/g, '').toLowerCase();
}

export function isObdBleAdvertisement(name: string | undefined, serviceUuids: string[]): boolean {
  const normalized = serviceUuids.map(normalizeUuid);
  if (normalized.some((u) => OBD_BLE_SERVICE_UUIDS.includes(u as (typeof OBD_BLE_SERVICE_UUIDS)[number]))) {
    return true;
  }
  return Boolean(name && KNOWN_BLE_NAME_PATTERN.test(name));
}

export function chunkPayload(data: Buffer, maxChunkBytes: number): Buffer[] {
  const size = Math.max(20, maxChunkBytes);
  const chunks: Buffer[] = [];
  for (let offset = 0; offset < data.length; offset += size) {
    chunks.push(data.subarray(offset, offset + size));
  }
  return chunks;
}

interface NobleCharacteristic {
  uuid: string;
  properties: string[];
  subscribeAsync?: () => Promise<void>;
  subscribe?: (cb: (err?: Error) => void) => void;
  writeAsync?: (data: Buffer, withoutResponse: boolean) => Promise<void>;
  write?: (data: Buffer, withoutResponse: boolean, cb: (err?: Error) => void) => void;
  on: (event: string, cb: (...args: unknown[]) => void) => void;
  removeAllListeners: (event?: string) => void;
}

interface NoblePeripheral {
  id: string;
  address?: string;
  rssi?: number;
  mtu?: number;
  advertisement?: {
    localName?: string;
    serviceUuids?: string[];
  };
  connectAsync?: () => Promise<void>;
  disconnectAsync?: () => Promise<void>;
  discoverAllServicesAndCharacteristicsAsync?: () => Promise<{
    characteristics: NobleCharacteristic[];
  }>;
  on: (event: string, cb: (...args: unknown[]) => void) => void;
  removeAllListeners: (event?: string) => void;
}

interface NobleModule {
  state: string;
  on: (event: string, cb: (...args: unknown[]) => void) => void;
  off?: (event: string, cb: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, cb: (...args: unknown[]) => void) => void;
  startScanningAsync?: (serviceUUIDs?: string[], allowDuplicates?: boolean) => Promise<void>;
  stopScanningAsync?: () => Promise<void>;
}

let cachedNoble: NobleModule | null = null;
let nobleLoadError: string | null = null;

async function getNoble(): Promise<NobleModule | null> {
  if (process.env.CANOPY_DISABLE_NATIVE_BLE === '1') {
    nobleLoadError = 'Bluetooth LE is unavailable in this environment.';
    return null;
  }
  if (cachedNoble) return cachedNoble;
  if (nobleLoadError) return null;

  try {
    const mod = (await import('@stoprocent/noble')) as unknown as { default?: NobleModule } & NobleModule;
    cachedNoble = mod.default ?? mod;
    return cachedNoble;
  } catch (err) {
    nobleLoadError = err instanceof Error ? err.message : String(err);
    return null;
  }
}

export async function checkBleAvailability(): Promise<{ available: boolean; reason?: string }> {
  const noble = await getNoble();
  if (!noble) {
    return {
      available: false,
      reason: nobleLoadError ?? 'Native BLE module failed to load.',
    };
  }

  // On Windows/macOS, noble.state may start as 'unknown' briefly while the adapter initializes
  if (noble.state === 'unknown') {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        cleanup();
        resolve();
      }, 900);
      const onState = (s: unknown) => {
        if (typeof s === 'string' && s !== 'unknown') {
          cleanup();
          resolve();
        }
      };
      const cleanup = () => {
        clearTimeout(timer);
        if (noble.off) noble.off('stateChange', onState);
        else noble.removeListener?.('stateChange', onState);
      };
      noble.on('stateChange', onState);
    });
  }

  if (noble.state === 'poweredOff') {
    return {
      available: false,
      reason: 'Bluetooth is turned off. Enable Bluetooth in Settings and click Scan Adapters.',
    };
  }
  if (noble.state === 'unsupported' || noble.state === 'unauthorized') {
    return {
      available: false,
      reason: `Bluetooth LE adapter state is "${noble.state}".`,
    };
  }
  return { available: true };
}

export class BleTransport extends BaseTransport {
  private discoveredPeripherals = new Map<string, NoblePeripheral>();
  private peripheral: NoblePeripheral | null = null;
  private txChar: NobleCharacteristic | null = null;
  private rxChar: NobleCharacteristic | null = null;
  private maxWriteBytes = 20;
  private userRequestedDisconnect = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    super('ble');
  }

  public async scan(durationMs = 4500): Promise<DiscoveredDevice[]> {
    const noble = await getNoble();
    if (!noble) {
      return [];
    }

    await this.waitForPoweredOn(noble, 2500);
    this.discoveredPeripherals.clear();

    const results = new Map<string, DiscoveredDevice>();
    const onDiscover = (raw: unknown) => {
      const p = raw as NoblePeripheral;
      const name = p.advertisement?.localName;
      const uuids = p.advertisement?.serviceUuids ?? [];
      if (!isObdBleAdvertisement(name, uuids)) return;

      this.discoveredPeripherals.set(p.id, p);
      results.set(p.id, {
        id: `ble:${p.id}`,
        name: name || `BLE OBD Adapter (${p.address || p.id.slice(0, 8)})`,
        transport: 'ble',
        rssi: typeof p.rssi === 'number' ? p.rssi : undefined,
        address: p.address,
        friendlyDetail: [
          'Bluetooth LE',
          typeof p.rssi === 'number' ? `${p.rssi} dBm` : undefined,
          p.address,
        ]
          .filter(Boolean)
          .join(' • '),
      });
    };

    noble.on('discover', onDiscover);
    try {
      await noble.startScanningAsync?.([], false);
      await new Promise((r) => setTimeout(r, durationMs));
    } finally {
      await noble.stopScanningAsync?.().catch(() => {});
      if (noble.off) noble.off('discover', onDiscover);
      else noble.removeListener?.('discover', onDiscover);
    }

    return Array.from(results.values()).sort((a, b) => (b.rssi ?? -127) - (a.rssi ?? -127));
  }

  public override async connect(device: DiscoveredDevice): Promise<void> {
    const noble = await getNoble();
    if (!noble) {
      const err: TransportError = {
        code: 'BLE_UNAVAILABLE',
        message: 'Bluetooth LE is unavailable on this system.',
        suggestion: nobleLoadError ?? 'Ensure Windows Bluetooth is enabled in Settings.',
        transport: 'ble',
        recoverable: false,
      };
      this.emitError(err);
      throw new Error(err.message);
    }

    this.userRequestedDisconnect = false;
    this.reconnectAttempts = 0;
    this.emitState('connecting');

    const rawId = device.id.replace(/^ble:/, '');
    let peripheral = this.discoveredPeripherals.get(rawId);
    if (!peripheral) {
      await this.scan(3500);
      peripheral = this.discoveredPeripherals.get(rawId);
    }
    if (!peripheral) {
      const err: TransportError = {
        code: 'BLE_DEVICE_NOT_FOUND',
        message: `Could not find BLE adapter "${device.name}".`,
        suggestion: 'Verify the adapter is plugged into the OBD-II port and not connected to another phone or app.',
        transport: 'ble',
        recoverable: true,
      };
      this.emitError(err);
      this.emitState('error');
      throw new Error(err.message);
    }

    await this.connectPeripheral(peripheral, device);
  }

  private async connectPeripheral(peripheral: NoblePeripheral, device: DiscoveredDevice): Promise<void> {
    await peripheral.connectAsync?.();
    const discovered = await peripheral.discoverAllServicesAndCharacteristicsAsync?.();
    const chars = discovered?.characteristics ?? [];

    const { tx, rx } = this.pickCharacteristics(chars);
    if (!tx || !rx) {
      await peripheral.disconnectAsync?.().catch(() => {});
      const err: TransportError = {
        code: 'BLE_CHARACTERISTICS_MISSING',
        message: `Connected to ${device.name}, but no compatible OBD-II UART characteristics were found.`,
        suggestion:
          'On Windows, try removing the BLE device from Windows Bluetooth Settings if it was manually paired, then scan again.',
        transport: 'ble',
        recoverable: true,
      };
      this.emitError(err);
      this.emitState('error');
      throw new Error(err.message);
    }

    this.peripheral = peripheral;
    this.txChar = tx;
    this.rxChar = rx;
    this.maxWriteBytes = peripheral.mtu && peripheral.mtu > 23 ? peripheral.mtu - 3 : 20;

    rx.on('data', (raw: unknown) => {
      const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as Uint8Array);
      this.emitData(buf.toString('utf8'));
    });

    if (rx.subscribeAsync) {
      await rx.subscribeAsync();
    } else if (rx.subscribe) {
      await new Promise<void>((resolve, reject) => {
        rx.subscribe!((subErr) => (subErr ? reject(subErr) : resolve()));
      });
    }

    peripheral.on('disconnect', () => {
      const wasConnected = this.connected;
      this.connected = false;
      this.txChar = null;
      this.rxChar = null;
      if (!this.userRequestedDisconnect && wasConnected && this.currentDevice) {
        this.attemptReconnect(peripheral, this.currentDevice);
      } else {
        this.emitState('disconnected');
      }
    });

    this.currentDevice = device;
    this.connected = true;
    this.emitState('connected');
  }

  private pickCharacteristics(chars: NobleCharacteristic[]): {
    tx: NobleCharacteristic | null;
    rx: NobleCharacteristic | null;
  } {
    let tx: NobleCharacteristic | null = null;
    let rx: NobleCharacteristic | null = null;

    for (const c of chars) {
      const props = c.properties ?? [];
      if (!rx && (props.includes('notify') || props.includes('indicate'))) {
        rx = c;
      }
      if (!tx && (props.includes('writeWithoutResponse') || props.includes('write'))) {
        tx = c;
      }
    }
    return { tx, rx };
  }

  private attemptReconnect(peripheral: NoblePeripheral, device: DiscoveredDevice): void {
    if (this.reconnectAttempts >= 3) {
      this.emitState('error');
      this.emitError({
        code: 'BLE_RECONNECT_FAILED',
        message: `Lost BLE connection to ${device.name}.`,
        suggestion: 'Move closer to the vehicle or unplug and replug the BLE adapter.',
        transport: 'ble',
        recoverable: true,
      });
      return;
    }

    this.reconnectAttempts += 1;
    this.emitState('reconnecting');
    const delay = 1000 * Math.pow(2, this.reconnectAttempts - 1);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.userRequestedDisconnect) return;
      this.connectPeripheral(peripheral, device)
        .then(() => {
          this.reconnectAttempts = 0;
        })
        .catch(() => {
          this.attemptReconnect(peripheral, device);
        });
    }, delay);
  }

  public override async write(data: string | Uint8Array): Promise<void> {
    if (!this.connected || !this.txChar) {
      throw new Error('BLE transport is not connected');
    }
    const buf = typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data);
    const withoutResponse = this.txChar.properties.includes('writeWithoutResponse');
    const chunks = chunkPayload(buf, this.maxWriteBytes);

    for (const chunk of chunks) {
      if (this.txChar.writeAsync) {
        await this.txChar.writeAsync(chunk, withoutResponse);
      } else if (this.txChar.write) {
        await new Promise<void>((resolve, reject) => {
          this.txChar!.write!(chunk, withoutResponse, (err) => (err ? reject(err) : resolve()));
        });
      }
    }
  }

  public override async disconnect(): Promise<void> {
    this.userRequestedDisconnect = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.rxChar?.removeAllListeners();
    this.peripheral?.removeAllListeners();
    await this.peripheral?.disconnectAsync?.().catch(() => {});
    this.peripheral = null;
    this.txChar = null;
    this.rxChar = null;
    await super.disconnect();
  }

  private waitForPoweredOn(noble: NobleModule, timeoutMs: number): Promise<void> {
    if (noble.state === 'poweredOn') return Promise.resolve();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        reject(new Error(`Bluetooth adapter not ready (state: ${noble.state})`));
      }, timeoutMs);

      const onState = (rawState: unknown) => {
        const state = String(rawState);
        if (state === 'poweredOn') {
          clearTimeout(timer);
          if (noble.off) noble.off('stateChange', onState);
          else noble.removeListener?.('stateChange', onState);
          resolve();
        }
      };
      noble.on('stateChange', onState);
    });
  }
}
