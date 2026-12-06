import React, { useEffect, useState } from 'react';
import { useTelemetryStore } from '../../stores/useTelemetryStore';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';

interface CommandPaletteProps {
  onNavigate: (tab: string) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ onNavigate }) => {
  const { commandPaletteOpen, setCommandPaletteOpen, setTheme, setFullscreenDash, isFullscreenDash } =
    useWorkspaceStore();
  const { loggerStatus, startRecording, stopRecording } = useTelemetryStore();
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

  if (!commandPaletteOpen) return null;

  const actions = [
    { label: 'Go to Dashboard', run: () => onNavigate('dashboard') },
    { label: 'Go to Connection', run: () => onNavigate('ble') },
    { label: 'Go to Diagnostics (DTC / VIN / UDS)', run: () => onNavigate('diagnostics') },
    { label: 'Go to Raw CAN Monitor & DBC', run: () => onNavigate('monitor') },
    { label: 'Go to Replay & Analysis', run: () => onNavigate('replay') },
    { label: 'Go to Signal Library', run: () => onNavigate('commands') },
    { label: 'Go to Settings', run: () => onNavigate('settings') },
    { label: 'Go to Help', run: () => onNavigate('help') },
    {
      label: loggerStatus.isRecording ? 'Stop Recording' : 'Start CSV Recording',
      run: () => (loggerStatus.isRecording ? void stopRecording() : void startRecording()),
    },
    { label: 'Toggle Fullscreen Dash', run: () => setFullscreenDash(!isFullscreenDash) },
    { label: 'Open Pop-out Dash Window', run: () => void window.canopy?.openPopoutWindow() },
    { label: 'Theme: Warm Cream (Light)', run: () => setTheme('light') },
    { label: 'Theme: Espresso (Dark)', run: () => setTheme('dark') },
    { label: 'Theme: High Contrast', run: () => setTheme('high-contrast') },
  ];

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
        background: 'rgba(42, 36, 32, 0.45)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        paddingTop: 90,
        zIndex: 1200,
      }}
    >
      <div
        className="connection-card"
        style={{ width: '100%', maxWidth: 500, padding: 16 }}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          autoFocus
          type="text"
          className="at-input"
          style={{ width: '100%', marginBottom: 10 }}
          placeholder="Type a command or view name…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 300, overflowY: 'auto' }}>
          {filtered.map((a) => (
            <button
              key={a.label}
              type="button"
              className="btn-secondary-cream"
              style={{ justifyContent: 'flex-start', borderRadius: 12 }}
              onClick={() => {
                a.run();
                setCommandPaletteOpen(false);
                setQuery('');
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
