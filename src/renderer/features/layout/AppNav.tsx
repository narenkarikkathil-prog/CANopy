import React from 'react';
import {
  Bluetooth,
  Database,
  Gauge,
  HelpCircle,
  Pin,
  PinOff,
  Play,
  Radio,
  Settings,
  Stethoscope,
  type LucideIcon,
} from 'lucide-react';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';

export type NavTab =
  | 'dashboard'
  | 'stream'
  | 'ble'
  | 'commands'
  | 'diagnostics'
  | 'replay'
  | 'settings'
  | 'help';

interface AppNavProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
}

interface NavItemConfig {
  id: NavTab;
  label: string;
  icon: LucideIcon;
}

const NAV_ITEMS: NavItemConfig[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Gauge },
  { id: 'commands', label: 'Signals', icon: Database },
  { id: 'replay', label: 'Record & Replay', icon: Play },
  { id: 'ble', label: 'Connection', icon: Bluetooth },
  { id: 'diagnostics', label: 'Diagnostics', icon: Stethoscope },
  { id: 'stream', label: 'Developer', icon: Radio },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'help', label: 'Help', icon: HelpCircle },
];

export const AppNav: React.FC<AppNavProps> = ({ activeTab, onSelectTab }) => {
  const { sidebarPinned, toggleSidebarPinned } = useWorkspaceStore();

  return (
    <nav
      className={`canopy-nav ${sidebarPinned ? 'pinned' : ''}`}
      aria-label="Main Navigation"
    >
      <div className="nav-brand-row">
        <div className="nav-brand-left">
          <svg width="26" height="26" viewBox="0 0 32 32" aria-hidden="true" style={{ flexShrink: 0 }}>
            <rect width="32" height="32" rx="9" fill="#252321" stroke="rgba(255,255,255,0.1)" strokeWidth="1.2" />
            <path d="M8 21 C8 13.5 13.5 8.5 24 8.5 C24 16 19.5 21 12 21 Z" fill="#D9A55B" />
            <circle cx="16" cy="18" r="2.6" fill="#F4F1EC" />
            <path d="M16 18 L21 13" stroke="#F4F1EC" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <div className="nav-brand-text">
            <span className="brand-title">CANopy</span>
          </div>
        </div>
        <button
          type="button"
          className="nav-collapse-btn"
          onClick={toggleSidebarPinned}
          title={sidebarPinned ? 'Unpin sidebar' : 'Pin sidebar open'}
          aria-label={sidebarPinned ? 'Unpin sidebar' : 'Pin sidebar open'}
        >
          {sidebarPinned ? <PinOff size={15} strokeWidth={1.5} /> : <Pin size={15} strokeWidth={1.5} />}
        </button>
      </div>

      <div className="nav-items-container">
        {NAV_ITEMS.map((item) => {
          const isActive = activeTab === item.id;
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              type="button"
              className={`nav-item ${isActive ? 'active' : ''}`}
              onClick={() => onSelectTab(item.id)}
              title={item.label}
              aria-current={isActive ? 'page' : undefined}
            >
              <div className="nav-icon-wrapper">
                <Icon size={18} strokeWidth={1.5} />
              </div>
              <span className="nav-label">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
