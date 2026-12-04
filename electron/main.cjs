const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('path');

let mainWindow = null;
let pendingBleCallback = null;
let pendingSerialCallback = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 620,
    title: 'CANopy — OBD-II Telemetry',
    backgroundColor: '#FAF9F6',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Allow Web Bluetooth & Web Serial device permissions cleanly inside the desktop app
  session.defaultSession.setPermissionCheckHandler(() => true);
  session.defaultSession.setDevicePermissionHandler(() => true);

  // Forward Web Bluetooth device discovery to CANopy's in-app device picker modal
  mainWindow.webContents.on('select-bluetooth-device', (event, deviceList, callback) => {
    event.preventDefault();
    pendingBleCallback = callback;
    const formatted = deviceList.map((d) => ({
      id: d.deviceId,
      name: d.deviceName || 'Bluetooth LE Adapter',
      meta: d.deviceId,
    }));
    mainWindow.webContents.send('electron-ble-devices', formatted);
  });

  // Forward Web Serial (Bluetooth Classic SPP / USB OBD-II cables) to CANopy's in-app picker
  mainWindow.webContents.session.on('select-serial-port', (event, portList, _webContents, callback) => {
    event.preventDefault();
    pendingSerialCallback = callback;
    const formatted = portList.map((p) => {
      const vidPid =
        p.vendorId && p.productId
          ? `USB 0x${p.vendorId.toUpperCase()}:0x${p.productId.toUpperCase()}`
          : '';
      return {
        id: p.portId,
        name: p.displayName || p.portName || 'Serial Port',
        meta: [p.portName, vidPid].filter(Boolean).join(' • '),
      };
    });
    mainWindow.webContents.send('electron-serial-ports', formatted);
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else if (!app.isPackaged && process.env.ELECTRON_DEV === '1') {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.on('electron-select-ble-device', (_event, deviceId) => {
  if (pendingBleCallback) {
    const cb = pendingBleCallback;
    pendingBleCallback = null;
    cb(deviceId || '');
  }
});

ipcMain.on('electron-select-serial-port', (_event, portId) => {
  if (pendingSerialCallback) {
    const cb = pendingSerialCallback;
    pendingSerialCallback = null;
    cb(portId || '');
  }
});

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
