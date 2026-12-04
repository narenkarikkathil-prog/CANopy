import React, { useEffect, useState } from 'react';
import { VehicleProvider } from './context/VehicleContext';
import { WidgetProvider } from './context/WidgetContext';
import { BLEProvider } from './context/BLEContext';
import { AppNav, type NavTab } from './components/layout/AppNav';
import { TopHeader } from './components/layout/TopHeader';
import { DashboardView } from './components/dashboard/DashboardView';
import { CommandsView } from './components/commands/CommandsView';
import { BLEConnectionView } from './components/ble/BLEConnectionView';
import { HelpView } from './components/help/HelpView';
import { ElectronDevicePicker } from './components/ble/ElectronDevicePicker';
import { applyPlatformClass } from './services/platform';

export const AppContent: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');

  useEffect(() => {
    applyPlatformClass();
  }, []);

  return (
    <div className="canopy-app-layout">
      {/* Responsive Navigation: Bottom Bar on mobile (<640px), Left Sidebar on landscape/tablet/desktop (≥640px) */}
      <AppNav activeTab={activeTab} onSelectTab={setActiveTab} />

      {/* Main Content Area */}
      <div className="canopy-main-wrapper">
        <TopHeader
          activeTab={activeTab}
          onNavigateToConnection={() => setActiveTab('ble')}
        />
        <main className="canopy-content-container">
          {activeTab === 'dashboard' && <DashboardView />}
          {activeTab === 'commands' && <CommandsView />}
          {activeTab === 'ble' && <BLEConnectionView onNavigateToHelp={() => setActiveTab('help')} />}
          {activeTab === 'help' && <HelpView />}
        </main>
      </div>
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <VehicleProvider>
      <WidgetProvider>
        <BLEProvider>
          <AppContent />
          <ElectronDevicePicker />
        </BLEProvider>
      </WidgetProvider>
    </VehicleProvider>
  );
};

export default App;
