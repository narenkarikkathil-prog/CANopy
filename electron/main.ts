import { app, BrowserWindow, ipcMain, session, shell } from 'electron';
import { join } from 'node:path';
import type {
  ATLogEntry,
  ConnectRequest,
  ConnectionStatusSnapshot,
  DiscoveredDevice,
  TransportError,
  TransportKind,
} from './shared/types';
import { TransportManager } from './transports/transportManager';

let mainWindow: BrowserWindow | null = null;
let transportManager: TransportManager | null = null;

function isAllowedNavigation(targetUrl: string): boolean {
  if (targetUrl.startsWith('file://')) return true;
  if (!app.isPackaged && targetUrl.startsWith('http://localhost:5173')) return true;
  return false;
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 960,
    minHeight: 640,
    title: 'CANopy — OBD-II & CAN Telemetry',
    backgroundColor: '#FAF9F6',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  // Deny all browser-level permission requests; hardware access is handled in main process
  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url)) {
      event.preventDefault();
    }
  });

  if (!app.isPackaged && process.env.ELECTRON_DEV === '1') {
    void mainWindow.loadURL('http://localhost:5173');
  } else {
    void mainWindow.loadFile(join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function registerIpcHandlers(manager: TransportManager): void {
  manager.on('status', (status: ConnectionStatusSnapshot) => {
    mainWindow?.webContents.send('canopy:status', status);
  });
  manager.on('devices', (devices: DiscoveredDevice[]) => {
    mainWindow?.webContents.send('canopy:devices', devices);
  });
  manager.on('log', (entry: ATLogEntry) => {
    mainWindow?.webContents.send('canopy:log', entry);
  });
  manager.on('error', (err: TransportError) => {
    mainWindow?.webContents.send('canopy:error', err);
  });

  ipcMain.handle('canopy:scan', (_event, transports?: TransportKind[]) =>
    manager.scanDevices(transports)
  );
  ipcMain.handle('canopy:connect', (_event, req: ConnectRequest) => manager.connect(req));
  ipcMain.handle('canopy:disconnect', () => manager.disconnect());
  ipcMain.handle('canopy:reconnect-last', () => manager.reconnectLast());
  ipcMain.handle('canopy:status', () => manager.getStatus());
  ipcMain.handle('canopy:send-command', (_event, cmd: string, timeoutMs?: number) =>
    manager.sendCommand(cmd, timeoutMs)
  );
  ipcMain.handle('canopy:benchmark', (_event, sampleCount?: number) =>
    manager.runBenchmark(sampleCount)
  );
  ipcMain.handle('canopy:forget-device', () => {
    manager.forgetRememberedDevice();
  });
  ipcMain.handle('canopy:open-bt-settings', async () => {
    if (process.platform === 'win32') {
      await shell.openExternal('ms-settings:bluetooth');
    }
  });
}

void app.whenReady().then(async () => {
  const settingsPath = join(app.getPath('userData'), 'connection-settings.json');
  transportManager = new TransportManager(settingsPath);
  registerIpcHandlers(transportManager);
  await transportManager.init();

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  void transportManager?.disconnect();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
