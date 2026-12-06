import { app, BrowserWindow, ipcMain, session, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import { join } from 'node:path';
import type {
  ATLogEntry,
  AlertRule,
  CanFrame,
  ConnectRequest,
  ConnectionStatusSnapshot,
  DbcDatabase,
  DiscoveredDevice,
  LoggerConfig,
  LoggerStatus,
  SignalDefinition,
  StreamConfig,
  TelemetryBatch,
  TransportError,
  TransportKind,
} from './shared/types';
import { CanMonitor } from './core/canMonitor';
import {
  clearDtcsWithConfirmation,
  readUdsDataByIdentifier,
  runFullDiagnostics,
} from './core/diagnostics';
import { loadExtensionsFromDir } from './core/extensionLoader';
import { SessionLogger } from './core/sessionLogger';
import { StreamServer } from './core/streamServer';
import { TelemetryEngine } from './core/telemetryEngine';
import { TransportManager } from './transports/transportManager';

let mainWindow: BrowserWindow | null = null;
const popoutWindows = new Set<BrowserWindow>();

let transportManager: TransportManager | null = null;
let sessionLogger: SessionLogger | null = null;
let streamServer: StreamServer | null = null;
let telemetryEngine: TelemetryEngine | null = null;
let canMonitor: CanMonitor | null = null;

function broadcast(channel: string, payload: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
  for (const win of popoutWindows) {
    if (!win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  }
}

function isAllowedNavigation(targetUrl: string): boolean {
  if (targetUrl.startsWith('file://')) return true;
  if (!app.isPackaged && targetUrl.startsWith('http://localhost:5173')) return true;
  return false;
}

function hardenWebContents(win: BrowserWindow): void {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedNavigation(url)) {
      event.preventDefault();
    }
  });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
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

  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });

  hardenWebContents(mainWindow);

  if (!app.isPackaged && process.env.ELECTRON_DEV === '1') {
    void mainWindow.loadURL('http://localhost:5173');
  } else {
    void mainWindow.loadFile(join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
    for (const popout of popoutWindows) {
      if (!popout.isDestroyed()) popout.close();
    }
  });
}

function createPopoutWindow(layoutId?: string): void {
  const win = new BrowserWindow({
    width: 1080,
    height: 720,
    minWidth: 640,
    minHeight: 420,
    title: 'CANopy — Dash Pop-out',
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

  hardenWebContents(win);
  popoutWindows.add(win);
  win.on('closed', () => popoutWindows.delete(win));

  const query = layoutId ? `?popout=1&layout=${encodeURIComponent(layoutId)}` : '?popout=1';
  if (!app.isPackaged && process.env.ELECTRON_DEV === '1') {
    void win.loadURL(`http://localhost:5173/${query}`);
  } else {
    void win.loadFile(join(__dirname, '..', 'dist', 'index.html'), {
      search: query.slice(1),
    });
  }
}

function registerIpcHandlers(
  manager: TransportManager,
  engine: TelemetryEngine,
  logger: SessionLogger,
  monitor: CanMonitor,
  streams: StreamServer,
  logsDir: string,
  extensionsDir: string
): void {
  manager.on('status', (status: ConnectionStatusSnapshot) => {
    broadcast('canopy:status', status);
    if (status.state === 'disconnected' || status.state === 'error') {
      engine.stop();
      monitor.stop();
      logger.handleDisconnect();
      broadcast('canopy:logger-status', logger.getStatus());
    }
  });
  manager.on('devices', (devices: DiscoveredDevice[]) => broadcast('canopy:devices', devices));
  manager.on('log', (entry: ATLogEntry) => broadcast('canopy:log', entry));
  manager.on('error', (err: TransportError) => broadcast('canopy:error', err));
  engine.on('batch', (batch: TelemetryBatch) => broadcast('canopy:telemetry-batch', batch));
  monitor.on('frames', (frames: CanFrame[]) => broadcast('canopy:can-frames', frames));

  ipcMain.handle('canopy:scan', (_e, transports?: TransportKind[]) =>
    manager.scanDevices(transports)
  );
  ipcMain.handle('canopy:connect', (_e, req: ConnectRequest) => manager.connect(req));
  ipcMain.handle('canopy:disconnect', () => manager.disconnect());
  ipcMain.handle('canopy:reconnect-last', () => manager.reconnectLast());
  ipcMain.handle('canopy:status', () => manager.getStatus());
  ipcMain.handle('canopy:send-command', (_e, cmd: string, timeoutMs?: number) =>
    manager.sendCommand(cmd, timeoutMs)
  );
  ipcMain.handle('canopy:benchmark', (_e, sampleCount?: number) =>
    manager.runBenchmark(sampleCount)
  );
  ipcMain.handle('canopy:forget-device', () => manager.forgetRememberedDevice());
  ipcMain.handle('canopy:open-bt-settings', async () => {
    if (process.platform === 'win32') {
      await shell.openExternal('ms-settings:bluetooth');
    }
  });

  // Telemetry polling & alerts
  ipcMain.handle('canopy:start-polling', (_e, signals: SignalDefinition[], rateHz: number) => {
    engine.start(signals, rateHz);
  });
  ipcMain.handle('canopy:stop-polling', () => engine.stop());
  ipcMain.handle('canopy:set-polling-rate', (_e, rateHz: number) => engine.setPollingRate(rateHz));
  ipcMain.handle('canopy:set-alert-rules', (_e, rules: AlertRule[]) => engine.setAlertRules(rules));

  // CAN monitor & DBC
  ipcMain.handle('canopy:start-can-monitor', (_e, filterId?: string) => {
    engine.stop();
    monitor.start(filterId);
  });
  ipcMain.handle('canopy:stop-can-monitor', () => monitor.stop());
  ipcMain.handle('canopy:set-dbc', (_e, db: DbcDatabase | null) => monitor.setDbcDatabase(db));

  // Diagnostics
  ipcMain.handle('canopy:run-diagnostics', () => runFullDiagnostics(manager));
  ipcMain.handle('canopy:clear-dtcs', (_e, token: string) =>
    clearDtcsWithConfirmation(manager, token)
  );
  ipcMain.handle('canopy:read-uds-did', (_e, header: string, didHex: string) =>
    readUdsDataByIdentifier(manager, header, didHex)
  );

  // Recording & Logs
  ipcMain.handle('canopy:start-recording', (_e, cfg: Partial<LoggerConfig>) => {
    const status: LoggerStatus = logger.start(cfg);
    broadcast('canopy:logger-status', status);
    return status;
  });
  ipcMain.handle('canopy:stop-recording', () => {
    const status = logger.stop();
    broadcast('canopy:logger-status', status);
    return status;
  });
  ipcMain.handle('canopy:add-log-marker', (_e, label: string) => {
    const status = logger.addMarker(label);
    broadcast('canopy:logger-status', status);
    return status;
  });
  ipcMain.handle('canopy:logger-status', () => logger.getStatus());
  ipcMain.handle('canopy:open-logs-folder', async () => {
    await shell.openPath(logsDir);
  });

  // Streams
  ipcMain.handle('canopy:set-stream-config', (_e, cfg: StreamConfig) => streams.configure(cfg));
  ipcMain.handle('canopy:get-stream-config', () => streams.getConfig());

  // Pop-out window
  ipcMain.handle('canopy:open-popout', (_e, layoutId?: string) => {
    createPopoutWindow(layoutId);
  });

  // Sandboxed Extensions
  ipcMain.handle('canopy:list-extensions', () => loadExtensionsFromDir(extensionsDir));
  ipcMain.handle('canopy:open-extensions-folder', async () => {
    await shell.openPath(extensionsDir);
  });
}

void app.whenReady().then(() => {
  const userData = app.getPath('userData');
  const settingsPath = join(userData, 'connection-settings.json');
  const logsDir = join(userData, 'logs');
  const extensionsDir = join(userData, 'extensions');

  transportManager = new TransportManager(settingsPath);
  sessionLogger = new SessionLogger(logsDir);
  streamServer = new StreamServer();
  telemetryEngine = new TelemetryEngine(transportManager, sessionLogger, streamServer);
  canMonitor = new CanMonitor();

  registerIpcHandlers(
    transportManager,
    telemetryEngine,
    sessionLogger,
    canMonitor,
    streamServer,
    logsDir,
    extensionsDir
  );
  createWindow();
  void transportManager.init();
  if (app.isPackaged) {
    autoUpdater.autoDownload = false;
    void autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  telemetryEngine?.stop();
  canMonitor?.stop();
  sessionLogger?.stop();
  streamServer?.stop();
  void transportManager?.disconnect();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
