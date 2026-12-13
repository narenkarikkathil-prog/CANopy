import React, { useState } from 'react';
import {
  GAUGE_ACCENT_COLORS,
  type GaugeAccent,
  type OBDCommand,
  type PrecisionOption,
  type TelemetryPoint,
  type WidgetConfig,
  type WidgetType,
} from '../../types/telemetry';
import {
  availableUnitOptions,
  convertUnitValue,
  resolveTargetUnit,
} from '../../services/unitConversion';
import { useSettings } from '../../context/SettingsContext';

interface WidgetDetailSheetProps {
  widget: WidgetConfig;
  command?: OBDCommand;
  liveValue: number | null | undefined;
  history: TelemetryPoint[];
  onSave: (updated: WidgetConfig) => void;
  onDelete: () => void;
  onClose: () => void;
}

const PRECISION_OPTIONS: Array<{ value: PrecisionOption; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'sig2', label: '2 Sig Figs' },
  { value: 'sig3', label: '3 Sig Figs' },
  { value: 'sig4', label: '4 Sig Figs' },
  { value: 'dec0', label: '0 Decimals' },
  { value: 'dec1', label: '1 Decimal' },
  { value: 'dec2', label: '2 Decimals' },
];

export const WidgetDetailSheet: React.FC<WidgetDetailSheetProps> = ({
  widget,
  command,
  liveValue,
  history,
  onSave,
  onDelete,
  onClose,
}) => {
  const { unitPreference, resolvedTheme } = useSettings();
  const [draft, setDraft] = useState<WidgetConfig>({ ...widget });

  const convLive = convertUnitValue(liveValue, command?.units, draft.unitOverride, unitPreference);
  const convHistory = history.slice(-80).map((pt) => {
    const c = convertUnitValue(pt.value, command?.units, draft.unitOverride, unitPreference);
    return { timestamp: pt.timestamp, value: c.value ?? pt.value };
  });

  const accentEntry = GAUGE_ACCENT_COLORS[draft.accentColor || 'tan'] || GAUGE_ACCENT_COLORS.tan;
  const accentColor =
    resolvedTheme === 'dark' && accentEntry.darkHex ? accentEntry.darkHex : accentEntry.hex;

  const unitOptions = availableUnitOptions(command?.units);
  const masterUnit = resolveTargetUnit(command?.units || '', null, unitPreference);

  return (
    <div className="ios-sheet-backdrop" onClick={onClose}>
      <div className="ios-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="ios-sheet-header">
          <button
            onClick={onClose}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--accent)',
              fontSize: 15,
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <div style={{ fontSize: 15, fontWeight: 600, textAlign: 'center', maxWidth: '60%' }}>
            {command?.commandName || 'Widget'}
          </div>
          <button
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--accent)',
              fontSize: 15,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Save
          </button>
        </div>

        <div className="ios-sheet-body">
          {command?.modePid && (
            <div className="ios-section-header" style={{ paddingTop: 0 }}>
              <span className="mono">{command.modePid}</span>
            </div>
          )}

          <div className="ios-card-group" style={{ padding: 16, marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 12 }}>
              <span className="tabular-nums" style={{ fontSize: 36, fontWeight: 600 }}>
                {convLive.value !== null ? convLive.value.toFixed(2) : '—'}
              </span>
              <span style={{ fontSize: 14, color: 'var(--text-muted)' }}>{convLive.unit}</span>
            </div>

            {convHistory.length >= 2 ? (
              <DetailChart values={convHistory.map((p) => p.value)} color={accentColor} />
            ) : (
              <div
                style={{
                  height: 120,
                  borderRadius: 10,
                  backgroundColor: 'var(--elevated)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 13,
                  color: 'var(--text-muted)',
                }}
              >
                Waiting for telemetry samples…
              </div>
            )}
          </div>

          <div className="ios-section-header">Appearance</div>
          <div className="ios-card-group" style={{ marginBottom: 20 }}>
            <div className="ios-row">
              <span style={{ fontSize: 15 }}>Style</span>
              <select
                value={draft.type}
                onChange={(e) => setDraft({ ...draft, type: e.target.value as WidgetType })}
                style={selectStyle}
              >
                <option value="lineGraph">Line Graph</option>
                <option value="gauge">Gauge</option>
              </select>
            </div>

            <div className="ios-row">
              <span style={{ fontSize: 15 }}>Accent</span>
              <select
                value={draft.accentColor || 'tan'}
                onChange={(e) => setDraft({ ...draft, accentColor: e.target.value as GaugeAccent })}
                style={selectStyle}
              >
                {(Object.keys(GAUGE_ACCENT_COLORS) as GaugeAccent[]).map((key) => (
                  <option key={key} value={key}>
                    {GAUGE_ACCENT_COLORS[key].name}
                  </option>
                ))}
              </select>
            </div>

            <div className="ios-row">
              <span style={{ fontSize: 15 }}>Precision</span>
              <select
                value={draft.precision || 'auto'}
                onChange={(e) =>
                  setDraft({ ...draft, precision: e.target.value as PrecisionOption })
                }
                style={selectStyle}
              >
                {PRECISION_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            {unitOptions && (
              <div className="ios-row">
                <span style={{ fontSize: 15 }}>Units</span>
                <select
                  value={draft.unitOverride || masterUnit}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      unitOverride: e.target.value === masterUnit ? null : e.target.value,
                    })
                  }
                  style={selectStyle}
                >
                  {unitOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt === masterUnit ? `${opt} (Master)` : opt}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="ios-card-group">
            <button
              onClick={() => {
                onDelete();
                onClose();
              }}
              style={{
                width: '100%',
                padding: '13px 16px',
                border: 'none',
                background: 'transparent',
                color: 'var(--critical)',
                fontSize: 15,
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'center',
              }}
            >
              Remove from Dashboard
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const selectStyle: React.CSSProperties = {
  border: 'none',
  background: 'transparent',
  color: 'var(--accent)',
  fontSize: 15,
  fontWeight: 500,
  cursor: 'pointer',
  outline: 'none',
};

const DetailChart: React.FC<{ values: number[]; color: string }> = ({ values, color }) => {
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const span = Math.max(maxV - minV, 0.0001);
  const w = 400;
  const h = 150;

  const coords = values.map((v, i) => {
    const x = (w * i) / (values.length - 1);
    const y = 10 + (h - 20) * (1 - (v - minV) / span);
    return { x, y };
  });

  const linePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPath = `M 0,${h} L ${coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' L ')} L ${w},${h} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 160, display: 'block' }}>
      <path d={areaPath} fill={color} fillOpacity={0.18} />
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={linePoints}
      />
    </svg>
  );
};
