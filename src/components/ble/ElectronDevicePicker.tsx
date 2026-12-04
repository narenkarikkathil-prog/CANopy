import React, { useEffect, useState } from 'react';
import { IconBluetooth, IconPlugConnected, IconX } from '@tabler/icons-react';

interface PickerDevice {
  id: string;
  name: string;
  meta?: string;
}

interface PickerState {
  kind: 'ble' | 'serial';
  devices: PickerDevice[];
}

export const ElectronDevicePicker: React.FC = () => {
  const [picker, setPicker] = useState<PickerState | null>(null);

  useEffect(() => {
    const api = (window as any).canopyElectron;
    if (!api) return;

    const unsubBle = api.onBleDeviceList?.((devices: PickerDevice[]) => {
      setPicker({ kind: 'ble', devices });
    });

    const unsubSerial = api.onSerialPortList?.((devices: PickerDevice[]) => {
      setPicker({ kind: 'serial', devices });
    });

    return () => {
      unsubBle?.();
      unsubSerial?.();
    };
  }, []);

  if (!picker) return null;

  const handleSelect = (id: string) => {
    const api = (window as any).canopyElectron;
    if (picker.kind === 'ble') {
      api?.selectBleDevice(id);
    } else {
      api?.selectSerialPort(id);
    }
    setPicker(null);
  };

  const handleCancel = () => {
    const api = (window as any).canopyElectron;
    if (picker.kind === 'ble') {
      api?.selectBleDevice('');
    } else {
      api?.selectSerialPort('');
    }
    setPicker(null);
  };

  return (
    <div className="electron-picker-overlay" role="dialog" aria-modal="true" aria-label="Select OBD-II Hardware">
      <div className="electron-picker-modal">
        <div className="electron-picker-header">
          <div>
            <h3 className="electron-picker-title">
              {picker.kind === 'ble' ? 'Select Bluetooth LE Adapter' : 'Select Serial / COM Port'}
            </h3>
            <p className="electron-picker-subtitle">
              {picker.kind === 'ble'
                ? 'Scanning nearby BLE devices for ELM327 / STN adapters…'
                : 'Choose your USB diagnostic cable or Bluetooth Classic COM port'}
            </p>
          </div>
          <button
            type="button"
            className="btn-ghost"
            onClick={handleCancel}
            aria-label="Cancel device selection"
            style={{ padding: '6px 8px' }}
          >
            <IconX size={18} />
          </button>
        </div>

        <div className="electron-picker-list">
          {picker.devices.length === 0 ? (
            <div className="electron-picker-empty">
              {picker.kind === 'ble'
                ? 'Searching for nearby Bluetooth LE adapters…'
                : 'No serial COM ports detected.'}
            </div>
          ) : (
            picker.devices.map((d) => (
              <button
                key={d.id}
                type="button"
                className="electron-picker-item"
                onClick={() => handleSelect(d.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {picker.kind === 'ble' ? <IconBluetooth size={18} /> : <IconPlugConnected size={18} />}
                  <div>
                    <div className="electron-picker-item-name">{d.name || 'Unnamed OBD-II Device'}</div>
                    {d.meta && <div className="electron-picker-item-meta">{d.meta}</div>}
                  </div>
                </div>
                <span className="electron-picker-item-meta">Connect →</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
