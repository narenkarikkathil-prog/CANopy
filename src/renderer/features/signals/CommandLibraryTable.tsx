import React, { useMemo, useState } from 'react';
import { Check, LayoutGrid, Search, Trash2, X } from 'lucide-react';
import { convertUnit, formatPrecision } from '../../../shared/unitConverter';
import { useVehicle } from '../../context/VehicleContext';
import { getSignalValueType } from '../../services/signalFormat';
import { useTelemetryStore } from '../../stores/useTelemetryStore';
import { useWorkspaceStore, type DesktopWidgetType } from '../../stores/useWorkspaceStore';
import type { OBDCommand } from '../../types/telemetry';

interface CommandLibraryTableProps {
  customOnly?: boolean;
  onOpenBuilder?: () => void;
}

export const CommandLibraryTable: React.FC<CommandLibraryTableProps> = ({
  customOnly = false,
  onOpenBuilder,
}) => {
  const { availableCommands, deleteCommand } = useVehicle();
  const unitSystem = useTelemetryStore((s) => s.unitSystem);
  const customCategoryUnits = useTelemetryStore((s) => s.customCategoryUnits);
  const values = useTelemetryStore((s) => s.values);
  const addWidget = useWorkspaceStore((s) => s.addWidget);
  const removeWidgetsBySignal = useWorkspaceStore((s) => s.removeWidgetsBySignal);
  const layouts = useWorkspaceStore((s) => s.layouts);
  const activeLayoutId = useWorkspaceStore((s) => s.activeLayoutId);
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const activeWidgets = useMemo(
    () => (layouts.find((l) => l.id === activeLayoutId) ?? layouts[0])?.widgets ?? [],
    [layouts, activeLayoutId]
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [inspectedCmd, setInspectedCmd] = useState<OBDCommand | null>(null);

  const scopedCommands = useMemo(
    () =>
      customOnly
        ? availableCommands.filter((cmd) => cmd.isCustom)
        : availableCommands.filter((cmd) => !cmd.isCustom),
    [availableCommands, customOnly]
  );

  const categories = useMemo(() => {
    if (customOnly) return ['All'];
    const set = new Set<string>();
    for (const cmd of scopedCommands) {
      if (cmd.category && cmd.category !== 'Custom / CSV') set.add(cmd.category);
    }
    return ['All', ...Array.from(set).sort()];
  }, [scopedCommands, customOnly]);

  const filteredCommands = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedCommands.filter((cmd) => {
      const matchesCat =
        selectedCategory === 'All' ? true : cmd.category === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        cmd.commandName.toLowerCase().includes(q) ||
        cmd.id.toLowerCase().includes(q) ||
        cmd.modePid.toLowerCase().includes(q) ||
        (cmd.category && cmd.category.toLowerCase().includes(q)) ||
        (cmd.units && cmd.units.toLowerCase().includes(q))
      );
    });
  }, [scopedCommands, searchQuery, selectedCategory]);

  const handleAddToDashboard = (signalId: string, cmd: OBDCommand) => {
    const valType = getSignalValueType(cmd);
    let type: DesktopWidgetType = 'numeric';
    const unitLower = (cmd.units || '').toLowerCase();
    if (valType === 'boolean' || valType === 'enum' || valType === 'bitfield') {
      type = 'status';
    } else if (unitLower === 'rpm' || unitLower === '%' || unitLower === 'percent') {
      type = 'gauge';
    } else if (
      unitLower === 'km/h' ||
      unitLower === 'mph' ||
      unitLower === 'a' ||
      unitLower === 'amps' ||
      unitLower === 'v' ||
      unitLower === 'volts' ||
      unitLower === 'kw'
    ) {
      type = 'lineGraph';
    }

    const ok = addWidget({
      id: `w-${crypto.randomUUID().slice(0, 8)}`,
      type,
      signalId,
      title: cmd.commandName,
      w: type === 'lineGraph' ? 8 : 4,
      h: type === 'lineGraph' ? 2 : 1,
      min: cmd.minVal ?? 0,
      max: cmd.maxVal && cmd.maxVal > (cmd.minVal ?? 0) ? cmd.maxVal : 100,
      windowSec: 30,
    });
    if (ok) pushToast(`Added ${cmd.commandName} to Dashboard`, 'success');
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAddSelected = () => {
    let addedCount = 0;
    for (const id of selectedIds) {
      const cmd = availableCommands.find((c) => c.id === id);
      if (cmd) {
        handleAddToDashboard(id, cmd);
        addedCount += 1;
      }
    }
    if (addedCount > 0) pushToast(`Added ${addedCount} signal(s) to Dashboard`, 'success');
    setSelectedIds(new Set());
  };

  const liveConv = (cmd: OBDCommand) => {
    const raw = values[cmd.id];
    if (raw === undefined) return '—';
    const conv = convertUnit(raw, cmd.units, unitSystem, { customCategoryUnits });
    return `${formatPrecision(conv.value, { mode: 'auto' })} ${conv.unit}`;
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: inspectedCmd ? 'minmax(0, 1fr) 320px' : 'minmax(0, 1fr)', gap: 16, alignItems: 'start', minWidth: 0 }}>
      <div className="connection-card" style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h3 style={{ fontSize: 16, fontWeight: 500 }}>
              {customOnly ? 'Custom Commands' : 'Signal Library'}
            </h3>
            <span className="badge-pill" style={{ padding: '2px 8px', fontSize: 11.5 }}>
              {filteredCommands.length} signals
            </span>
          </div>
          {selectedIds.size > 0 && (
            <button type="button" className="btn-primary-cream" onClick={handleAddSelected}>
              <LayoutGrid size={14} strokeWidth={1.5} /> Add to dashboard ({selectedIds.size})
            </button>
          )}
        </div>

        {/* Search & Single-Row Category Chips */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={14}
              strokeWidth={1.5}
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }}
            />
            <input
              type="text"
              className="styled-input"
              style={{ width: '100%', paddingLeft: 32 }}
              placeholder="Search signals by name, PID, category, or unit…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingBottom: 2 }} role="tablist">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`transport-pill ${selectedCategory === cat ? 'active' : ''}`}
                style={{ minHeight: 28, padding: '3px 10px', fontSize: 12, whiteSpace: 'nowrap' }}
                onClick={() => setSelectedCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Scrollable Sticky-Header Table (4 clean columns) */}
        <div style={{ maxHeight: 540, overflowY: 'auto', overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
            <thead style={{ position: 'sticky', top: 0, background: 'var(--surface-elevated)', zIndex: 5 }}>
              <tr style={{ textAlign: 'left', color: 'var(--muted)', borderBottom: '1px solid var(--border)' }}>
                <th style={{ width: 34, padding: '8px 10px' }} />
                <th style={{ padding: '8px 10px', fontWeight: 500 }}>Name</th>
                <th style={{ padding: '8px 10px', fontWeight: 500 }}>Category</th>
                <th style={{ padding: '8px 10px', fontWeight: 500, textAlign: 'right' }}>Live Value</th>
                <th style={{ padding: '8px 10px', fontWeight: 500, textAlign: 'right' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredCommands.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: 28, textAlign: 'center', color: 'var(--muted)' }}>
                    {customOnly && scopedCommands.length === 0 ? (
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                        <span>No custom commands yet for this vehicle.</span>
                        {onOpenBuilder && (
                          <button type="button" className="btn-primary-cream" onClick={onOpenBuilder}>
                            Create Custom Command
                          </button>
                        )}
                      </div>
                    ) : (
                      'No signals matched your search criteria.'
                    )}
                  </td>
                </tr>
              ) : (
                filteredCommands.map((cmd) => {
                  const isOnDashboard = activeWidgets.some(
                    (w) =>
                      w.signalId === cmd.id ||
                      cmd.id.endsWith(w.signalId.replace(/^[^_]+_/, ''))
                  );
                  const isInspected = inspectedCmd?.id === cmd.id;

                  return (
                    <tr
                      key={cmd.id}
                      onClick={() => setInspectedCmd(cmd)}
                      style={{
                        borderBottom: '1px solid var(--border)',
                        background: isInspected ? 'var(--accent-soft)' : 'transparent',
                        cursor: 'pointer',
                      }}
                    >
                      <td style={{ padding: '7px 10px' }} onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={selectedIds.has(cmd.id)}
                          onChange={() => toggleSelect(cmd.id)}
                          aria-label={`Select ${cmd.commandName}`}
                        />
                      </td>
                      <td style={{ padding: '7px 10px', fontWeight: 500 }}>
                        {cmd.commandName}
                      </td>
                      <td style={{ padding: '7px 10px' }}>
                        <span className="badge-pill" style={{ padding: '2px 7px', fontSize: 11 }}>
                          {cmd.category || 'General'}
                        </span>
                      </td>
                      <td className="mono tabular-nums" style={{ padding: '7px 10px', textAlign: 'right', color: values[cmd.id] !== undefined ? 'var(--accent)' : 'var(--muted)' }}>
                        {liveConv(cmd)}
                      </td>
                      <td style={{ padding: '7px 10px', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                        <div style={{ display: 'inline-flex', gap: 4 }}>
                          <button
                            type="button"
                            className={`btn-add-dashboard ${isOnDashboard ? 'btn-added' : ''}`}
                            style={{ minHeight: 26, padding: '2px 9px', fontSize: 11.5 }}
                            onClick={() =>
                              isOnDashboard
                                ? removeWidgetsBySignal(cmd.id)
                                : handleAddToDashboard(cmd.id, cmd)
                            }
                          >
                            {isOnDashboard ? (
                              <>
                                <Check size={12} strokeWidth={1.75} /> On Dash
                              </>
                            ) : (
                              <>
                                <LayoutGrid size={12} strokeWidth={1.5} /> + Dash
                              </>
                            )}
                          </button>
                          {cmd.isCustom && (
                            <button
                              type="button"
                              className="btn-danger-cream"
                              style={{ minHeight: 26, padding: '2px 6px' }}
                              onClick={() => {
                                if (window.confirm(`Delete custom command "${cmd.commandName}"?`)) {
                                  void deleteCommand(cmd.id);
                                }
                              }}
                              aria-label={`Delete ${cmd.commandName}`}
                            >
                              <Trash2 size={12} strokeWidth={1.5} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Signal Detail Side Panel */}
      {inspectedCmd && (
        <aside className="connection-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
            <div>
              <h4 style={{ fontSize: 14, fontWeight: 500 }}>{inspectedCmd.commandName}</h4>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>{inspectedCmd.category || 'General'}</div>
            </div>
            <button
              type="button"
              className="btn-secondary-cream"
              style={{ minHeight: 26, padding: '2px 6px' }}
              onClick={() => setInspectedCmd(null)}
              aria-label="Close signal details"
            >
              <X size={14} strokeWidth={1.5} />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <DetailTile label="Header" value={inspectedCmd.header} mono />
            <DetailTile label="Mode / PID" value={inspectedCmd.modePid} mono />
            <DetailTile label="Units" value={inspectedCmd.units || '—'} />
            <DetailTile
              label="Range"
              value={`${inspectedCmd.minVal} – ${inspectedCmd.maxVal}`}
              mono
            />
          </div>

          <div className="caps-item" style={{ padding: 10 }}>
            <div className="caps-label">Formula</div>
            <code className="mono" style={{ fontSize: 12, wordBreak: 'break-all' }}>
              {inspectedCmd.formula}
            </code>
          </div>

          <div className="caps-item" style={{ padding: 10 }}>
            <div className="caps-label">Live Value</div>
            <div className="mono tabular-nums" style={{ fontSize: 20, color: 'var(--accent)', marginTop: 2 }}>
              {liveConv(inspectedCmd)}
            </div>
          </div>

          {inspectedCmd.description && (
            <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
              {inspectedCmd.description}
            </div>
          )}

          <button
            type="button"
            className="btn-primary-cream"
            onClick={() => handleAddToDashboard(inspectedCmd.id, inspectedCmd)}
          >
            <LayoutGrid size={14} strokeWidth={1.5} /> Add to Dashboard
          </button>
        </aside>
      )}
    </div>
  );
};

const DetailTile: React.FC<{ label: string; value: string; mono?: boolean }> = ({
  label,
  value,
  mono,
}) => (
  <div className="caps-item" style={{ padding: 8 }}>
    <div style={{ fontSize: 11, color: 'var(--muted)' }}>{label}</div>
    <div className={mono ? 'mono tabular-nums' : ''} style={{ fontSize: 12.5, fontWeight: 500, marginTop: 2 }}>
      {value}
    </div>
  </div>
);
