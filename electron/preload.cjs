const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('canopyElectron', {
  isElectron: true,
  onBleDeviceList: (callback) => {
    const handler = (_event, devices) => callback(devices);
    ipcRenderer.on('electron-ble-devices', handler);
    return () => ipcRenderer.removeListener('electron-ble-devices', handler);
  },
  selectBleDevice: (deviceId) => {
    ipcRenderer.send('electron-select-ble-device', deviceId || '');
  },
  onSerialPortList: (callback) => {
    const handler = (_event, ports) => callback(ports);
    ipcRenderer.on('electron-serial-ports', handler);
    return () => ipcRenderer.removeListener('electron-serial-ports', handler);
  },
  selectSerialPort: (portId) => {
    ipcRenderer.send('electron-select-serial-port', portId || '');
  },
});
