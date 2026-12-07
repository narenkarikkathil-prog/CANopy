import React, { useEffect, useState } from 'react';
import {
  IconBluetooth,
  IconCpu,
  IconGauge,
  IconPlugConnected,
  IconRefresh,
  IconTerminal2,
  IconUsb,
} from '@tabler/icons-react';
import type { DiscoveredDevice, TransportKind } from '../../../shared/types';
import { useConnectionStore } from '../../stores/useConnectionStore';
import './ConnectionView.css';

interface ConnectionViewProps {
  onNavigateToHelp?: () => void;
}

const TRANSPORT_LABELS: Record<TransportKind, string> = {
  ble: 'BLE',
  classic: 'Classic SPP',
  usb: 'USB',
  simulator: 'Simulator',
};

export const ConnectionView: React.FC<ConnectionViewProps> = ({ onNavigateToHelp }) => {
  const {
    state,
    device: activeDevice,
    capabilities,
    lastError,
    rememberedDevice,
    bleAvailable,
    bleUnavailableReason,
    devices,
    isScanning,
    logs,
    lastBenchmark,
    isBenchmarking,
    initListeners,
    scanDevices,
    connect,
    disconnect,
    reconnectLast,
    sendCommand,
    runBenchmark,
    forgetRememberedDevice,
    openWindowsBluetoothSettings,
    clearLogs,
  } = useConnectionStore();

  const [filter, setFilter] = useState<'all' | TransportKind>('all');
  const [cmdInput, setCmdInput] = useState('');
  const [consoleOpen, setConsoleOpen] = useState(true);

  const handleCopyLogs = async () => {
    const text = logs
      .map((l) => `${l.timestamp} [${l.direction.toUpperCase()}] ${l.text}`)
      .join('\n');
    await navigator.clipboard?.writeText(text).catch(() => {});
  };

  useEffect(() => {
    const unsub = initListeners();
    if (state === 'disconnected' && devices.length === 0) {
      void scanDevices();
    }
    return unsub;
  }, [initListeners, scanDevices, state, devices.length]);

  const isBusy = state === 'connecting' || state === 'initializing' || state === 'reconnecting';
  const isConnected = state === 'connected';

  const visibleDevices =
    filter === 'all' ? devices : devices.filter((d) => d.transport === filter);

  const handleConnect = (dev: DiscoveredDevice) => {
    void connect({ device: dev });
  };

  const handleSendCmd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = cmdInput.trim();
    if (!trimmed || !isConnected) return;
    setCmdInput('');
    try {
      await sendCommand(trimmed);
    } catch {
      // Error is logged to AT console via IPC
    }
  };

  return (
    <div className="connection-shell">
      {/* Left Column: Unified Scanner & Device List */}
      <section className="connection-card" aria-label="Adapter Connection">
        <div className="connection-card-header">
          <div>
            <h2 className="connection-title">Adapter Connection</h2>
            <p className="connection-subtitle">
              Bluetooth LE, Bluetooth Classic SPP, USB Serial, and offline Simulator
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {isConnected ? (
              <button
                type="button"
                className="btn-danger-soft"
                onClick={() => void disconnect()}
              >
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                className="btn-primary-tan"
                disabled={isScanning || isBusy}
                onClick={() => void scanDevices()}
              >
                <IconRefresh size={16} />
                {isScanning ? 'Scanning…' : 'Scan Adapters'}
              </button>
            )}
          </div>
        </div>

        {/* Transport Filter Pills (Step 1) */}
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', marginBottom: 6 }}>
          Step 1: Choose Transport
        </div>
        <div className="connection-filter-row" role="tablist" aria-label="Filter by transport">
          {(['all', 'ble', 'classic', 'usb', 'simulator'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              role="tab"
              aria-selected={filter === kind}
              className={`transport-pill ${filter === kind ? 'active' : ''}`}
              onClick={() => setFilter(kind)}
            >
              {kind === 'all' ? 'All Transports' : TRANSPORT_LABELS[kind]}
            </button>
          ))}
        </div>

        {/* Remembered Device Quick Reconnect */}
        {rememberedDevice && !isConnected && (
          <div className="remembered-banner">
            <div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>Last Used Adapter</div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>
                {rememberedDevice.name}{' '}
                <span className={`transport-badge ${rememberedDevice.transport}`}>
                  {TRANSPORT_LABELS[rememberedDevice.transport]}
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn-secondary-cream"
                disabled={isBusy}
                onClick={() => void forgetRememberedDevice()}
              >
                Forget
              </button>
              <button
                type="button"
                className="btn-primary-tan"
                disabled={isBusy}
                onClick={() => void reconnectLast()}
              >
                <IconPlugConnected size={15} />
                {isBusy ? 'Connecting…' : 'Reconnect'}
              </button>
            </div>
          </div>
        )}

        {/* Plain-English Error Banner */}
        {lastError && (
          <div className="error-banner" role="alert">
            <div className="error-banner-title">{lastError.message}</div>
            <div className="error-banner-suggestion">{lastError.suggestion}</div>
          </div>
        )}

        {/* BLE Unavailable Notice */}
        {!bleAvailable && (filter === 'all' || filter === 'ble') && (
          <div
            style={{
              fontSize: 12.5,
              color: 'var(--muted)',
              marginBottom: 12,
              padding: '8px 12px',
              borderRadius: 12,
              background: 'var(--bg)',
            }}
          >
            BLE scanning unavailable: {bleUnavailableReason || 'Enable Bluetooth in Windows Settings.'}
          </div>
        )}

        {/* Discovered Devices (Step 2) */}
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', marginBottom: 6 }}>
          Step 2: Select Adapter
        </div>
        <div className="device-list" role="list" aria-label="Discovered adapters">
          {visibleDevices.length === 0 ? (
            <div style={{ padding: '20px 12px', textAlign: 'center', color: 'var(--muted)' }}>
              {isScanning
                ? 'Scanning for BLE, Classic COM, and USB adapters…'
                : 'No adapters found for this filter. Click Scan Adapters or use the Simulator.'}
            </div>
          ) : (
            visibleDevices.map((dev) => {
              const isThisActive = activeDevice?.id === dev.id && isConnected;
              return (
                <div
                  key={dev.id}
                  role="listitem"
                  className={`device-row ${isThisActive ? 'connected' : ''}`}
                >
                  <div className="device-meta">
                    <div className="device-name-line">
                      {dev.transport === 'usb' ? (
                        <IconUsb size={16} />
                      ) : dev.transport === 'simulator' ? (
                        <IconCpu size={16} />
                      ) : (
                        <IconBluetooth size={16} />
                      )}
                      <span className="device-name">{dev.name}</span>
                      <span className={`transport-badge ${dev.transport}`}>
                        {TRANSPORT_LABELS[dev.transport]}
                      </span>
                    </div>
                    {dev.friendlyDetail && <span className="device-detail">{dev.friendlyDetail}</span>}
                  </div>
                  <div>
                    {isThisActive ? (
                      <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--success)' }}>
                        Connected
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="btn-secondary-cream"
                        disabled={isBusy}
                        onClick={() => handleConnect(dev)}
                      >
                        {isBusy && activeDevice?.id === dev.id ? 'Connecting…' : 'Connect'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Right Column: Capabilities, Benchmark, Pairing Guide & AT Console */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Adapter Capabilities & Benchmark */}
        <section className="connection-card" aria-label="Adapter Capabilities and Benchmark">
          <div className="connection-card-header" style={{ marginBottom: 8 }}>
            <div>
              <h3 className="connection-title" style={{ fontSize: 18 }}>
                Adapter Status &amp; Benchmark
              </h3>
              <p className="connection-subtitle" role="status" aria-live="polite">
                State: <strong>{state}</strong>
              </p>
              {isBusy && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                  {['Link', 'Wake Sync', 'Reset', 'Config', 'Protocol', 'Chipset'].map((step) => (
                    <span key={step} className="transport-badge">
                      {step}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              className="btn-secondary-cream"
              disabled={!isConnected || isBenchmarking}
              onClick={() => void runBenchmark(15)}
            >
              <IconGauge size={15} />
              {isBenchmarking ? 'Testing…' : 'Run Benchmark'}
            </button>
          </div>

          {capabilities ? (
            <div className="caps-grid">
              <div className="caps-item">
                <div className="caps-label">Chipset</div>
                <div className="caps-value">
                  {capabilities.isSTN ? capabilities.stnVersion || 'STN' : capabilities.identity}
                </div>
              </div>
              <div className="caps-item">
                <div className="caps-label">Protocol</div>
                <div className="caps-value">ISO/SAE {capabilities.protocol}</div>
              </div>
              <div className="caps-item">
                <div className="caps-label">Init Time</div>
                <div className="caps-value tabular-nums">{capabilities.totalInitTimeMs} ms</div>
              </div>
              <div className="caps-item">
                <div className="caps-label">Baud / Timing</div>
                <div className="caps-value tabular-nums">
                  {capabilities.baudRate ? `${capabilities.baudRate} bps` : 'BLE GATT'} •{' '}
                  {capabilities.supportsAT2 ? 'AT2' : 'Std'}
                </div>
              </div>
            </div>
          ) : (
            <p style={{ fontSize: 13, color: 'var(--muted)' }}>
              Connect to an adapter or the Simulator to inspect chipset capabilities and run a
              requests-per-second benchmark.
            </p>
          )}

          {lastBenchmark && (
            <div className="caps-grid" style={{ marginTop: 10 }}>
              <div className="caps-item">
                <div className="caps-label">Avg Latency</div>
                <div className="caps-value tabular-nums">{lastBenchmark.latencyMs} ms</div>
              </div>
              <div className="caps-item">
                <div className="caps-label">Throughput</div>
                <div className="caps-value tabular-nums">
                  {lastBenchmark.maxRateHz} req/s (Rec: {lastBenchmark.recommendedRateHz} Hz)
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Collapsible Windows Bluetooth Classic Pairing Guide */}
        <details className="connection-card" aria-label="Windows Bluetooth Pairing Guide">
          <summary
            style={{
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontFamily: 'var(--font-serif)',
              fontSize: 17,
              fontWeight: 500,
            }}
          >
            <span>OBDLink MX+ / Bluetooth Classic Troubleshooting</span>
            <button
              type="button"
              className="btn-secondary-cream"
              onClick={(e) => {
                e.preventDefault();
                void openWindowsBluetoothSettings();
              }}
            >
              Bluetooth Settings
            </button>
          </summary>
          <ol className="pairing-steps">
            <li>Plug the adapter into your vehicle&apos;s OBD-II port and turn ignition ON.</li>
            <li>Press the pairing button on the MX+ (blue LED blinks rapidly).</li>
            <li>
              Pair it in <strong>Windows Settings → Bluetooth &amp; devices</strong>. Windows
              creates two virtual COM ports — choose the <strong>Outgoing</strong> port in the
              list.
            </li>
          </ol>
          {onNavigateToHelp && (
            <button type="button" className="btn-secondary-cream" onClick={onNavigateToHelp}>
              Open Full Troubleshooting Guide
            </button>
          )}
        </details>

        {/* Collapsible AT / STN Console Drawer */}
        <section className="connection-card" aria-label="AT Command Console">
          <div className="connection-card-header" style={{ marginBottom: consoleOpen ? 10 : 0 }}>
            <button
              type="button"
              onClick={() => setConsoleOpen((v) => !v)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                background: 'transparent',
                border: 'none',
                color: 'var(--text)',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              <IconTerminal2 size={18} />
              <h3 className="connection-title" style={{ fontSize: 18 }}>
                AT / STN Console {consoleOpen ? '▾' : '▸'}
              </h3>
            </button>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn-secondary-cream"
                onClick={() => void handleCopyLogs()}
                disabled={logs.length === 0}
              >
                Copy
              </button>
              <button type="button" className="btn-secondary-cream" onClick={clearLogs}>
                Clear
              </button>
            </div>
          </div>

          {consoleOpen && (
            <>
              <div className="at-console-box" role="log" aria-live="off">
                {logs.length === 0 ? (
                  <div style={{ color: '#8a8580' }}>No AT/OBD traffic yet.</div>
                ) : (
                  logs.map((entry) => (
                    <div key={entry.id} className="at-log-line">
                      <span className="at-log-time">{entry.timestamp}</span>
                      <span className={`at-log-${entry.direction}`}>
                        [{entry.direction.toUpperCase()}] {entry.text}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <form className="at-input-row" onSubmit={(e) => void handleSendCmd(e)}>
                <input
                  type="text"
                  className="at-input"
                  placeholder={isConnected ? 'Send AT or OBD command (e.g. ATI, 010C)…' : 'Connect first'}
                  value={cmdInput}
                  disabled={!isConnected}
                  onChange={(e) => setCmdInput(e.target.value)}
                  aria-label="AT or OBD command"
                />
                <button type="submit" className="btn-primary-tan" disabled={!isConnected || !cmdInput.trim()}>
                  Send
                </button>
              </form>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
