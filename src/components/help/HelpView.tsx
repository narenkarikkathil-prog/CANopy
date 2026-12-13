import React, { useMemo, useState } from 'react';
import {
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconCopy,
  IconDownload,
  IconMail,
  IconPlayerPlay,
  IconSearch,
  IconSparkles,
} from '@tabler/icons-react';
import { useSettings } from '../../context/SettingsContext';
import { useWidgets } from '../../context/WidgetContext';
import type { AppearanceMode, LayoutMode, UnitPreference } from '../../services/unitConversion';
import { generateCsvTemplate } from '../../services/csvEngine';

interface HelpTopic {
  group: 'Getting started' | 'Signals and CSV' | 'Safety' | 'Troubleshooting';
  title: string;
  body: string;
}

const TOPICS: HelpTopic[] = [
  {
    group: 'Getting started',
    title: 'Connecting your adapter',
    body: 'Plug your OBD-II (on-board diagnostics) adapter into the 16-pin port under the dash. Turn the ignition ON or start the car. Open Connection, tap Connect, and pick your adapter.',
  },
  {
    group: 'Getting started',
    title: 'Desktop mode (works on Windows only)',
    body: 'Switch to Desktop mode from the bottom tab bar or Settings > Layout Mode to access Bluetooth Classic (SPP) and USB Serial connections alongside BLE. Desktop mode BT Classic & USB Serial work on Windows only (Chrome/Edge); on Mac, only BLE is supported.',
  },
  {
    group: 'Getting started',
    title: 'Trying demo mode',
    body: 'Turn on Simulate Adapter in Connection > Demo to test gauges, charts, and CSV recording indoors without a car.',
  },
  {
    group: 'Getting started',
    title: 'Polling rate',
    body: 'Polling rate is how many times per second CANopy asks the car for data. Standard BLE ELM327 adapters default to 10 Hz, while faster STN/OBDLink adapters can run up to 20 Hz.',
  },
  {
    group: 'Signals and CSV',
    title: 'Custom PIDs and formulas',
    body: 'A PID (Parameter ID) is a code that asks the car for one reading. Write math formulas using A, B, C, D for the response bytes and +, -, *, /, ( ). Example for Engine RPM: ((A*256)+B)/4.',
  },
  {
    group: 'Signals and CSV',
    title: 'Recording live telemetry',
    body: 'Open the Record tab to choose signals, tap Record to capture timestamped readings, and tap Stop to download a CSV file.',
  },
  {
    group: 'Safety',
    title: 'Read-only safety guard',
    body: 'CANopy only allows read-only OBD-II services (01, 02, 09, 19, 21, 22). Commands that change settings, reset modules, or clear trouble codes (10, 11, 14, 27, 2E, 2F, 31) are always blocked.',
  },
  {
    group: 'Troubleshooting',
    title: 'Adapter not appearing',
    body: 'Make sure Bluetooth is enabled and the car ignition is ON. On iOS, use the Bluefy browser for Web Bluetooth (BLE) support. BLE adapters connect directly inside CANopy—do not pair them in system Bluetooth settings first.',
  },
  {
    group: 'Troubleshooting',
    title: 'Slow or dropped updates',
    body: 'Lower the polling rate in Connection (for example from 20 Hz to 10 Hz) or remove unused widgets from the Dashboard so each remaining signal updates faster.',
  },
];

const CSV_EXAMPLE_SNIPPET = `VEHICLE_NAME,COMMAND_NAME,HEADER,MODE_PID,FORMULA,UNITS,MIN_VAL,MAX_VAL
Standard OBD-II (J1979),Engine RPM,7E0,010C,((A*256)+B)/4,RPM,0,8000
Custom,Boost Pressure (PSI),7E0,010B,(A-101)*0.145038,psi,-15,35
Ford Mustang Mach-E,HV Battery State of Charge,6F5,224801,((A*256)+B)*0.1,%,0,100`;

interface HelpViewProps {
  onReplayTutorial: () => void;
  onReplayLaunchAnimation: () => void;
}

export const HelpView: React.FC<HelpViewProps> = ({
  onReplayTutorial,
  onReplayLaunchAnimation,
}) => {
  const {
    appearanceMode,
    setAppearanceMode,
    unitPreference,
    setUnitPreference,
    layoutMode,
    setLayoutMode,
    isDesktopLayout,
  } = useSettings();
  const { clearAllUnitOverrides } = useWidgets();

  const [searchText, setSearchText] = useState('');
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [copiedExample, setCopiedExample] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);

  const q = searchText.trim().toLowerCase();

  const groups: Array<HelpTopic['group']> = [
    'Getting started',
    'Signals and CSV',
    'Safety',
    'Troubleshooting',
  ];

  const showSettings = useMemo(() => {
    if (!q) return true;
    const kw = [
      'settings',
      'units',
      'metric',
      'imperial',
      'app color',
      'appearance',
      'theme',
      'dark',
      'light',
      'layout',
      'desktop',
      'mobile',
      'opening animation',
      'welcome tutorial',
    ];
    return kw.some((k) => k.includes(q) || q.includes(k));
  }, [q]);

  const showCSVFormat = useMemo(() => {
    if (!q) return true;
    return (
      'csv import format'.includes(q) ||
      CSV_EXAMPLE_SNIPPET.toLowerCase().includes(q)
    );
  }, [q]);

  const handleDownloadTemplate = () => {
    const csv = generateCsvTemplate();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'canopy_obd_template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyReport = async () => {
    const report = `CANopy Web Problem Report\nUser Agent: ${navigator.userAgent}\nLayout Mode: ${layoutMode}\n\nDescribe what happened:\n`;
    try {
      await navigator.clipboard.writeText(report);
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 1800);
    } catch {}
  };

  return (
    <div>
      <header className="canopy-navbar">
        <div className="canopy-navbar-inner">
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Help</h1>
        </div>
      </header>

      <div className="canopy-page canopy-page--narrow" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {/* Search Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            backgroundColor: 'var(--elevated)',
            borderRadius: 12,
            padding: '9px 12px',
          }}
        >
          <IconSearch size={17} color="var(--text-muted)" />
          <input
            type="search"
            placeholder="Search help articles"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            style={{
              flex: 1,
              border: 'none',
              background: 'transparent',
              color: 'var(--text-primary)',
              fontSize: 15,
              outline: 'none',
            }}
          />
        </div>

        {/* iOS Bluefy + BLE Disclaimer (shown in iOS/Mobile mode) */}
        {!isDesktopLayout && (
          <div
            className="ios-card-group"
            style={{
              padding: '12px 14px',
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'var(--accent)',
              fontSize: 13,
              lineHeight: 1.45,
              color: 'var(--text-primary)',
            }}
          >
            <strong>iOS Web Disclaimer:</strong> Only works with{' '}
            <strong>BLE (Bluetooth Low Energy)</strong> adapters and will only work through the{' '}
            <strong>Bluefy</strong> browser on iOS.
          </div>
        )}

        {/* Settings */}
        {showSettings && (
          <div>
            <div className="ios-section-header">Settings</div>
            <div className="ios-card-group">
              <div className="ios-row">
                <span style={{ fontSize: 15 }}>Units</span>
                <select
                  value={unitPreference}
                  onChange={(e) => {
                    setUnitPreference(e.target.value as UnitPreference);
                    clearAllUnitOverrides();
                  }}
                  style={selectStyle}
                >
                  <option value="metric">Metric</option>
                  <option value="imperial">Imperial</option>
                </select>
              </div>

              <div className="ios-row">
                <span style={{ fontSize: 15 }}>App Color</span>
                <select
                  value={appearanceMode}
                  onChange={(e) => setAppearanceMode(e.target.value as AppearanceMode)}
                  style={selectStyle}
                >
                  <option value="system">System</option>
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </div>

              <div className="ios-row">
                <span style={{ fontSize: 15 }}>Layout Mode</span>
                <select
                  value={layoutMode}
                  onChange={(e) => setLayoutMode(e.target.value as LayoutMode)}
                  style={selectStyle}
                >
                  <option value="auto">Auto</option>
                  <option value="mobile">Mobile (iOS)</option>
                  <option value="desktop">Desktop</option>
                </select>
              </div>

              <button
                onClick={onReplayLaunchAnimation}
                className="ios-row"
                style={actionRowStyle}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                  <IconPlayerPlay size={18} color="var(--accent)" />
                  Replay Opening Animation
                </span>
              </button>

              <button
                onClick={onReplayTutorial}
                className="ios-row"
                style={actionRowStyle}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                  <IconSparkles size={18} color="var(--accent)" />
                  Replay Welcome Tutorial
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Grouped Help Articles */}
        {groups.map((group) => {
          const groupTopics = TOPICS.filter(
            (t) =>
              t.group === group &&
              (!q ||
                t.title.toLowerCase().includes(q) ||
                t.body.toLowerCase().includes(q))
          );
          const includeCSV = group === 'Signals and CSV' && showCSVFormat;
          if (groupTopics.length === 0 && !includeCSV) return null;

          return (
            <div key={group}>
              <div className="ios-section-header">{group}</div>
              <div className="ios-card-group">
                {includeCSV && (
                  <div style={{ borderBottom: groupTopics.length > 0 ? '1px solid var(--border)' : 'none' }}>
                    <button
                      onClick={() => setOpenKey(openKey === 'csv' ? null : 'csv')}
                      className="ios-row"
                      style={{
                        width: '100%',
                        border: 'none',
                        background: 'transparent',
                        cursor: 'pointer',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <span style={{ fontSize: 15 }}>CSV import format</span>
                      {openKey === 'csv' ? (
                        <IconChevronDown size={18} color="var(--text-muted)" />
                      ) : (
                        <IconChevronRight size={18} color="var(--text-muted)" />
                      )}
                    </button>

                    {openKey === 'csv' && (
                      <div style={{ padding: '0 16px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                          Import custom signals from a UTF-8 CSV file with 8 required columns:
                        </p>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
                          <div>• VEHICLE_NAME: Vehicle label (defaults to Custom if empty).</div>
                          <div>• COMMAND_NAME: Required signal name shown on tiles.</div>
                          <div>• HEADER: Module ID in hex (defaults to 7E0).</div>
                          <div>• MODE_PID: Required read-only service + PID (01, 02, 09, 19, 21, 22).</div>
                          <div>• FORMULA: Math using bytes A–Z and +, -, *, /, ( ) (defaults to A).</div>
                          <div>• UNITS: Unit label such as RPM, %, V, or °C.</div>
                          <div>• MIN_VAL / MAX_VAL: Numeric range (defaults to 0 and 100).</div>
                        </div>

                        <pre
                          className="mono"
                          style={{
                            margin: 0,
                            padding: 10,
                            borderRadius: 10,
                            backgroundColor: 'var(--elevated)',
                            fontSize: 11,
                            overflowX: 'auto',
                            color: 'var(--text-primary)',
                          }}
                        >
                          {CSV_EXAMPLE_SNIPPET}
                        </pre>

                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <button
                            onClick={handleDownloadTemplate}
                            style={{
                              border: 'none',
                              borderRadius: 8,
                              padding: '7px 12px',
                              backgroundColor: 'var(--accent)',
                              color: 'var(--accent-fg)',
                              fontSize: 12,
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              cursor: 'pointer',
                            }}
                          >
                            <IconDownload size={14} />
                            Download template
                          </button>

                          <button
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(CSV_EXAMPLE_SNIPPET);
                                setCopiedExample(true);
                                setTimeout(() => setCopiedExample(false), 1800);
                              } catch {}
                            }}
                            style={{
                              border: '1px solid var(--border-strong)',
                              borderRadius: 8,
                              padding: '7px 12px',
                              backgroundColor: 'transparent',
                              color: 'var(--text-primary)',
                              fontSize: 12,
                              fontWeight: 500,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              cursor: 'pointer',
                            }}
                          >
                            {copiedExample ? <IconCheck size={14} /> : <IconCopy size={14} />}
                            {copiedExample ? 'Copied' : 'Copy example'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {groupTopics.map((topic, idx) => {
                  const isOpen = openKey === topic.title;
                  return (
                    <div
                      key={topic.title}
                      style={{
                        borderBottom:
                          idx < groupTopics.length - 1 ? '1px solid var(--border)' : 'none',
                      }}
                    >
                      <button
                        onClick={() => setOpenKey(isOpen ? null : topic.title)}
                        className="ios-row"
                        style={{
                          width: '100%',
                          border: 'none',
                          background: 'transparent',
                          cursor: 'pointer',
                          color: 'var(--text-primary)',
                          textAlign: 'left',
                        }}
                      >
                        <span style={{ fontSize: 15 }}>{topic.title}</span>
                        {isOpen ? (
                          <IconChevronDown size={18} color="var(--text-muted)" />
                        ) : (
                          <IconChevronRight size={18} color="var(--text-muted)" />
                        )}
                      </button>
                      {isOpen && (
                        <div
                          style={{
                            padding: '0 16px 14px',
                            fontSize: 14,
                            lineHeight: 1.5,
                            color: 'var(--text-muted)',
                          }}
                        >
                          {topic.body}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {/* Report a problem */}
        <div>
          <div className="ios-section-header">Support</div>
          <div className="ios-card-group">
            <button onClick={handleCopyReport} className="ios-row" style={actionRowStyle}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                <IconMail size={18} color="var(--accent)" />
                {copiedReport ? 'Diagnostics copied to clipboard' : 'Report a problem'}
              </span>
            </button>
          </div>
          <div className="ios-section-footer">
            Copies app and browser diagnostics to your clipboard.
          </div>
        </div>
      </div>
    </div>
  );
};

const selectStyle: React.CSSProperties = {
  border: 'none',
  background: 'transparent',
  color: 'var(--accent)',
  fontSize: 15,
  fontWeight: 500,
  cursor: 'pointer',
  outline: 'none',
};

const actionRowStyle: React.CSSProperties = {
  width: '100%',
  borderLeft: 'none',
  borderRight: 'none',
  borderTop: 'none',
  background: 'transparent',
  color: 'var(--accent)',
  fontSize: 15,
  cursor: 'pointer',
  justifyContent: 'flex-start',
};
