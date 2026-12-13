import React, { useState } from 'react';
import {
  IconAccessPoint,
  IconBluetooth,
  IconChevronDown,
  IconChevronRight,
  IconCircleCheckFilled,
  IconCpu,
  IconInfoCircle,
  IconTerminal2,
  IconUsb,
  IconWifiOff,
} from '@tabler/icons-react';
import { MAX_POLLING_RATE_HZ, useBLE } from '../../context/BLEContext';
import { useSettings } from '../../context/SettingsContext';
import type { ConnectionType } from '../../types/ble';
import { ATConsoleModal } from './ATConsoleModal';

const RATE_PRESETS = [2, 5, 10, 15, 20, MAX_POLLING_RATE_HZ];

interface ConnectionViewProps {
  isModal?: boolean;
  onCloseModal?: () => void;
}

export const ConnectionView: React.FC<ConnectionViewProps> = ({ isModal, onCloseModal }) => {
  const {
    status,
    connectionType,
    deviceName,
    isSimulated,
    setIsSimulated,
    isBLESupported,
    isSerialSupported,
    connect,
    connectBLE,
    connectClassic,
    connectUSB,
    disconnect,
    pollingRateHz,
    setPollingRateHz,
    actualRateHz,
    capabilities,
    lastBenchmark,
    benchmarkAdapterSpeed,
  } = useBLE();

  const { isDesktopLayout, isMacOS } = useSettings();

  const [selectedTransport, setSelectedTransport] = useState<'ble' | 'classic' | 'usb'>(() =>
    connectionType === 'classic' || connectionType === 'usb' ? connectionType : 'ble'
  );
  const [showAdvancedRate, setShowAdvancedRate] = useState(false);
  const [showHardwareProfile, setShowHardwareProfile] = useState(false);
  const [isBenchmarking, setIsBenchmarking] = useState(false);
  const [showHelpSheet, setShowHelpSheet] = useState(false);
  const [showATConsole, setShowATConsole] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);

  const statusColor =
    status === 'connected'
      ? 'var(--ok)'
      : status === 'connecting'
        ? 'var(--warning)'
        : 'var(--offline)';

  const stateTitle =
    status === 'connected'
      ? isSimulated
        ? 'Demo Live'
        : 'Connected'
      : status === 'connecting'
        ? 'Connecting'
        : 'Offline';

  const handleConnect = async () => {
    setConnectError(null);
    try {
      if (isSimulated) {
        await connect('simulated');
        return;
      }
      if (isDesktopLayout) {
        if (selectedTransport === 'classic') {
          await connectClassic();
        } else if (selectedTransport === 'usb') {
          await connectUSB();
        } else {
          await connectBLE();
        }
      } else {
        await connectBLE();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Connection failed.';
      setConnectError(msg);
    }
  };

  const handleRunBenchmark = async () => {
    setIsBenchmarking(true);
    try {
      await benchmarkAdapterSpeed();
    } finally {
      setIsBenchmarking(false);
    }
  };

  const effectiveTransport: ConnectionType = isDesktopLayout ? selectedTransport : 'ble';

  return (
    <div>
      {!isModal && (
        <header className="canopy-navbar">
          <div className="canopy-navbar-inner">
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Connection</h1>
          </div>
        </header>
      )}

      {isModal && (
        <div className="ios-sheet-header">
          <span style={{ width: 48 }} />
          <span style={{ fontSize: 16, fontWeight: 600 }}>Connection</span>
          <button
            onClick={onCloseModal}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--accent)',
              fontSize: 15,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Done
          </button>
        </div>
      )}

      <div className="canopy-page canopy-page--narrow" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {/* Status Card */}
        <div className="ios-card-group" style={{ padding: 16, marginTop: 4 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {status === 'connected' ? (
                <IconCircleCheckFilled size={26} color={statusColor} />
              ) : status === 'connecting' ? (
                <IconAccessPoint size={26} color={statusColor} />
              ) : (
                <IconWifiOff size={26} color={statusColor} />
              )}
              <div>
                <div style={{ fontSize: 21, fontWeight: 600, lineHeight: 1.15 }}>{stateTitle}</div>
                <div style={{ fontSize: 14, color: 'var(--text-muted)' }}>
                  {deviceName || 'No adapter selected'}
                </div>
              </div>
            </div>

            {status === 'connected' && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12,
                    color: 'var(--text-muted)',
                  }}
                >
                  <IconCpu size={14} />
                  <span>{capabilities?.identity || (isSimulated ? 'Simulated ELM327' : 'OBD-II Adapter')}</span>
                </div>
                <span
                  className="tabular-nums"
                  style={{ fontSize: 12, fontWeight: 600, color: 'var(--ok)' }}
                >
                  {actualRateHz.toFixed(1)} Hz
                </span>
              </div>
            )}

            {/* iOS Mobile Mode Bluefy + BLE-only Disclaimer */}
            {!isDesktopLayout && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  padding: '10px 12px',
                  borderRadius: 10,
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--text-primary)',
                  fontSize: 12,
                  lineHeight: 1.45,
                }}
              >
                <IconInfoCircle size={16} color="var(--accent)" style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>iOS Web Disclaimer:</strong> Only works with{' '}
                  <strong>BLE (Bluetooth Low Energy)</strong> adapters and will only work through
                  the <strong>Bluefy</strong> browser on iOS.
                </div>
              </div>
            )}

            {/* Desktop Mode Transport Selector (BLE + BT Classic + USB) */}
            {isDesktopLayout && status !== 'connected' && !isSimulated && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div className="ios-segmented">
                  <button
                    onClick={() => setSelectedTransport('ble')}
                    className={`ios-segmented-btn ${selectedTransport === 'ble' ? 'is-active' : ''}`}
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                  >
                    <IconBluetooth size={15} />
                    BLE
                  </button>
                  <button
                    onClick={() => setSelectedTransport('classic')}
                    className={`ios-segmented-btn ${selectedTransport === 'classic' ? 'is-active' : ''}`}
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                  >
                    <IconBluetooth size={15} />
                    BT Classic
                  </button>
                  <button
                    onClick={() => setSelectedTransport('usb')}
                    className={`ios-segmented-btn ${selectedTransport === 'usb' ? 'is-active' : ''}`}
                    style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                  >
                    <IconUsb size={15} />
                    USB
                  </button>
                </div>

                {/* Mac BLE-only specification banner */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 10,
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--text-primary)',
                    fontSize: 12,
                    lineHeight: 1.45,
                  }}
                >
                  <IconInfoCircle size={16} color="var(--accent)" style={{ flexShrink: 0, marginTop: 1 }} />
                  <div>
                    <strong>Desktop Mode (works on Windows only):</strong> Bluetooth Classic (SPP)
                    and USB Serial connections work on Windows only (Chrome/Edge). On Mac, only{' '}
                    <strong>BLE</strong> is supported.
                    {isMacOS && selectedTransport !== 'ble' && (
                      <div style={{ marginTop: 4, color: 'var(--warning)', fontWeight: 500 }}>
                        You appear to be on macOS — switch to BLE (BT Classic/USB work on Windows only).
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {connectError && (
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--critical)',
                  backgroundColor: 'var(--critical-soft)',
                  padding: '8px 12px',
                  borderRadius: 10,
                }}
              >
                {connectError}
              </div>
            )}

            {status === 'connected' ? (
              <button
                onClick={disconnect}
                style={{
                  width: '100%',
                  height: 44,
                  borderRadius: 10,
                  border: '1px solid var(--critical)',
                  backgroundColor: 'transparent',
                  color: 'var(--critical)',
                  fontSize: 15,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Disconnect
              </button>
            ) : (
              <button
                disabled={status === 'connecting'}
                onClick={handleConnect}
                style={{
                  width: '100%',
                  height: 44,
                  borderRadius: 10,
                  border: 'none',
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                  fontSize: 15,
                  fontWeight: 600,
                  opacity: status === 'connecting' ? 0.6 : 1,
                  cursor: 'pointer',
                }}
              >
                {status === 'connecting'
                  ? 'Connecting…'
                  : isSimulated
                    ? 'Connect Demo'
                    : effectiveTransport === 'classic'
                      ? 'Connect Bluetooth Classic'
                      : effectiveTransport === 'usb'
                        ? 'Connect USB Adapter'
                        : 'Connect'}
              </button>
            )}

            <button
              onClick={() => setShowHelpSheet(true)}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--accent)',
                fontSize: 13,
                fontWeight: 500,
                alignSelf: 'flex-start',
                padding: '2px 0',
                cursor: 'pointer',
              }}
            >
              Having trouble?
            </button>
          </div>
        </div>

        {/* Polling Rate */}
        <div className="ios-section-header">Polling Rate</div>
        <div className="ios-card-group">
          <div className="ios-row" style={{ display: 'block', padding: '10px 12px' }}>
            <div className="ios-segmented">
              {RATE_PRESETS.map((hz) => {
                const active = pollingRateHz === hz;
                const isMax = hz >= MAX_POLLING_RATE_HZ;
                return (
                  <button
                    key={hz}
                    onClick={() => setPollingRateHz(hz, true)}
                    className={`ios-segmented-btn ${active ? 'is-active' : ''}`}
                  >
                    {isMax ? 'Max' : `${hz} Hz`}
                  </button>
                );
              })}
            </div>
          </div>

          {status === 'connected' && (
            <div className="ios-row">
              <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>Achieved vs Requested</span>
              <span className="tabular-nums" style={{ fontSize: 13, fontWeight: 500 }}>
                {actualRateHz.toFixed(1)} /{' '}
                {pollingRateHz >= MAX_POLLING_RATE_HZ ? 'Max' : `${pollingRateHz} Hz`}
              </span>
            </div>
          )}

          <button
            onClick={() => setShowAdvancedRate((v) => !v)}
            className="ios-row"
            style={{
              width: '100%',
              borderLeft: 'none',
              borderRight: 'none',
              borderTop: 'none',
              background: 'transparent',
              cursor: 'pointer',
              color: 'var(--text-primary)',
            }}
          >
            <span style={{ fontSize: 15 }}>
              Custom rate ({pollingRateHz >= MAX_POLLING_RATE_HZ ? 'Max' : `${pollingRateHz} Hz`})
            </span>
            {showAdvancedRate ? (
              <IconChevronDown size={18} color="var(--text-muted)" />
            ) : (
              <IconChevronRight size={18} color="var(--text-muted)" />
            )}
          </button>

          {showAdvancedRate && (
            <div className="ios-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
              <input
                type="range"
                min={1}
                max={30}
                step={1}
                value={pollingRateHz >= MAX_POLLING_RATE_HZ ? 30 : pollingRateHz}
                onChange={(e) => setPollingRateHz(Number(e.target.value), true)}
                style={{ accentColor: 'var(--accent)', width: '100%' }}
              />
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Requested:{' '}
                {pollingRateHz >= MAX_POLLING_RATE_HZ
                  ? 'Max (uncapped)'
                  : `${pollingRateHz} req/s`}
              </div>
            </div>
          )}
        </div>

        {/* Demo */}
        <div className="ios-section-header">Demo</div>
        <div className="ios-card-group">
          <div className="ios-row">
            <span style={{ fontSize: 15 }}>Simulate Adapter (Offline Demo)</span>
            <button
              role="switch"
              aria-checked={isSimulated}
              onClick={() => {
                if (isSimulated) {
                  setIsSimulated(false);
                } else {
                  connect('simulated');
                }
              }}
              className={`ios-switch ${isSimulated ? 'is-on' : ''}`}
            >
              <span className="ios-switch-thumb" />
            </button>
          </div>
        </div>

        {/* Hardware Profile & Benchmark */}
        <div className="ios-section-header">Hardware</div>
        <div className="ios-card-group">
          <button
            onClick={() => setShowHardwareProfile((v) => !v)}
            className="ios-row"
            style={{
              width: '100%',
              borderLeft: 'none',
              borderRight: 'none',
              borderTop: 'none',
              background: 'transparent',
              cursor: 'pointer',
              color: 'var(--text-muted)',
            }}
          >
            <span style={{ fontSize: 15 }}>Hardware Profile & Benchmark</span>
            {showHardwareProfile ? (
              <IconChevronDown size={18} color="var(--text-muted)" />
            ) : (
              <IconChevronRight size={18} color="var(--text-muted)" />
            )}
          </button>

          {showHardwareProfile && (
            <>
              {capabilities ? (
                <>
                  <div className="ios-row">
                    <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>Adapter</span>
                    <span style={{ fontSize: 14 }}>{capabilities.identity}</span>
                  </div>
                  <div className="ios-row">
                    <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>Chipset</span>
                    <span style={{ fontSize: 14 }}>
                      {capabilities.isSTN ? 'STN2255 / STN' : 'ELM327'}
                    </span>
                  </div>
                  <div className="ios-row">
                    <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>Protocol</span>
                    <span style={{ fontSize: 14 }}>ISO {capabilities.protocol}</span>
                  </div>
                  <div className="ios-row">
                    <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>Init Time</span>
                    <span className="tabular-nums" style={{ fontSize: 14 }}>
                      {capabilities.totalInitTimeMs} ms
                    </span>
                  </div>
                </>
              ) : (
                <div className="ios-row" style={{ fontSize: 13, color: 'var(--text-muted)' }}>
                  Connect an adapter to inspect hardware capabilities.
                </div>
              )}

              {lastBenchmark && (
                <div className="ios-row">
                  <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>Latency</span>
                  <span className="tabular-nums" style={{ fontSize: 14 }}>
                    {lastBenchmark.latencyMs} ms (Safe {lastBenchmark.recommendedRateHz} Hz)
                  </span>
                </div>
              )}

              <button
                disabled={status !== 'connected' || isBenchmarking}
                onClick={handleRunBenchmark}
                className="ios-row"
                style={{
                  width: '100%',
                  borderLeft: 'none',
                  borderRight: 'none',
                  borderTop: 'none',
                  background: 'transparent',
                  cursor: status !== 'connected' || isBenchmarking ? 'not-allowed' : 'pointer',
                  color: status === 'connected' ? 'var(--accent)' : 'var(--text-muted)',
                  fontSize: 15,
                  fontWeight: 500,
                }}
              >
                <span>{isBenchmarking ? 'Benchmarking…' : 'Run Speed Benchmark'}</span>
              </button>
            </>
          )}
        </div>

        {/* Browser Capability Summary */}
        <div className="ios-section-footer">
          Web Bluetooth (BLE): {isBLESupported ? 'Available' : 'Unavailable (use Chrome/Edge or Bluefy on iOS)'}
          {isDesktopLayout && (
            <> • Web Serial (BT Classic / USB): {isSerialSupported ? 'Available' : 'Unavailable'}</>
          )}
        </div>

        {/* Developer */}
        <div className="ios-section-header">Developer</div>
        <div className="ios-card-group">
          <button
            onClick={() => setShowATConsole(true)}
            className="ios-row"
            style={{
              width: '100%',
              borderLeft: 'none',
              borderRight: 'none',
              borderTop: 'none',
              background: 'transparent',
              cursor: 'pointer',
              color: 'var(--text-muted)',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, fontSize: 15 }}>
              <IconTerminal2 size={18} />
              AT Diagnostic Console
            </span>
            <IconChevronRight size={18} />
          </button>
        </div>
      </div>

      {/* Connection Help Sheet */}
      {showHelpSheet && (
        <div className="ios-sheet-backdrop" onClick={() => setShowHelpSheet(false)}>
          <div className="ios-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ios-sheet-header">
              <span style={{ width: 48 }} />
              <span style={{ fontSize: 16, fontWeight: 600 }}>Connection Help</span>
              <button
                onClick={() => setShowHelpSheet(false)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--accent)',
                  fontSize: 15,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Done
              </button>
            </div>
            <div className="ios-sheet-body">
              <div className="ios-section-header" style={{ paddingTop: 0 }}>
                Quick Checklist
              </div>
              <div className="ios-card-group" style={{ fontSize: 14, lineHeight: 1.45 }}>
                <div className="ios-row">
                  1. Plug the OBD-II adapter firmly into the 16-pin port under the dash.
                </div>
                <div className="ios-row">
                  2. Turn the vehicle ignition ON (or start the engine/EV ready mode).
                </div>
                <div className="ios-row">
                  3. On iOS, open CANopy inside the Bluefy browser for Web Bluetooth (BLE) support.
                </div>
                <div className="ios-row">
                  4. On Desktop, BT Classic and USB Serial work on Windows only (Chrome/Edge); on
                  Mac, use BLE.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {showATConsole && <ATConsoleModal onClose={() => setShowATConsole(false)} />}
    </div>
  );
};
