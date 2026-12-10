import React, { useEffect, useState } from 'react';
import {
  IconBluetooth,
  IconChevronRight,
  IconCpu,
  IconGauge,
  IconPlugConnected,
  IconRefresh,
  IconTerminal2,
  IconUsb,
} from '@tabler/icons-react';
import type { DiscoveredDevice, TransportKind } from '../../../shared/types';
import { useConnectionStore } from '../../stores/useConnectionStore';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';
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
    lastBenchmark,
    isBenchmarking,
    initListeners,
    scanDevices,
    connect,
    disconnect,
    reconnectLast,
    runBenchmark,
    forgetRememberedDevice,
    openWindowsBluetoothSettings,
  } = useConnectionStore();
  const toggleConsoleDrawer = useWorkspaceStore((s) => s.toggleConsoleDrawer);
  const consoleDrawerOpen = useWorkspaceStore((s) => s.consoleDrawerOpen);
  const isMac =
    typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);

  const [filter, setFilter] = useState<'all' | TransportKind>('all');
  const [showSystemPorts, setShowSystemPorts] = useState(false);
  const [autoReconnect, setAutoReconnect] = useState(
    () => localStorage.getItem('canopy_auto_reconnect') === '1'
  );

  useEffect(() => {
    const unsub = initListeners();
    if (state === 'disconnected' && devices.length === 0) {
      void scanDevices();
    }
    return unsub;
  }, [initListeners, scanDevices, state, devices.length]);

  const isBusy = state === 'connecting' || state === 'initializing' || state === 'reconnecting';
  const isConnected = state === 'connected';

  const isNoisySystemPort = (dev: DiscoveredDevice): boolean => {
    const target = `${dev.id} ${dev.name} ${dev.friendlyDetail ?? ''}`.toLowerCase();
    return (
      target.includes('debug-console') ||
      target.includes('wlan-debug') ||
      target.includes('bluetooth-incoming-port')
    );
  };

  const visibleDevices = (
    filter === 'all' ? devices : devices.filter((d) => d.transport === filter)
  ).filter((d) => showSystemPorts || !isNoisySystemPort(d));

  const handleConnect = (dev: DiscoveredDevice) => {
    void connect({ device: dev });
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

        {/* 3-Step Connection Stepper */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            marginBottom: 12,
            fontSize: 12,
            color: 'var(--muted)',
            flexWrap: 'wrap',
          }}
        >
          <span style={{ color: 'var(--text)', fontWeight: 500 }}>1. Choose transport</span>
          <span>→</span>
          <span style={{ color: !isConnected ? 'var(--accent)' : 'var(--text)', fontWeight: 500 }}>
            2. Select adapter
          </span>
          <span>→</span>
          <span style={{ color: isConnected ? 'var(--success)' : 'var(--muted)', fontWeight: isConnected ? 600 : 400 }}>
            3. Connected
          </span>
          <label style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={autoReconnect}
              onChange={(e) => {
                setAutoReconnect(e.target.checked);
                localStorage.setItem('canopy_auto_reconnect', e.target.checked ? '1' : '0');
              }}
            />
            Auto-reconnect
          </label>
        </div>

        {/* Transport Filter Pills */}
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

        {/* BLE Unavailable Notice — only shown when BLE filter is selected */}
        {!bleAvailable && filter === 'ble' && (
          <div
            style={{
              fontSize: 12,
              color: 'var(--muted)',
              marginBottom: 12,
              padding: '8px 12px',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border)',
              background: 'var(--bg)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
            }}
          >
            <span>
              {bleUnavailableReason && !/headless/i.test(bleUnavailableReason)
                ? bleUnavailableReason
                : 'Bluetooth LE is currently off or unavailable.'}
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn-secondary-cream"
                style={{ minHeight: 26, padding: '2px 8px', fontSize: 11.5 }}
                onClick={() => void openWindowsBluetoothSettings()}
              >
                Bluetooth Settings
              </button>
              <button
                type="button"
                className="btn-secondary-cream"
                style={{ minHeight: 26, padding: '2px 8px', fontSize: 11.5 }}
                onClick={() => setFilter('simulator')}
              >
                Use Simulator
              </button>
            </div>
          </div>
        )}

        {/* Discovered Devices (Step 2) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 6,
          }}
        >
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>
            Step 2: Select Adapter
          </span>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11.5,
              color: 'var(--muted)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={showSystemPorts}
              onChange={(e) => setShowSystemPorts(e.target.checked)}
            />
            Show all system ports
          </label>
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

        {/* Collapsible Bluetooth Classic Pairing Guide */}
        <details className="connection-card" aria-label="Bluetooth Pairing Guide">
          <summary className="pairing-summary">
            <span className="pairing-summary-title">
              <IconChevronRight size={16} className="pairing-chevron" />
              <span>OBDLink MX+ / Bluetooth Classic Troubleshooting</span>
            </span>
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
            {isMac ? (
              <li>
                Pair it in <strong>System Settings → Bluetooth</strong>. macOS exposes a virtual
                serial device under <code>/dev/tty.*</code> — select it in the adapter list above.
              </li>
            ) : (
              <li>
                Pair it in <strong>Windows Settings → Bluetooth &amp; devices</strong>. Windows
                creates two virtual COM ports — choose the <strong>Outgoing</strong> port in the
                list.
              </li>
            )}
          </ol>
          {onNavigateToHelp && (
            <button type="button" className="btn-secondary-cream" onClick={onNavigateToHelp}>
              Open Full Troubleshooting Guide
            </button>
          )}
        </details>

        {/* AT / STN Console Drawer Shortcut */}
        <section
          className="connection-card"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <IconTerminal2 size={18} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <div>
              <div style={{ fontSize: 13.5, fontWeight: 500 }}>AT / STN Console</div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                Available anywhere as a collapsible bottom drawer
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn-secondary-cream"
            onClick={toggleConsoleDrawer}
          >
            {consoleDrawerOpen ? 'Close Console' : 'Open Console'}{' '}
            <span className="kbd-hint">Ctrl+J</span>
          </button>
        </section>
      </div>
    </div>
  );
};
