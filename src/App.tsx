import React, { useState } from 'react';
import { SettingsProvider, useSettings } from './context/SettingsContext';
import { VehicleProvider } from './context/VehicleContext';
import { WidgetProvider } from './context/WidgetContext';
import { BLEProvider, useBLE } from './context/BLEContext';
import { AppNav, type NavTab } from './components/layout/AppNav';
import { DashboardView } from './components/dashboard/DashboardView';
import { CommandsView } from './components/commands/CommandsView';
import { RecordView } from './components/record/RecordView';
import { ConnectionView } from './components/ble/ConnectionView';
import { HelpView } from './components/help/HelpView';
import { GaugeSweepLaunch } from './components/onboarding/GaugeSweepLaunch';
import { OnboardingTutorialModal } from './components/onboarding/OnboardingTutorialModal';

export const AppContent: React.FC = () => {
  const { isDesktopLayout, hasCompletedOnboarding, setHasCompletedOnboarding } = useSettings();
  const { isRecording } = useBLE();

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [showSplash, setShowSplash] = useState(true);
  const [forceFullLaunch, setForceFullLaunch] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const [showConnectionSheet, setShowConnectionSheet] = useState(false);

  return (
    <>
      <div className={`canopy-shell ${isDesktopLayout ? 'canopy-shell--desktop' : 'canopy-shell--mobile'}`}>
        <AppNav activeTab={activeTab} onSelectTab={setActiveTab} isRecording={isRecording} />

        <main className="canopy-main">
          {activeTab === 'dashboard' && (
            <DashboardView
              onOpenConnection={() => setShowConnectionSheet(true)}
              onOpenCommands={() => setActiveTab('commands')}
            />
          )}
          {activeTab === 'commands' && <CommandsView />}
          {activeTab === 'record' && <RecordView />}
          {activeTab === 'connection' && <ConnectionView />}
          {activeTab === 'help' && (
            <HelpView
              onReplayTutorial={() => setShowTutorial(true)}
              onReplayLaunchAnimation={() => {
                setForceFullLaunch(true);
                setShowSplash(true);
              }}
            />
          )}
        </main>
      </div>

      {showConnectionSheet && (
        <div className="ios-sheet-backdrop" onClick={() => setShowConnectionSheet(false)}>
          <div
            className="ios-sheet"
            style={{ maxWidth: 620 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ overflowY: 'auto', flex: 1 }}>
              <ConnectionView isModal onCloseModal={() => setShowConnectionSheet(false)} />
            </div>
          </div>
        </div>
      )}

      {showTutorial && (
        <OnboardingTutorialModal
          onComplete={() => {
            setHasCompletedOnboarding(true);
            setShowTutorial(false);
          }}
        />
      )}

      {showSplash && (
        <GaugeSweepLaunch
          forceFull={forceFullLaunch}
          onFinished={() => {
            setShowSplash(false);
            setForceFullLaunch(false);
            if (!hasCompletedOnboarding) {
              setShowTutorial(true);
            }
          }}
        />
      )}
    </>
  );
};

export const App: React.FC = () => {
  return (
    <SettingsProvider>
      <VehicleProvider>
        <WidgetProvider>
          <BLEProvider>
            <AppContent />
          </BLEProvider>
        </WidgetProvider>
      </VehicleProvider>
    </SettingsProvider>
  );
};

export default App;
