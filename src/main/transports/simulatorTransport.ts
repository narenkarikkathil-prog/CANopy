import type { DiscoveredDevice, SimulatorConfig } from '../../shared/types';
import { BaseTransport } from './transport';

const DEFAULT_SIM_CONFIG: SimulatorConfig = {
  errorRate: 0,
  timeoutRate: 0,
  baseLatencyMs: 12,
  adapterProfile: 'stn2255',
};

export const SIMULATOR_DEVICES: DiscoveredDevice[] = [
  {
    id: 'sim:stn2255',
    name: 'CANopy Simulator (OBDLink MX+ / STN2255)',
    transport: 'simulator',
    friendlyDetail: 'Virtual 500 kbps CAN • STN2255 profile',
  },
  {
    id: 'sim:elm327-noisy',
    name: 'CANopy Simulator (Noisy ELM327 Clone)',
    transport: 'simulator',
    friendlyDetail: 'Virtual ELM327 • 5% errors & 3% timeouts for testing',
  },
];

export class SimulatorTransport extends BaseTransport {
  private config: SimulatorConfig;
  private rxBuffer = '';
  private echo = true;
  private headers = false;
  private spaces = true;
  private protocol = '6';
  private startTime = Date.now();
  private rng: () => number;
  private pendingTimers = new Set<ReturnType<typeof setTimeout>>();

  constructor(config?: Partial<SimulatorConfig>, rng: () => number = Math.random) {
    super('simulator');
    this.config = { ...DEFAULT_SIM_CONFIG, ...config };
    this.rng = rng;
  }

  public setConfig(config: Partial<SimulatorConfig>): void {
    this.config = { ...this.config, ...config };
  }

  public override async connect(device: DiscoveredDevice): Promise<void> {
    this.emitState('connecting');
    if (device.id === 'sim:elm327-noisy') {
      this.config = {
        errorRate: 0.05,
        timeoutRate: 0.03,
        baseLatencyMs: 42,
        adapterProfile: 'elm327',
      };
    }
    this.currentDevice = device;
    this.connected = true;
    this.echo = true;
    this.headers = false;
    this.spaces = true;
    this.protocol = '6';
    this.startTime = Date.now();
    this.emitState('connected');
  }

  public override async disconnect(): Promise<void> {
    for (const timer of this.pendingTimers) {
      clearTimeout(timer);
    }
    this.pendingTimers.clear();
    this.rxBuffer = '';
    await super.disconnect();
  }

  public override flush(): void {
    this.rxBuffer = '';
  }

  public override async write(data: string | Uint8Array): Promise<void> {
    if (!this.connected) {
      throw new Error('Simulator transport is not connected');
    }
    const text = typeof data === 'string' ? data : Buffer.from(data).toString('utf8');
    this.rxBuffer += text;

    let crIdx: number;
    while ((crIdx = this.rxBuffer.indexOf('\r')) !== -1) {
      const line = this.rxBuffer.slice(0, crIdx).replace(/\n/g, '').trim();
      this.rxBuffer = this.rxBuffer.slice(crIdx + 1);
      this.scheduleResponse(line);
    }
  }

  private scheduleResponse(rawCmd: string): void {
    const jitter = Math.floor(this.rng() * 6);
    const delay = Math.max(1, this.config.baseLatencyMs + jitter);

    const timer = setTimeout(() => {
      this.pendingTimers.delete(timer);
      if (!this.connected) return;

      // Simulate occasional dropped response / timeout (skip AT sync/reset)
      const upper = rawCmd.toUpperCase();
      const isControl = upper === '' || upper.startsWith('AT') || upper.startsWith('ST');
      if (!isControl && this.rng() < this.config.timeoutRate) {
        return; // Drop response to trigger client timeout
      }

      const body = this.buildResponse(rawCmd);
      const echoPrefix = this.echo && rawCmd.length > 0 ? `${rawCmd}\r` : '';
      this.emitData(`${echoPrefix}${body}\r\r>`);
    }, delay);

    this.pendingTimers.add(timer);
  }

  private buildResponse(rawCmd: string): string {
    const cmd = rawCmd.replace(/\s+/g, '').toUpperCase();
    if (cmd === '') {
      return '';
    }

    // Random error injection on OBD queries
    if (!cmd.startsWith('AT') && !cmd.startsWith('ST') && this.rng() < this.config.errorRate) {
      return this.rng() < 0.5 ? 'NO DATA' : 'BUS ERROR';
    }

    // AT / ST commands
    if (cmd === 'ATZ' || cmd === 'ATWS') {
      this.echo = true;
      this.headers = false;
      this.spaces = true;
      return this.config.adapterProfile === 'stn2255' ? 'ELM327 v1.4b' : 'ELM327 v1.5';
    }
    if (cmd === 'ATI') {
      return this.config.adapterProfile === 'stn2255' ? 'ELM327 v1.4b' : 'ELM327 v1.5';
    }
    if (cmd === 'AT@1') {
      return this.config.adapterProfile === 'stn2255' ? 'OBDLink MX+' : 'OBDII to RS232 Interpreter';
    }
    if (cmd === 'STI') {
      return this.config.adapterProfile === 'stn2255' ? 'STN2255 v5.6.5' : '?';
    }
    if (cmd.startsWith('STBR')) {
      return this.config.adapterProfile === 'stn2255' ? 'OK' : '?';
    }
    if (cmd === 'ATE0') {
      this.echo = false;
      return 'OK';
    }
    if (cmd === 'ATE1') {
      this.echo = true;
      return 'OK';
    }
    if (cmd === 'ATL0' || cmd === 'ATL1') {
      return 'OK';
    }
    if (cmd === 'ATS0') {
      this.spaces = false;
      return 'OK';
    }
    if (cmd === 'ATS1') {
      this.spaces = true;
      return 'OK';
    }
    if (cmd === 'ATH1') {
      this.headers = true;
      return 'OK';
    }
    if (cmd === 'ATH0') {
      this.headers = false;
      return 'OK';
    }
    if (cmd === 'ATAT2') {
      return this.config.adapterProfile === 'stn2255' ? 'OK' : '?';
    }
    if (cmd.startsWith('ATSP')) {
      const proto = cmd.slice(4);
      if (proto && proto !== '0') this.protocol = proto;
      return 'OK';
    }
    if (cmd === 'ATDPN') {
      return `A${this.protocol}`;
    }
    if (cmd.startsWith('ATSH') || cmd.startsWith('ATCRA')) {
      return 'OK';
    }
    if (cmd.startsWith('AT')) {
      return 'OK';
    }

    // Dynamic OBD-II PIDs
    const t = (Date.now() - this.startTime) / 1000;
    if (cmd === '0100') return this.formatFrame('7E8', ['41', '00', 'BE', '3F', 'A8', '13']);
    if (cmd === '0120') return this.formatFrame('7E8', ['41', '20', '80', '01', '80', '01']);
    if (cmd === '010C') {
      const rpm = 850 + Math.round(1400 * (0.5 + 0.5 * Math.sin(t * 0.9)));
      const raw = rpm * 4;
      return this.formatFrame('7E8', ['41', '0C', hex(raw >> 8), hex(raw & 0xff)]);
    }
    if (cmd === '010D') {
      const kph = Math.round(65 + 35 * Math.sin(t * 0.4));
      return this.formatFrame('7E8', ['41', '0D', hex(kph)]);
    }
    if (cmd === '0105') {
      const tempC = Math.round(88 + 4 * Math.sin(t * 0.15));
      return this.formatFrame('7E8', ['41', '05', hex(tempC + 40)]);
    }
    if (cmd === '0111') {
      const throttle = Math.round((22 + 18 * Math.sin(t * 0.9)) * 2.55);
      return this.formatFrame('7E8', ['41', '11', hex(throttle)]);
    }
    if (cmd === '0142') {
      const mv = Math.round(14100 + 150 * Math.sin(t * 0.5));
      return this.formatFrame('7E8', ['41', '42', hex(mv >> 8), hex(mv & 0xff)]);
    }
    if (cmd === '03') {
      return this.formatFrame('7E8', ['43', '01', '01', '33', '00', '00']);
    }
    if (cmd === '0902') {
      // Simulated 17-char VIN: 1FA6P8CF5H5123456
      return this.formatFrame('7E8', [
        '49', '02', '01', '31', '46', '41', '36', '50', '38', '43', '46', '35', '48', '35', '31',
        '32', '33', '34', '35', '36',
      ]);
    }
    if (cmd.startsWith('22')) {
      const pid = cmd.slice(2, 6);
      // Mach-E & EV UDS 22xxxx PIDs with realistic dynamic waveforms
      if (pid === '4801') {
        // HV Battery SoC: raw / 500 -> ~78.4%
        const raw = Math.round((78.4 + 1.6 * Math.sin(t * 0.1)) * 500);
        return this.formatFrame('7EC', ['62', '48', '01', hex(raw >> 8), hex(raw & 0xff)]);
      }
      if (pid === '480D') {
        // HV Battery Voltage: raw / 100 -> ~392.0 V
        const raw = Math.round((392.0 + 4.5 * Math.sin(t * 0.35)) * 100);
        return this.formatFrame('7EC', ['62', '48', '0D', hex(raw >> 8), hex(raw & 0xff)]);
      }
      if (pid === '48F9') {
        // HV Battery Current (signed): raw / 10 -> -65A to +95A
        const amps = 15 + 75 * Math.sin(t * 0.6);
        const raw = Math.round(amps * 10) & 0xffff;
        return this.formatFrame('7EC', ['62', '48', 'F9', hex(raw >> 8), hex(raw & 0xff)]);
      }
      if (pid === '1505') {
        // Vehicle speed HD: raw / 128 -> ~68 km/h
        const kph = 68 + 28 * Math.sin(t * 0.4);
        const raw = Math.round(kph * 128);
        return this.formatFrame('7E8', ['62', '15', '05', hex(raw >> 8), hex(raw & 0xff)]);
      }
      if (pid === '4800') {
        // HV Battery Temp: raw - 50 -> ~28 C
        const temp = Math.round(28 + 3 * Math.sin(t * 0.12));
        return this.formatFrame('7EC', ['62', '48', '00', hex(temp + 50)]);
      }
      if (pid === '4899') {
        // HV DC Charger Max Current
        const raw = Math.round((150 + 10 * Math.sin(t * 0.25)) * 10);
        return this.formatFrame('6FD', ['62', '48', '99', hex(raw >> 8), hex(raw & 0xff)]);
      }
      if (pid === '2813' || pid === '2814' || pid === '2815' || pid === '2816') {
        // Tire Pressures (psi): ~39.5 psi
        const offset = Number(pid.slice(3)) * 0.4;
        const psi = Math.round((39.0 + offset + 0.5 * Math.sin(t * 0.2 + offset)) * 10);
        return this.formatFrame('72E', ['62', pid.slice(0, 2), pid.slice(2, 4), hex(psi >> 8), hex(psi & 0xff)]);
      }
      if (pid === '4027') {
        // Aux 12V battery age: raw * 24 = hours (~8760 h = 1 year)
        const raw = 365;
        return this.formatFrame('72E', ['62', '40', '27', hex(raw >> 8), hex(raw & 0xff)]);
      }
      if (pid === '4028') {
        // Aux 12V SoC
        return this.formatFrame('72E', ['62', '40', '28', hex(92)]);
      }
      if (pid === '2B00') {
        // Brake pedal state: 0 (released) or 1 (pressed)
        const pressed = Math.sin(t * 0.8) > 0.4 ? 1 : 0;
        return this.formatFrame('768', ['62', '2B', '00', hex(pressed)]);
      }
      if (pid === '402A') {
        // Aux 12V Voltage
        const raw = Math.round((13.8 + 0.2 * Math.sin(t * 0.5)) * 100);
        return this.formatFrame('72E', ['62', '40', '2A', hex(raw >> 8), hex(raw & 0xff)]);
      }
      if (pid === '1E2C') {
        // Primary Motor RPM
        const raw = Math.round(2400 + 1100 * Math.sin(t * 0.7)) & 0xffff;
        return this.formatFrame('7EE', ['62', '1E', '2C', hex(raw >> 8), hex(raw & 0xff)]);
      }
      const pidHi = cmd.slice(2, 4) || '00';
      const pidLo = cmd.slice(4, 6) || '00';
      const seed = parseInt(pid || '03E8', 16) || 1000;
      const dyn = Math.round(500 + (seed % 400) + 120 * Math.sin(t * 0.5 + (seed % 7)));
      return this.formatFrame('7E8', ['62', pidHi, pidLo, hex(dyn >> 8), hex(dyn & 0xff)]);
    }

    return 'NO DATA';
  }

  private formatFrame(header: string, payloadBytes: string[]): string {
    const sep = this.spaces ? ' ' : '';
    const lenByte = hex(payloadBytes.length);
    if (this.headers) {
      return `${header}${sep}${lenByte}${sep}${payloadBytes.join(sep)}`;
    }
    return payloadBytes.join(sep);
  }
}

function hex(n: number): string {
  return (n & 0xff).toString(16).toUpperCase().padStart(2, '0');
}
