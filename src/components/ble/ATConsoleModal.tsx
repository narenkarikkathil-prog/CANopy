import React, { useEffect, useRef, useState } from 'react';
import { IconChevronLeft } from '@tabler/icons-react';
import { useBLE } from '../../context/BLEContext';
import type { ATLogDirection } from '../../types/ble';

interface ATConsoleModalProps {
  onClose: () => void;
}

export const ATConsoleModal: React.FC<ATConsoleModalProps> = ({ onClose }) => {
  const { atLogs, sendManualCommand, clearLogs, status } = useBLE();
  const [commandInput, setCommandInput] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [atLogs.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = commandInput.trim();
    if (!cmd) return;
    setCommandInput('');
    try {
      await sendManualCommand(cmd);
    } catch {
      // logged by BLEContext
    }
  };

  const prefixFor = (dir: ATLogDirection) => {
    if (dir === 'tx') return 'TX>';
    if (dir === 'rx') return 'RX<';
    if (dir === 'error') return 'ERR';
    return 'INF';
  };

  const colorFor = (dir: ATLogDirection) => {
    if (dir === 'tx') return 'var(--accent)';
    if (dir === 'rx') return 'var(--ok)';
    if (dir === 'error') return 'var(--critical)';
    return 'var(--text-muted)';
  };

  return (
    <div className="ios-sheet-backdrop" onClick={onClose}>
      <div
        className="ios-sheet"
        style={{ maxWidth: 680, height: '82dvh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ios-sheet-header">
          <button
            onClick={onClose}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--accent)',
              fontSize: 15,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 2,
              cursor: 'pointer',
            }}
          >
            <IconChevronLeft size={18} />
            Back
          </button>
          <span style={{ fontSize: 16, fontWeight: 600 }}>AT Console</span>
          <button
            onClick={clearLogs}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--accent)',
              fontSize: 15,
              cursor: 'pointer',
            }}
          >
            Clear
          </button>
        </div>

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: 16,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            backgroundColor: 'var(--bg)',
          }}
          className="mono"
        >
          {atLogs.length === 0 ? (
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              No AT traffic logged yet. Connect an adapter or send a command.
            </div>
          ) : (
            atLogs.map((entry) => (
              <div
                key={entry.id}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  fontSize: 12,
                  lineHeight: 1.4,
                }}
              >
                <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>{entry.timestamp}</span>
                <span style={{ color: colorFor(entry.direction), fontWeight: 600, flexShrink: 0 }}>
                  {prefixFor(entry.direction)}
                </span>
                <span style={{ color: 'var(--text-primary)', wordBreak: 'break-word' }}>
                  {entry.text}
                </span>
              </div>
            ))
          )}
          <div ref={endRef} />
        </div>

        <form
          onSubmit={handleSend}
          style={{
            display: 'flex',
            gap: 8,
            padding: 12,
            backgroundColor: 'var(--card)',
            borderTop: '1px solid var(--border)',
          }}
        >
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value.toUpperCase())}
            placeholder="Send AT or OBD command (e.g. ATI)"
            className="mono"
            style={{
              flex: 1,
              border: '1px solid var(--border)',
              borderRadius: 10,
              padding: '9px 12px',
              backgroundColor: 'var(--elevated)',
              color: 'var(--text-primary)',
              fontSize: 14,
              outline: 'none',
            }}
          />
          <button
            type="submit"
            disabled={!commandInput.trim() || status !== 'connected'}
            style={{
              border: 'none',
              borderRadius: 10,
              padding: '0 16px',
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-fg)',
              fontSize: 14,
              fontWeight: 600,
              opacity: !commandInput.trim() || status !== 'connected' ? 0.45 : 1,
              cursor: !commandInput.trim() || status !== 'connected' ? 'not-allowed' : 'pointer',
            }}
          >
            Send
          </button>
        </form>
      </div>
    </div>
  );
};
