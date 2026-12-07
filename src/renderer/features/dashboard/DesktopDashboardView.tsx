import React, { useMemo, useState } from 'react';
import {
  IconAlertTriangle,
  IconArrowDown,
  IconArrowUp,
  IconExternalLink,
  IconMaximize,
  IconMinimize,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconRecordMail,
  IconTrash,
} from '@tabler/icons-react';
import type { SignalDefinition } from '../../../shared/types';
import { convertUnit } from '../../../shared/unitConverter';
import { useVehicle } from '../../context/VehicleContext';
import { useConnectionStore } from '../../stores/useConnectionStore';
import { useTelemetryStore } from '../../stores/useTelemetryStore';
import {
  useWorkspaceStore,
  type DesktopWidget,
  type DesktopWidgetType,
} from '../../stores/useWorkspaceStore';
import { UPlotChart } from './UPlotChart';

export const DesktopDashboardView: React.FC<{ isPopout?: boolean }> = ({ isPopout = false }) => {
  const { activeVehicle } = useVehicle();
  const connectionState = useConnectionStore((s) => s.state);
  const {
    isPolling,
    pollingRateHz,
    actualRateHz,
    unitSystem,
    values,
    history,
    recentAlerts,
    loggerStatus,
    startPolling,
    stopPolling,
    setPollingRateHz,
    setUnitSystem,
    dismissAlert,
    startRecording,
    stopRecording,
    addMarker,
    openLogsFolder,
  } = useTelemetryStore();

  const {
    layouts,
    activeLayoutId,
    isFullscreenDash,
    editLayoutMode,
    setActiveLayout,
    addLayout,
    addWidget,
    removeWidget,
    moveWidget,
    resizeWidget,
    setFullscreenDash,
    setEditLayoutMode,
    pushToast,
  } = useWorkspaceStore();

  const [newWidgetOpen, setNewWidgetOpen] = useState(false);
  const [newWidgetType, setNewWidgetType] = useState<DesktopWidgetType>('gauge');
  const [newWidgetSignalId, setNewWidgetSignalId] = useState('');
  const [markerText, setMarkerText] = useState('');

  const activeLayout = useMemo(
    () => layouts.find((l) => l.id === activeLayoutId) ?? layouts[0],
    [layouts, activeLayoutId]
  );

  const signalDefs: SignalDefinition[] = useMemo(
    () =>
      activeVehicle.commands.map((c) => ({
        id: c.id,
        vehicleName: c.vehicleName,
        commandName: c.commandName,
        header: c.header,
        modePid: c.modePid,
        formula: c.formula,
        units: c.units,
        minVal: c.minVal,
        maxVal: c.maxVal,
        category: c.category,
        description: c.description,
        isCustom: c.isCustom,
        obdbFmt: c.obdbFmt,
      })),
    [activeVehicle.commands]
  );

  const resolveSignal = (signalId: string): SignalDefinition | undefined => {
    const direct = signalDefs.find((s) => s.id === signalId);
    if (direct) return direct;
    const pid = signalId.replace(/^std-/i, '').toLowerCase();
    return (
      signalDefs.find((s) => s.modePid.toLowerCase() === pid) ??
      signalDefs.find((s) => s.id.toLowerCase().endsWith(pid))
    );
  };

  const handleTogglePolling = () => {
    if (isPolling) {
      void stopPolling();
      return;
    }
    const widgetSignalIds = new Set<string>();
    for (const w of activeLayout.widgets) {
      if (w.signalId) widgetSignalIds.add(w.signalId);
      if (w.tireSignals) {
        if (w.tireSignals.fl) widgetSignalIds.add(w.tireSignals.fl);
        if (w.tireSignals.fr) widgetSignalIds.add(w.tireSignals.fr);
        if (w.tireSignals.rl) widgetSignalIds.add(w.tireSignals.rl);
        if (w.tireSignals.rr) widgetSignalIds.add(w.tireSignals.rr);
      }
    }
    const widgetSignals = Array.from(widgetSignalIds)
      .map((id) => resolveSignal(id))
      .filter((s): s is SignalDefinition => Boolean(s));
    const toPoll = widgetSignals.length > 0 ? widgetSignals : signalDefs.slice(0, 6);
    void startPolling(toPoll);
  };

  const findTireSignals = () => {
    const findCorner = (re: RegExp) =>
      signalDefs.find((s) => re.test(`${s.id} ${s.commandName}`))?.id;
    return {
      fl: findCorner(/front.?left|fl.*tire/i),
      fr: findCorner(/front.?right|fr.*tire/i),
      rl: findCorner(/rear.?left|rl.*tire/i),
      rr: findCorner(/rear.?right|rr.*tire/i),
    };
  };

  const handleCreateWidget = (e: React.FormEvent) => {
    e.preventDefault();
    const targetSigId = newWidgetSignalId || signalDefs[0]?.id;
    if (!targetSigId) return;
    const sig = resolveSignal(targetSigId);
    const widget: DesktopWidget = {
      id: `w-${Date.now()}`,
      type: newWidgetType,
      signalId: targetSigId,
      tireSignals: newWidgetType === 'tires' ? findTireSignals() : undefined,
      title: newWidgetType === 'tires' ? 'Tire Pressures' : undefined,
      colSpan: newWidgetType === 'lineGraph' ? 2 : 1,
      min: sig?.minVal ?? 0,
      max: sig?.maxVal ?? 100,
      windowSec: 30,
    };
    addWidget(widget);
    pushToast(`Added ${newWidgetType === 'tires' ? 'Tires' : sig?.commandName ?? 'widget'} to dashboard`, 'success');
    setNewWidgetOpen(false);
  };

  const isConnected = connectionState === 'connected';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Active Alerts Strip */}
      {recentAlerts.length > 0 && (
        <div
          role="alert"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            padding: '10px 14px',
            borderRadius: 16,
            background: 'rgba(181, 69, 58, 0.1)',
            border: '1px solid rgba(181, 69, 58, 0.3)',
          }}
        >
          {recentAlerts.map((a) => (
            <button
              key={`${a.ruleId}-${a.timestamp}`}
              type="button"
              onClick={() => dismissAlert(a.ruleId, a.timestamp)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                border: 'none',
                borderRadius: 999,
                padding: '4px 10px',
                background: 'var(--card)',
                color: 'var(--error)',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <IconAlertTriangle size={14} />
              {a.signalName}: {a.value.toFixed(1)} ({a.operator} {a.threshold}) ×
            </button>
          ))}
        </div>
      )}

      {/* Desktop Control Bar */}
      {!isPopout && (
        <div
          className="connection-card"
          style={{
            padding: '12px 18px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={isPolling ? 'btn-danger-soft' : 'btn-primary-tan'}
              disabled={!isConnected && !isPolling}
              onClick={handleTogglePolling}
            >
              {isPolling ? <IconPlayerStop size={16} /> : <IconPlayerPlay size={16} />}
              {isPolling ? 'Stop Live' : 'Start Live'}
            </button>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5 }}>
              Target:
              <input
                type="number"
                min={1}
                max={60}
                value={pollingRateHz}
                onChange={(e) => void setPollingRateHz(Number(e.target.value))}
                style={{
                  width: 54,
                  padding: '4px 8px',
                  borderRadius: 999,
                  border: '1px solid var(--track)',
                  background: 'var(--bg)',
                  color: 'var(--text)',
                }}
              />
              Hz
            </label>

            {isPolling && (
              <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--muted)' }}>
                Measured: <strong>{actualRateHz.toFixed(1)} Hz</strong>
              </span>
            )}

            <button
              type="button"
              className="btn-secondary-cream"
              onClick={() => setUnitSystem(unitSystem === 'metric' ? 'imperial' : 'metric')}
            >
              Units: {unitSystem === 'metric' ? 'Metric' : 'Imperial'}
            </button>

            <select
              aria-label="Dashboard layout"
              value={activeLayout.id}
              onChange={(e) => setActiveLayout(e.target.value)}
              style={{
                padding: '6px 12px',
                borderRadius: 999,
                border: '1px solid var(--track)',
                background: 'var(--bg)',
                color: 'var(--text)',
                fontSize: 12.5,
              }}
            >
              {layouts.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="btn-secondary-cream"
              onClick={() => addLayout(`Layout ${layouts.length + 1}`)}
            >
              + Layout
            </button>

            <button
              type="button"
              className="btn-secondary-cream"
              onClick={() => setEditLayoutMode(!editLayoutMode)}
              title="Toggle widget move/resize controls"
            >
              {editLayoutMode ? 'Done Editing' : 'Edit Layout'}
            </button>

            <button
              type="button"
              className="btn-secondary-cream"
              onClick={() => setNewWidgetOpen((v) => !v)}
            >
              <IconPlus size={14} /> Widget
            </button>
          </div>

          {/* Recording & Window Controls */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {loggerStatus.isRecording ? (
              <>
                <button
                  type="button"
                  className="btn-danger-soft"
                  onClick={() => void stopRecording()}
                >
                  <IconPlayerStop size={15} /> Stop Log ({loggerStatus.sampleCount})
                </button>
                <input
                  type="text"
                  placeholder="Marker note…"
                  value={markerText}
                  onChange={(e) => setMarkerText(e.target.value)}
                  style={{
                    width: 120,
                    padding: '6px 10px',
                    borderRadius: 999,
                    border: '1px solid var(--track)',
                    background: 'var(--bg)',
                    color: 'var(--text)',
                    fontSize: 12.5,
                  }}
                />
                <button
                  type="button"
                  className="btn-secondary-cream"
                  onClick={() => {
                    void addMarker(markerText || 'Marker');
                    setMarkerText('');
                  }}
                >
                  + Marker
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn-secondary-cream"
                onClick={() => void startRecording({ format: 'csv' })}
              >
                <IconRecordMail size={15} /> Record CSV
              </button>
            )}

            <button
              type="button"
              className="btn-secondary-cream"
              onClick={() => void openLogsFolder()}
            >
              Logs Folder
            </button>

            <button
              type="button"
              className="btn-secondary-cream"
              title="Open multi-monitor pop-out window"
              onClick={() => void window.canopy?.openPopoutWindow(activeLayout.id)}
            >
              <IconExternalLink size={15} /> Pop-out
            </button>

            <button
              type="button"
              className="btn-secondary-cream"
              title="Toggle fullscreen dash mode"
              onClick={() => setFullscreenDash(!isFullscreenDash)}
            >
              {isFullscreenDash ? <IconMinimize size={15} /> : <IconMaximize size={15} />}
              {isFullscreenDash ? 'Exit Dash' : 'Dash'}
            </button>
          </div>
        </div>
      )}

      {/* Add Widget Inline Form */}
      {newWidgetOpen && (
        <form
          onSubmit={handleCreateWidget}
          className="connection-card"
          style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', padding: 16 }}
        >
          <select
            value={newWidgetType}
            onChange={(e) => setNewWidgetType(e.target.value as DesktopWidgetType)}
            className="at-input"
            style={{ maxWidth: 160 }}
          >
            <option value="gauge">Gauge</option>
            <option value="numeric">Number</option>
            <option value="bar">Bar</option>
            <option value="lineGraph">Line Chart (uPlot)</option>
            <option value="table">Signal Table</option>
            <option value="tires">Tires (4-Corner)</option>
          </select>
          <select
            value={newWidgetSignalId || signalDefs[0]?.id || ''}
            onChange={(e) => setNewWidgetSignalId(e.target.value)}
            className="at-input"
          >
            {signalDefs.map((s) => (
              <option key={s.id} value={s.id}>
                {s.commandName} ({s.modePid})
              </option>
            ))}
          </select>
          <button type="submit" className="btn-primary-tan">
            Add to Grid
          </button>
        </form>
      )}

      {/* Responsive Widget Grid or Empty State */}
      {activeLayout.widgets.length === 0 ? (
        <div className="empty-state-box">
          <h3>No widgets in &ldquo;{activeLayout.name}&rdquo;</h3>
          <p style={{ fontSize: 13 }}>
            Add a gauge, number, bar, or uPlot chart from the toolbar or the Signals library.
          </p>
          <button
            type="button"
            className="btn-primary-tan"
            onClick={() => setNewWidgetOpen(true)}
          >
            <IconPlus size={15} /> Add First Widget
          </button>
        </div>
      ) : (
      <div className="dashboard-widget-grid">
        {activeLayout.widgets.map((widget) => {
          const sig = resolveSignal(widget.signalId);
          const rawVal = sig ? values[sig.id] : undefined;
          const converted =
            rawVal !== undefined && sig
              ? convertUnit(rawVal, sig.units, unitSystem)
              : { value: null as number | null, unit: sig?.units ? convertUnit(0, sig.units, unitSystem).unit : '' };
          const min = widget.min ?? sig?.minVal ?? 0;
          const max = widget.max ?? sig?.maxVal ?? 100;
          const pct =
            converted.value !== null && max > min
              ? Math.max(0, Math.min(100, ((converted.value - min) / (max - min)) * 100))
              : 0;

          return (
            <article
              key={widget.id}
              className={`connection-card dashboard-widget-card ${editLayoutMode ? 'edit-mode' : ''}`}
              style={{
                gridColumn: `span ${widget.colSpan}`,
                minHeight: 172,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 10,
                padding: '18px 20px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div className="widget-metric-label">{sig?.commandName || widget.title || widget.signalId}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                    {sig?.modePid || 'OBD'} • {converted.unit || 'value'}
                  </div>
                </div>
                {!isPopout && (
                  <div className="widget-card-actions" style={{ display: 'flex', gap: 4 }}>
                    <button
                      type="button"
                      className="btn-secondary-cream"
                      style={{ padding: '4px 8px' }}
                      aria-label="Move widget up"
                      onClick={() => moveWidget(widget.id, -1)}
                    >
                      <IconArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-secondary-cream"
                      style={{ padding: '4px 8px' }}
                      aria-label="Move widget down"
                      onClick={() => moveWidget(widget.id, 1)}
                    >
                      <IconArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-secondary-cream"
                      style={{ padding: '4px 8px' }}
                      onClick={() =>
                        resizeWidget(
                          widget.id,
                          widget.colSpan === 1 ? 2 : widget.colSpan === 2 ? 3 : 1
                        )
                      }
                    >
                      {widget.colSpan}x
                    </button>
                    <button
                      type="button"
                      className="btn-danger-soft"
                      style={{ padding: '4px 8px' }}
                      aria-label="Remove widget"
                      onClick={() => removeWidget(widget.id)}
                    >
                      <IconTrash size={13} />
                    </button>
                  </div>
                )}
              </div>

              {widget.type === 'lineGraph' && sig && (
                <UPlotChart
                  points={history[sig.id] ?? []}
                  label={sig.commandName}
                  unit={converted.unit}
                  windowSec={widget.windowSec ?? 30}
                />
              )}

              {widget.type === 'numeric' && (
                converted.value !== null ? (
                  <div className="tabular-nums" style={{ fontSize: 40, fontWeight: 600 }}>
                    {converted.value.toFixed(1)}
                    <span style={{ fontSize: 15, color: 'var(--muted)', marginLeft: 8 }}>
                      {converted.unit}
                    </span>
                  </div>
                ) : (
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>Waiting for data…</div>
                )
              )}

              {widget.type === 'gauge' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {converted.value !== null ? (
                    <div className="tabular-nums" style={{ fontSize: 34, fontWeight: 600 }}>
                      {converted.value.toFixed(1)}{' '}
                      <span style={{ fontSize: 14, color: 'var(--muted)' }}>{converted.unit}</span>
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>Waiting for data…</div>
                  )}
                  <div
                    style={{
                      height: 12,
                      borderRadius: 999,
                      background: 'var(--track)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${pct}%`,
                        height: '100%',
                        background: 'var(--accent)',
                        transition: 'width 80ms linear',
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--muted)' }}>
                    <span>{min}</span>
                    <span>{max}</span>
                  </div>
                </div>
              )}

              {widget.type === 'bar' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {converted.value !== null ? (
                    <div className="tabular-nums" style={{ fontSize: 28, fontWeight: 600 }}>
                      {converted.value.toFixed(1)}{' '}
                      <span style={{ fontSize: 13.5, color: 'var(--muted)' }}>{converted.unit}</span>
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>Waiting for data…</div>
                  )}
                  <div style={{ height: 14, borderRadius: 8, background: 'var(--track)', overflow: 'hidden' }}>
                    <div
                      style={{
                        width: `${pct}%`,
                        height: '100%',
                        background: pct > 85 ? 'var(--error)' : 'var(--accent)',
                      }}
                    />
                  </div>
                </div>
              )}

              {widget.type === 'tires' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {(['fl', 'fr', 'rl', 'rr'] as const).map((corner) => {
                    const cId = widget.tireSignals?.[corner];
                    const cSig = cId ? resolveSignal(cId) : undefined;
                    const cRaw = cSig ? values[cSig.id] : undefined;
                    const cConv =
                      cRaw !== undefined && cSig
                        ? convertUnit(cRaw, cSig.units, unitSystem)
                        : null;
                    const psi =
                      cRaw !== undefined && cSig
                        ? convertUnit(cRaw, cSig.units, 'imperial').value
                        : null;
                    const statusColor =
                      psi === null
                        ? 'var(--muted)'
                        : psi < 26
                          ? 'var(--error)'
                          : psi < 30 || psi > 48
                            ? 'var(--warning)'
                            : 'var(--success)';
                    return (
                      <div
                        key={corner}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 12,
                          background: 'var(--bg)',
                          border: '1px solid var(--track)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: statusColor }}>
                          {corner.toUpperCase()}
                        </span>
                        <span className="tabular-nums" style={{ fontSize: 13.5, fontWeight: 600 }}>
                          {cConv ? `${cConv.value.toFixed(1)} ${cConv.unit}` : '—'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              {widget.type === 'table' && (
                <table style={{ width: '100%', fontSize: 12.5, borderCollapse: 'collapse' }}>
                  <tbody>
                    {signalDefs.slice(0, 5).map((s) => {
                      const v = values[s.id];
                      const conv = v !== undefined ? convertUnit(v, s.units, unitSystem) : null;
                      return (
                        <tr key={s.id} style={{ borderBottom: '1px solid var(--track)' }}>
                          <td style={{ padding: '4px 0' }}>{s.commandName}</td>
                          <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 600 }}>
                            {conv ? `${conv.value.toFixed(1)} ${conv.unit}` : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </article>
          );
        })}
      </div>
      )}
    </div>
  );
};
