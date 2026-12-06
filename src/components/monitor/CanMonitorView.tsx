import React, { useEffect, useState } from 'react';
import { IconFileUpload, IconPlayerPlay, IconPlayerStop } from '@tabler/icons-react';
import type { CanFrame } from '../../../electron/shared/types';
import { parseDbc } from '../../../electron/core/dbcParser';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';

export const CanMonitorView: React.FC = () => {
  const { dbcDatabase, setDbcDatabase } = useWorkspaceStore();
  const [running, setRunning] = useState(false);
  const [filterId, setFilterId] = useState('');
  const [frames, setFrames] = useState<CanFrame[]>([]);

  useEffect(() => {
    const api = window.canopy;
    if (!api) return;
    const unsub = api.onCanFrames((next) => setFrames(next));
    return () => {
      unsub();
      void api.stopCanMonitor();
    };
  }, []);

  const toggleMonitor = async () => {
    if (!window.canopy) return;
    if (running) {
      await window.canopy.stopCanMonitor();
      setRunning(false);
    } else {
      await window.canopy.startCanMonitor(filterId);
      setRunning(true);
    }
  };

  const handleDbcUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseDbc(text, file.name);
    await setDbcDatabase(parsed);
  };

  return (
    <section className="connection-card">
      <div className="connection-card-header">
        <div>
          <h2 className="connection-title">Raw CAN Monitor &amp; DBC Decoder</h2>
          <p className="connection-subtitle">
            Live CAN frames with changing-byte highlights, ID filter, and .dbc signal decoding
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="text"
            className="at-input"
            style={{ width: 130 }}
            placeholder="Filter ID (e.g. 201)"
            value={filterId}
            onChange={(e) => setFilterId(e.target.value)}
            aria-label="Filter CAN ID"
          />
          <label className="btn-secondary-cream" style={{ cursor: 'pointer' }}>
            <IconFileUpload size={15} />
            {dbcDatabase ? `DBC: ${dbcDatabase.fileName}` : 'Import .DBC'}
            <input type="file" accept=".dbc" hidden onChange={(e) => void handleDbcUpload(e)} />
          </label>
          <button
            type="button"
            className={running ? 'btn-danger-soft' : 'btn-primary-tan'}
            onClick={() => void toggleMonitor()}
          >
            {running ? <IconPlayerStop size={15} /> : <IconPlayerPlay size={15} />}
            {running ? 'Stop Monitor' : 'Start Monitor'}
          </button>
        </div>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', fontSize: 13, borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--muted)', borderBottom: '1px solid var(--track)' }}>
              <th style={{ padding: '8px 6px' }}>CAN ID</th>
              <th>DLC</th>
              <th>Data Bytes (changed highlighted)</th>
              <th>Count</th>
              <th>Delta</th>
              <th>DBC Signals</th>
            </tr>
          </thead>
          <tbody>
            {frames.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: 20, textAlign: 'center', color: 'var(--muted)' }}>
                  Click Start Monitor to inspect live CAN traffic.
                </td>
              </tr>
            ) : (
              frames.map((f) => (
                <tr key={f.id} style={{ borderBottom: '1px solid var(--track)' }}>
                  <td className="tabular-nums" style={{ padding: '8px 6px', fontWeight: 700 }}>
                    0x{f.id}
                  </td>
                  <td className="tabular-nums">{f.dlc}</td>
                  <td style={{ fontFamily: 'ui-monospace, monospace' }}>
                    {f.data.map((b, idx) => {
                      const changed = Boolean((f.changedMask >> idx) & 1);
                      return (
                        <span
                          key={idx}
                          style={{
                            display: 'inline-block',
                            padding: '1px 5px',
                            marginRight: 4,
                            borderRadius: 6,
                            background: changed ? 'var(--accent-soft)' : 'transparent',
                            fontWeight: changed ? 700 : 400,
                          }}
                        >
                          {b.toString(16).toUpperCase().padStart(2, '0')}
                        </span>
                      );
                    })}
                  </td>
                  <td className="tabular-nums">{f.count}</td>
                  <td className="tabular-nums">{f.deltaMs} ms</td>
                  <td style={{ fontSize: 12, color: 'var(--muted)' }}>
                    {f.decodedSignals
                      ? Object.entries(f.decodedSignals)
                          .map(([k, v]) => `${k}: ${v}`)
                          .join(' | ')
                      : '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
