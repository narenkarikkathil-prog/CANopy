import { describe, expect, it } from 'vitest';
import { ElmClient } from '../src/main/elm/elmClient';
import { SIMULATOR_DEVICES, SimulatorTransport } from '../src/main/transports/simulatorTransport';
import { TransportManager } from '../src/main/transports/transportManager';

describe('ElmClient + SimulatorTransport', () => {
  it('initializes STN2255 simulator with ATI first, AT WS, config, and capability probes', async () => {
    const sim = new SimulatorTransport({ baseLatencyMs: 2, adapterProfile: 'stn2255' });
    await sim.connect(SIMULATOR_DEVICES[0]);

    const logs: string[] = [];
    const client = new ElmClient(sim);
    client.onLog((entry) => {
      if (entry.direction === 'tx') logs.push(entry.text);
    });

    const caps = await client.initialize('6');
    expect(caps.isSTN).toBe(true);
    expect(caps.stnVersion).toContain('STN2255');
    expect(caps.identity).toContain('ELM327');
    expect(caps.supportsAT2).toBe(true);
    expect(caps.protocol).toBe('6');

    // Verify ATI is probed right after wake pulse and before AT WS
    const atiIdx = logs.indexOf('ATI');
    const wsIdx = logs.indexOf('AT WS');
    expect(atiIdx).toBeGreaterThan(-1);
    expect(wsIdx).toBeGreaterThan(atiIdx);

    client.destroy();
    await sim.disconnect();
  });

  it('detects standard ELM327 clone when STI returns ?', async () => {
    const sim = new SimulatorTransport({ baseLatencyMs: 2, adapterProfile: 'elm327' });
    await sim.connect(SIMULATOR_DEVICES[0]);

    const client = new ElmClient(sim);
    const caps = await client.initialize();
    expect(caps.isSTN).toBe(false);
    expect(caps.supportsAT2).toBe(false);
    expect(caps.protocol).toBe('6');

    client.destroy();
    await sim.disconnect();
  });

  it('serializes concurrent commands without interleaving', async () => {
    const sim = new SimulatorTransport({ baseLatencyMs: 4, adapterProfile: 'stn2255' });
    await sim.connect(SIMULATOR_DEVICES[0]);

    const client = new ElmClient(sim);
    await client.initialize('6');

    const [r1, r2, r3] = await Promise.all([
      client.send('010C'),
      client.send('010D'),
      client.send('0105'),
    ]);

    expect(r1).toContain('7E804410C');
    expect(r2).toContain('7E803410D');
    expect(r3).toContain('7E8034105');

    client.destroy();
    await sim.disconnect();
  });

  it('recovers cleanly after a command timeout', async () => {
    const sim = new SimulatorTransport({
      baseLatencyMs: 2,
      timeoutRate: 1,
      adapterProfile: 'stn2255',
    });
    await sim.connect(SIMULATOR_DEVICES[0]);

    const client = new ElmClient(sim);
    await client.initialize('6');

    await expect(client.send('010C', 60)).rejects.toThrow(/timed out/i);

    // Restore normal operation and verify next command works
    sim.setConfig({ timeoutRate: 0 });
    const resp = await client.send('010D', 500);
    expect(resp).toContain('7E803410D');

    client.destroy();
    await sim.disconnect();
  });

  it('runs a speed benchmark and reports realistic Hz metrics', async () => {
    const sim = new SimulatorTransport({ baseLatencyMs: 3, adapterProfile: 'stn2255' });
    await sim.connect(SIMULATOR_DEVICES[0]);

    const client = new ElmClient(sim);
    await client.initialize('6');

    const result = await client.benchmark(6);
    expect(result.sampleCount).toBe(6);
    expect(result.latencyMs).toBeGreaterThan(0);
    expect(result.maxRateHz).toBeGreaterThan(10);
    expect(result.recommendedRateHz).toBeGreaterThanOrEqual(1);

    client.destroy();
    await sim.disconnect();
  });
});

describe('TransportManager integration', () => {
  it('scans simulator devices, connects, executes commands, and disconnects', async () => {
    const manager = new TransportManager(null);
    const devices = await manager.scanDevices(['simulator']);
    expect(devices.length).toBe(2);

    const caps = await manager.connect({
      device: devices[0],
      simulatorConfig: {
        errorRate: 0,
        timeoutRate: 0,
        baseLatencyMs: 2,
        adapterProfile: 'stn2255',
      },
    });
    expect(caps.isSTN).toBe(true);
    expect(manager.getStatus().state).toBe('connected');

    const rpm = await manager.sendCommand('010C');
    expect(rpm).toContain('7E804410C');

    await manager.disconnect();
    expect(manager.getStatus().state).toBe('disconnected');
  });
});
