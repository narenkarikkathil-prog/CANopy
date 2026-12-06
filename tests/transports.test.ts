import { describe, expect, it } from 'vitest';
import { chunkPayload, isObdBleAdvertisement } from '../src/main/transports/bleTransport';
import { classifySerialPort } from '../src/main/transports/serialTransport';

describe('Serial port classification (Windows COM)', () => {
  it('detects Windows Standard Serial over Bluetooth (Classic SPP) and Outgoing/Incoming hints', () => {
    const outgoing = classifySerialPort({
      path: 'COM6',
      pnpId: 'BTHENUM\\{00001101-0000-1000-8000-00805F9B34FB}_VID&0001000F_PID&1200\\7&1A2B3C',
      friendlyName: 'Standard Serial over Bluetooth link (COM6) Outgoing',
      manufacturer: 'Microsoft',
    });
    expect(outgoing.transport).toBe('classic');
    expect(outgoing.isBluetoothClassic).toBe(true);
    expect(outgoing.bluetoothDirectionHint).toBe('outgoing');

    const incoming = classifySerialPort({
      path: 'COM7',
      pnpId: 'BTHENUM\\{00001101-0000-1000-8000-00805F9B34FB}',
      friendlyName: 'Standard Serial over Bluetooth link (COM7) Incoming',
    });
    expect(incoming.transport).toBe('classic');
    expect(incoming.bluetoothDirectionHint).toBe('incoming');
  });

  it('detects FTDI OBDLink EX/SX USB adapters by VID/PID', () => {
    const usb = classifySerialPort({
      path: 'COM3',
      vendorId: '0403',
      productId: '6015',
      manufacturer: 'FTDI',
    });
    expect(usb.transport).toBe('usb');
    expect(usb.name).toContain('OBDLink EX / SX');
    expect(usb.friendlyDetail).toContain('USB 0403:6015');
  });
});

describe('BLE advertisement & MTU chunking', () => {
  it('matches known OBD-II service UUIDs and adapter names', () => {
    expect(isObdBleAdvertisement(undefined, ['6e400001-b5a3-f393-e0a9-e50e24dcca9e'])).toBe(true);
    expect(isObdBleAdvertisement('OBDLink CX', [])).toBe(true);
    expect(isObdBleAdvertisement('vLinker MC-IOS', [])).toBe(true);
    expect(isObdBleAdvertisement('Living Room Speaker', ['180a'])).toBe(false);
  });

  it('chunks payloads respecting minimum 20-byte BLE MTU fallback', () => {
    const payload = Buffer.from('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'); // 46 bytes
    const chunks20 = chunkPayload(payload, 20);
    expect(chunks20.map((c) => c.length)).toEqual([20, 20, 6]);

    const chunks64 = chunkPayload(payload, 64);
    expect(chunks64.map((c) => c.length)).toEqual([46]);
  });
});
