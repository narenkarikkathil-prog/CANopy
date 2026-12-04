import { BleClient, type BleDevice, type BleService } from '@capacitor-community/bluetooth-le';
import type { ATLogEntry } from '../types/ble';
import { validateCommandSafety } from './obdbParser';
import { executeAdapterInit, type OBDTransport, type AdapterCapabilities } from './adapterInit';
import { ALL_OBD_SERVICES, type BLELogCallback } from './bleService';

/**
 * CapacitorBLEService
 * Native CoreBluetooth implementation for iOS (via @capacitor-community/bluetooth-le).
 * Implements the exact same OBDTransport & public interface as BLEService.
 */
export class CapacitorBLEService implements OBDTransport {
  private device: BleDevice | null = null;
  private connected = false;
  private serviceUuid: string | null = null;
  private txCharUuid: string | null = null;
  private rxCharUuid: string | null = null;
  private useWriteWithoutResponse = false;

  private receiveBuffer = '';
  private pendingCmd: string | null = null;
  private pendingResolver: ((response: string) => void) | null = null;
  private pendingRejecter: ((err: Error) => void) | null = null;
  private commandTimeoutTimer: any = null;

  private capabilities: AdapterCapabilities | null = null;
  private initialized = false;

  private onLog: BLELogCallback | null = null;
  private onDisconnectCallback: (() => void) | null = null;

  constructor(onLog?: BLELogCallback, onDisconnect?: () => void) {
    if (onLog) this.onLog = onLog;
    if (onDisconnect) this.onDisconnectCallback = onDisconnect;
  }

  public isSupported(): boolean {
    return true;
  }

  public isConnected(): boolean {
    return this.connected && !!this.device;
  }

  public getCapabilities(): AdapterCapabilities | null {
    return this.capabilities;
  }

  public getDeviceName(): string {
    if (this.capabilities?.identity && this.capabilities.identity !== 'ELM327 Compatible') {
      return this.capabilities.identity;
    }
    return this.device?.name || 'Bluetooth LE OBD-II Adapter';
  }

  private async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    await BleClient.initialize({ androidNeverForLocation: true });
    this.initialized = true;
  }

  public async connect(profileProtocol?: string): Promise<AdapterCapabilities> {
    await this.ensureInitialized();

    this.log('info', 'Opening native iOS CoreBluetooth adapter picker...');

    let selected: BleDevice;
    try {
      selected = await BleClient.requestDevice({
        optionalServices: ALL_OBD_SERVICES,
      });
    } catch (err: any) {
      const msg = err?.message || '';
      if (/cancel/i.test(msg)) {
        throw new Error('Bluetooth device selection cancelled');
      }
      throw new Error(msg || 'No Bluetooth device selected');
    }

    this.device = selected;
    this.log('info', `Connecting to ${selected.name || selected.deviceId} via CoreBluetooth...`);

    await BleClient.connect(selected.deviceId, () => {
      this.log('error', 'CoreBluetooth peripheral disconnected');
      this.cleanup();
      if (this.onDisconnectCallback) this.onDisconnectCallback();
    });

    this.connected = true;

    // Allow CoreBluetooth peripheral connection to settle before GATT discovery
    await new Promise((resolve) => setTimeout(resolve, 350));

    this.log('info', 'Discovering GATT primary OBD services & characteristics...');
    await this.discoverServicesAndCharacteristics();

    this.log('info', 'BLE connection established. Running fast initialization sequence...');
    this.capabilities = await executeAdapterInit(this, profileProtocol);
    return this.capabilities;
  }

  private async discoverServicesAndCharacteristics(): Promise<void> {
    if (!this.device) throw new Error('No BLE device connected');

    const services: BleService[] = await BleClient.getServices(this.device.deviceId);
    if (!services || services.length === 0) {
      throw new Error('Could not discover any GATT services on this adapter.');
    }

    const normalizedPreferred = ALL_OBD_SERVICES.map((u) => u.toLowerCase());
    let matchedService: BleService | undefined = services.find((s) =>
      normalizedPreferred.includes(s.uuid.toLowerCase())
    );

    if (!matchedService) {
      matchedService = services[0];
      this.log('info', `Using exposed service: ${matchedService.uuid}`);
    } else {
      this.log('info', `Matched primary service: ${matchedService.uuid}`);
    }

    let writeCharUuid: string | null = null;
    let notifyCharUuid: string | null = null;
    let writeNoResp = false;

    for (const c of matchedService.characteristics) {
      const p = c.properties;
      if (!writeCharUuid && (p.write || p.writeWithoutResponse)) {
        writeCharUuid = c.uuid;
        writeNoResp = !!p.writeWithoutResponse && !p.write;
      }
      if (!notifyCharUuid && (p.notify || p.indicate)) {
        notifyCharUuid = c.uuid;
      }
    }

    if (!writeCharUuid || !notifyCharUuid) {
      throw new Error('Adapter did not expose required read/write characteristics for OBD communication.');
    }

    this.serviceUuid = matchedService.uuid;
    this.txCharUuid = writeCharUuid;
    this.rxCharUuid = notifyCharUuid;
    this.useWriteWithoutResponse = writeNoResp;

    this.log('info', `Configured TX (write): ${writeCharUuid.slice(0, 8)}...`);
    this.log('info', `Configured RX (notify): ${notifyCharUuid.slice(0, 8)}...`);

    await BleClient.startNotifications(
      this.device.deviceId,
      this.serviceUuid,
      this.rxCharUuid,
      (value) => {
        this.handleRxData(value);
      }
    );

    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  public flush(): void {
    this.receiveBuffer = '';
  }

  public async send(cmd: string, timeoutMs = 2500): Promise<string> {
    if (!this.device || !this.connected || !this.serviceUuid || !this.txCharUuid) {
      throw new Error('Not connected to BLE adapter');
    }

    if (this.pendingRejecter) {
      clearTimeout(this.commandTimeoutTimer);
      this.pendingRejecter(new Error('Cancelled by new command'));
      this.pendingResolver = null;
      this.pendingRejecter = null;
      this.pendingCmd = null;
    }

    this.flush();
    const cleanCmd = cmd.trim();
    const formattedCmd = cleanCmd === '' ? '\r' : `${cleanCmd}\r`;
    const encoder = new TextEncoder();
    const data = encoder.encode(formattedCmd);

    return new Promise<string>((resolve, reject) => {
      this.pendingCmd = cleanCmd;
      this.pendingResolver = resolve;
      this.pendingRejecter = reject;

      this.commandTimeoutTimer = setTimeout(() => {
        this.pendingResolver = null;
        this.pendingRejecter = null;
        this.pendingCmd = null;
        reject(new Error(`Timeout (${timeoutMs}ms) waiting for response to "${cmd}"`));
      }, timeoutMs);

      const writeData = async () => {
        const CHUNK_SIZE = 20;
        try {
          for (let i = 0; i < data.length; i += CHUNK_SIZE) {
            const chunk = data.slice(i, i + CHUNK_SIZE);
            const dv = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
            if (this.useWriteWithoutResponse) {
              await BleClient.writeWithoutResponse(
                this.device!.deviceId,
                this.serviceUuid!,
                this.txCharUuid!,
                dv
              );
            } else {
              await BleClient.write(
                this.device!.deviceId,
                this.serviceUuid!,
                this.txCharUuid!,
                dv
              );
            }
          }
        } catch (writeErr) {
          clearTimeout(this.commandTimeoutTimer);
          this.pendingResolver = null;
          this.pendingRejecter = null;
          this.pendingCmd = null;
          reject(writeErr);
        }
      };

      writeData();
    });
  }

  public async sendCommand(cmd: string, timeoutMs = 2500): Promise<string> {
    if (!this.connected || !this.txCharUuid) {
      throw new Error('Not connected to BLE adapter');
    }

    const safety = validateCommandSafety(cmd);
    if (!safety.allowed) {
      this.log('error', `[Safety Blocked] ${safety.reason}`);
      throw new Error(`[OBDb Safety Hard Block] ${safety.reason}`);
    }

    return this.send(cmd, timeoutMs);
  }

  private handleRxData(dataView: DataView): void {
    const decoder = new TextDecoder();
    const chunk = decoder.decode(dataView);
    this.receiveBuffer += chunk;

    if (this.receiveBuffer.includes('>')) {
      const promptIdx = this.receiveBuffer.indexOf('>');
      const raw = this.receiveBuffer.slice(0, promptIdx);
      this.receiveBuffer = this.receiveBuffer.slice(promptIdx + 1);

      clearTimeout(this.commandTimeoutTimer);

      if (this.pendingResolver) {
        const resolve = this.pendingResolver;
        const sentCmd = this.pendingCmd;
        this.pendingResolver = null;
        this.pendingRejecter = null;
        this.pendingCmd = null;

        let cleaned = raw.replace(/\r+/g, '\r').trim();
        if (sentCmd && sentCmd.length > 0) {
          const lines = cleaned.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);
          if (lines.length > 0 && lines[0].toUpperCase() === sentCmd.toUpperCase()) {
            cleaned = lines.slice(1).join('\r');
          }
        }
        resolve(cleaned.trim());
      }
    }
  }

  public disconnect(): void {
    const deviceId = this.device?.deviceId;
    if (deviceId) {
      if (this.serviceUuid && this.rxCharUuid) {
        BleClient.stopNotifications(deviceId, this.serviceUuid, this.rxCharUuid).catch(() => {});
      }
      BleClient.disconnect(deviceId).catch(() => {});
    }
    this.cleanup();
  }

  private cleanup(): void {
    if (this.commandTimeoutTimer) clearTimeout(this.commandTimeoutTimer);
    this.pendingResolver = null;
    this.pendingRejecter = null;
    this.pendingCmd = null;
    this.connected = false;
    this.serviceUuid = null;
    this.txCharUuid = null;
    this.rxCharUuid = null;
    this.receiveBuffer = '';
  }

  public log(direction: ATLogEntry['direction'], text: string): void {
    if (this.onLog) {
      this.onLog({ direction, text });
    }
  }
}
