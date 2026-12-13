import React from 'react';
import {
  IconCar,
  IconCircleCheckFilled,
  IconAlertTriangleFilled,
  IconAlertOctagonFilled,
} from '@tabler/icons-react';
import type { OBDCommand, WidgetConfig } from '../../types/telemetry';
import { convertUnitValue } from '../../services/unitConversion';
import { useSettings } from '../../context/SettingsContext';

export type TireCorner =
  | 'frontLeftTirePressure'
  | 'frontRightTirePressure'
  | 'rearLeftTirePressure'
  | 'rearRightTirePressure';

export const TIRE_CORNERS: Array<{ metric: TireCorner; shortLabel: string; name: string }> = [
  { metric: 'frontLeftTirePressure', shortLabel: 'FL', name: 'Front left' },
  { metric: 'frontRightTirePressure', shortLabel: 'FR', name: 'Front right' },
  { metric: 'rearLeftTirePressure', shortLabel: 'RL', name: 'Rear left' },
  { metric: 'rearRightTirePressure', shortLabel: 'RR', name: 'Rear right' },
];

export interface TireEntry {
  corner: TireCorner;
  widget: WidgetConfig;
  command?: OBDCommand;
}

interface TiresWidgetViewProps {
  items: TireEntry[];
  liveValues: Record<string, number | null>;
  onTapCorner: (widget: WidgetConfig) => void;
  onSplitIndividual: () => void;
}

function getTireStatus(rawVal: number | null | undefined) {
  if (rawVal === null || rawVal === undefined || Number.isNaN(rawVal)) {
    return { color: 'var(--offline)', Icon: null };
  }
  if (rawVal < 26) {
    return { color: 'var(--critical)', Icon: IconAlertOctagonFilled };
  }
  if (rawVal < 30 || rawVal > 48) {
    return { color: 'var(--warning)', Icon: IconAlertTriangleFilled };
  }
  return { color: 'var(--ok)', Icon: IconCircleCheckFilled };
}

export const TiresWidgetView: React.FC<TiresWidgetViewProps> = ({
  items,
  liveValues,
  onTapCorner,
  onSplitIndividual,
}) => {
  const { unitPreference } = useSettings();

  const renderCorner = (corner: TireCorner, shortLabel: string, align: 'left' | 'right') => {
    const entry = items.find((i) => i.corner === corner);
    if (!entry) {
      return (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: align === 'left' ? 'flex-start' : 'flex-end',
            minHeight: 44,
            justifyContent: 'center',
          }}
        >
          <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>
            {shortLabel}
          </span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', opacity: 0.5 }}>—</span>
        </div>
      );
    }

    const rawVal = liveValues[entry.widget.signalSourceId];
    const conv = convertUnitValue(
      rawVal,
      entry.command?.units || 'psi',
      entry.widget.unitOverride,
      unitPreference
    );
    const { color, Icon } = getTireStatus(rawVal);

    return (
      <button
        onClick={() => onTapCorner(entry.widget)}
        style={{
          border: 'none',
          background: 'transparent',
          padding: 0,
          minWidth: 44,
          minHeight: 44,
          display: 'flex',
          flexDirection: 'column',
          alignItems: align === 'left' ? 'flex-start' : 'flex-end',
          justifyContent: 'center',
          gap: 2,
          cursor: 'pointer',
          textAlign: align,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>
            {shortLabel}
          </span>
          {Icon && <Icon size={12} color={color} />}
        </div>
        {conv.value !== null ? (
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 2 }}>
            <span
              className="tabular-nums"
              style={{ fontSize: 20, fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.1 }}
            >
              {conv.value.toFixed(1)}
            </span>
            {conv.unit && (
              <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>{conv.unit}</span>
            )}
          </div>
        ) : (
          <span style={{ fontSize: 12, color: 'var(--text-muted)', opacity: 0.75 }}>No data</span>
        )}
      </button>
    );
  };

  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        onSplitIndividual();
      }}
      style={{
        backgroundColor: 'var(--card)',
        borderRadius: 16,
        padding: 16,
        border: '1px solid var(--border)',
        boxShadow: 'var(--shadow-card)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 600 }}>
          <IconCar size={18} />
          <span>Tires</span>
        </div>
        <button
          onClick={onSplitIndividual}
          style={{
            border: 'none',
            background: 'transparent',
            color: 'var(--text-muted)',
            fontSize: 11,
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          Split Tiles
        </button>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          padding: '4px 0',
        }}
      >
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {renderCorner('frontLeftTirePressure', 'FL', 'left')}
          {renderCorner('rearLeftTirePressure', 'RL', 'left')}
        </div>

        {/* Top-down car outline SVG */}
        <svg width="58" height="104" viewBox="0 0 58 104" aria-hidden="true">
          <rect x="0" y="14" width="6" height="18" rx="3" fill="var(--text-muted)" opacity="0.6" />
          <rect x="52" y="14" width="6" height="18" rx="3" fill="var(--text-muted)" opacity="0.6" />
          <rect x="0" y="72" width="6" height="18" rx="3" fill="var(--text-muted)" opacity="0.6" />
          <rect x="52" y="72" width="6" height="18" rx="3" fill="var(--text-muted)" opacity="0.6" />
          <rect
            x="6"
            y="2"
            width="46"
            height="100"
            rx="16"
            fill="var(--elevated)"
            stroke="var(--track)"
            strokeWidth="1.5"
          />
          <rect x="15" y="24" width="28" height="16" rx="6" fill="var(--track)" />
          <rect x="16" y="58" width="26" height="12" rx="5" fill="var(--track)" />
        </svg>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {renderCorner('frontRightTirePressure', 'FR', 'right')}
          {renderCorner('rearRightTirePressure', 'RR', 'right')}
        </div>
      </div>
    </div>
  );
};
