import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Car,
  ChevronDown,
  Play,
  PlugZap,
  RefreshCw,
  Search,
  Square,
  Terminal,
  Unplug,
} from 'lucide-react';
import type { SignalDefinition } from '../../../shared/types';
import { useVehicle } from '../../context/VehicleContext';
import { useConnectionStore } from '../../stores/useConnectionStore';
import { useTelemetryStore } from '../../stores/useTelemetryStore';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';
import type { NavTab } from './AppNav';

interface TopHeaderProps {
  activeTab: NavTab;
  onNavigateToConnection?: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({ activeTab, onNavigateToConnection }) => {
  const {
    vehicles,
    activeVehicle,
    activeVehicleName,
    setActiveVehicleName,
    selectedYear,
    setSelectedYear,
    availableYears,
  } = useVehicle();
  const connState = useConnectionStore((s) => s.state);
  const connDevice = useConnectionStore((s) => s.device);
  const capabilities = useConnectionStore((s) => s.capabilities);
  const disconnect = useConnectionStore((s) => s.disconnect);
  const reconnectLast = useConnectionStore((s) => s.reconnectLast);

  const isPolling = useTelemetryStore((s) => s.isPolling);
  const startPolling = useTelemetryStore((s) => s.startPolling);
  const stopPolling = useTelemetryStore((s) => s.stopPolling);
  const actualRateHz = useTelemetryStore((s) => s.actualRateHz);
  const loggerStatus = useTelemetryStore((s) => s.loggerStatus);
  const layouts = useWorkspaceStore((s) => s.layouts);
  const activeLayoutId = useWorkspaceStore((s) => s.activeLayoutId);
  const setCommandPaletteOpen = useWorkspaceStore((s) => s.setCommandPaletteOpen);
  const consoleDrawerOpen = useWorkspaceStore((s) => s.consoleDrawerOpen);
  const toggleConsoleDrawer = useWorkspaceStore((s) => s.toggleConsoleDrawer);

  const [popoverOpen, setPopoverOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const isConnected = connState === 'connected';
  const isConnecting =
    connState === 'connecting' || connState === 'initializing' || connState === 'reconnecting';
  const isRecording = loggerStatus.isRecording;

  const handleToggleStream = () => {
    if (isPolling) {
      void stopPolling();
      return;
    }
    const signalDefs: SignalDefinition[] = activeVehicle.commands.map((c) => ({
      id: c.id,
      vehicleName: c.vehicleName,
      commandName: c.commandName,
      header: c.header,
      modePid: c.modePid,
      formula: c.formula,
      units: c.units,
      minVal: c.minVal,
      maxVal: c.maxVal,
      category: c.category,
      description: c.description,
      isCustom: c.isCustom,
      obdbFmt: c.obdbFmt,
    }));
    const resolveSignal = (signalId: string): SignalDefinition | undefined => {
      const direct = signalDefs.find((s) => s.id === signalId);
      if (direct) return direct;
      const pid = signalId.replace(/^std-/i, '').toLowerCase();
      return (
        signalDefs.find((s) => s.modePid.toLowerCase() === pid) ??
        signalDefs.find((s) => s.id.toLowerCase().endsWith(pid))
      );
    };
    const activeLayout = layouts.find((l) => l.id === activeLayoutId) ?? layouts[0];
    const widgetSignalIds = new Set<string>();
    for (const w of activeLayout?.widgets ?? []) {
      if (w.signalId) widgetSignalIds.add(w.signalId);
      w.extraSignalIds?.forEach((id) => widgetSignalIds.add(id));
    }
    const widgetSignals = Array.from(widgetSignalIds)
      .map((id) => resolveSignal(id))
      .filter((s): s is SignalDefinition => Boolean(s));
    const toPoll = widgetSignals.length > 0 ? widgetSignals : signalDefs.slice(0, 6);
    void startPolling(toPoll);
  };

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    if (!isRecording || !loggerStatus.startedAt) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [isRecording, loggerStatus.startedAt]);

  useEffect(() => {
    if (!popoverOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [popoverOpen]);

  const recordingDuration =
    isRecording && loggerStatus.startedAt
      ? Math.max(0, Math.floor((nowMs - loggerStatus.startedAt) / 1000))
      : 0;

  const getPageTitle = () => {
    switch (activeTab) {
      case 'dashboard':
        return 'Live Telemetry';
      case 'stream':
        return 'Developer & Stream';
      case 'commands':
        return 'Signals';
      case 'ble':
        return 'Connection';
      case 'diagnostics':
        return 'Diagnostics';
      case 'replay':
        return 'Record & Replay';
      case 'settings':
        return 'Settings';
      case 'help':
        return 'Help';
    }
  };

  const shortAdapter = connDevice
    ? connDevice.transport === 'simulator'
      ? 'Sim'
      : connDevice.name.split(' ')[0]
    : 'Disconnected';

  const pillText = isConnected
    ? isPolling && actualRateHz > 0
      ? `${shortAdapter} ${Math.round(actualRateHz)} Hz`
      : shortAdapter
    : isConnecting
      ? 'Connecting…'
      : 'Disconnected';

  return (
    <header className="canopy-top-header">
      <div className="header-left">
        <h1 className="header-title">{getPageTitle()}</h1>
      </div>

      <div className="header-right" ref={popoverRef}>
        {isRecording && (
          <div className="header-recording-indicator" title="Telemetry CSV recording active">
            <span className="status-dot" style={{ background: 'var(--error)' }} />
            <span>REC {new Date(recordingDuration * 1000).toISOString().slice(14, 19)}</span>
          </div>
        )}

        <div className="split-vehicle-pill no-drag" role="group" aria-label="Vehicle profile and model year selection">
          <div className="split-pill-half" title={`Vehicle: ${activeVehicleName}`}>
            <Car size={14} strokeWidth={1.5} className="split-pill-icon" aria-hidden="true" />
            <select
              id="global-vehicle-selector"
              className="split-pill-select"
              value={activeVehicleName}
              onChange={(e) => setActiveVehicleName(e.target.value)}
              aria-label="Select Vehicle Profile"
            >
              {vehicles.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name}
                </option>
              ))}
            </select>
            <ChevronDown size={12} strokeWidth={1.5} className="split-pill-chevron" aria-hidden="true" />
          </div>

          <div className="split-pill-divider" aria-hidden="true" />

          <div
            className="split-pill-half"
            title={`Model Year: ${selectedYear === 'all' ? 'All Years' : selectedYear}`}
          >
            <Calendar size={13} strokeWidth={1.5} className="split-pill-icon" aria-hidden="true" />
            <select
              id="global-year-selector"
              className="split-pill-select"
              value={selectedYear}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedYear(val === 'all' ? 'all' : parseInt(val, 10));
              }}
              aria-label="Select Model Year"
            >
              {availableYears.length > 1 ? (
                availableYears.map((yr) => (
                  <option key={yr.toString()} value={yr}>
                    {yr === 'all' ? 'All Years' : yr}
                  </option>
                ))
              ) : (
                <option value={selectedYear}>
                  {selectedYear === 'all' ? 'All Years' : selectedYear}
                </option>
              )}
            </select>
            <ChevronDown size={12} strokeWidth={1.5} className="split-pill-chevron" aria-hidden="true" />
          </div>
        </div>

        <button
          type="button"
          className="header-cmd-btn"
          onClick={toggleConsoleDrawer}
          title="Toggle AT/STN Console (Ctrl+J)"
          style={{
            borderColor: consoleDrawerOpen ? 'var(--accent)' : undefined,
            color: consoleDrawerOpen ? 'var(--accent)' : undefined,
          }}
        >
          <Terminal size={13} strokeWidth={1.5} />
          <span className="kbd-hint">Ctrl+J</span>
        </button>

        <button
          type="button"
          className="header-cmd-btn"
          onClick={() => setCommandPaletteOpen(true)}
          title="Command Palette (Ctrl+K)"
        >
          <Search size={13} strokeWidth={1.5} />
          <span className="kbd-hint">Ctrl+K</span>
        </button>

        <button
          type="button"
          className={isPolling ? 'btn-danger-cream' : 'btn-primary-cream'}
          disabled={!isConnected && !isPolling}
          onClick={handleToggleStream}
          title={!isConnected && !isPolling ? 'Connect an adapter or simulator first' : undefined}
          style={{ height: 30, minHeight: 30, padding: '0 10px', fontSize: 12 }}
        >
          {isPolling ? <Square size={12} strokeWidth={1.5} /> : <Play size={12} strokeWidth={1.5} />}
          {isPolling ? 'Stop Stream' : 'Start Stream'}
        </button>

        <button
          type="button"
          id="header-connection-indicator"
          className="header-connection-indicator"
          onClick={() => setPopoverOpen((o) => !o)}
          title="Adapter status & quick actions"
          aria-expanded={popoverOpen}
        >
          <span className={`status-dot ${isConnected ? 'live' : isConnecting ? 'warn' : 'off'}`} />
          <span className="mono tabular-nums">{pillText}</span>
        </button>

        {popoverOpen && (
          <div className="connection-popover" role="dialog" aria-label="Connection Details">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>Adapter Status</span>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: isConnected ? 'var(--success)' : isConnecting ? 'var(--warning)' : 'var(--muted)',
                }}
              >
                {connState}
              </span>
            </div>

            {connDevice && (
              <div style={{ fontSize: 12.5, color: 'var(--text)', fontWeight: 500 }}>
                {connDevice.name}
                {capabilities?.protocol && (
                  <div className="mono" style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                    {capabilities.protocol}
                  </div>
                )}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
              {isConnected ? (
                <button
                  type="button"
                  className="btn-danger-cream"
                  style={{ flex: 1 }}
                  onClick={() => {
                    void disconnect();
                    setPopoverOpen(false);
                  }}
                >
                  <Unplug size={14} strokeWidth={1.5} /> Disconnect
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary-cream"
                  style={{ flex: 1 }}
                  onClick={() => {
                    void reconnectLast();
                    setPopoverOpen(false);
                  }}
                >
                  <RefreshCw size={14} strokeWidth={1.5} /> Reconnect
                </button>
              )}
              {onNavigateToConnection && (
                <button
                  type="button"
                  className="btn-secondary-cream"
                  onClick={() => {
                    onNavigateToConnection();
                    setPopoverOpen(false);
                  }}
                >
                  <PlugZap size={14} strokeWidth={1.5} /> Setup
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </header>
  );
};
