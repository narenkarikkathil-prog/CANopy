import React, { useState } from 'react';
import { Cpu, X } from 'lucide-react';
import { useConnectionStore } from '../../stores/useConnectionStore';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';

interface OnboardingTourProps {
  onStartSimulatorLive: () => void;
}

export const OnboardingTour: React.FC<OnboardingTourProps> = ({ onStartSimulatorLive }) => {
  const connState = useConnectionStore((s) => s.state);
  const connect = useConnectionStore((s) => s.connect);
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [dismissed, setDismissed] = useState(
    () => localStorage.getItem('canopy_onboarding_done') === '1'
  );
  const [busy, setBusy] = useState(false);

  if (dismissed || connState === 'connected') return null;

  const dismiss = () => {
    localStorage.setItem('canopy_onboarding_done', '1');
    setDismissed(true);
  };

  const handleTrySimulator = async () => {
    setBusy(true);
    try {
      await connect({
        device: {
          id: 'sim:stn2255',
          name: 'CANopy Simulator (OBDLink MX+ / STN2255)',
          transport: 'simulator',
          friendlyDetail: 'Virtual 500 kbps CAN • STN2255 profile',
        },
      });
      dismiss();
      onStartSimulatorLive();
      pushToast('Connected to CANopy Simulator', 'success');
    } catch {
      pushToast('Could not start simulator', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="connection-card"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
        padding: '12px 16px',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ fontSize: 13.5, fontWeight: 500 }}>
          No adapter connected — get started in 3 steps
        </div>
        <div style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', gap: 14, flexWrap: 'wrap' }}>
          <span>1. Connect an OBD-II adapter (or Simulator)</span>
          <span>2. Click Start Live on Dashboard</span>
          <span>3. Double-click any widget to customize units &amp; zones</span>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button
          type="button"
          className="btn-primary-cream"
          disabled={busy}
          onClick={() => void handleTrySimulator()}
        >
          <Cpu size={14} strokeWidth={1.5} />
          {busy ? 'Starting…' : 'Try Simulator'}
        </button>
        <button
          type="button"
          className="btn-secondary-cream"
          style={{ padding: '4px 8px' }}
          onClick={dismiss}
          aria-label="Dismiss onboarding"
        >
          <X size={14} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
};
