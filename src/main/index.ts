import { app, BrowserWindow, ipcMain, session, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import { join } from 'node:path';
import { z } from 'zod';
import { IPC_CHANNELS } from '../shared/channels';
import {
  alertRuleSchema,
  connectRequestSchema,
  dbcDatabaseSchema,
  loggerConfigSchema,
  signalDefinitionSchema,
  streamConfigSchema,
  transportKindSchema,
} from '../shared/schemas';
import type {
  ATLogEntry,
  CanFrame,
  ConnectionStatusSnapshot,
  DiscoveredDevice,
  LoggerStatus,
  TelemetryBatch,
  TransportError,
} from '../shared/types';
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
    minWidth: 800,
    minHeight: 580,
    title: 'CANopy — OBD-II & CAN Telemetry',
    backgroundColor: '#FAF9F6',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '..', 'preload', 'index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, callback) => {
    callback(false);
  });

  hardenWebContents(mainWindow);

  if (!app.isPackaged && process.env.ELECTRON_DEV === '1') {
    void mainWindow.loadURL('http://localhost:5173');
  } else {
    void mainWindow.loadFile(join(__dirname, '..', '..', 'dist', 'index.html'));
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
      preload: join(__dirname, '..', 'preload', 'index.cjs'),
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
    void win.loadFile(join(__dirname, '..', '..', 'dist', 'index.html'), {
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
    broadcast(IPC_CHANNELS.EVENT_STATUS, status);
    if (status.state === 'disconnected' || status.state === 'error') {
      engine.stop();
      monitor.stop();
      logger.handleDisconnect();
      broadcast(IPC_CHANNELS.EVENT_LOGGER_STATUS, logger.getStatus());
    }
  });
  manager.on('devices', (devices: DiscoveredDevice[]) =>
    broadcast(IPC_CHANNELS.EVENT_DEVICES, devices)
  );
  manager.on('log', (entry: ATLogEntry) => broadcast(IPC_CHANNELS.EVENT_LOG, entry));
  manager.on('error', (err: TransportError) => broadcast(IPC_CHANNELS.EVENT_ERROR, err));
  engine.on('batch', (batch: TelemetryBatch) =>
    broadcast(IPC_CHANNELS.EVENT_TELEMETRY_BATCH, batch)
  );
  monitor.on('frames', (frames: CanFrame[]) => broadcast(IPC_CHANNELS.EVENT_CAN_FRAMES, frames));

  ipcMain.handle(IPC_CHANNELS.SCAN, (_e, transports?: unknown) => {
    const parsed = z.array(transportKindSchema).optional().parse(transports);
    return manager.scanDevices(parsed);
  });
  ipcMain.handle(IPC_CHANNELS.CONNECT, (_e, req: unknown) => {
    const parsed = connectRequestSchema.parse(req);
    return manager.connect(parsed);
  });
  ipcMain.handle(IPC_CHANNELS.DISCONNECT, () => manager.disconnect());
  ipcMain.handle(IPC_CHANNELS.RECONNECT_LAST, () => manager.reconnectLast());
  ipcMain.handle(IPC_CHANNELS.STATUS, () => manager.getStatus());
  ipcMain.handle(IPC_CHANNELS.SEND_COMMAND, (_e, cmd: unknown, timeoutMs?: unknown) => {
    const validCmd = z.string().min(1).max(256).parse(cmd);
    const validTimeout = z.number().int().min(100).max(30_000).optional().parse(timeoutMs);
    return manager.sendCommand(validCmd, validTimeout);
  });
  ipcMain.handle(IPC_CHANNELS.BENCHMARK, (_e, sampleCount?: unknown) => {
    const count = z.number().int().min(3).max(50).optional().parse(sampleCount);
    return manager.runBenchmark(count);
  });
  ipcMain.handle(IPC_CHANNELS.FORGET_DEVICE, () => manager.forgetRememberedDevice());
  ipcMain.handle(IPC_CHANNELS.OPEN_BT_SETTINGS, async () => {
    if (process.platform === 'win32') {
      await shell.openExternal('ms-settings:bluetooth');
    }
  });

  ipcMain.handle(IPC_CHANNELS.START_POLLING, (_e, signals: unknown, rateHz: unknown) => {
    const validSignals = z.array(signalDefinitionSchema).parse(signals);
    const validRate = z.number().min(1).max(60).parse(rateHz);
    engine.start(validSignals, validRate);
  });
  ipcMain.handle(IPC_CHANNELS.STOP_POLLING, () => engine.stop());
  ipcMain.handle(IPC_CHANNELS.SET_POLLING_RATE, (_e, rateHz: unknown) => {
    const validRate = z.number().min(1).max(60).parse(rateHz);
    engine.setPollingRate(validRate);
  });
  ipcMain.handle(IPC_CHANNELS.SET_ALERT_RULES, (_e, rules: unknown) => {
    const validRules = z.array(alertRuleSchema).parse(rules);
    engine.setAlertRules(validRules);
  });

  ipcMain.handle(IPC_CHANNELS.START_CAN_MONITOR, (_e, filterId?: unknown) => {
    const validFilter = z.string().max(16).optional().parse(filterId);
    engine.stop();
    monitor.start(validFilter);
  });
  ipcMain.handle(IPC_CHANNELS.STOP_CAN_MONITOR, () => monitor.stop());
  ipcMain.handle(IPC_CHANNELS.SET_DBC, (_e, db: unknown) => {
    const validDb = dbcDatabaseSchema.nullable().parse(db);
    monitor.setDbcDatabase(validDb);
  });

  ipcMain.handle(IPC_CHANNELS.RUN_DIAGNOSTICS, () => runFullDiagnostics(manager));
  ipcMain.handle(IPC_CHANNELS.CLEAR_DTCS, (_e, token: unknown) => {
    const validToken = z.string().parse(token);
    return clearDtcsWithConfirmation(manager, validToken);
  });
  ipcMain.handle(IPC_CHANNELS.READ_UDS_DID, (_e, header: unknown, didHex: unknown) => {
    const validHdr = z.string().max(8).parse(header);
    const validDid = z.string().min(4).max(4).parse(didHex);
    return readUdsDataByIdentifier(manager, validHdr, validDid);
  });

  ipcMain.handle(IPC_CHANNELS.START_RECORDING, (_e, cfg: unknown) => {
    const validCfg = loggerConfigSchema.optional().parse(cfg);
    const status: LoggerStatus = logger.start(validCfg);
    broadcast(IPC_CHANNELS.EVENT_LOGGER_STATUS, status);
    return status;
  });
  ipcMain.handle(IPC_CHANNELS.STOP_RECORDING, () => {
    const status = logger.stop();
    broadcast(IPC_CHANNELS.EVENT_LOGGER_STATUS, status);
    return status;
  });
  ipcMain.handle(IPC_CHANNELS.ADD_LOG_MARKER, (_e, label: unknown) => {
    const validLabel = z.string().max(120).parse(label);
    const status = logger.addMarker(validLabel);
    broadcast(IPC_CHANNELS.EVENT_LOGGER_STATUS, status);
    return status;
  });
  ipcMain.handle(IPC_CHANNELS.LOGGER_STATUS, () => logger.getStatus());
  ipcMain.handle(IPC_CHANNELS.OPEN_LOGS_FOLDER, async () => {
    await shell.openPath(logsDir);
  });

  ipcMain.handle(IPC_CHANNELS.SET_STREAM_CONFIG, (_e, cfg: unknown) => {
    const validCfg = streamConfigSchema.parse(cfg);
    return streams.configure(validCfg);
  });
  ipcMain.handle(IPC_CHANNELS.GET_STREAM_CONFIG, () => streams.getConfig());

  ipcMain.handle(IPC_CHANNELS.OPEN_POPOUT, (_e, layoutId?: unknown) => {
    const validLayout = z.string().max(100).optional().parse(layoutId);
    createPopoutWindow(validLayout);
  });

  ipcMain.handle(IPC_CHANNELS.LIST_EXTENSIONS, () => loadExtensionsFromDir(extensionsDir));
  ipcMain.handle(IPC_CHANNELS.OPEN_EXTENSIONS_FOLDER, async () => {
    await shell.openPath(extensionsDir);
  });
  ipcMain.handle('canopy:report-problem', async () => {
    await shell.openExternal(
      'https://github.com/narenkarikkathil-prog/CANopy/issues/new?template=bug_report.md'
    );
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
