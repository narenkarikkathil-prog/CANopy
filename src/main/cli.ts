#!/usr/bin/env node
/**
 * CANopy Headless CLI Logger
 * Usage: node dist-electron/cli.js --connect sim:stn2255 --record ./logs --rate 20 --duration 15
 */
import { resolve } from 'node:path';
import type { SignalDefinition } from '../shared/types';
import { SessionLogger } from './core/sessionLogger';
import { StreamServer } from './core/streamServer';
import { TelemetryEngine } from './core/telemetryEngine';
import { TransportManager } from './transports/transportManager';

function parseArgs(argv: string[]) {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--') && i + 1 < argv.length) {
      out[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }
  return out;
}

const DEFAULT_CLI_SIGNALS: SignalDefinition[] = [
  {
    id: 'std-010c',
    vehicleName: 'SAE J1979',
    commandName: 'Engine RPM',
    header: '7DF',
    modePid: '010C',
    formula: '((A*256)+B)/4',
    units: 'RPM',
    minVal: 0,
    maxVal: 8000,
  },
  {
    id: 'std-010d',
    vehicleName: 'SAE J1979',
    commandName: 'Vehicle Speed',
    header: '7DF',
    modePid: '010D',
    formula: 'A',
    units: 'km/h',
    minVal: 0,
    maxVal: 250,
  },
  {
    id: 'std-0105',
    vehicleName: 'SAE J1979',
    commandName: 'Coolant Temp',
    header: '7DF',
    modePid: '0105',
    formula: 'A-40',
    units: '°C',
    minVal: -40,
    maxVal: 215,
  },
];

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const target = args.connect || 'sim:stn2255';
  const outputDir = resolve(args.record || './canopy-logs');
  const rateHz = Number(args.rate || 20);
  const durationSec = Number(args.duration || 15);

  const manager = new TransportManager(null);
  await manager.init();
  const devices = await manager.scanDevices(['simulator', 'usb', 'classic', 'ble']);
  const device = devices.find((d) => d.id === target || d.portPath === target);

  if (!device) {
    console.error(`Adapter "${target}" not found. Available:`, devices.map((d) => d.id));
    process.exit(1);
  }

  console.log(`Connecting to ${device.name}...`);
  const caps = await manager.connect({ device });
  console.log(`Connected: ${caps.identity} (Protocol ${caps.protocol})`);

  const logger = new SessionLogger(outputDir);
  const stream = new StreamServer();
  const engine = new TelemetryEngine(manager, logger, stream);

  logger.start({ outputDir, format: 'csv' });
  engine.start(DEFAULT_CLI_SIGNALS, rateHz);
  console.log(`Logging ${DEFAULT_CLI_SIGNALS.length} signals at ${rateHz} Hz to ${outputDir} for ${durationSec}s...`);

  await new Promise((r) => setTimeout(r, durationSec * 1000));

  engine.stop();
  const status = logger.stop();
  await manager.disconnect();
  console.log(`Saved ${status.sampleCount} samples to ${status.currentFilePath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
