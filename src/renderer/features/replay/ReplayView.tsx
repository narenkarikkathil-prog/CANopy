import React, { useMemo, useRef, useState } from 'react';
import { IconDownload, IconFileUpload } from '@tabler/icons-react';
import { UPlotChart } from '../dashboard/UPlotChart';

interface ParsedSession {
  fileName: string;
  channels: string[];
  rows: Array<{ t: number; values: Record<string, number> }>;
}

function parseCsvLog(text: string, fileName: string): ParsedSession {
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim().length > 0);
  if (lines.length < 2) return { fileName, channels: [], rows: [] };

  const headers = lines[0].split(',').map((h) => h.trim());
  const msIdx = headers.findIndex((h) => h.toLowerCase().includes('timestamp (ms)'));
  const channelStart = headers.findIndex((h) => h.toLowerCase() === 'marker') !== -1 ? 4 : 1;
  const channels = headers.slice(channelStart);

  const rows: Array<{ t: number; values: Record<string, number> }> = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    const tMs = msIdx !== -1 ? Number(cols[msIdx]) : i * 100;
    const values: Record<string, number> = {};
    channels.forEach((ch, cIdx) => {
      const num = Number(cols[channelStart + cIdx]);
      if (Number.isFinite(num)) values[ch] = num;
    });
    rows.push({ t: tMs / 1000, values });
  }
  return { fileName, channels, rows };
}

export const ReplayView: React.FC = () => {
  const [session, setSession] = useState<ParsedSession | null>(null);
  const [selectedChannel, setSelectedChannel] = useState<string>('');
  const [scrubIndex, setScrubIndex] = useState(0);
  const chartBoxRef = useRef<HTMLDivElement | null>(null);

  const handleLoadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseCsvLog(text, file.name);
    setSession(parsed);
    setSelectedChannel(parsed.channels[0] ?? '');
    setScrubIndex(0);
  };

  const channelPoints = useMemo(() => {
    if (!session || !selectedChannel) return [];
    return session.rows
      .filter((r) => r.values[selectedChannel] !== undefined)
      .map((r) => ({ t: r.t, v: r.values[selectedChannel] }));
  }, [session, selectedChannel]);

  const stats = useMemo(() => {
    if (channelPoints.length === 0) return null;
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    for (const p of channelPoints) {
      if (p.v < min) min = p.v;
      if (p.v > max) max = p.v;
      sum += p.v;
    }
    return {
      min: min.toFixed(2),
      max: max.toFixed(2),
      avg: (sum / channelPoints.length).toFixed(2),
      count: channelPoints.length,
    };
  }, [channelPoints]);

  const handleExportPng = () => {
    const canvas = chartBoxRef.current?.querySelector('canvas');
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${session?.fileName || 'canopy-chart'}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <section className="connection-card">
      <div className="connection-card-header">
        <div>
          <h2 className="connection-title">Session Replay &amp; Analysis</h2>
          <p className="connection-subtitle">
            Open recorded CSV logs, scrub through time, inspect statistics, and export charts as PNG
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <label className="btn-primary-tan" style={{ cursor: 'pointer' }}>
            <IconFileUpload size={15} /> Open CSV Log
            <input type="file" accept=".csv" hidden onChange={(e) => void handleLoadFile(e)} />
          </label>
          {session && (
            <button type="button" className="btn-secondary-cream" onClick={handleExportPng}>
              <IconDownload size={15} /> Export PNG
            </button>
          )}
        </div>
      </div>

      {session ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <strong>{session.fileName}</strong>
            <select
              value={selectedChannel}
              onChange={(e) => setSelectedChannel(e.target.value)}
              className="at-input"
              style={{ maxWidth: 280 }}
            >
              {session.channels.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </div>

          {stats && (
            <div className="caps-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
              <div className="caps-item">
                <div className="caps-label">Min</div>
                <div className="caps-value tabular-nums">{stats.min}</div>
              </div>
              <div className="caps-item">
                <div className="caps-label">Max</div>
                <div className="caps-value tabular-nums">{stats.max}</div>
              </div>
              <div className="caps-item">
                <div className="caps-label">Average</div>
                <div className="caps-value tabular-nums">{stats.avg}</div>
              </div>
              <div className="caps-item">
                <div className="caps-label">Samples</div>
                <div className="caps-value tabular-nums">{stats.count}</div>
              </div>
            </div>
          )}

          <div ref={chartBoxRef}>
            <UPlotChart
              points={channelPoints}
              label={selectedChannel}
              unit=""
              height={260}
              windowSec={Math.max(30, channelPoints.length)}
            />
          </div>

          {session.rows.length > 0 && (
            <div>
              <label style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                Timeline Scrubber (Row {scrubIndex + 1} / {session.rows.length}) — Value:{' '}
                <strong>
                  {session.rows[scrubIndex]?.values[selectedChannel]?.toFixed(2) ?? '—'}
                </strong>
              </label>
              <input
                type="range"
                min={0}
                max={session.rows.length - 1}
                value={scrubIndex}
                onChange={(e) => setScrubIndex(Number(e.target.value))}
                style={{ width: '100%' }}
              />
            </div>
          )}
        </div>
      ) : (
        <div className="empty-state-box">
          <IconFileUpload size={26} />
          <h3>No session log loaded</h3>
          <p style={{ fontSize: 13 }}>
            Open a recorded CANopy CSV log file to inspect time-series telemetry, scrub samples, and export PNG charts.
          </p>
        </div>
      )}
    </section>
  );
};
