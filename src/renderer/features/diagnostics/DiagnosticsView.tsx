import React, { useState } from 'react';
import { IconAlertTriangle, IconCheck, IconSearch, IconShieldLock, IconTrash } from '@tabler/icons-react';
import type { DiagnosticsSnapshot } from '../../../shared/types';
import { useVehicle } from '../../context/VehicleContext';
import { VEHICLE_DEFINITIONS } from '../../data/defaultVehicles';
import { useConnectionStore } from '../../stores/useConnectionStore';

export const DiagnosticsView: React.FC = () => {
  const isConnected = useConnectionStore((s) => s.state === 'connected');
  const activeDevice = useConnectionStore((s) => s.device);
  const { activeVehicle } = useVehicle();
  const isEv = VEHICLE_DEFINITIONS.find((v) => v.name === activeVehicle.name)?.type === 'ev';
  const [snapshot, setSnapshot] = useState<DiagnosticsSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Clear DTCs safety modal
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearConfirmInput, setClearConfirmInput] = useState('');
  const [clearStatus, setClearStatus] = useState<string | null>(null);

  // Read-only UDS (0x22)
  const [udsHeader, setUdsHeader] = useState('7E0');
  const [udsDid, setUdsDid] = useState('F190');
  const [udsResult, setUdsResult] = useState<string | null>(null);

  const handleRunScan = async () => {
    if (!window.canopy) return;
    setLoading(true);
    setError(null);
    try {
      const res = await window.canopy.runDiagnostics();
      const filteredDtcs =
        isEv && activeDevice?.transport === 'simulator'
          ? res.dtcs.filter((d) => d.code !== 'P0133')
          : res.dtcs;
      setSnapshot({ ...res, dtcs: filteredDtcs });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmClear = async () => {
    if (!window.canopy || clearConfirmInput.trim().toUpperCase() !== 'CLEAR') return;
    try {
      const ok = await window.canopy.clearDtcs('CONFIRM_CLEAR_DTCS');
      setClearModalOpen(false);
      setClearConfirmInput('');
      setClearStatus(ok ? 'DTCs cleared. Re-scan to verify.' : 'ECU rejected clear request.');
      if (ok) void handleRunScan();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setClearModalOpen(false);
    }
  };

  const handleReadUds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!window.canopy) return;
    try {
      const resp = await window.canopy.readUdsDid(udsHeader, udsDid);
      setUdsResult(resp);
    } catch (err) {
      setUdsResult(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section className="connection-card">
        <div className="connection-card-header">
          <div>
            <h2 className="connection-title">Vehicle Diagnostics</h2>
            <p className="connection-subtitle">
              VIN, Stored/Pending/Permanent DTCs, Readiness Monitors, Supported PIDs, and Read-Only UDS
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className="btn-primary-tan"
              disabled={!isConnected || loading}
              onClick={() => void handleRunScan()}
            >
              <IconSearch size={15} />
              {loading ? 'Scanning ECUs…' : 'Scan Diagnostics'}
            </button>
            <button
              type="button"
              className="btn-danger-soft"
              disabled={!isConnected}
              onClick={() => setClearModalOpen(true)}
            >
              <IconTrash size={15} /> Clear DTCs
            </button>
          </div>
        </div>

        {error && (
          <div className="error-banner" role="alert">
            <div className="error-banner-title">{error}</div>
          </div>
        )}
        {clearStatus && (
          <div className="remembered-banner">
            <span>{clearStatus}</span>
          </div>
        )}

        {snapshot ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 16 }}>
            <div className="caps-item">
              <div className="caps-label">VIN (Mode 09 PID 02)</div>
              <div className="caps-value mono tabular-nums">{snapshot.vin || 'Unavailable'}</div>
            </div>
            <details className="caps-item" style={{ cursor: 'pointer' }}>
              <summary className="caps-label" style={{ listStyle: 'none' }}>
                Supported Mode 01 PIDs ({snapshot.supportedPids.length}) ▸
              </summary>
              <div className="caps-value mono tabular-nums" style={{ fontSize: 12, marginTop: 6 }}>
                {snapshot.supportedPids.length > 0 ? snapshot.supportedPids.join(', ') : 'None reported'}
              </div>
            </details>

            <div className="caps-item" style={{ gridColumn: 'span 2' }}>
              <div className="caps-label">Diagnostic Trouble Codes ({snapshot.dtcs.length})</div>
              {snapshot.dtcs.length === 0 ? (
                <div style={{ marginTop: 6, color: 'var(--success)', fontWeight: 500 }}>
                  <IconCheck size={15} style={{ verticalAlign: 'middle' }} /> No DTCs detected
                </div>
              ) : (
                <table style={{ width: '100%', marginTop: 8, fontSize: 13, borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ textAlign: 'left', color: 'var(--muted)' }}>
                      <th>Code</th>
                      <th>Category</th>
                      <th>Description</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snapshot.dtcs.map((d, i) => (
                      <tr key={`${d.code}-${i}`} style={{ borderTop: '1px solid var(--track)' }}>
                        <td style={{ padding: '6px 0', fontWeight: 700 }}>{d.code}</td>
                        <td style={{ textTransform: 'capitalize' }}>{d.category}</td>
                        <td>{d.description}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="caps-item" style={{ gridColumn: 'span 2' }}>
              <div className="caps-label">I/M Readiness Monitors</div>
              {isEv ? (
                <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--muted)' }}>
                  Not applicable for EV powertrain ({activeVehicle.name}).
                </div>
              ) : snapshot.readiness.length === 0 ? (
                <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--muted)' }}>
                  No readiness monitors reported by this ECU.
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 8 }}>
                  {snapshot.readiness.map((m) => (
                    <span
                      key={m.name}
                      className={`transport-badge ${m.complete ? 'usb' : 'simulator'}`}
                    >
                      {m.name}: {m.complete ? 'Ready' : 'Incomplete'}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="empty-state-box">
            <IconSearch size={26} />
            <h3>No diagnostics scan yet</h3>
            <p style={{ fontSize: 13 }}>
              Connect to an adapter or the Simulator, then click <strong>Scan Diagnostics</strong> to read VIN, DTCs, and readiness monitors.
            </p>
          </div>
        )}
      </section>

      {/* Read-Only UDS 0x22 Module */}
      <section className="connection-card">
        <div className="connection-card-header" style={{ marginBottom: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconShieldLock size={18} />
            <h3 className="connection-title" style={{ fontSize: 18 }}>
              UDS ReadDataByIdentifier (0x22 — Read-Only)
            </h3>
          </div>
        </div>
        <p className="connection-subtitle" style={{ marginBottom: 12 }}>
          Safe read-only DID inspection. ECU-writing services (0x2E, 0x2F, 0x31, 0x11) remain disabled.
        </p>
        <form onSubmit={(e) => void handleReadUds(e)} style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
            ECU Header
            <input
              type="text"
              className="styled-input mono"
              style={{ width: 110 }}
              value={udsHeader}
              onChange={(e) => setUdsHeader(e.target.value)}
              placeholder="7E0"
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--muted)' }}>
            DID (Hex)
            <input
              type="text"
              className="styled-input mono"
              style={{ width: 120 }}
              value={udsDid}
              onChange={(e) => setUdsDid(e.target.value)}
              placeholder="F190"
            />
          </label>
          <button type="submit" className="btn-primary-tan" disabled={!isConnected}>
            Read DID
          </button>
        </form>
        {udsResult && (
          <pre
            style={{
              marginTop: 10,
              padding: 10,
              borderRadius: 12,
              background: '#211d1a',
              color: '#9dd4ad',
              fontSize: 12.5,
            }}
          >
            {udsResult}
          </pre>
        )}
      </section>

      {/* Clear DTCs Safety Confirmation Modal */}
      {clearModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Clear DTCs"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(42, 36, 32, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
        >
          <div className="connection-card" style={{ maxWidth: 440, width: '90%' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--error)' }}>
              <IconAlertTriangle size={20} />
              <h3 className="connection-title" style={{ fontSize: 19, color: 'var(--error)' }}>
                Clear Diagnostic Trouble Codes?
              </h3>
            </div>
            <p style={{ fontSize: 13, margin: '10px 0', color: 'var(--text)' }}>
              Sending Mode 04 clears stored DTCs, freeze-frame data, and resets emissions readiness
              monitors. Type <strong>CLEAR</strong> below to confirm.
            </p>
            <input
              type="text"
              className="at-input"
              style={{ width: '100%', marginBottom: 12 }}
              placeholder="Type CLEAR"
              value={clearConfirmInput}
              onChange={(e) => setClearConfirmInput(e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn-secondary-cream"
                onClick={() => {
                  setClearModalOpen(false);
                  setClearConfirmInput('');
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-danger-soft"
                disabled={clearConfirmInput.trim().toUpperCase() !== 'CLEAR'}
                onClick={() => void handleConfirmClear()}
              >
                Confirm Clear DTCs
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
