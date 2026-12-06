import React, { useEffect, useState } from 'react';
import { VehicleProvider } from './context/VehicleContext';
import { AppNav, type NavTab } from './features/layout/AppNav';
import { CommandPalette } from './features/layout/CommandPalette';
import { ToastHost } from './features/layout/ToastHost';
import { TopHeader } from './features/layout/TopHeader';
import { DesktopDashboardView } from './features/dashboard/DesktopDashboardView';
import { CommandsView } from './features/signals/CommandsView';
import { ConnectionView } from './features/connection/ConnectionView';
import { CanMonitorView } from './features/can-monitor/CanMonitorView';
import { DiagnosticsView } from './features/diagnostics/DiagnosticsView';
import { ReplayView } from './features/replay/ReplayView';
import { SettingsView } from './features/settings/SettingsView';
import { HelpView } from './features/help/HelpView';
import { applyPlatformClass } from './services/platform';
import { useConnectionStore } from './stores/useConnectionStore';
import { useTelemetryStore } from './stores/useTelemetryStore';
import { useWorkspaceStore } from './stores/useWorkspaceStore';

export const AppContent: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const initConnection = useConnectionStore((s) => s.initListeners);
  const initTelemetry = useTelemetryStore((s) => s.initTelemetryListeners);
  const { theme, isFullscreenDash } = useWorkspaceStore();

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
      <ToastHost />
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <VehicleProvider>
      <AppContent />
    </VehicleProvider>
  );
};

export default App;
