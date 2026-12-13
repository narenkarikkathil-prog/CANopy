import React, { useEffect, useMemo, useState } from 'react';
import {
  IconCircle,
  IconCircleCheckFilled,
  IconDotsCircleHorizontal,
  IconSearch,
  IconShare,
} from '@tabler/icons-react';
import { useBLE } from '../../context/BLEContext';
import { useVehicle } from '../../context/VehicleContext';
import { useWidgets } from '../../context/WidgetContext';

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const RecordView: React.FC = () => {
  const { availableCommands } = useVehicle();
  const { widgets } = useWidgets();
  const {
    isRecording,
    recordingDuration,
    recordedSamplesCount,
    startRecording,
    stopRecording,
    deleteRecording,
    exportRecordingCSV,
  } = useBLE();

  const [searchText, setSearchText] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [hasInitialized, setHasInitialized] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const dashboardIds = useMemo(
    () => new Set(widgets.map((w) => w.signalSourceId)),
    [widgets]
  );

  useEffect(() => {
    if (!hasInitialized && availableCommands.length > 0) {
      setSelectedIds(new Set(dashboardIds));
      setHasInitialized(true);
    }
  }, [hasInitialized, availableCommands.length, dashboardIds]);

  const filteredCommands = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const matching = availableCommands.filter(
      (cmd) =>
        !q ||
        cmd.commandName.toLowerCase().includes(q) ||
        cmd.modePid.toLowerCase().includes(q) ||
        cmd.header.toLowerCase().includes(q)
    );
    if (!q) {
      return [...matching].sort((a, b) => {
        const aSel = selectedIds.has(a.id) ? 1 : 0;
        const bSel = selectedIds.has(b.id) ? 1 : 0;
        if (aSel !== bSel) return bSel - aSel;
        const aDash = dashboardIds.has(a.id) ? 1 : 0;
        const bDash = dashboardIds.has(b.id) ? 1 : 0;
        if (aDash !== bDash) return bDash - aDash;
        return a.commandName.localeCompare(b.commandName);
      });
    }
    return matching;
  }, [availableCommands, searchText, selectedIds, dashboardIds]);

  const toggleSignal = (id: string) => {
    if (isRecording) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div>
      {/* Sticky Header */}
      <header className="canopy-navbar">
        <div className="canopy-navbar-inner">
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Record</h1>

          <div style={{ position: 'relative' }}>
            <button
              onClick={() => setShowMenu((m) => !m)}
              aria-label="Recording signal options"
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--accent)',
                minWidth: 36,
                minHeight: 36,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
              }}
            >
              <IconDotsCircleHorizontal size={22} />
            </button>

            {showMenu && (
              <>
                <div
                  style={{ position: 'fixed', inset: 0, zIndex: 45 }}
                  onClick={() => setShowMenu(false)}
                />
                <div
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: 'calc(100% + 6px)',
                    width: 200,
                    backgroundColor: 'var(--card)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 12,
                    boxShadow: 'var(--shadow-sheet)',
                    zIndex: 50,
                    padding: '4px 0',
                  }}
                >
                  <button
                    disabled={isRecording}
                    onClick={() => {
                      setSelectedIds(new Set(dashboardIds));
                      setShowMenu(false);
                    }}
                    style={menuBtnStyle}
                  >
                    Match Dashboard
                  </button>
                  <button
                    disabled={isRecording}
                    onClick={() => {
                      setSelectedIds(new Set(availableCommands.map((c) => c.id)));
                      setShowMenu(false);
                    }}
                    style={menuBtnStyle}
                  >
                    Select All
                  </button>
                  <button
                    disabled={isRecording || selectedIds.size === 0}
                    onClick={() => {
                      setSelectedIds(new Set());
                      setShowMenu(false);
                    }}
                    style={{ ...menuBtnStyle, color: 'var(--critical)' }}
                  >
                    Clear Selection
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="canopy-page canopy-page--narrow" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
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
            placeholder="Search signals or PIDs"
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

        {/* Recording Header Card */}
        <div className="ios-card-group">
          <div className="ios-row" style={{ padding: '14px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 999,
                  backgroundColor: 'var(--critical)',
                  opacity: isRecording ? 1 : 0.65,
                  flexShrink: 0,
                }}
              />
              <div>
                <div className="tabular-nums" style={{ fontSize: 15, fontWeight: 600 }}>
                  {isRecording
                    ? `Recording • ${formatElapsed(recordingDuration)}`
                    : 'CSV Telemetry Log'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {isRecording
                    ? `Capturing ${selectedIds.size} signal${selectedIds.size === 1 ? '' : 's'} (${recordedSamplesCount} samples)`
                    : `${selectedIds.size} signal${selectedIds.size === 1 ? '' : 's'} ready to record`}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {!isRecording && recordedSamplesCount > 0 && (
                <button
                  onClick={async () => {
                    const res = await exportRecordingCSV();
                    if (res === 'shared') setExportNotice('Opened Share Sheet to save CSV.');
                    else if (res === 'downloaded') setExportNotice('CSV file downloaded.');
                  }}
                  aria-label="Share or save last CSV recording"
                  style={{
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--accent)',
                    padding: 6,
                    cursor: 'pointer',
                    display: 'inline-flex',
                  }}
                >
                  <IconShare size={19} />
                </button>
              )}

              <button
                disabled={!isRecording && selectedIds.size === 0}
                onClick={async () => {
                  if (isRecording) {
                    stopRecording();
                    const res = await exportRecordingCSV();
                    if (res === 'shared') {
                      setExportNotice('Recording stopped. Opened Share Sheet to save CSV.');
                    } else if (res === 'downloaded') {
                      setExportNotice('Recording stopped. CSV file downloaded.');
                    } else {
                      setExportNotice('Recording stopped (no samples captured yet).');
                    }
                  } else {
                    setExportNotice(null);
                    startRecording(Array.from(selectedIds));
                  }
                }}
                style={{
                  border: 'none',
                  borderRadius: 999,
                  padding: '8px 16px',
                  fontSize: 14,
                  fontWeight: 600,
                  backgroundColor: isRecording ? 'var(--critical)' : 'var(--elevated)',
                  color: isRecording ? '#FFFFFF' : 'var(--text-primary)',
                  opacity: !isRecording && selectedIds.size === 0 ? 0.5 : 1,
                  cursor: !isRecording && selectedIds.size === 0 ? 'not-allowed' : 'pointer',
                }}
              >
                {isRecording ? 'Stop' : 'Record'}
              </button>
            </div>
          </div>

          {!isRecording && (recordedSamplesCount > 0 || exportNotice) && (
            <div
              className="ios-row"
              style={{
                backgroundColor: 'var(--elevated)',
                fontSize: 12,
                color: 'var(--text-muted)',
              }}
            >
              <span>
                {exportNotice ||
                  `${recordedSamplesCount} sample${recordedSamplesCount === 1 ? '' : 's'} captured (${formatElapsed(recordingDuration)})`}
              </span>
              {recordedSamplesCount > 0 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                  <button
                    onClick={async () => {
                      const res = await exportRecordingCSV();
                      if (res === 'shared') setExportNotice('Opened Share Sheet to save CSV.');
                      else if (res === 'downloaded') setExportNotice('CSV file downloaded.');
                    }}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--accent)',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    Save / Share
                  </button>
                  <button
                    onClick={() => {
                      deleteRecording();
                      setExportNotice(null);
                    }}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--critical)',
                      fontSize: 12,
                      fontWeight: 500,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Signals List */}
        {filteredCommands.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 40, color: 'var(--text-muted)', fontSize: 14 }}>
            No matching signals for &ldquo;{searchText}&rdquo;
          </div>
        ) : (
          <div>
            <div
              className="ios-section-header"
              style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 4 }}
            >
              <span>Signals ({selectedIds.size} selected)</span>
              {isRecording && <span style={{ textTransform: 'none' }}>Locked while recording</span>}
            </div>
            <div className="ios-card-group">
              {filteredCommands.map((cmd) => {
                const isSelected = selectedIds.has(cmd.id);
                const onDash = dashboardIds.has(cmd.id);
                return (
                  <button
                    key={cmd.id}
                    disabled={isRecording}
                    onClick={() => toggleSignal(cmd.id)}
                    className="ios-row"
                    style={{
                      width: '100%',
                      borderLeft: 'none',
                      borderRight: 'none',
                      borderTop: 'none',
                      background: 'transparent',
                      cursor: isRecording ? 'default' : 'pointer',
                      textAlign: 'left',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
                      {isSelected ? (
                        <IconCircleCheckFilled size={21} color="var(--accent)" />
                      ) : (
                        <IconCircle size={21} color="var(--text-muted)" opacity={0.5} />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: 14,
                            fontWeight: 500,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {cmd.commandName}
                        </div>
                        <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {cmd.header} • {cmd.modePid}
                          {cmd.units ? ` • ${cmd.units}` : ''}
                        </div>
                      </div>
                    </div>

                    {onDash && (
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: 'var(--accent)',
                          backgroundColor: 'var(--accent-soft)',
                          padding: '3px 8px',
                          borderRadius: 999,
                          flexShrink: 0,
                        }}
                      >
                        Dashboard
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const menuBtnStyle: React.CSSProperties = {
  width: '100%',
  padding: '10px 14px',
  border: 'none',
  background: 'transparent',
  color: 'var(--text-primary)',
  fontSize: 14,
  textAlign: 'left',
  cursor: 'pointer',
};
