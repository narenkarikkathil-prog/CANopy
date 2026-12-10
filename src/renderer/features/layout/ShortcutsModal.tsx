import React, { useEffect, useState } from 'react';
import { Keyboard, X } from 'lucide-react';

const SHORTCUTS: Array<{ keys: string; desc: string }> = [
  { keys: 'Ctrl + K', desc: 'Open Command Palette (jump, add signal, switch layout)' },
  { keys: 'Ctrl + J', desc: 'Toggle global AT / STN Console drawer' },
  { keys: 'Ctrl + Z / Y', desc: 'Undo / Redo dashboard layout edits' },
  { keys: 'F11', desc: 'Toggle Fullscreen Dashboard' },
  { keys: 'Ctrl + + / - / 0', desc: 'Scale UI zoom in / out / reset' },
  { keys: '?', desc: 'Show / hide this keyboard shortcuts overlay' },
  { keys: 'Esc', desc: 'Close active drawer, modal, or palette' },
];

export const ShortcutsModal: React.FC = () => {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if (!inInput && e.key === '?') {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === 'Escape' && open) {
        setOpen(false);
      } else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) {
        e.preventDefault();
        const cur = Number(document.documentElement.style.zoom || '1') || 1;
        document.documentElement.style.zoom = String(Math.min(1.3, Number((cur + 0.05).toFixed(2))));
      } else if ((e.ctrlKey || e.metaKey) && e.key === '-') {
        e.preventDefault();
        const cur = Number(document.documentElement.style.zoom || '1') || 1;
        document.documentElement.style.zoom = String(Math.max(0.85, Number((cur - 0.05).toFixed(2))));
      } else if ((e.ctrlKey || e.metaKey) && e.key === '0') {
        e.preventDefault();
        document.documentElement.style.zoom = '1';
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts"
      onClick={() => setOpen(false)}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.55)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1300,
      }}
    >
      <div
        className="connection-card"
        style={{ width: 460, maxWidth: '92vw', display: 'flex', flexDirection: 'column', gap: 12 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Keyboard size={16} strokeWidth={1.5} style={{ color: 'var(--accent)' }} />
            <h2 style={{ fontSize: 15, fontWeight: 500 }}>Keyboard Shortcuts</h2>
          </div>
          <button type="button" className="btn-secondary-cream" style={{ padding: '4px 8px' }} onClick={() => setOpen(false)}>
            <X size={14} strokeWidth={1.5} />
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {SHORTCUTS.map((s) => (
            <div
              key={s.keys}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
                padding: '6px 10px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                fontSize: 12.5,
              }}
            >
              <span style={{ color: 'var(--muted)' }}>{s.desc}</span>
              <code className="kbd-hint" style={{ whiteSpace: 'nowrap' }}>{s.keys}</code>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
