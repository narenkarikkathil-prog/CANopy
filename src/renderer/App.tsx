import React, { Suspense, lazy, useEffect, useState } from 'react';
import { VehicleProvider, useVehicle } from './context/VehicleContext';
import { VEHICLE_DEFINITIONS } from './data/defaultVehicles';
import { AppNav, type NavTab } from './features/layout/AppNav';
import { AtConsoleDrawer } from './features/layout/AtConsoleDrawer';
import { CommandPalette } from './features/layout/CommandPalette';
import { GaugeSweepLaunch } from './features/layout/GaugeSweepLaunch';
import { ShortcutsModal } from './features/layout/ShortcutsModal';
import { ToastHost } from './features/layout/ToastHost';
import { TopHeader } from './features/layout/TopHeader';
import { DesktopDashboardView } from './features/dashboard/DesktopDashboardView';
import { applyPlatformClass } from './services/platform';
import { useConnectionStore } from './stores/useConnectionStore';
import { useTelemetryStore } from './stores/useTelemetryStore';
import { useWorkspaceStore } from './stores/useWorkspaceStore';

const CommandsView = lazy(() =>
  import('./features/signals/CommandsView').then((m) => ({ default: m.CommandsView }))
);
const ApiStreamView = lazy(() =>
  import('./features/stream/ApiStreamView').then((m) => ({ default: m.ApiStreamView }))
);
const ConnectionView = lazy(() =>
  import('./features/connection/ConnectionView').then((m) => ({ default: m.ConnectionView }))
);
const DiagnosticsView = lazy(() =>
  import('./features/diagnostics/DiagnosticsView').then((m) => ({ default: m.DiagnosticsView }))
);
const ReplayView = lazy(() =>
  import('./features/replay/ReplayView').then((m) => ({ default: m.ReplayView }))
);
const SettingsView = lazy(() =>
  import('./features/settings/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const HelpView = lazy(() =>
  import('./features/help/HelpView').then((m) => ({ default: m.HelpView }))
);

export const AppContent: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const initConnection = useConnectionStore((s) => s.initListeners);
  const initTelemetry = useTelemetryStore((s) => s.initTelemetryListeners);
  const { theme, density, isFullscreenDash, syncLayoutForVehicle, clearToasts } = useWorkspaceStore();
  const { activeVehicle, availableCommands } = useVehicle();

  useEffect(() => {
    clearToasts();
  }, [activeTab, clearToasts]);

  useEffect(() => {
    const vehicleType = VEHICLE_DEFINITIONS.find((v) => v.name === activeVehicle.name)?.type;
    syncLayoutForVehicle(activeVehicle.name, vehicleType, availableCommands);
  }, [activeVehicle.name, availableCommands, syncLayoutForVehicle]);

  const isPopout =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('popout') === '1';

  const [showLaunchSweep, setShowLaunchSweep] = useState(
    () => typeof navigator === 'undefined' || !navigator.webdriver
  );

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
    document.documentElement.setAttribute('data-theme', resolved);
  }, [theme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-density', density);
  }, [density]);

  if (isPopout) {
    return (
      <main style={{ padding: 18, minHeight: '100vh', background: 'var(--bg)' }}>
        <DesktopDashboardView isPopout />
      </main>
    );
  }

  return (
    <div className="canopy-app-layout">
      {showLaunchSweep && <GaugeSweepLaunch onFinished={() => setShowLaunchSweep(false)} />}
      {!isFullscreenDash && <AppNav activeTab={activeTab} onSelectTab={setActiveTab} />}

      <div className="canopy-main-wrapper">
        {!isFullscreenDash && (
          <TopHeader
            activeTab={activeTab}
            onNavigateToConnection={() => setActiveTab('ble')}
          />
        )}
        <main className="canopy-content-container">
          <Suspense fallback={<div className="connection-card" style={{ padding: 24 }}>Loading view…</div>}>
            {activeTab === 'dashboard' && <DesktopDashboardView />}
            {activeTab === 'stream' && <ApiStreamView />}
            {activeTab === 'commands' && <CommandsView />}
            {activeTab === 'ble' && <ConnectionView onNavigateToHelp={() => setActiveTab('help')} />}
            {activeTab === 'diagnostics' && <DiagnosticsView />}
            {activeTab === 'replay' && <ReplayView />}
            {activeTab === 'settings' && (
              <SettingsView
                onNavigateToStream={() => setActiveTab('stream')}
                onNavigateToDiagnostics={() => setActiveTab('diagnostics')}
              />
            )}
            {activeTab === 'help' && (
              <HelpView onNavigateToStream={() => setActiveTab('stream')} />
            )}
          </Suspense>
        </main>
      </div>

      <AtConsoleDrawer />
      <CommandPalette onNavigate={(tab) => setActiveTab(tab as NavTab)} />
      <ShortcutsModal />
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
