import { contextBridge, ipcRenderer } from 'electron';
import type {
  ATLogEntry,
  CanopyBridgeAPI,
  ConnectRequest,
  ConnectionStatusSnapshot,
  DiscoveredDevice,
  TransportError,
  TransportKind,
} from './shared/types';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api: CanopyBridgeAPI = {
  scanDevices: (transports?: TransportKind[]) => ipcRenderer.invoke('canopy:scan', transports),
  connect: (req: ConnectRequest) => ipcRenderer.invoke('canopy:connect', req),
  disconnect: () => ipcRenderer.invoke('canopy:disconnect'),
  reconnectLast: () => ipcRenderer.invoke('canopy:reconnect-last'),
  getStatus: () => ipcRenderer.invoke('canopy:status'),
  sendCommand: (cmd: string, timeoutMs?: number) =>
    ipcRenderer.invoke('canopy:send-command', cmd, timeoutMs),
  runBenchmark: (sampleCount?: number) => ipcRenderer.invoke('canopy:benchmark', sampleCount),
  forgetRememberedDevice: () => ipcRenderer.invoke('canopy:forget-device'),
  openWindowsBluetoothSettings: () => ipcRenderer.invoke('canopy:open-bt-settings'),
  onStatusChange: (cb: (status: ConnectionStatusSnapshot) => void) =>
    subscribe('canopy:status', cb),
  onDevicesUpdated: (cb: (devices: DiscoveredDevice[]) => void) => subscribe('canopy:devices', cb),
  onLogEntry: (cb: (entry: ATLogEntry) => void) => subscribe('canopy:log', cb),
  onError: (cb: (err: TransportError) => void) => subscribe('canopy:error', cb),
};

contextBridge.exposeInMainWorld('canopy', api);
