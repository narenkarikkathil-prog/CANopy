import React, { useState } from 'react';
import { IconGauge, IconListDetails, IconWifi, IconRecordMail } from '@tabler/icons-react';

interface OnboardingTutorialModalProps {
  onComplete: () => void;
}

const STEPS = [
  {
    title: 'Live Telemetry Grid',
    subtitle:
      'Monitor up to 8 compact gauges, big numbers, and sparklines. Tap any tile for details, right-click to customize, or drag to reorder.',
    accent: 'var(--accent)',
    Icon: IconGauge,
  },
  {
    title: 'OBDb Signals & Custom PIDs',
    subtitle:
      'Search built-in vehicle signalsets, build custom math-formula PIDs, or import 8-column CSV files with a single tap to pin to your dashboard.',
    accent: 'var(--ok)',
    Icon: IconListDetails,
  },
  {
    title: 'Adapters & Demo Mode',
    subtitle:
      'Connect wirelessly to any Bluetooth Low Energy (BLE) OBD-II adapter—plus BT Classic & USB in Desktop mode—or toggle Simulate Adapter indoors.',
    accent: 'var(--warning)',
    Icon: IconWifi,
  },
  {
    title: 'CSV Telemetry Logging',
    subtitle:
      'Open the Record tab to choose any signals, capture millisecond-timestamped telemetry, and export a clean CSV file.',
    accent: 'var(--critical)',
    Icon: IconRecordMail,
  },
];

export const OnboardingTutorialModal: React.FC<OnboardingTutorialModalProps> = ({
  onComplete,
}) => {
  const [page, setPage] = useState(0);
  const step = STEPS[page];
  const StepIcon = step.Icon;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 90,
        backgroundColor: 'var(--bg)',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '24px',
        paddingTop: 'max(24px, env(safe-area-inset-top))',
        paddingBottom: 'max(28px, env(safe-area-inset-bottom))',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'flex-end', maxWidth: 520, width: '100%', margin: '0 auto' }}>
        <button
          onClick={onComplete}
          style={{
            border: 'none',
            background: 'transparent',
            color: 'var(--text-muted)',
            fontSize: 15,
            fontWeight: 500,
            minHeight: 44,
            minWidth: 44,
            cursor: 'pointer',
          }}
        >
          Skip
        </button>
      </div>

      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          maxWidth: 420,
          margin: '0 auto',
          gap: 20,
        }}
      >
        <div
          style={{
            width: 112,
            height: 112,
            borderRadius: 999,
            backgroundColor: 'var(--elevated)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: step.accent,
          }}
        >
          <StepIcon size={48} stroke={1.75} />
        </div>

        <h2
          style={{
            margin: 0,
            fontSize: 28,
            fontWeight: 600,
            color: 'var(--text-primary)',
            lineHeight: 1.2,
          }}
        >
          {step.title}
        </h2>

        <p
          style={{
            margin: 0,
            fontSize: 16,
            lineHeight: 1.5,
            color: 'var(--text-muted)',
          }}
        >
          {step.subtitle}
        </p>

        {/* Page dots */}
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          {STEPS.map((_, i) => (
            <button
              key={i}
              aria-label={`Step ${i + 1}`}
              onClick={() => setPage(i)}
              style={{
                width: i === page ? 20 : 8,
                height: 8,
                borderRadius: 999,
                border: 'none',
                padding: 0,
                backgroundColor: i === page ? 'var(--accent)' : 'var(--track)',
                transition: 'width 0.2s ease, background-color 0.2s ease',
                cursor: 'pointer',
              }}
            />
          ))}
        </div>
      </div>

      <div style={{ maxWidth: 420, width: '100%', margin: '0 auto' }}>
        <button
          onClick={() => {
            if (page < STEPS.length - 1) {
              setPage(page + 1);
            } else {
              onComplete();
            }
          }}
          style={{
            width: '100%',
            height: 52,
            borderRadius: 12,
            border: 'none',
            backgroundColor: 'var(--accent)',
            color: 'var(--accent-fg)',
            fontSize: 16,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {page < STEPS.length - 1 ? 'Next' : 'Get Started'}
        </button>
      </div>
    </div>
  );
};
