import React, { useEffect, useRef, useState } from 'react';
import { Copy, Send, Terminal, Trash2, X } from 'lucide-react';
import { useConnectionStore } from '../../stores/useConnectionStore';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';

export const AtConsoleDrawer: React.FC = () => {
  const { consoleDrawerOpen, setConsoleDrawerOpen, toggleConsoleDrawer } = useWorkspaceStore();
  const state = useConnectionStore((s) => s.state);
  const logs = useConnectionStore((s) => s.logs);
  const sendCommand = useConnectionStore((s) => s.sendCommand);
  const clearLogs = useConnectionStore((s) => s.clearLogs);

  const [cmdInput, setCmdInput] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        toggleConsoleDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleConsoleDrawer]);

  useEffect(() => {
    if (consoleDrawerOpen && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [consoleDrawerOpen, logs.length]);

  if (!consoleDrawerOpen) return null;

  const isConnected = state === 'connected';

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = cmdInput.trim();
    if (!trimmed || !isConnected) return;
    setCmdInput('');
    try {
      await sendCommand(trimmed);
    } catch {
      // logged via IPC
    }
  };

  const handleCopy = async () => {
    const text = logs
      .map((l) => `${l.timestamp} [${l.direction.toUpperCase()}] ${l.text}`)
      .join('\n');
    await navigator.clipboard?.writeText(text).catch(() => {});
  };

  return (
    <aside
      aria-label="AT/STN Console Drawer"
      style={{
        position: 'fixed',
        left: 64,
        right: 0,
        bottom: 0,
        height: 260,
        background: 'var(--card)',
        borderTop: '1px solid var(--border-strong)',
        zIndex: 80,
        display: 'flex',
        flexDirection: 'column',
        padding: '10px 16px',
        gap: 8,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Terminal size={15} strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
          <span style={{ fontSize: 13, fontWeight: 500 }}>AT / STN Console</span>
          <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
            ({logs.length} lines · Ctrl+J)
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn-secondary-cream"
            style={{ minHeight: 26, padding: '2px 8px', fontSize: 11.5 }}
            onClick={() => void handleCopy()}
          >
            <Copy size={12} strokeWidth={1.5} /> Copy
          </button>
          <button
            type="button"
            className="btn-secondary-cream"
            style={{ minHeight: 26, padding: '2px 8px', fontSize: 11.5 }}
            onClick={clearLogs}
          >
            <Trash2 size={12} strokeWidth={1.5} /> Clear
          </button>
          <button
            type="button"
            className="btn-secondary-cream"
            style={{ minHeight: 26, padding: '2px 6px' }}
            onClick={() => setConsoleDrawerOpen(false)}
            aria-label="Close console drawer"
          >
            <X size={14} strokeWidth={1.5} />
          </button>
        </div>
      </div>

      <div
        ref={listRef}
        className="mono"
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '8px 10px',
          background: 'var(--bg)',
          border: '1px solid var(--border)',
          borderRadius: 'var(--radius-sm)',
          fontSize: 11.5,
          lineHeight: 1.5,
        }}
      >
        {logs.length === 0 ? (
          <div style={{ color: 'var(--muted)' }}>
            No AT/STN traffic yet. Connect an adapter or send a command below.
          </div>
        ) : (
          logs.slice(-150).map((entry, idx) => (
            <div
              key={`${entry.timestamp}-${idx}`}
              style={{
                color:
                  entry.direction === 'error'
                    ? 'var(--error)'
                    : entry.direction === 'tx'
                      ? 'var(--accent)'
                      : entry.direction === 'rx'
                        ? 'var(--success)'
                        : 'var(--muted)',
              }}
            >
              <span style={{ opacity: 0.55, marginRight: 8 }}>
                {entry.timestamp.slice(11, 23)}
              </span>
              <strong style={{ marginRight: 8 }}>[{entry.direction.toUpperCase()}]</strong>
              <span>{entry.text}</span>
            </div>
          ))
        )}
      </div>

      <form onSubmit={(e) => void handleSend(e)} style={{ display: 'flex', gap: 8 }}>
        <input
          type="text"
          className="styled-input mono"
          style={{ flex: 1 }}
          value={cmdInput}
          onChange={(e) => setCmdInput(e.target.value)}
          placeholder={
            isConnected
              ? 'Send AT / STN / OBD command (e.g. ATI, STI, 0100)…'
              : 'Connect an adapter to send AT/STN commands'
          }
          disabled={!isConnected}
        />
        <button type="submit" className="btn-primary-cream" disabled={!isConnected}>
          <Send size={13} strokeWidth={1.5} /> Send
        </button>
      </form>
    </aside>
  );
};
