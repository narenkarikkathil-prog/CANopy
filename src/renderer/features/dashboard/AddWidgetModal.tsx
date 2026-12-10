import React, { useMemo, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import type { SignalDefinition } from '../../../shared/types';
import { getSignalValueType } from '../../services/signalFormat';
import type { DesktopWidgetType } from '../../stores/useWorkspaceStore';

interface AddWidgetModalProps {
  open: boolean;
  onClose: () => void;
  signals: SignalDefinition[];
  onAdd: (type: DesktopWidgetType, signalId: string, extraSignalIds?: string[]) => void;
}

const STYLE_OPTIONS: Array<{ id: DesktopWidgetType; label: string }> = [
  { id: 'numeric', label: 'Big Number' },
  { id: 'gauge', label: 'Arc Gauge' },
  { id: 'socRing', label: 'SOC Ring' },
  { id: 'bar', label: 'Bar' },
  { id: 'sparkline', label: 'Sparkline' },
  { id: 'lineGraph', label: 'Line Chart' },
  { id: 'stats', label: 'Min/Max/Avg' },
  { id: 'status', label: 'Status Pill' },
  { id: 'table', label: 'Signal Table (Multi-Channel)' },
];

export const AddWidgetModal: React.FC<AddWidgetModalProps> = ({
  open,
  onClose,
  signals,
  onAdd,
}) => {
  const [query, setQuery] = useState('');
  const [selectedType, setSelectedType] = useState<DesktopWidgetType>('numeric');
  const [selectedSignalId, setSelectedSignalId] = useState<string>(signals[0]?.id ?? '');
  const [selectedMultiIds, setSelectedMultiIds] = useState<string[]>(() =>
    signals.slice(0, 5).map((s) => s.id)
  );

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = signals.filter(
      (s) =>
        !q ||
        s.commandName.toLowerCase().includes(q) ||
        s.modePid.toLowerCase().includes(q) ||
        (s.category || '').toLowerCase().includes(q)
    );
    const map = new Map<string, SignalDefinition[]>();
    for (const s of filtered.slice(0, 80)) {
      const cat = s.category || 'General';
      const arr = map.get(cat) ?? [];
      arr.push(s);
      map.set(cat, arr);
    }
    return Array.from(map.entries());
  }, [signals, query]);

  if (!open) return null;

  const activeSig = signals.find((s) => s.id === selectedSignalId) ?? signals[0];

  const handleSelectSignal = (sig: SignalDefinition) => {
    if (selectedType === 'table') {
      setSelectedMultiIds((prev) =>
        prev.includes(sig.id) ? prev.filter((id) => id !== sig.id) : [...prev, sig.id]
      );
      return;
    }
    setSelectedSignalId(sig.id);
    const vType = getSignalValueType(sig);
    if (vType === 'boolean' || vType === 'enum') {
      setSelectedType('status');
    } else if (sig.units === '%' || sig.units.toLowerCase() === 'percent') {
      setSelectedType('gauge');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add Widget"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.55)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1100,
      }}
    >
      <div
        className="connection-card"
        style={{ width: 640, maxWidth: '94vw', maxHeight: '84vh', display: 'flex', flexDirection: 'column', gap: 12 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ fontSize: 16, fontWeight: 500 }}>Add Widget</h2>
          <button type="button" className="btn-secondary-cream" style={{ padding: '4px 8px' }} onClick={onClose}>
            <X size={15} strokeWidth={1.5} />
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 180px', gap: 8 }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={14}
              strokeWidth={1.5}
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }}
            />
            <input
              autoFocus
              type="text"
              className="styled-input"
              style={{ width: '100%', paddingLeft: 32 }}
              placeholder="Search signals by name, PID, or category…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select
            className="styled-select"
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value as DesktopWidgetType)}
          >
            {STYLE_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12, paddingRight: 4 }}>
          {grouped.map(([cat, list]) => (
            <div key={cat}>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--muted)', marginBottom: 6 }}>
                {cat}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 6 }}>
                {list.map((s) => {
                  const isSel =
                    selectedType === 'table'
                      ? selectedMultiIds.includes(s.id)
                      : (activeSig?.id ?? '') === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectSignal(s)}
                      style={{
                        justifyContent: 'space-between',
                        textAlign: 'left',
                        background: isSel ? 'var(--accent-soft)' : 'var(--bg)',
                        borderColor: isSel ? 'var(--accent)' : 'var(--border)',
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        {selectedType === 'table' && (
                          <input
                            type="checkbox"
                            checked={isSel}
                            readOnly
                            style={{ pointerEvents: 'none', margin: 0 }}
                          />
                        )}
                        {s.commandName}
                      </span>
                      <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {s.modePid}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 10, borderTop: '1px solid var(--border)' }}>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>
            {selectedType === 'table' ? (
              <>
                Selected: <strong style={{ color: 'var(--text)' }}>{selectedMultiIds.length} channel{selectedMultiIds.length === 1 ? '' : 's'}</strong> (Signal Table)
              </>
            ) : (
              <>
                Selected: <strong style={{ color: 'var(--text)' }}>{activeSig?.commandName ?? 'None'}</strong> ({selectedType})
              </>
            )}
          </span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn-secondary-cream" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn-primary-cream"
              disabled={selectedType === 'table' ? selectedMultiIds.length === 0 : !activeSig}
              onClick={() => {
                if (selectedType === 'table') {
                  if (selectedMultiIds.length > 0) {
                    onAdd('table', selectedMultiIds[0], selectedMultiIds);
                    onClose();
                  }
                } else if (activeSig) {
                  onAdd(selectedType, activeSig.id);
                  onClose();
                }
              }}
            >
              <Plus size={14} strokeWidth={1.5} /> Add to Grid
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
