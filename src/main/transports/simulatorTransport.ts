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
      const pidHi = cmd.slice(2, 4) || '00';
      const pidLo = cmd.slice(4, 6) || '00';
      return this.formatFrame('7E8', ['62', pidHi, pidLo, '03', 'E8']);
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
