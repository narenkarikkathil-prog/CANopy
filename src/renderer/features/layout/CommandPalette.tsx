import React, { useEffect, useMemo, useState } from 'react';
import { useVehicle } from '../../context/VehicleContext';
import { getSignalValueType } from '../../services/signalFormat';
import { useConnectionStore } from '../../stores/useConnectionStore';
import { useTelemetryStore } from '../../stores/useTelemetryStore';
import { useWorkspaceStore, type DesktopWidgetType } from '../../stores/useWorkspaceStore';

interface CommandPaletteProps {
  onNavigate: (tab: string) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ onNavigate }) => {
  const {
    commandPaletteOpen,
    setCommandPaletteOpen,
    setTheme,
    setFullscreenDash,
    isFullscreenDash,
    layouts,
    setActiveLayout,
    addWidget,
    toggleConsoleDrawer,
    pushToast,
  } = useWorkspaceStore();
  const { loggerStatus, startRecording, stopRecording, unitSystem, setUnitSystem } =
    useTelemetryStore();
  const connState = useConnectionStore((s) => s.state);
  const disconnect = useConnectionStore((s) => s.disconnect);
  const reconnectLast = useConnectionStore((s) => s.reconnectLast);
  const { availableCommands } = useVehicle();

  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!commandPaletteOpen);
      } else if (e.key === 'Escape' && commandPaletteOpen) {
        setCommandPaletteOpen(false);
      } else if (e.key === 'F11') {
        e.preventDefault();
        setFullscreenDash(!isFullscreenDash);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandPaletteOpen, isFullscreenDash, setCommandPaletteOpen, setFullscreenDash]);

  const actions = useMemo(() => {
    const isConnected = connState === 'connected';
    const base = [
      { label: 'Go to Dashboard', group: 'Navigate', run: () => onNavigate('dashboard') },
      { label: 'Go to Signals', group: 'Navigate', run: () => onNavigate('commands') },
      { label: 'Go to Record & Replay', group: 'Navigate', run: () => onNavigate('replay') },
      { label: 'Go to Connection', group: 'Navigate', run: () => onNavigate('ble') },
      { label: 'Go to Diagnostics (VIN / DTC / UDS)', group: 'Navigate', run: () => onNavigate('diagnostics') },
      { label: 'Go to Developer (API & Stream)', group: 'Navigate', run: () => onNavigate('stream') },
      { label: 'Go to Settings', group: 'Navigate', run: () => onNavigate('settings') },
      { label: 'Go to Help', group: 'Navigate', run: () => onNavigate('help') },

      {
        label: loggerStatus.isRecording ? 'Stop CSV Recording' : 'Start CSV Recording',
        group: 'Action',
        run: () => (loggerStatus.isRecording ? void stopRecording() : void startRecording({ format: 'csv' })),
      },
      {
        label: isConnected ? 'Disconnect Adapter' : 'Connect Last Adapter',
        group: 'Connection',
        run: () => (isConnected ? void disconnect() : void reconnectLast()),
      },
      {
        label: 'Toggle AT/STN Console Drawer (Ctrl+J)',
        group: 'Developer',
        run: () => toggleConsoleDrawer(),
      },
      {
        label: `Switch Units to ${unitSystem === 'metric' ? 'Imperial (mph, °F, psi)' : 'Metric (km/h, °C, kPa)'}`,
        group: 'Settings',
        run: () => setUnitSystem(unitSystem === 'metric' ? 'imperial' : 'metric'),
      },
      { label: 'Toggle Fullscreen Dash (F11)', group: 'View', run: () => setFullscreenDash(!isFullscreenDash) },
      { label: 'Open Pop-out Dash Window', group: 'View', run: () => void window.canopy?.openPopoutWindow() },
      { label: 'Theme: Dark (Default)', group: 'Theme', run: () => setTheme('dark') },
      { label: 'Theme: Light', group: 'Theme', run: () => setTheme('light') },
      { label: 'Theme: High Contrast', group: 'Theme', run: () => setTheme('high-contrast') },
      ...layouts.map((l) => ({
        label: `Switch Layout: ${l.name}`,
        group: 'Layout',
        run: () => {
          setActiveLayout(l.id);
          onNavigate('dashboard');
        },
      })),
    ];

    const q = query.trim().toLowerCase();
    if (q.length >= 2) {
      const matchingSignals = availableCommands
        .filter(
          (c) =>
            c.commandName.toLowerCase().includes(q) ||
            c.modePid.toLowerCase().includes(q)
        )
        .slice(0, 8)
        .map((cmd) => ({
          label: `Add signal to Dashboard: ${cmd.commandName} (${cmd.modePid})`,
          group: 'Signal',
          run: () => {
            const valType = getSignalValueType(cmd);
            const type: DesktopWidgetType =
              valType === 'boolean' || valType === 'enum' || valType === 'bitfield'
                ? 'status'
                : 'numeric';
            const ok = addWidget({
              id: `w-${crypto.randomUUID().slice(0, 8)}`,
              type,
              signalId: cmd.id,
              title: cmd.commandName,
              colSpan: 1,
              min: cmd.minVal ?? 0,
              max: cmd.maxVal && cmd.maxVal > (cmd.minVal ?? 0) ? cmd.maxVal : 100,
              windowSec: 30,
            });
            pushToast(
              ok ? `Added ${cmd.commandName} to Dashboard` : `${cmd.commandName} is already on Dashboard`,
              ok ? 'success' : 'info'
            );
            onNavigate('dashboard');
          },
        }));
      return [...base, ...matchingSignals];
    }

    return base;
  }, [
    addWidget,
    availableCommands,
    connState,
    disconnect,
    isFullscreenDash,
    layouts,
    loggerStatus.isRecording,
    onNavigate,
    pushToast,
    query,
    reconnectLast,
    setActiveLayout,
    setFullscreenDash,
    setTheme,
    setUnitSystem,
    startRecording,
    stopRecording,
    toggleConsoleDrawer,
    unitSystem,
  ]);

  if (!commandPaletteOpen) return null;

  const filtered = actions.filter((a) =>
    a.label.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
      onClick={() => setCommandPaletteOpen(false)}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.55)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: 88,
        zIndex: 1200,
      }}
    >
      <div
        className="connection-card"
        style={{ width: '100%', maxWidth: 540, padding: 14 }}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          autoFocus
          type="text"
          className="styled-input"
          style={{ width: '100%', marginBottom: 10 }}
          placeholder="Jump to page, switch layout, or type a signal name to add…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 340, overflowY: 'auto' }}>
          {filtered.length === 0 ? (
            <div style={{ padding: 14, textAlign: 'center', color: 'var(--muted)', fontSize: 12.5 }}>
              No matching commands or signals.
            </div>
          ) : (
            filtered.map((a) => (
              <button
                key={a.label}
                type="button"
                className="btn-secondary-cream"
                style={{ justifyContent: 'space-between' }}
                onClick={() => {
                  a.run();
                  setCommandPaletteOpen(false);
                  setQuery('');
                }}
              >
                <span>{a.label}</span>
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>{a.group}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
