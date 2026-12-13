import React from 'react';
import {
  IconGauge,
  IconListDetails,
  IconDisc,
  IconAccessPoint,
  IconHelpCircle,
  IconDeviceDesktop,
  IconDeviceMobile,
} from '@tabler/icons-react';
import { CanopyLogo } from '../shared/CanopyLogo';
import { useSettings } from '../../context/SettingsContext';

export type NavTab = 'dashboard' | 'commands' | 'record' | 'connection' | 'help';

interface AppNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  isRecording?: boolean;
}

const TABS: Array<{ id: NavTab; label: string; Icon: typeof IconGauge }> = [
  { id: 'dashboard', label: 'Dashboard', Icon: IconGauge },
  { id: 'commands', label: 'Commands', Icon: IconListDetails },
  { id: 'record', label: 'Record', Icon: IconDisc },
  { id: 'connection', label: 'Connection', Icon: IconAccessPoint },
  { id: 'help', label: 'Help', Icon: IconHelpCircle },
];

export const AppNav: React.FC<AppNavProps> = ({ activeTab, onSelectTab, isRecording }) => {
  const { isDesktopLayout, setLayoutMode } = useSettings();

  if (isDesktopLayout) {
    return (
      <aside className="canopy-sidebar" aria-label="Primary navigation">
        <div className="canopy-sidebar-brand">
          <CanopyLogo size={38} />
          <div>
            <div style={{ fontSize: 17, fontWeight: 700, color: 'var(--text-primary)', lineHeight: 1.15 }}>
              CANopy
            </div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>OBD-II Telemetry</div>
          </div>
        </div>

        <nav className="canopy-sidebar-nav">
          {TABS.map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                onClick={() => onSelectTab(id)}
                className={`canopy-sidebar-item ${active ? 'is-active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                <Icon size={20} stroke={active ? 2.1 : 1.75} />
                <span style={{ flex: 1 }}>{label}</span>
                {id === 'record' && isRecording && (
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 999,
                      backgroundColor: 'var(--critical)',
                    }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div
          style={{
            marginTop: 12,
            paddingTop: 12,
            borderTop: '1px solid var(--border)',
          }}
        >
          <button
            onClick={() => setLayoutMode('mobile')}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              padding: '9px 12px',
              borderRadius: 10,
              border: '1px solid var(--border)',
              backgroundColor: 'var(--elevated)',
              color: 'var(--text-primary)',
              fontSize: 12,
              fontWeight: 500,
              cursor: 'pointer',
            }}
            title="Switch to iOS Mobile layout"
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <IconDeviceDesktop size={16} color="var(--accent)" />
              Desktop Mode
            </span>
            <span style={{ fontSize: 11, color: 'var(--accent)', fontWeight: 600 }}>iOS View</span>
          </button>
        </div>
      </aside>
    );
  }

  return (
    <nav className="canopy-tabbar" aria-label="Primary tabs">
      {TABS.map(({ id, label, Icon }) => {
        const active = activeTab === id;
        return (
          <button
            key={id}
            onClick={() => onSelectTab(id)}
            className={`canopy-tabbar-item ${active ? 'is-active' : ''}`}
            aria-current={active ? 'page' : undefined}
          >
            <div style={{ position: 'relative', display: 'inline-flex' }}>
              <Icon size={22} stroke={active ? 2.1 : 1.7} />
              {id === 'record' && isRecording && (
                <span
                  style={{
                    position: 'absolute',
                    top: -2,
                    right: -4,
                    width: 7,
                    height: 7,
                    borderRadius: 999,
                    backgroundColor: 'var(--critical)',
                  }}
                />
              )}
            </div>
            <span>{label}</span>
          </button>
        );
      })}
      <button
        onClick={() => setLayoutMode('desktop')}
        className="canopy-tabbar-item"
        title="Switch to Desktop Mode"
        aria-label="Switch to Desktop Mode"
        style={{ maxWidth: 54 }}
      >
        <IconDeviceMobile size={20} stroke={1.7} />
        <span>Desktop</span>
      </button>
    </nav>
  );
};
