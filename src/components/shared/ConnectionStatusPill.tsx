import React from 'react';
import type { BLEConnectionStatus } from '../../types/ble';

interface ConnectionStatusPillProps {
  status: BLEConnectionStatus;
  isSimulated: boolean;
  actualRateHz: number;
  onClick: () => void;
}

export const ConnectionStatusPill: React.FC<ConnectionStatusPillProps> = ({
  status,
  isSimulated,
  actualRateHz,
  onClick,
}) => {
  const dotColor =
    status === 'connected'
      ? 'var(--ok)'
      : status === 'connecting'
        ? 'var(--warning)'
        : 'var(--offline)';

  let labelText = 'Offline';
  if (status === 'connected') {
    const hz = actualRateHz >= 0.5 ? Math.round(actualRateHz) : 0;
    const prefix = isSimulated ? 'Sim' : 'Live';
    labelText = hz > 0 ? `${prefix} ${hz} Hz` : prefix;
  } else if (status === 'connecting') {
    labelText = 'Connecting';
  }

  return (
    <button
      onClick={onClick}
      aria-label={`Connection status: ${labelText}. Open connection settings.`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        padding: '6px 11px',
        minHeight: 34,
        borderRadius: 999,
        border: '1px solid var(--border)',
        backgroundColor: 'var(--elevated)',
        color: 'var(--text-primary)',
        fontSize: 12,
        fontWeight: 500,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }}
      className="tabular-nums"
    >
      <span
        style={{
          width: 7,
          height: 7,
          borderRadius: 999,
          backgroundColor: dotColor,
          flexShrink: 0,
        }}
      />
      <span>{labelText}</span>
    </button>
  );
};
