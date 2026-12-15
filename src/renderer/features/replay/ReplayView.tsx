import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleDot,
  Download,
  FileUp,
  FolderOpen,
  Gauge,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
} from 'lucide-react';
import type { RecentLogEntry } from '../../../shared/types';
import { useTelemetryStore } from '../../stores/useTelemetryStore';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';
import { UPlotChart, type ExtraSeriesData } from '../dashboard/UPlotChart';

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

function formatDuration(sec?: number): string {
  if (sec === undefined || !Number.isFinite(sec)) return '—';
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return `${mins}m ${rem}s`;
}

function formatChannelLabel(ch: string): string {
  const withoutVehicle = ch.replace(/^[a-z0-9_]+?_([A-Z0-9_]+)$/, '$1');
  return withoutVehicle.replace(/_/g, ' ');
}

export const ReplayView: React.FC = () => {
  const { loggerStatus, startRecording, stopRecording, addMarker, openLogsFolder, logsDir, fetchLogsDir, selectLogsDir } =
    useTelemetryStore();
  const pushToast = useWorkspaceStore((s) => s.pushToast);

  const [session, setSession] = useState<ParsedSession | null>(null);
  const [selectedChannel, setSelectedChannel] = useState<string>('');
  const [overlayChannels, setOverlayChannels] = useState<string[]>([]);
  const [scrubIndex, setScrubIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [dragOver, setDragOver] = useState(false);
  const [recentLogs, setRecentLogs] = useState<RecentLogEntry[]>([]);
  const [sessionAliases, setSessionAliases] = useState<Record<string, string>>(() => {
    try {
      const r = localStorage.getItem('canopy_session_aliases');
      return r ? (JSON.parse(r) as Record<string, string>) : {};
    } catch {
      return {};
    }
  });
  const [markerText, setMarkerText] = useState('');
  const chartBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    void fetchLogsDir();
  }, [fetchLogsDir]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const list = await window.canopy?.listRecentLogs();
        if (active && Array.isArray(list)) setRecentLogs(list);
      } catch {
        // ignore
      }
    })();
    return () => {
      active = false;
    };
  }, [loggerStatus.isRecording, logsDir]);

  // Playback timer
  useEffect(() => {
    if (!playing || !session || session.rows.length === 0) return;
    const intervalMs = Math.max(25, Math.round(100 / speed));
    const timer = setInterval(() => {
      setScrubIndex((idx) => {
        const next = idx + 1;
        if (next >= session.rows.length) {
          setPlaying(false);
          return idx;
        }
        return next;
      });
    }, intervalMs);
    return () => clearInterval(timer);
  }, [playing, session, speed]);

  const loadCsvText = (text: string, fileName: string) => {
    const parsed = parseCsvLog(text, fileName);
    setSession(parsed);
    setSelectedChannel(parsed.channels[0] ?? '');
    setOverlayChannels([]);
    setScrubIndex(0);
    setPlaying(false);
  };

  const handleLoadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    loadCsvText(await file.text(), file.name);
  };

  const handleDropFile = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    loadCsvText(await file.text(), file.name);
  };

  const handleOpenRecent = async (fileName: string) => {
    try {
      const text = await window.canopy?.readLogFile(fileName);
      if (text) loadCsvText(text, fileName);
    } catch {
      // ignore
    }
  };

  const renameSession = (fileName: string) => {
    const current = sessionAliases[fileName] ?? fileName;
    const next = window.prompt('Rename session label:', current);
    if (!next || !next.trim()) return;
    const updated = { ...sessionAliases, [fileName]: next.trim() };
    setSessionAliases(updated);
    localStorage.setItem('canopy_session_aliases', JSON.stringify(updated));
  };

  const handleLoadToDashboard = () => {
    if (!session || session.rows.length === 0) return;
    const row = session.rows[scrubIndex] ?? session.rows[0];
    useTelemetryStore.setState((prev) => ({
      values: { ...prev.values, ...row.values },
    }));
    pushToast(`Loaded sample #${scrubIndex + 1} into Dashboard`, 'success');
  };

  const channelPoints = useMemo(() => {
    if (!session || !selectedChannel) return [];
    return session.rows
      .filter((r) => r.values[selectedChannel] !== undefined)
      .map((r) => ({ t: r.t, v: r.values[selectedChannel] }));
  }, [session, selectedChannel]);

  const extraSeries: ExtraSeriesData[] = useMemo(() => {
    if (!session || overlayChannels.length === 0) return [];
    const palette = ['#34D399', '#A78BFA', '#F59E0B'];
    return overlayChannels.map((ch, idx) => ({
      label: ch,
      unit: '',
      color: palette[idx % palette.length],
      points: session.rows
        .filter((r) => r.values[ch] !== undefined)
        .map((r) => ({ t: r.t, v: r.values[ch] })),
    }));
  }, [session, overlayChannels]);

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

  const handleExportCsv = () => {
    if (!session) return;
    const header = ['Timestamp (s)', ...session.channels].join(',');
    const body = session.rows
      .map((r) => [r.t.toFixed(3), ...session.channels.map((c) => r.values[c] ?? '')].join(','))
      .join('\n');
    const blob = new Blob([`${header}\n${body}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `export-${session.fileName}`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Record Controls Card */}
      <section className="connection-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 className="connection-title" style={{ fontSize: 16 }}>
            Session Recording
          </h2>
          <p className="connection-subtitle" style={{ marginTop: 2 }}>
            {loggerStatus.isRecording
              ? `Recording active · ${loggerStatus.sampleCount} samples (${(loggerStatus.bytesWritten / 1024).toFixed(1)} KB)`
              : logsDir
                ? `Saving CSV recordings to: ${logsDir}`
                : 'Record live telemetry to CSV in Desktop/CSVRecordings'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {loggerStatus.isRecording ? (
            <>
              <input
                type="text"
                className="styled-input"
                placeholder="Marker note…"
                value={markerText}
                onChange={(e) => setMarkerText(e.target.value)}
                style={{ width: 150 }}
              />
              <button
                type="button"
                className="btn-secondary-cream"
                onClick={() => {
                  void addMarker(markerText || 'Marker');
                  setMarkerText('');
                }}
              >
                <Plus size={14} strokeWidth={1.5} /> Add Marker
              </button>
              <button
                type="button"
                className="btn-danger-cream"
                onClick={() => void stopRecording()}
              >
                <Square size={14} strokeWidth={1.5} /> Stop Recording
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn-primary-cream"
              onClick={() => void startRecording({ format: 'csv' })}
            >
              <CircleDot size={14} strokeWidth={1.5} /> Start CSV Recording
            </button>
          )}
          <button
            type="button"
            className="btn-secondary-cream"
            disabled={loggerStatus.isRecording}
            title={loggerStatus.isRecording ? 'Stop recording before changing folder' : 'Choose recordings folder'}
            onClick={async () => {
              const nextDir = await selectLogsDir();
              if (nextDir) {
                pushToast(`Recordings folder set to ${nextDir}`, 'success');
              }
            }}
          >
            Choose Folder
          </button>
          <button
            type="button"
            className="btn-secondary-cream"
            onClick={() => void openLogsFolder()}
          >
            <FolderOpen size={14} strokeWidth={1.5} /> Open Folder
          </button>
        </div>
      </section>

      {/* Replay & Analysis Card */}
      <section
        className="connection-card"
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => void handleDropFile(e)}
        style={{ borderColor: dragOver ? 'var(--accent)' : undefined }}
      >
        <div className="connection-card-header">
          <div>
            <h2 className="connection-title" style={{ fontSize: 16 }}>Replay &amp; Analysis</h2>
            <p className="connection-subtitle">
              Drop a CSV log, scrub or play back at 0.25×–8×, overlay channels, or load into Dashboard
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <label
              className="btn-secondary-cream"
              style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px' }}
            >
              <FileUp size={14} strokeWidth={1.5} /> Open CSV Log
              <input type="file" accept=".csv" hidden onChange={(e) => void handleLoadFile(e)} />
            </label>
            {session && (
              <>
                <button type="button" className="btn-secondary-cream" onClick={handleLoadToDashboard}>
                  <Gauge size={14} strokeWidth={1.5} /> Load into Dashboard
                </button>
                <button type="button" className="btn-secondary-cream" onClick={handleExportCsv}>
                  <Download size={14} strokeWidth={1.5} /> CSV
                </button>
                <button type="button" className="btn-secondary-cream" onClick={handleExportPng}>
                  <Download size={14} strokeWidth={1.5} /> PNG
                </button>
              </>
            )}
          </div>
        </div>

        {session ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <strong className="mono" style={{ fontSize: 13 }}>
                {sessionAliases[session.fileName] ?? session.fileName}
              </strong>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--muted)' }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#D9A55B', display: 'inline-block' }} />
                <span>Variable:</span>
                <select
                  aria-label="Primary replay variable"
                  value={selectedChannel}
                  onChange={(e) => setSelectedChannel(e.target.value)}
                  className="styled-select"
                  style={{ maxWidth: 260, width: 'auto' }}
                >
                  {session.channels.map((ch) => (
                    <option key={ch} value={ch}>
                      {formatChannelLabel(ch)}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                className={playing ? 'btn-danger-cream' : 'btn-primary-cream'}
                style={{ minHeight: 30, padding: '4px 10px' }}
                onClick={() => setPlaying((p) => !p)}
              >
                {playing ? <Pause size={13} strokeWidth={1.5} /> : <Play size={13} strokeWidth={1.5} />}
                {playing ? 'Pause' : 'Play'}
              </button>

              <button
                type="button"
                className="btn-secondary-cream"
                style={{ minHeight: 30, padding: '4px 10px' }}
                onClick={() => setScrubIndex(0)}
                title="Restart playback from beginning"
              >
                <RotateCcw size={13} strokeWidth={1.5} /> Restart
              </button>

              <select
                aria-label="Playback speed"
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="styled-select mono"
                style={{ width: 82 }}
              >
                {[0.25, 0.5, 1, 2, 4, 8].map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>

              <button
                type="button"
                className="btn-secondary-cream"
                onClick={() => setSession(null)}
              >
                Close Log
              </button>
            </div>

            {session.channels.length > 1 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>Overlay:</span>
                {session.channels
                  .filter((c) => c !== selectedChannel)
                  .slice(0, 6)
                  .map((ch) => {
                    const active = overlayChannels.includes(ch);
                    return (
                      <button
                        key={ch}
                        type="button"
                        className={`transport-pill ${active ? 'active' : ''}`}
                        style={{ minHeight: 24, padding: '2px 8px', fontSize: 11 }}
                        onClick={() =>
                          setOverlayChannels((prev) =>
                            active ? prev.filter((x) => x !== ch) : [...prev, ch]
                          )
                        }
                      >
                        {formatChannelLabel(ch)}
                      </button>
                    );
                  })}
              </div>
            )}

            {stats && (
              <div className="caps-grid" style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
                <div className="caps-item">
                  <div className="caps-label">Min</div>
                  <div className="caps-value mono tabular-nums">{stats.min}</div>
                </div>
                <div className="caps-item">
                  <div className="caps-label">Max</div>
                  <div className="caps-value mono tabular-nums">{stats.max}</div>
                </div>
                <div className="caps-item">
                  <div className="caps-label">Average</div>
                  <div className="caps-value mono tabular-nums">{stats.avg}</div>
                </div>
                <div className="caps-item">
                  <div className="caps-label">Rows</div>
                  <div className="caps-value mono tabular-nums">{stats.count}</div>
                </div>
              </div>
            )}

            <div ref={chartBoxRef}>
              <UPlotChart
                points={channelPoints}
                label={formatChannelLabel(selectedChannel)}
                unit=""
                height={260}
                windowSec={0}
                extraSeries={extraSeries}
              />
            </div>

            {session.rows.length > 0 && (
              <div>
                <label style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                  Cursor (Row {scrubIndex + 1} / {session.rows.length} · t={session.rows[scrubIndex]?.t.toFixed(2)}s) —{' '}
                  <strong style={{ color: 'var(--accent)' }}>{formatChannelLabel(selectedChannel)}:</strong>{' '}
                  <strong className="mono tabular-nums" style={{ color: 'var(--text)' }}>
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
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div
              className="empty-state-box"
              style={{
                borderColor: dragOver ? 'var(--accent)' : undefined,
                background: dragOver ? 'var(--accent-soft)' : undefined,
              }}
            >
              <FileUp size={24} strokeWidth={1.5} />
              <h3>Drop a CSV log here or click Open CSV Log</h3>
              <p style={{ fontSize: 12.5 }}>
                Inspect time-series telemetry, scrub or play back, and export PNG/CSV.
              </p>
            </div>

            {recentLogs.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--muted)' }}>
                  Recent Sessions
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {recentLogs.map((log) => (
                    <div
                      key={log.fileName}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 14px',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border)',
                        background: 'var(--bg)',
                        gap: 12,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => renameSession(log.fileName)}
                          title="Click to rename session label"
                          style={{
                            background: 'transparent',
                            border: 'none',
                            padding: 0,
                            minHeight: 'auto',
                            fontFamily: 'var(--font-mono)',
                            fontSize: 12.5,
                            fontWeight: 500,
                            color: 'var(--text)',
                          }}
                        >
                          {sessionAliases[log.fileName] ?? log.fileName}
                        </button>
                        <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                          {formatDuration(log.durationSec)}
                        </span>
                        <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                          {(log.sizeBytes / 1024).toFixed(1)} KB
                        </span>
                        <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                          {log.signalCount ?? '—'} signals
                        </span>
                        <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                          {new Date(log.modifiedAt).toLocaleString()}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn-secondary-cream"
                        style={{ minHeight: 28, padding: '3px 10px', fontSize: 12 }}
                        onClick={() => void handleOpenRecent(log.fileName)}
                      >
                        <Play size={13} strokeWidth={1.5} /> Load
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
