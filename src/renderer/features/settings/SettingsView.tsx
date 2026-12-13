import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  FolderOpen,
  Info,
  Keyboard,
  Palette,
  Plus,
  Radio,
  Ruler,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import type { AlertOperator } from '../../../shared/types';
import { convertUnit, type UnitCategory } from '../../../shared/unitConverter';
import { useVehicle } from '../../context/VehicleContext';
import { useTelemetryStore } from '../../stores/useTelemetryStore';
import {
  useWorkspaceStore,
  type DensityMode,
  type ThemeMode,
} from '../../stores/useWorkspaceStore';

interface SettingsViewProps {
  onNavigateToStream?: () => void;
  onNavigateToDiagnostics?: () => void;
}

const CUSTOM_CATEGORIES: Array<{ cat: UnitCategory; label: string; options: string[] }> = [
  { cat: 'pressure', label: 'Pressure', options: ['kPa', 'psi', 'bar', 'inHg', 'MPa'] },
  { cat: 'speed', label: 'Speed', options: ['km/h', 'mph', 'm/s', 'kn'] },
  { cat: 'temperature', label: 'Temperature', options: ['°C', '°F', 'K'] },
  { cat: 'torque', label: 'Torque', options: ['Nm', 'lb-ft'] },
  { cat: 'distance', label: 'Distance', options: ['km', 'mi', 'm', 'ft'] },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  onNavigateToStream,
  onNavigateToDiagnostics,
}) => {
  const { activeVehicle } = useVehicle();
  const {
    unitSystem,
    setUnitSystem,
    customCategoryUnits,
    setCustomCategoryUnit,
    exportInDisplayUnits,
    setExportInDisplayUnits,
    alertRules,
    addAlertRule,
    removeAlertRule,
    openLogsFolder,
    logsDir,
    fetchLogsDir,
    selectLogsDir,
    resetLogsDir,
    loggerStatus,
  } = useTelemetryStore();

  useEffect(() => {
    void fetchLogsDir();
  }, [fetchLogsDir]);
  const { theme, setTheme, density, setDensity, pushToast } = useWorkspaceStore();

  const defaultSig = activeVehicle.commands[0];
  const computeDefaultThreshold = (sig?: typeof defaultSig): string => {
    if (!sig) return '100';
    const min = Number.isFinite(sig.minVal) ? sig.minVal : 0;
    const max = Number.isFinite(sig.maxVal) && sig.maxVal > min ? sig.maxVal : min + 100;
    return String(Math.round(min + (max - min) * 0.85));
  };

  const [alertSigId, setAlertSigId] = useState(defaultSig?.id ?? 'std-010c');
  const [alertOp, setAlertOp] = useState<AlertOperator>('>');
  const [alertThresh, setAlertThresh] = useState(() => computeDefaultThreshold(defaultSig));
  const [alertSound, setAlertSound] = useState(true);

  const selectedAlertSig = activeVehicle.commands.find((c) => c.id === alertSigId) ?? defaultSig;
  const selectedAlertUnit = selectedAlertSig
    ? convertUnit(0, selectedAlertSig.units, unitSystem, { customCategoryUnits }).unit
    : '';

  const handleAddAlert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAlertSig) return;
    void addAlertRule({
      id: `alert-${Date.now()}`,
      signalId: selectedAlertSig.id,
      signalName: selectedAlertSig.commandName,
      operator: alertOp,
      threshold: Number(alertThresh) || 0,
      soundEnabled: alertSound,
      enabled: true,
    });
    pushToast(`Alarm added for ${selectedAlertSig.commandName}`, 'success');
  };

  const handleTestAlarm = (name: string, val: number, unit: string) => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification('CANopy Alarm Test', { body: `${name} triggered (${val} ${unit})` });
    }
    pushToast(`Test alarm: ${name} (${val} ${unit})`, 'error');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Appearance & Density */}
      <section className="connection-card">
        <div className="connection-card-header" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Palette size={17} strokeWidth={1.5} />
            <h2 className="connection-title" style={{ fontSize: 16 }}>
              Appearance &amp; Density
            </h2>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
          <label style={{ fontSize: 13 }}>
            Theme{' '}
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as ThemeMode)}
              className="styled-select"
              style={{ marginLeft: 6 }}
            >
              <option value="dark">Dark (Default)</option>
              <option value="light">Light</option>
              <option value="system">System</option>
              <option value="high-contrast">High Contrast</option>
            </select>
          </label>
          <label style={{ fontSize: 13 }}>
            Density{' '}
            <select
              value={density}
              onChange={(e) => setDensity(e.target.value as DensityMode)}
              className="styled-select"
              style={{ marginLeft: 6 }}
            >
              <option value="comfortable">Comfortable</option>
              <option value="compact">Compact</option>
            </select>
          </label>
        </div>
      </section>

      {/* Units Architecture */}
      <section className="connection-card">
        <div className="connection-card-header" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Ruler size={17} strokeWidth={1.5} />
            <h3 className="connection-title" style={{ fontSize: 16 }}>
              Units &amp; Export
            </h3>
          </div>
          <select
            value={unitSystem}
            onChange={(e) => setUnitSystem(e.target.value as 'metric' | 'imperial')}
            className="styled-select"
            aria-label="Global Unit System"
          >
            <option value="metric">Metric (km/h, °C, kPa)</option>
            <option value="imperial">Imperial / US (mph, °F, psi)</option>
          </select>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 12 }}>
          {CUSTOM_CATEGORIES.map((c) => (
            <label key={c.cat} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11.5, color: 'var(--muted)' }}>
              {c.label}
              <select
                className="styled-select"
                value={customCategoryUnits[c.cat] ?? 'follow'}
                onChange={(e) => setCustomCategoryUnit(c.cat, e.target.value)}
              >
                <option value="follow">Follow global</option>
                {c.options.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
          <input
            type="checkbox"
            checked={exportInDisplayUnits}
            onChange={(e) => setExportInDisplayUnits(e.target.checked)}
          />
          Export CSV &amp; stream payloads in display units (default: SI base units)
        </label>
      </section>

      {/* Threshold Alarms */}
      <section className="connection-card">
        <div className="connection-card-header" style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Bell size={17} strokeWidth={1.5} />
            <h3 className="connection-title" style={{ fontSize: 16 }}>
              Alerts &amp; Thresholds
            </h3>
          </div>
        </div>

        <form onSubmit={handleAddAlert} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, alignItems: 'center' }}>
          <select
            value={alertSigId}
            onChange={(e) => {
              const nextId = e.target.value;
              setAlertSigId(nextId);
              const nextSig = activeVehicle.commands.find((c) => c.id === nextId);
              setAlertThresh(computeDefaultThreshold(nextSig));
            }}
            className="styled-select"
            style={{ minWidth: 240, maxWidth: 360 }}
            aria-label="Alert signal"
          >
            {activeVehicle.commands.map((c) => (
              <option key={c.id} value={c.id}>
                {c.commandName} ({c.units || 'unitless'})
              </option>
            ))}
          </select>
          <select
            value={alertOp}
            onChange={(e) => setAlertOp(e.target.value as AlertOperator)}
            className="styled-select"
            style={{ width: 72 }}
          >
            <option value=">">&gt;</option>
            <option value="<">&lt;</option>
            <option value=">=">&gt;=</option>
            <option value="<=">&lt;=</option>
            <option value="==">==</option>
          </select>
          <input
            type="number"
            value={alertThresh}
            onChange={(e) => setAlertThresh(e.target.value)}
            className="styled-input mono"
            style={{ width: 96 }}
          />
          {selectedAlertUnit && (
            <span className="mono" style={{ fontSize: 12, color: 'var(--muted)' }}>
              {selectedAlertUnit}
            </span>
          )}
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
            <input
              type="checkbox"
              checked={alertSound}
              onChange={(e) => setAlertSound(e.target.checked)}
            />
            Sound
          </label>
          <button type="submit" className="btn-primary-cream">
            <Plus size={14} strokeWidth={1.5} /> Add Rule
          </button>
        </form>

        <div className="device-list">
          {alertRules.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>No alert rules configured.</div>
          ) : (
            alertRules.map((r) => (
              <div key={r.id} className="device-row" style={{ padding: '8px 12px' }}>
                <span style={{ fontSize: 13 }}>
                  <strong>{r.signalName}</strong> {r.operator}{' '}
                  <span className="mono">{r.threshold}</span>{' '}
                  {r.soundEnabled ? '· Sound' : ''}
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="btn-secondary-cream"
                    style={{ minHeight: 26, padding: '2px 8px', fontSize: 11.5 }}
                    onClick={() => handleTestAlarm(r.signalName, r.threshold, selectedAlertUnit)}
                  >
                    Test
                  </button>
                  <button
                    type="button"
                    className="btn-danger-cream"
                    style={{ minHeight: 26, padding: '2px 8px' }}
                    onClick={() => void removeAlertRule(r.id)}
                    aria-label={`Remove ${r.signalName} rule`}
                  >
                    <Trash2 size={13} strokeWidth={1.5} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Data & Logs + Shortcuts + About */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
        <section className="connection-card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FolderOpen size={17} strokeWidth={1.5} />
            <h3 className="connection-title" style={{ fontSize: 15 }}>Data &amp; Logs</h3>
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--muted)' }}>
            CSV recordings save to <span className="mono">{logsDir ?? 'Desktop/CSVRecordings'}</span> by default.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className="btn-secondary-cream"
              disabled={loggerStatus.isRecording}
              onClick={async () => {
                const next = await selectLogsDir();
                if (next) pushToast(`Recordings folder set to ${next}`, 'success');
              }}
            >
              Choose Folder
            </button>
            <button type="button" className="btn-secondary-cream" onClick={() => void openLogsFolder()}>
              Open Logs Folder
            </button>
            <button
              type="button"
              className="btn-secondary-cream"
              disabled={loggerStatus.isRecording}
              onClick={async () => {
                await resetLogsDir();
                pushToast('Recordings folder reset to Desktop/CSVRecordings', 'success');
              }}
            >
              Reset Default
            </button>
          </div>
        </section>

        <section className="connection-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Keyboard size={17} strokeWidth={1.5} />
            <h3 className="connection-title" style={{ fontSize: 15 }}>Shortcuts</h3>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--muted)', lineHeight: 1.7 }}>
            <div><code>Ctrl+K</code> Command Palette</div>
            <div><code>Ctrl+J</code> AT / STN Console Drawer</div>
            <div><code>F11</code> Fullscreen Dashboard · <code>?</code> Shortcut Help</div>
          </div>
        </section>

        <section className="connection-card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Info size={17} strokeWidth={1.5} />
            <h3 className="connection-title" style={{ fontSize: 15 }}>About CANopy</h3>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
            CANopy Desktop v0.1.0 · Local OBD-II &amp; CAN Telemetry
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {onNavigateToDiagnostics && (
              <button
                type="button"
                className="btn-secondary-cream"
                onClick={onNavigateToDiagnostics}
              >
                <Stethoscope size={14} strokeWidth={1.5} /> Vehicle Diagnostics <ArrowRight size={13} />
              </button>
            )}
            {onNavigateToStream && (
              <button
                type="button"
                className="btn-secondary-cream"
                onClick={onNavigateToStream}
              >
                <Radio size={14} strokeWidth={1.5} /> Developer &amp; Stream <ArrowRight size={13} />
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
