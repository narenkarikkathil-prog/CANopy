import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { z } from 'zod';
import { IPC_CHANNELS } from '../shared/channels';
import {
  alertRuleSchema,
  connectRequestSchema,
  loggerConfigSchema,
  signalDefinitionSchema,
  streamConfigSchema,
  transportKindSchema,
} from '../shared/schemas';
import type {
  ATLogEntry,
  ConnectionStatusSnapshot,
  DiscoveredDevice,
  LoggerStatus,
  TelemetryBatch,
  TransportError,
} from '../shared/types';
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

function loadWindowBounds(): { width: number; height: number; x?: number; y?: number } {
  try {
    const p = join(app.getPath('userData'), 'window-state.json');
    if (existsSync(p)) {
      const parsed = JSON.parse(readFileSync(p, 'utf8')) as {
        width?: number;
        height?: number;
        x?: number;
        y?: number;
      };
      if (parsed.width && parsed.height) {
        return {
          width: Math.max(800, parsed.width),
          height: Math.max(580, parsed.height),
          x: parsed.x,
          y: parsed.y,
        };
      }
    }
  } catch {
    // ignore
  }
  return { width: 1400, height: 900 };
}

function saveWindowBounds(win: BrowserWindow): void {
  try {
    const bounds = win.getBounds();
    writeFileSync(join(app.getPath('userData'), 'window-state.json'), JSON.stringify(bounds));
  } catch {
    // ignore
  }
}

function createWindow(): void {
  const initialBounds = loadWindowBounds();
  mainWindow = new BrowserWindow({
    width: initialBounds.width,
    height: initialBounds.height,
    x: initialBounds.x,
    y: initialBounds.y,
    minWidth: 800,
    minHeight: 580,
    title: 'CANopy — OBD-II & CAN Telemetry',
    backgroundColor: '#121110',
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#121110',
      symbolColor: '#F4F1EC',
      height: 48,
    },
    trafficLightPosition: { x: 14, y: 16 },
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

  mainWindow.on('close', () => {
    if (mainWindow && !mainWindow.isDestroyed()) saveWindowBounds(mainWindow);
  });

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
    backgroundColor: '#121110',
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
  streams: StreamServer,
  getLogsDir: () => string,
  setLogsDir: (dir: string | null) => string,
  extensionsDir: string
): void {
  manager.on('status', (status: ConnectionStatusSnapshot) => {
    streams.setConnectionState(status.state);
    broadcast(IPC_CHANNELS.EVENT_STATUS, status);
    if (status.state === 'disconnected' || status.state === 'error') {
      engine.stop();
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
    const dir = getLogsDir();
    mkdirSync(dir, { recursive: true });
    await shell.openPath(dir);
  });
  ipcMain.handle(IPC_CHANNELS.GET_LOGS_DIR, () => getLogsDir());
  ipcMain.handle(IPC_CHANNELS.SELECT_LOGS_DIR, async () => {
    const win = mainWindow ?? BrowserWindow.getFocusedWindow() ?? undefined;
    const opts: Electron.OpenDialogOptions = {
      title: 'Select CSV Recordings Folder',
      defaultPath: getLogsDir(),
      properties: ['openDirectory', 'createDirectory'],
    };
    const res = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (res.canceled || res.filePaths.length === 0) return null;
    const chosen = res.filePaths[0];
    return setLogsDir(chosen);
  });
  ipcMain.handle(IPC_CHANNELS.RESET_LOGS_DIR, () => setLogsDir(null));
  ipcMain.handle(IPC_CHANNELS.LIST_LOGS, () => {
    const logsDir = getLogsDir();
    try {
      return readdirSync(logsDir)
        .filter((f) => f.toLowerCase().endsWith('.csv'))
        .map((fileName) => {
          const fullPath = join(logsDir, fileName);
          const st = statSync(fullPath);
          let durationSec: number | undefined;
          let signalCount: number | undefined;
          try {
            const content = readFileSync(fullPath, 'utf8');
            const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
            if (lines.length >= 1) {
              const headers = lines[0].split(',');
              const markerIdx = headers.findIndex((h) => h.trim().toLowerCase() === 'marker');
              const startCol = markerIdx !== -1 ? markerIdx + 1 : 1;
              signalCount = Math.max(0, headers.length - startCol);
              const elapsedIdx = headers.findIndex((h) => h.toLowerCase().includes('elapsed'));
              if (lines.length >= 2 && elapsedIdx !== -1) {
                const lastCols = lines[lines.length - 1].split(',');
                const parsedDur = Number(lastCols[elapsedIdx]);
                if (Number.isFinite(parsedDur)) durationSec = parsedDur;
              }
            }
          } catch {
            // ignore parse errors for individual log metadata
          }
          return {
            fileName,
            sizeBytes: st.size,
            modifiedAt: st.mtimeMs,
            durationSec,
            signalCount,
          };
        })
        .sort((a, b) => b.modifiedAt - a.modifiedAt)
        .slice(0, 20);
    } catch {
      return [];
    }
  });
  ipcMain.handle(IPC_CHANNELS.READ_LOG, (_e, fileName: unknown) => {
    const safeName = basename(z.string().min(1).max(255).parse(fileName));
    return readFileSync(join(getLogsDir(), safeName), 'utf8');
  });

  ipcMain.handle(IPC_CHANNELS.SET_STREAM_CONFIG, (_e, cfg: unknown) => {
    const validCfg = streamConfigSchema.parse(cfg);
    return streams.configure(validCfg);
  });
  ipcMain.handle(IPC_CHANNELS.GET_STREAM_CONFIG, () => streams.getConfig());
  ipcMain.handle(IPC_CHANNELS.GET_STREAM_METRICS, () => streams.getMetrics());
  ipcMain.handle(IPC_CHANNELS.SEND_TEST_PACKET, () => streams.sendTestPacket());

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
  const recordingSettingsPath = join(userData, 'recording-settings.json');
  const defaultLogsDir = join(app.getPath('desktop'), 'CSVRecordings');
  const extensionsDir = join(userData, 'extensions');

  const loadSavedLogsDir = (): string => {
    try {
      if (existsSync(recordingSettingsPath)) {
        const parsed = JSON.parse(readFileSync(recordingSettingsPath, 'utf8')) as {
          logsDir?: unknown;
        };
        if (typeof parsed.logsDir === 'string' && parsed.logsDir.trim().length > 0) {
          return parsed.logsDir.trim();
        }
      }
    } catch {
      // fall back to default
    }
    return defaultLogsDir;
  };

  let activeLogsDir = loadSavedLogsDir();
  try {
    mkdirSync(activeLogsDir, { recursive: true });
  } catch {
    activeLogsDir = defaultLogsDir;
    mkdirSync(activeLogsDir, { recursive: true });
  }

  transportManager = new TransportManager(settingsPath);
  sessionLogger = new SessionLogger(activeLogsDir);
  streamServer = new StreamServer();
  telemetryEngine = new TelemetryEngine(transportManager, sessionLogger, streamServer);

  const getLogsDir = (): string => activeLogsDir;
  const setLogsDir = (nextDir: string | null): string => {
    const target = nextDir && nextDir.trim().length > 0 ? nextDir.trim() : defaultLogsDir;
    mkdirSync(target, { recursive: true });
    activeLogsDir = target;
    sessionLogger?.setOutputDir(target);
    try {
      writeFileSync(
        recordingSettingsPath,
        JSON.stringify({ logsDir: nextDir ? target : null }, null, 2),
        'utf8'
      );
    } catch {
      // ignore persistence errors
    }
    return target;
  };

  registerIpcHandlers(
    transportManager,
    telemetryEngine,
    sessionLogger,
    streamServer,
    getLogsDir,
    setLogsDir,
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
  sessionLogger?.stop();
  streamServer?.stop();
  void transportManager?.disconnect();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
