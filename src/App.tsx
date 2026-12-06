import React, { useEffect, useState } from 'react';
import { VehicleProvider } from './context/VehicleContext';
import { WidgetProvider } from './context/WidgetContext';
import { AppNav, type NavTab } from './components/layout/AppNav';
import { CommandPalette } from './components/layout/CommandPalette';
import { TopHeader } from './components/layout/TopHeader';
import { DesktopDashboardView } from './components/dashboard/DesktopDashboardView';
import { CommandsView } from './components/commands/CommandsView';
import { ConnectionView } from './components/connection/ConnectionView';
import { CanMonitorView } from './components/monitor/CanMonitorView';
import { DiagnosticsView } from './components/diagnostics/DiagnosticsView';
import { ReplayView } from './components/replay/ReplayView';
import { SettingsView } from './components/settings/SettingsView';
import { HelpView } from './components/help/HelpView';
import { applyPlatformClass } from './services/platform';
import { useConnectionStore } from './stores/useConnectionStore';
import { useTelemetryStore } from './stores/useTelemetryStore';
import { useWorkspaceStore } from './stores/useWorkspaceStore';

export const AppContent: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const initConnection = useConnectionStore((s) => s.initListeners);
  const initTelemetry = useTelemetryStore((s) => s.initTelemetryListeners);
  const { theme, isFullscreenDash, setCommandPaletteOpen } = useWorkspaceStore();

  const isPopout =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('popout') === '1';

  useEffect(() => {
    applyPlatformClass();
    const unsubConn = initConnection();
    const unsubTel = initTelemetry();
    return () => {
      unsubConn();
      unsubTel();
    };
  }, [initConnection, initTelemetry]);

  useEffect(() => {
    const resolved =
      theme === 'system'
        ? window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : theme;
    if (resolved === 'light') {
      document.documentElement.removeAttribute('data-theme');
    } else {
      document.documentElement.setAttribute('data-theme', resolved);
    }
  }, [theme]);

  if (isPopout) {
    return (
      <main style={{ padding: 18, minHeight: '100vh', background: 'var(--bg)' }}>
        <DesktopDashboardView isPopout />
      </main>
    );
  }

  return (
    <div className="canopy-app-layout">
      {!isFullscreenDash && <AppNav activeTab={activeTab} onSelectTab={setActiveTab} />}

      <div className="canopy-main-wrapper">
        {!isFullscreenDash && (
          <TopHeader
            activeTab={activeTab}
            onNavigateToConnection={() => setActiveTab('ble')}
          />
        )}
        <main className="canopy-content-container">
          {activeTab === 'dashboard' && <DesktopDashboardView />}
          {activeTab === 'commands' && <CommandsView />}
          {activeTab === 'ble' && <ConnectionView onNavigateToHelp={() => setActiveTab('help')} />}
          {activeTab === 'monitor' && <CanMonitorView />}
          {activeTab === 'diagnostics' && <DiagnosticsView />}
          {activeTab === 'replay' && <ReplayView />}
          {activeTab === 'settings' && <SettingsView />}
          {activeTab === 'help' && <HelpView />}
        </main>
      </div>

      <CommandPalette onNavigate={(tab) => setActiveTab(tab as NavTab)} />
      {!isFullscreenDash && (
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          title="Command Palette (Ctrl+K)"
          style={{
            position: 'fixed',
            bottom: 14,
            right: 16,
            padding: '5px 12px',
            borderRadius: 999,
            border: '1px solid var(--track)',
            background: 'var(--card)',
            color: 'var(--muted)',
            fontSize: 11.5,
            cursor: 'pointer',
            boxShadow: 'var(--shadow-subtle)',
          }}
        >
          Ctrl+K
        </button>
      )}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <VehicleProvider>
      <WidgetProvider>
        <AppContent />
      </WidgetProvider>
    </VehicleProvider>
  );
};

export default App;
