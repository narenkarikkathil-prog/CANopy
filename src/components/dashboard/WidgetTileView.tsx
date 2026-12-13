import React from 'react';
import { IconCircleMinus } from '@tabler/icons-react';
import {
  GAUGE_ACCENT_COLORS,
  type OBDCommand,
  type PrecisionOption,
  type TelemetryPoint,
  type WidgetConfig,
} from '../../types/telemetry';
import { convertUnitValue } from '../../services/unitConversion';
import { useSettings } from '../../context/SettingsContext';

interface WidgetTileViewProps {
  widget: WidgetConfig;
  command?: OBDCommand;
  rawValue: number | null | undefined;
  rawHistory: TelemetryPoint[];
  isLive: boolean;
  lastUpdatedAt: number | null;
  isEditing: boolean;
  onTap: () => void;
  onRemove: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onDragStart: () => void;
  onDrop: () => void;
}

export function formatMetricValue(val: number | null, precision?: PrecisionOption): string {
  if (val === null || val === undefined || Number.isNaN(val)) return 'No data yet';
  switch (precision) {
    case 'dec0':
      return val.toFixed(0);
    case 'dec1':
      return val.toFixed(1);
    case 'dec2':
      return val.toFixed(2);
    case 'sig2':
      return Number(val.toPrecision(2)).toString();
    case 'sig3':
      return Number(val.toPrecision(3)).toString();
    case 'sig4':
      return Number(val.toPrecision(4)).toString();
    case 'auto':
    default:
      return Math.abs(val) >= 100 ? val.toFixed(0) : val.toFixed(1);
  }
}

function relativeTimeLabel(ts: number): string {
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ago`;
}

export const WidgetTileView: React.FC<WidgetTileViewProps> = ({
  widget,
  command,
  rawValue,
  rawHistory,
  isLive,
  lastUpdatedAt,
  isEditing,
  onTap,
  onRemove,
  onContextMenu,
  onDragStart,
  onDrop,
}) => {
  const { unitPreference, resolvedTheme } = useSettings();

  const converted = convertUnitValue(rawValue, command?.units, widget.unitOverride, unitPreference);
  const value = converted.value;
  const unitText = converted.unit;

  const accentEntry = GAUGE_ACCENT_COLORS[widget.accentColor || 'tan'] || GAUGE_ACCENT_COLORS.tan;
  const accentColor =
    resolvedTheme === 'dark' && accentEntry.darkHex ? accentEntry.darkHex : accentEntry.hex;

  const history = rawHistory.slice(-30).map((pt) => {
    const c = convertUnitValue(pt.value, command?.units, widget.unitOverride, unitPreference);
    return c.value ?? pt.value;
  });

  const isStale = value !== null && lastUpdatedAt !== null && (!isLive || Date.now() - lastUpdatedAt > 5000);

  const rawMin = command?.minVal ?? 0;
  const rawMax = command?.maxVal ?? 100;
  const minVal =
    widget.scaleMin !== undefined
      ? widget.scaleMin
      : (convertUnitValue(rawMin, command?.units, widget.unitOverride, unitPreference).value ?? rawMin);
  const convMax =
    widget.scaleMax !== undefined
      ? widget.scaleMax
      : (convertUnitValue(rawMax, command?.units, widget.unitOverride, unitPreference).value ?? rawMax);
  const maxVal = convMax > minVal ? convMax : minVal + 100;

  const progress = value !== null ? Math.max(0, Math.min(1, (value - minVal) / (maxVal - minVal))) : 0;
  const displayValue = formatMetricValue(value, widget.precision);

  // Gauge arc geometry (252 deg = 0.70 of circle)
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const arcLen = circumference * 0.7;
  const activeLen = arcLen * progress;

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
      onContextMenu={onContextMenu}
      onClick={() => {
        if (!isEditing) onTap();
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (!isEditing && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          onTap();
        }
      }}
      style={{
        backgroundColor: 'var(--card)',
        borderRadius: 16,
        padding: 16,
        minHeight: 152,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 8,
        border: '1px solid var(--border)',
        boxShadow: 'var(--shadow-card)',
        cursor: isEditing ? 'grab' : 'pointer',
        position: 'relative',
        textAlign: 'left',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 }}>
        <div
          style={{
            fontSize: 12,
            fontWeight: 500,
            color: 'var(--text-muted)',
            lineHeight: 1.3,
            display: '-webkit-box',
            WebkitLineClamp: 2,
            WebkitBoxOrient: 'vertical',
            overflow: 'hidden',
          }}
        >
          {command?.commandName || 'Unknown Signal'}
        </div>

        {isEditing && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            aria-label={`Remove ${command?.commandName || 'signal'}`}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--critical)',
              padding: 0,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <IconCircleMinus size={20} />
          </button>
        )}
      </div>

      {/* Body */}
      {widget.type === 'gauge' ? (
        <div
          style={{
            position: 'relative',
            height: 86,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <svg
            width={86}
            height={86}
            viewBox="0 0 86 86"
            style={{ transform: 'rotate(144deg)' }}
            aria-hidden="true"
          >
            <circle
              cx="43"
              cy="43"
              r={radius}
              fill="none"
              stroke="var(--track)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${arcLen} ${circumference}`}
            />
            <circle
              cx="43"
              cy="43"
              r={radius}
              fill="none"
              stroke={value === null ? 'var(--track)' : accentColor}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${activeLen} ${circumference}`}
              style={{ transition: 'stroke-dasharray 0.15s ease-out' }}
            />
          </svg>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              paddingTop: 4,
            }}
          >
            {value !== null ? (
              <>
                <span
                  className="tabular-nums"
                  style={{
                    fontSize: 20,
                    fontWeight: 600,
                    color: isStale ? 'var(--text-muted)' : 'var(--text-primary)',
                    lineHeight: 1.1,
                  }}
                >
                  {displayValue}
                </span>
                {unitText && (
                  <span style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
                    {unitText}
                  </span>
                )}
              </>
            ) : (
              <span style={{ fontSize: 11, color: 'var(--text-muted)', opacity: 0.75 }}>No data</span>
            )}
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {value !== null ? (
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
              <span
                className="tabular-nums"
                style={{
                  fontSize: 28,
                  fontWeight: 600,
                  color: isStale ? 'var(--text-muted)' : 'var(--text-primary)',
                  lineHeight: 1.1,
                }}
              >
                {displayValue}
              </span>
              {unitText && (
                <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{unitText}</span>
              )}
            </div>
          ) : (
            <span style={{ fontSize: 14, color: 'var(--text-muted)', opacity: 0.75 }}>
              No data yet
            </span>
          )}

          {isLive && history.length >= 2 && (
            <ThinSparkline values={history} color={accentColor} />
          )}
        </div>
      )}

      {isStale && lastUpdatedAt && (
        <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>
          Updated {relativeTimeLabel(lastUpdatedAt)}
        </div>
      )}
    </div>
  );
};

const ThinSparkline: React.FC<{ values: number[]; color: string }> = ({ values, color }) => {
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const span = Math.max(maxV - minV, 0.0001);
  const w = 120;
  const h = 24;

  const points = values
    .map((v, i) => {
      const x = (w * i) / (values.length - 1);
      const y = h * (1 - (v - minV) / span);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      style={{ width: '100%', height: 24, display: 'block' }}
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
};
