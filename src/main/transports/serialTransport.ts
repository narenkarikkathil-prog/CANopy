import { SerialPort } from 'serialport';
import type { DiscoveredDevice, TransportError } from '../../shared/types';
import { BaseTransport } from './transport';

export interface RawPortInfo {
  path: string;
  manufacturer?: string;
  serialNumber?: string;
  pnpId?: string;
  locationId?: string;
  productId?: string;
  vendorId?: string;
  friendlyName?: string;
}

const KNOWN_USB_ADAPTERS: Record<string, string> = {
  '0403:6015': 'FTDI FT231X (OBDLink EX / SX)',
  '0403:6001': 'FTDI FT232R (OBD-II USB)',
  '10C4:EA60': 'Silicon Labs CP210x',
  '1A86:7523': 'WCH CH340 Serial',
  '067B:2303': 'Prolific PL2303',
};

export const USB_BAUD_CANDIDATES = [115200, 500000, 230400, 1000000, 38400, 9600] as const;

export function classifySerialPort(port: RawPortInfo): DiscoveredDevice {
  const pnp = (port.pnpId ?? '').toUpperCase();
  const friendly = port.friendlyName ?? '';
  const mfg = port.manufacturer ?? '';
  const vid = (port.vendorId ?? '').toUpperCase();
  const pid = (port.productId ?? '').toUpperCase();
  const vidPid = vid && pid ? `${vid}:${pid}` : '';

  const isBluetoothClassic =
    pnp.includes('BTHENUM') ||
    /standard serial over bluetooth/i.test(friendly) ||
    /bluetooth/i.test(friendly);

  let bluetoothDirectionHint: 'outgoing' | 'incoming' | 'unknown' = 'unknown';
  if (isBluetoothClassic) {
    if (/outgoing/i.test(friendly)) bluetoothDirectionHint = 'outgoing';
    else if (/incoming/i.test(friendly)) bluetoothDirectionHint = 'incoming';
  }

  if (isBluetoothClassic) {
    const cleanName = friendly
      ? friendly.replace(/\s*\(COM\d+\)\s*/i, '').trim()
      : 'Bluetooth Classic SPP';
    return {
      id: `classic:${port.path}`,
      name: `${cleanName} (${port.path})`,
      transport: 'classic',
      portPath: port.path,
      baudRate: 115200,
      isBluetoothClassic: true,
      bluetoothDirectionHint,
      friendlyDetail:
        bluetoothDirectionHint === 'incoming'
          ? `Bluetooth SPP Incoming • ${port.path} (prefer Outgoing port)`
          : `Bluetooth Classic SPP • ${port.path}`,
    };
  }

  const knownLabel = vidPid ? KNOWN_USB_ADAPTERS[vidPid] : undefined;
  const displayName = knownLabel
    ? `${knownLabel} (${port.path})`
    : friendly || `${mfg || 'USB Serial'} (${port.path})`;

  return {
    id: `usb:${port.path}`,
    name: displayName,
    transport: 'usb',
    portPath: port.path,
    vendorId: vid || undefined,
    productId: pid || undefined,
    friendlyDetail: [port.path, vidPid ? `USB ${vidPid}` : mfg].filter(Boolean).join(' • '),
  };
}

export async function listSerialDevices(): Promise<DiscoveredDevice[]> {
  const ports = (await SerialPort.list()) as RawPortInfo[];
  return ports
    .filter((p) => Boolean(p.path))
    .map(classifySerialPort)
    .sort((a, b) => {
      // Prioritize USB and Outgoing Bluetooth over Incoming Bluetooth
      const score = (d: DiscoveredDevice) => {
        if (d.transport === 'usb') return 0;
        if (d.bluetoothDirectionHint === 'incoming') return 2;
        return 1;
      };
      return score(a) - score(b);
    });
}

export class SerialTransport extends BaseTransport {
  private port: SerialPort | null = null;
  private activeBaudRate = 115200;
  private userRequestedDisconnect = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(kind: 'classic' | 'usb' = 'usb') {
    super(kind);
  }

  public getBaudRate(): number {
    return this.activeBaudRate;
  }

  public override async connect(device: DiscoveredDevice): Promise<void> {
    if (!device.portPath) {
      throw new Error('Serial device is missing portPath');
    }

    this.userRequestedDisconnect = false;
    this.reconnectAttempts = 0;
    this.clearReconnectTimer();
    this.emitState('connecting');

    if (device.transport === 'classic') {
      await this.openPort(device.portPath, device.baudRate ?? 115200);
      this.currentDevice = device;
      this.connected = true;
      this.emitState('connected');
      return;
    }

    // USB Serial: auto-detect baud rate if not explicitly pinned
    const candidates = device.baudRate
      ? [device.baudRate, ...USB_BAUD_CANDIDATES.filter((b) => b !== device.baudRate)]
      : [...USB_BAUD_CANDIDATES];

    const detectedBaud = await this.autoDetectBaud(device.portPath, candidates);
    this.activeBaudRate = detectedBaud;
    this.currentDevice = { ...device, baudRate: detectedBaud };
    this.connected = true;
    this.emitState('connected');
  }

  private async autoDetectBaud(portPath: string, candidates: number[]): Promise<number> {
    let lastError: unknown = null;

    for (const baud of candidates) {
      try {
        await this.openPort(portPath, baud);
        const responsive = await this.probeBaud(320);
        if (responsive) {
          return baud;
        }
        await this.closePortOnly();
      } catch (err) {
        lastError = err;
        await this.closePortOnly();
      }
    }

    // If port opened on 115200 without immediate echo (sleeping adapter), fall back to 115200
    try {
      await this.openPort(portPath, candidates[0] ?? 115200);
      return candidates[0] ?? 115200;
    } catch (err) {
      const mapped = this.mapSerialError(lastError ?? err, portPath);
      this.emitError(mapped);
      this.emitState('error');
      throw new Error(mapped.message, { cause: err });
    }
  }

  private probeBaud(timeoutMs: number): Promise<boolean> {
    return new Promise((resolve) => {
      if (!this.port || !this.port.isOpen) {
        resolve(false);
        return;
      }

      let buffer = '';
      const onData = (buf: Buffer) => {
        buffer += buf.toString('utf8');
        if (buffer.includes('>') || /ELM327|STN|\?/i.test(buffer)) {
          cleanup();
          resolve(true);
        }
      };

      const timer = setTimeout(() => {
        cleanup();
        resolve(false);
      }, timeoutMs);

      const cleanup = () => {
        clearTimeout(timer);
        this.port?.off('data', onData);
      };

      this.port.on('data', onData);
      this.port.write('\r', (err) => {
        if (err) {
          cleanup();
          resolve(false);
        }
      });
    });
  }

  private openPort(portPath: string, baudRate: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const port = new SerialPort({
        path: portPath,
        baudRate,
        dataBits: 8,
        stopBits: 1,
        parity: 'none',
        autoOpen: false,
      });

      port.open((err) => {
        if (err) {
          const mapped = this.mapSerialError(err, portPath);
          this.emitError(mapped);
          reject(new Error(mapped.message));
          return;
        }

        this.port = port;
        this.activeBaudRate = baudRate;

        port.on('data', (chunk: Buffer) => {
          this.emitData(chunk.toString('utf8'));
        });

        port.on('error', (portErr: Error) => {
          const mapped = this.mapSerialError(portErr, portPath);
          this.emitError(mapped);
        });

        port.on('close', () => {
          const wasConnected = this.connected;
          this.connected = false;
          this.port = null;
          if (!this.userRequestedDisconnect && wasConnected && this.currentDevice) {
            this.scheduleReconnect(this.currentDevice);
          } else {
            this.emitState('disconnected');
          }
        });

        resolve();
      });
    });
  }

  public async setBaudRate(baudRate: number): Promise<void> {
    if (!this.port || !this.port.isOpen) {
      throw new Error('Serial port is not open');
    }
    await new Promise<void>((resolve, reject) => {
      this.port!.update({ baudRate }, (err) => {
        if (err) reject(err);
        else {
          this.activeBaudRate = baudRate;
          resolve();
        }
      });
    });
  }

  public override async write(data: string | Uint8Array): Promise<void> {
    if (!this.port || !this.port.isOpen) {
      throw new Error('Serial port is not connected');
    }
    const payload = typeof data === 'string' ? data : Buffer.from(data);
    await new Promise<void>((resolve, reject) => {
      this.port!.write(payload, (err) => {
        if (err) reject(err);
        else this.port!.drain((drainErr) => (drainErr ? reject(drainErr) : resolve()));
      });
    });
  }

  public override flush(): void {
    if (this.port && this.port.isOpen) {
      this.port.flush(() => {});
    }
  }

  public override async disconnect(): Promise<void> {
    this.userRequestedDisconnect = true;
    this.clearReconnectTimer();
    await this.closePortOnly();
    await super.disconnect();
  }

  private async closePortOnly(): Promise<void> {
    const port = this.port;
    this.port = null;
    if (!port) return;
    port.removeAllListeners('close');
    if (port.isOpen) {
      await new Promise<void>((resolve) => {
        port.close(() => resolve());
      });
    }
  }

  private scheduleReconnect(device: DiscoveredDevice): void {
    if (this.reconnectAttempts >= 3) {
      this.emitState('error');
      this.emitError({
        code: 'SERIAL_RECONNECT_FAILED',
        message: `Lost connection to ${device.name} and could not reconnect.`,
        suggestion:
          device.transport === 'classic'
            ? 'Check that the adapter is powered on in the OBD-II port and within Bluetooth range.'
            : 'Check the USB cable connection and try reconnecting.',
        transport: this.kind,
        recoverable: true,
      });
      return;
    }

    this.reconnectAttempts += 1;
    this.emitState('reconnecting');
    const delayMs = 1000 * Math.pow(2, this.reconnectAttempts - 1);
    this.reconnectTimer = setTimeout(() => {
      if (this.userRequestedDisconnect) return;
      this.openPort(device.portPath!, this.activeBaudRate)
        .then(() => {
          this.connected = true;
          this.reconnectAttempts = 0;
          this.emitState('connected');
        })
        .catch(() => {
          this.scheduleReconnect(device);
        });
    }, delayMs);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private mapSerialError(err: unknown, portPath: string): TransportError {
    const msg = err instanceof Error ? err.message : String(err);
    const lower = msg.toLowerCase();

    if (lower.includes('access') || lower.includes('busy') || lower.includes('permission')) {
      return {
        code: 'PORT_BUSY',
        message: `${portPath} is busy or access was denied.`,
        suggestion:
          'Close other OBD software (FORScan, OBDwiz, TouchScan) or terminals using this COM port, then retry.',
        transport: this.kind,
        recoverable: true,
      };
    }

    if (lower.includes('semaphore') || lower.includes('timeout') || lower.includes('cannot open')) {
      return {
        code: 'BT_PORT_UNREACHABLE',
        message: `Could not open ${portPath} (${msg}).`,
        suggestion:
          this.kind === 'classic'
            ? 'On Windows, Bluetooth Classic creates two COM ports (Outgoing & Incoming). Select the Outgoing port and ensure the adapter is plugged in and awake.'
            : 'Unplug and replug the USB adapter, or verify drivers in Device Manager.',
        transport: this.kind,
        recoverable: true,
      };
    }

    return {
      code: 'SERIAL_ERROR',
      message: `Serial error on ${portPath}: ${msg}`,
      suggestion: 'Verify the adapter is powered and check Windows Device Manager → Ports (COM & LPT).',
      transport: this.kind,
      recoverable: true,
    };
  }
}
