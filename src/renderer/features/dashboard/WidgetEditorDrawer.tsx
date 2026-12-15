import React, { useEffect, useState } from 'react';
import { Bell, Copy, RotateCcw, Trash2, X } from 'lucide-react';
import type { SignalDefinition } from '../../../shared/types';
import {
  getCompatibleUnits,
  type PrecisionSpec,
  type UnitCategory,
} from '../../../shared/unitConverter';
import { getSignalValueType } from '../../services/signalFormat';
import { useTelemetryStore, type HistoryPoint } from '../../stores/useTelemetryStore';
import {
  useWorkspaceStore,
  type DesktopWidget,
  type DesktopWidgetType,
  type WidgetThreshold,
} from '../../stores/useWorkspaceStore';
import { WidgetRenderer } from './WidgetRenderer';

interface WidgetEditorDrawerProps {
  allSignals: SignalDefinition[];
  resolveSignal: (id: string) => SignalDefinition | undefined;
  values: Record<string, number>;
  history: Record<string, HistoryPoint[]>;
  unitSystem: 'metric' | 'imperial';
  customCategoryUnits: Partial<Record<UnitCategory, string>>;
  signalUnitOverrides: Record<string, string>;
  isPolling: boolean;
}

const ACCENT_PALETTE = [
  { label: 'Auto', value: 'auto' },
  { label: 'Amber', value: '#D9A55B' },
  { label: 'Emerald', value: '#34D399' },
  { label: 'Coral', value: '#F87171' },
  { label: 'Violet', value: '#A78BFA' },
  { label: 'Rose', value: '#FB7185' },
  { label: 'Sand', value: '#E7C99E' },
  { label: 'Slate', value: '#94A3B8' },
];

const ALL_STYLES: Array<{ id: DesktopWidgetType; label: string; allowBool?: boolean }> = [
  { id: 'numeric', label: 'Big Number', allowBool: false },
  { id: 'gauge', label: 'Arc Gauge', allowBool: false },
  { id: 'socRing', label: 'Battery / SOC Ring', allowBool: false },
  { id: 'bar', label: 'Progress Bar', allowBool: false },
  { id: 'sparkline', label: 'Sparkline Card', allowBool: false },
  { id: 'lineGraph', label: 'Line Chart (uPlot)', allowBool: false },
  { id: 'stats', label: 'Min / Max / Avg', allowBool: false },
  { id: 'status', label: 'Status Pill', allowBool: true },
  { id: 'table', label: 'Multi-Signal Table', allowBool: true },
];

export const WidgetEditorDrawer: React.FC<WidgetEditorDrawerProps> = ({
  allSignals,
  resolveSignal,
  values,
  history,
  unitSystem,
  customCategoryUnits,
  signalUnitOverrides,
  isPolling,
}) => {
  const {
    layouts,
    activeLayoutId,
    editingWidgetId,
    closeWidgetEditor,
    updateWidget,
    duplicateWidget,
    removeWidget,
    resetWidgetDefaults,
    pushToast,
  } = useWorkspaceStore();
  const addAlertRule = useTelemetryStore((s) => s.addAlertRule);

  const activeLayout = layouts.find((l) => l.id === activeLayoutId) ?? layouts[0];
  const original = activeLayout?.widgets.find((w) => w.id === editingWidgetId) ?? null;

  const [draft, setDraft] = useState<DesktopWidget | null>(null);
  const [section, setSection] = useState<'general' | 'units' | 'zones' | 'display'>('general');
  const [valueMapText, setValueMapText] = useState('');

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      if (original) {
        setDraft(JSON.parse(JSON.stringify(original)) as DesktopWidget);
        setValueMapText(
          original.valueMap
            ? Object.entries(original.valueMap)
                .map(([k, v]) => `${k}=${v}`)
                .join('\n')
            : ''
        );
        setSection('general');
      } else {
        setDraft(null);
      }
    });
    return () => {
      active = false;
    };
  }, [original]);

  useEffect(() => {
    if (!editingWidgetId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeWidgetEditor();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingWidgetId, closeWidgetEditor]);

  if (!editingWidgetId || !draft) return null;

  const boundSig = resolveSignal(draft.signalId);
  const sigValType = getSignalValueType(boundSig);
  const compatibleUnits = boundSig ? getCompatibleUnits(boundSig.units) : [];
  const filteredStyles = ALL_STYLES.filter((s) =>
    sigValType === 'boolean' || sigValType === 'enum' ? s.allowBool : true
  );

  const handleSave = () => {
    const parsedMap: Record<string, string> = {};
    for (const line of valueMapText.split('\n')) {
      const idx = line.indexOf('=');
      if (idx > 0) {
        parsedMap[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
      }
    }
    updateWidget(draft.id, {
      ...draft,
      valueMap: Object.keys(parsedMap).length > 0 ? parsedMap : undefined,
    });
    pushToast('Widget updated', 'success');
    closeWidgetEditor();
  };

  const addThreshold = () => {
    const next: WidgetThreshold = {
      id: `th-${Date.now()}`,
      op: '<',
      min: 20,
      color: 'amber',
    };
    setDraft({ ...draft, thresholds: [...(draft.thresholds ?? []), next] });
  };

  const handleCreateAlarmFromWidget = async () => {
    if (!boundSig) return;
    const firstThresh = draft.thresholds?.[0];
    await addAlertRule({
      id: `alert-${crypto.randomUUID()}`,
      signalId: boundSig.id,
      signalName: boundSig.commandName,
      operator: firstThresh?.op === '<' || firstThresh?.op === '<=' || firstThresh?.op === '>' || firstThresh?.op === '>=' ? firstThresh.op : '>',
      threshold: firstThresh?.min ?? boundSig.maxVal,
      soundEnabled: true,
      enabled: true,
    });
    pushToast(`Created alarm rule for ${boundSig.commandName}`, 'success');
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.45)',
        zIndex: 1000,
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={closeWidgetEditor}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Widget Editor"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 440,
          maxWidth: '94vw',
          height: '100vh',
          background: 'var(--card)',
          borderLeft: '1px solid var(--border-strong)',
          display: 'flex',
          flexDirection: 'column',
          padding: 18,
          gap: 14,
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
          <div>
            <h2 style={{ fontSize: 16, fontWeight: 500 }}>Edit Widget</h2>
            <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              {boundSig?.commandName ?? draft.signalId}
            </div>
          </div>
          <button type="button" className="btn-secondary-cream" style={{ padding: '4px 8px' }} onClick={closeWidgetEditor}>
            <X size={15} strokeWidth={1.5} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14, paddingRight: 2 }}>
        {/* Live Preview */}
        <div
          style={{
            padding: 14,
            background: 'var(--bg)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius)',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            flexShrink: 0,
          }}
        >
          <div style={{ fontSize: 11, color: 'var(--muted)' }}>Live preview</div>
          <div>
            <WidgetRenderer
              widget={draft}
              resolveSignal={resolveSignal}
              allSignals={allSignals}
              values={values}
              history={history}
              unitSystem={unitSystem}
              customCategoryUnits={customCategoryUnits}
              signalUnitOverrides={signalUnitOverrides}
              isPolling={isPolling}
            />
          </div>
        </div>

        {/* Section Tabs */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(
            [
              ['general', 'General'],
              ['units', 'Units & Format'],
              ['zones', 'Scale & Zones'],
              ['display', 'Chart & Display'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={section === id ? 'btn-primary-cream' : 'btn-secondary-cream'}
              style={{ minHeight: 28, padding: '4px 10px', fontSize: 12 }}
              onClick={() => setSection(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Tab Contents */}
        {section === 'general' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
              Title
              <input
                type="text"
                className="styled-input"
                value={draft.title ?? ''}
                placeholder={boundSig?.commandName ?? 'Widget title'}
                onChange={(e) => setDraft({ ...draft, title: e.target.value || undefined })}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
              Description (optional)
              <input
                type="text"
                className="styled-input"
                value={draft.description ?? ''}
                placeholder="Notes or context"
                onChange={(e) => setDraft({ ...draft, description: e.target.value || undefined })}
              />
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
              Signal Binding
              <select
                className="styled-select"
                value={draft.signalId}
                onChange={(e) => setDraft({ ...draft, signalId: e.target.value })}
              >
                {allSignals.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.commandName} ({s.modePid})
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
              Style
              <select
                className="styled-select"
                value={draft.type}
                onChange={(e) => setDraft({ ...draft, type: e.target.value as DesktopWidgetType })}
              >
                {filteredStyles.map((st) => (
                  <option key={st.id} value={st.id}>
                    {st.label}
                  </option>
                ))}
              </select>
            </label>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--muted)' }}>
              <span>Accent Color</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {ACCENT_PALETTE.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    onClick={() => setDraft({ ...draft, accentColor: c.value })}
                    title={c.label}
                    style={{
                      minHeight: 26,
                      padding: '2px 8px',
                      fontSize: 11,
                      borderColor:
                        (draft.accentColor ?? 'auto') === c.value ? 'var(--accent)' : 'var(--border)',
                    }}
                  >
                    {c.value !== 'auto' && (
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: '50%',
                          background: c.value,
                          display: 'inline-block',
                        }}
                      />
                    )}
                    {c.label}
                  </button>
                ))}
                <input
                  type="color"
                  aria-label="Custom accent color"
                  value={
                    draft.accentColor && draft.accentColor.startsWith('#')
                      ? draft.accentColor
                      : '#D9A55B'
                  }
                  onChange={(e) => setDraft({ ...draft, accentColor: e.target.value })}
                  style={{ width: 28, height: 26, border: 'none', background: 'transparent', cursor: 'pointer' }}
                />
              </div>
            </div>

            {draft.type === 'table' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--muted)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Included Channels ({(draft.extraSignalIds ?? []).length} selected)</span>
                </div>
                <div
                  style={{
                    maxHeight: 190,
                    overflowY: 'auto',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-sm)',
                    padding: 6,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                    background: 'var(--bg)',
                  }}
                >
                  {allSignals.slice(0, 60).map((s) => {
                    const currentIds = draft.extraSignalIds ?? [];
                    const checked = currentIds.includes(s.id);
                    return (
                      <label
                        key={s.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          padding: '3px 6px',
                          borderRadius: 6,
                          cursor: 'pointer',
                          color: checked ? 'var(--text)' : 'var(--muted)',
                          background: checked ? 'var(--accent-soft)' : 'transparent',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const nextIds = checked
                              ? currentIds.filter((id) => id !== s.id)
                              : [...currentIds, s.id];
                            setDraft({ ...draft, extraSignalIds: nextIds });
                          }}
                        />
                        <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {s.commandName}
                        </span>
                        <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
                          {s.units}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {section === 'units' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
              Display Unit
              <select
                className="styled-select"
                value={draft.unitOverride ?? 'follow'}
                onChange={(e) => setDraft({ ...draft, unitOverride: e.target.value })}
              >
                <option value="follow">Follow global setting</option>
                {compatibleUnits.map((u) => (
                  <option key={u.symbol} value={u.symbol}>
                    {u.label}
                  </option>
                ))}
              </select>
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
              Precision Mode
              <select
                className="styled-select"
                value={draft.precision?.mode ?? 'auto'}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    precision: {
                      ...draft.precision,
                      mode: e.target.value as PrecisionSpec['mode'],
                    },
                  })
                }
              >
                <option value="auto">Auto</option>
                <option value="fixed">Fixed Decimal Places (0–6)</option>
                <option value="sigfig">Significant Figures (1–8)</option>
                <option value="scientific">Scientific Notation</option>
              </select>
            </label>

            {(draft.precision?.mode === 'fixed' || draft.precision?.mode === 'scientific') && (
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
                Decimal Places (0–6)
                <input
                  type="number"
                  min={0}
                  max={6}
                  className="styled-input mono"
                  value={draft.precision?.decimals ?? 1}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      precision: {
                        ...draft.precision!,
                        decimals: Math.max(0, Math.min(6, Number(e.target.value) || 0)),
                      },
                    })
                  }
                />
              </label>
            )}

            {draft.precision?.mode === 'sigfig' && (
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
                Significant Figures (1–8)
                <input
                  type="number"
                  min={1}
                  max={8}
                  className="styled-input mono"
                  value={draft.precision?.sigFigs ?? 3}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      precision: {
                        ...draft.precision!,
                        sigFigs: Math.max(1, Math.min(8, Number(e.target.value) || 3)),
                      },
                    })
                  }
                />
              </label>
            )}

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={Boolean(draft.precision?.thousandsSeparator)}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    precision: {
                      mode: draft.precision?.mode ?? 'auto',
                      ...draft.precision,
                      thousandsSeparator: e.target.checked,
                    },
                  })
                }
              />
              Thousands separator (e.g. 12,345.6)
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={Boolean(draft.precision?.trimTrailingZeros)}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    precision: {
                      mode: draft.precision?.mode ?? 'auto',
                      ...draft.precision,
                      trimTrailingZeros: e.target.checked,
                    },
                  })
                }
              />
              Trim trailing zeros
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
              Sign Display
              <select
                className="styled-select"
                value={draft.precision?.signDisplay ?? 'auto'}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    precision: {
                      mode: draft.precision?.mode ?? 'auto',
                      ...draft.precision,
                      signDisplay: e.target.value as PrecisionSpec['signDisplay'],
                    },
                  })
                }
              >
                <option value="auto">Auto (− only)</option>
                <option value="always">Always (+ / −)</option>
                <option value="never">Never</option>
              </select>
            </label>
          </div>
        )}

        {section === 'zones' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={draft.range?.auto ?? true}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    range: { ...draft.range, auto: e.target.checked },
                  })
                }
              />
              Auto range from signal metadata
            </label>

            {!(draft.range?.auto ?? true) && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
                  Min
                  <input
                    type="number"
                    className="styled-input mono"
                    value={draft.range?.min ?? draft.min ?? 0}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        range: { ...draft.range!, min: Number(e.target.value) },
                      })
                    }
                  />
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
                  Max
                  <input
                    type="number"
                    className="styled-input mono"
                    value={draft.range?.max ?? draft.max ?? 100}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        range: { ...draft.range!, max: Number(e.target.value) },
                      })
                    }
                  />
                </label>
              </div>
            )}

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={Boolean(draft.range?.clamp)}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    range: { auto: draft.range?.auto ?? true, ...draft.range, clamp: e.target.checked },
                  })
                }
              />
              Clamp displayed value to range
            </label>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>Color Zones / Thresholds</span>
                <button type="button" className="btn-secondary-cream" style={{ minHeight: 26, padding: '2px 8px', fontSize: 11.5 }} onClick={addThreshold}>
                  + Zone
                </button>
              </div>
              {(draft.thresholds ?? []).map((t, idx) => (
                <div key={t.id} style={{ display: 'grid', gridTemplateColumns: '80px 1fr 84px 28px', gap: 6, alignItems: 'center' }}>
                  <select
                    className="styled-select"
                    value={t.op}
                    onChange={(e) => {
                      const next = [...(draft.thresholds ?? [])];
                      next[idx] = { ...t, op: e.target.value as WidgetThreshold['op'] };
                      setDraft({ ...draft, thresholds: next });
                    }}
                  >
                    <option value="<">&lt;</option>
                    <option value="<=">&lt;=</option>
                    <option value=">">&gt;</option>
                    <option value=">=">&gt;=</option>
                    <option value="between">between</option>
                  </select>
                  <input
                    type="number"
                    className="styled-input mono"
                    value={t.min ?? 0}
                    onChange={(e) => {
                      const next = [...(draft.thresholds ?? [])];
                      next[idx] = { ...t, min: Number(e.target.value) };
                      setDraft({ ...draft, thresholds: next });
                    }}
                  />
                  <select
                    className="styled-select"
                    value={t.color}
                    onChange={(e) => {
                      const next = [...(draft.thresholds ?? [])];
                      next[idx] = { ...t, color: e.target.value as WidgetThreshold['color'] };
                      setDraft({ ...draft, thresholds: next });
                    }}
                  >
                    <option value="green">Green</option>
                    <option value="amber">Amber</option>
                    <option value="red">Red</option>
                  </select>
                  <button
                    type="button"
                    className="btn-danger-cream"
                    style={{ padding: 4 }}
                    onClick={() =>
                      setDraft({
                        ...draft,
                        thresholds: (draft.thresholds ?? []).filter((x) => x.id !== t.id),
                      })
                    }
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))}
              <button type="button" className="btn-secondary-cream" onClick={() => void handleCreateAlarmFromWidget()}>
                <Bell size={13} strokeWidth={1.5} /> Create Alarm Rule from Signal
              </button>
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
              Display Smoothing (raw CSV stays unsmoothed)
              <select
                className="styled-select"
                value={draft.smoothing?.mode ?? 'none'}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    smoothing: {
                      ...draft.smoothing,
                      mode: e.target.value as 'none' | 'sma' | 'ema',
                    },
                  })
                }
              >
                <option value="none">None (Raw)</option>
                <option value="sma">Moving Average (SMA)</option>
                <option value="ema">Exponential Moving Average (EMA)</option>
              </select>
            </label>
          </div>
        )}

        {section === 'display' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={draft.display?.showLabel ?? true}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    display: {
                      showUnit: draft.display?.showUnit ?? true,
                      showSparkline: draft.display?.showSparkline ?? false,
                      showLastUpdated: draft.display?.showLastUpdated ?? false,
                      staleAfterSec: draft.display?.staleAfterSec ?? 0,
                      showLabel: e.target.checked,
                    },
                  })
                }
              />
              Show widget label
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={draft.display?.showUnit ?? true}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    display: {
                      showLabel: draft.display?.showLabel ?? true,
                      showSparkline: draft.display?.showSparkline ?? false,
                      showLastUpdated: draft.display?.showLastUpdated ?? false,
                      staleAfterSec: draft.display?.staleAfterSec ?? 0,
                      showUnit: e.target.checked,
                    },
                  })
                }
              />
              Show unit
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={draft.display?.showSparkline ?? false}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    display: {
                      showLabel: draft.display?.showLabel ?? true,
                      showUnit: draft.display?.showUnit ?? true,
                      showLastUpdated: draft.display?.showLastUpdated ?? false,
                      staleAfterSec: draft.display?.staleAfterSec ?? 0,
                      showSparkline: e.target.checked,
                    },
                  })
                }
              />
              Show inline sparkline
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <input
                type="checkbox"
                checked={draft.display?.showLastUpdated ?? false}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    display: {
                      showLabel: draft.display?.showLabel ?? true,
                      showUnit: draft.display?.showUnit ?? true,
                      showSparkline: draft.display?.showSparkline ?? false,
                      staleAfterSec: draft.display?.staleAfterSec ?? 0,
                      showLastUpdated: e.target.checked,
                    },
                  })
                }
              />
              Show last-updated timestamp
            </label>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
              Stale-data dimming after (seconds, 0 = off)
              <input
                type="number"
                min={0}
                max={300}
                className="styled-input mono"
                value={draft.display?.staleAfterSec ?? 0}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    display: {
                      showLabel: draft.display?.showLabel ?? true,
                      showUnit: draft.display?.showUnit ?? true,
                      showSparkline: draft.display?.showSparkline ?? false,
                      showLastUpdated: draft.display?.showLastUpdated ?? false,
                      staleAfterSec: Math.max(0, Number(e.target.value) || 0),
                    },
                  })
                }
              />
            </label>

            {draft.type === 'lineGraph' && (
              <>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                  <input
                    type="checkbox"
                    checked={draft.chart?.showGrid ?? true}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        chart: {
                          windowSec: draft.chart?.windowSec ?? 30,
                          showMinMax: draft.chart?.showMinMax ?? true,
                          fillArea: draft.chart?.fillArea ?? true,
                          interpolation: draft.chart?.interpolation ?? 'linear',
                          yAxisAuto: draft.chart?.yAxisAuto ?? true,
                          showGrid: e.target.checked,
                        },
                      })
                    }
                  />
                  Show chart grid
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                  <input
                    type="checkbox"
                    checked={draft.chart?.fillArea ?? true}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        chart: {
                          windowSec: draft.chart?.windowSec ?? 30,
                          showGrid: draft.chart?.showGrid ?? true,
                          showMinMax: draft.chart?.showMinMax ?? true,
                          interpolation: draft.chart?.interpolation ?? 'linear',
                          yAxisAuto: draft.chart?.yAxisAuto ?? true,
                          fillArea: e.target.checked,
                        },
                      })
                    }
                  />
                  Fill area under curve
                </label>
              </>
            )}

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
              Enum / Boolean Value Map (one per line, e.g. 0=Released)
              <textarea
                rows={3}
                className="styled-input mono"
                style={{ height: 'auto', padding: 8 }}
                value={valueMapText}
                onChange={(e) => setValueMapText(e.target.value)}
                placeholder={'0=Released\n1=Pressed'}
              />
            </label>
          </div>
        )}

        </div>

        {/* Footer Actions */}
        <div
          style={{
            flexShrink: 0,
            paddingTop: 12,
            borderTop: '1px solid var(--border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="btn-secondary-cream"
              title="Reset widget to defaults"
              onClick={() => {
                resetWidgetDefaults(draft.id);
                closeWidgetEditor();
              }}
            >
              <RotateCcw size={13} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              className="btn-secondary-cream"
              title="Duplicate widget"
              onClick={() => {
                duplicateWidget(draft.id);
                closeWidgetEditor();
              }}
            >
              <Copy size={13} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              className="btn-danger-cream"
              title="Remove widget"
              onClick={() => {
                removeWidget(draft.id);
                closeWidgetEditor();
              }}
            >
              <Trash2 size={13} strokeWidth={1.5} />
            </button>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn-secondary-cream" onClick={closeWidgetEditor}>
              Cancel
            </button>
            <button type="button" className="btn-primary-cream" onClick={handleSave}>
              Save
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
