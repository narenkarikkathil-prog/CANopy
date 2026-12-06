import React, { useState } from 'react';
import { IconBell, IconBroadcast, IconPalette, IconPlus, IconTrash } from '@tabler/icons-react';
import type { AlertOperator } from '../../../shared/types';
import { useVehicle } from '../../context/VehicleContext';
import { useTelemetryStore } from '../../stores/useTelemetryStore';
import { useWorkspaceStore, type ThemeMode } from '../../stores/useWorkspaceStore';

export const SettingsView: React.FC = () => {
  const { activeVehicle } = useVehicle();
  const {
    unitSystem,
    setUnitSystem,
    alertRules,
    addAlertRule,
    removeAlertRule,
    streamConfig,
    updateStreamConfig,
  } = useTelemetryStore();
  const { theme, setTheme } = useWorkspaceStore();

  const [alertSigId, setAlertSigId] = useState(activeVehicle.commands[0]?.id ?? 'std-010c');
  const [alertOp, setAlertOp] = useState<AlertOperator>('>');
  const [alertThresh, setAlertThresh] = useState('5000');
  const [alertSound, setAlertSound] = useState(true);

  const handleAddAlert = (e: React.FormEvent) => {
    e.preventDefault();
    const sig = activeVehicle.commands.find((c) => c.id === alertSigId) ?? activeVehicle.commands[0];
    if (!sig) return;
    void addAlertRule({
      id: `alert-${Date.now()}`,
      signalId: sig.id,
      signalName: sig.commandName,
      operator: alertOp,
      threshold: Number(alertThresh) || 0,
      soundEnabled: alertSound,
      enabled: true,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Appearance & Units */}
      <section className="connection-card">
        <div className="connection-card-header" style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconPalette size={18} />
            <h2 className="connection-title" style={{ fontSize: 20 }}>
              Appearance, Units &amp; Shortcuts
            </h2>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
          <label style={{ fontSize: 13 }}>
            Theme:{' '}
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as ThemeMode)}
              className="at-input"
              style={{ marginLeft: 6 }}
            >
              <option value="light">Warm Cream (Light)</option>
              <option value="dark">Espresso (Dark)</option>
              <option value="system">System</option>
              <option value="high-contrast">High Contrast</option>
            </select>
          </label>
          <label style={{ fontSize: 13 }}>
            Units:{' '}
            <select
              value={unitSystem}
              onChange={(e) => setUnitSystem(e.target.value as 'metric' | 'imperial')}
              className="at-input"
              style={{ marginLeft: 6 }}
            >
              <option value="metric">Metric (km/h, °C, kPa)</option>
              <option value="imperial">Imperial (mph, °F, psi)</option>
            </select>
          </label>
        </div>
        <div style={{ marginTop: 12, fontSize: 12.5, color: 'var(--muted)' }}>
          Shortcuts: <strong>Ctrl+K</strong> Command Palette • <strong>F11</strong> Fullscreen Dash
        </div>
      </section>

      {/* Threshold Alerts */}
      <section className="connection-card">
        <div className="connection-card-header" style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconBell size={18} />
            <h3 className="connection-title" style={{ fontSize: 18 }}>
              Threshold Alarms
            </h3>
          </div>
        </div>

        <form onSubmit={handleAddAlert} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          <select
            value={alertSigId}
            onChange={(e) => setAlertSigId(e.target.value)}
            className="at-input"
            style={{ minWidth: 260, maxWidth: 380 }}
            aria-label="Alert signal"
          >
            {activeVehicle.commands.map((c) => (
              <option key={c.id} value={c.id}>
                {c.commandName} ({c.units})
              </option>
            ))}
          </select>
          <select
            value={alertOp}
            onChange={(e) => setAlertOp(e.target.value as AlertOperator)}
            className="at-input"
            style={{ maxWidth: 80 }}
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
            className="at-input"
            style={{ maxWidth: 110 }}
          />
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={alertSound}
              onChange={(e) => setAlertSound(e.target.checked)}
            />
            Sound
          </label>
          <button type="submit" className="btn-primary-tan">
            <IconPlus size={14} /> Add Rule
          </button>
        </form>

        <div className="device-list">
          {alertRules.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>No alert rules configured.</div>
          ) : (
            alertRules.map((r) => (
              <div key={r.id} className="device-row">
                <span style={{ fontSize: 13.5 }}>
                  <strong>{r.signalName}</strong> {r.operator} {r.threshold}{' '}
                  {r.soundEnabled ? '(Sound)' : ''}
                </span>
                <button
                  type="button"
                  className="btn-danger-soft"
                  onClick={() => void removeAlertRule(r.id)}
                >
                  <IconTrash size={14} />
                </button>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Local WebSocket & UDP Live Stream */}
      <section className="connection-card">
        <div className="connection-card-header" style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconBroadcast size={18} />
            <h3 className="connection-title" style={{ fontSize: 18 }}>
              Local Telemetry Stream (WebSocket &amp; UDP)
            </h3>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={streamConfig.wsEnabled}
              onChange={(e) =>
                void updateStreamConfig({ ...streamConfig, wsEnabled: e.target.checked })
              }
            />
            Enable local WebSocket server (ws://127.0.0.1:{streamConfig.wsPort})
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={streamConfig.udpEnabled}
              onChange={(e) =>
                void updateStreamConfig({ ...streamConfig, udpEnabled: e.target.checked })
              }
            />
            Enable UDP JSON stream ({streamConfig.udpHost}:{streamConfig.udpPort})
          </label>
        </div>
      </section>
    </div>
  );
};
