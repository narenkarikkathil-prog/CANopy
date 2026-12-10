import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CircleDot,
  ExternalLink,
  GripVertical,
  LayoutGrid,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Pencil,
  Play,
  Plus,
  Redo2,
  SlidersHorizontal,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react';
import type { SignalDefinition } from '../../../shared/types';
import { useVehicle } from '../../context/VehicleContext';
import { useConnectionStore } from '../../stores/useConnectionStore';
import { useTelemetryStore } from '../../stores/useTelemetryStore';
import {
  useWorkspaceStore,
  type DesktopWidgetType,
} from '../../stores/useWorkspaceStore';
import { AddWidgetModal } from './AddWidgetModal';
import { OnboardingTour } from './OnboardingTour';
import { WidgetEditorDrawer } from './WidgetEditorDrawer';
import { WidgetRenderer } from './WidgetRenderer';

export const DesktopDashboardView: React.FC<{ isPopout?: boolean }> = ({ isPopout = false }) => {
  const { activeVehicle } = useVehicle();
  const connectionState = useConnectionStore((s) => s.state);
  const {
    isPolling,
    pollingRateHz,
    actualRateHz,
    unitSystem,
    customCategoryUnits,
    signalUnitOverrides,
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
    openLogsFolder,
  } = useTelemetryStore();

  const {
    layouts,
    activeLayoutId,
    pastLayouts,
    futureLayouts,
    isFullscreenDash,
    editLayoutMode,
    setActiveLayout,
    addLayout,
    duplicateLayout,
    renameLayout,
    deleteLayout,
    exportLayoutsJson,
    importLayoutsJson,
    addWidget,
    removeWidget,
    moveWidgetTo,
    insertWidgetBetween,
    organizeLayout,
    resizeWidgetGrid,
    updateWidgetWindow,
    undoLayout,
    redoLayout,
    openWidgetEditor,
    setFullscreenDash,
    setEditLayoutMode,
    pushToast,
  } = useWorkspaceStore();

  const [addOpen, setAddOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [dragWidgetId, setDragWidgetId] = useState<string | null>(null);
  const [armedDragId, setArmedDragId] = useState<string | null>(null);
  const [dropIntent, setDropIntent] = useState<
    | { mode: 'cell'; x: number; y: number; w: number; h: number }
    | { mode: 'line'; targetId: string; side: 'left' | 'right'; left: number; top: number; height: number }
    | null
  >(null);
  const moreRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  const popoutParams = useMemo(() => {
    if (typeof window === 'undefined') return { layoutId: null, widgetId: null };
    const sp = new URLSearchParams(window.location.search);
    return {
      layoutId: sp.get('layout'),
      widgetId: sp.get('widget'),
    };
  }, []);

  const activeLayout = useMemo(() => {
    const targetId = (isPopout && popoutParams.layoutId) || activeLayoutId;
    return layouts.find((l) => l.id === targetId) ?? layouts[0];
  }, [layouts, activeLayoutId, isPopout, popoutParams.layoutId]);

  const visibleWidgets = useMemo(() => {
    if (isPopout && popoutParams.widgetId) {
      return activeLayout.widgets.filter((w) => w.id === popoutParams.widgetId);
    }
    return activeLayout.widgets;
  }, [activeLayout.widgets, isPopout, popoutParams.widgetId]);

  // Undo / Redo keyboard shortcuts in Edit mode
  useEffect(() => {
    if (isPopout) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        undoLayout();
      } else if (
        ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
        ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'z')
      ) {
        e.preventDefault();
        redoLayout();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isPopout, undoLayout, redoLayout]);

  useEffect(() => {
    if (!moreOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocClick);
    return () => window.removeEventListener('mousedown', onDocClick);
  }, [moreOpen]);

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
      w.extraSignalIds?.forEach((id) => widgetSignalIds.add(id));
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

  const handleAddWidget = (type: DesktopWidgetType, signalId: string, extraSignalIds?: string[]) => {
    const sig = resolveSignal(signalId);
    const added = addWidget({
      id: `w-${Date.now()}`,
      type,
      signalId,
      extraSignalIds: type === 'table' ? extraSignalIds : undefined,
      title: type === 'table' ? 'Live Channels' : undefined,
      w: type === 'lineGraph' ? 8 : 4,
      h: type === 'lineGraph' || type === 'table' ? 2 : 1,
      min: sig?.minVal ?? 0,
      max: sig?.maxVal ?? 100,
      windowSec: 30,
    });
    if (added) {
      pushToast(`Added ${type === 'table' ? 'Signal Table' : sig?.commandName ?? 'widget'}`, 'success');
    } else {
      pushToast(`${sig?.commandName ?? 'Widget'} is already on this layout`, 'info');
    }
  };

  const handleExportJson = () => {
    const json = exportLayoutsJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `canopy-layouts-${activeVehicle.name.toLowerCase().replace(/\s+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('Exported layouts JSON', 'success');
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const ok = importLayoutsJson(text);
    pushToast(ok ? 'Imported layouts' : 'Invalid layout JSON', ok ? 'success' : 'error');
  };

  const clearDragState = () => {
    setDragWidgetId(null);
    setDropIntent(null);
    setArmedDragId(null);
  };

  const handleGridDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!dragWidgetId || !gridRef.current) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const dragged = visibleWidgets.find((w) => w.id === dragWidgetId);
    if (!dragged) return;

    const gridRect = gridRef.current.getBoundingClientRect();
    const relX = e.clientX - gridRect.left;
    const relY = e.clientY - gridRect.top;

    // 1) Check if pointer is near the left/right edge between two widgets
    const cards = gridRef.current.querySelectorAll<HTMLElement>('[data-widget-id]');
    for (const card of cards) {
      const targetId = card.dataset.widgetId;
      if (!targetId || targetId === dragWidgetId) continue;
      const r = card.getBoundingClientRect();
      if (e.clientY >= r.top && e.clientY <= r.bottom) {
        if (Math.abs(e.clientX - r.left) <= 16) {
          setDropIntent({
            mode: 'line',
            targetId,
            side: 'left',
            left: r.left - gridRect.left - 7,
            top: r.top - gridRect.top,
            height: r.height,
          });
          return;
        }
        if (Math.abs(e.clientX - r.right) <= 16) {
          setDropIntent({
            mode: 'line',
            targetId,
            side: 'right',
            left: r.right - gridRect.left + 5,
            top: r.top - gridRect.top,
            height: r.height,
          });
          return;
        }
      }
    }

    // 2) Otherwise highlight the exact landing grid box
    const colWidth = gridRect.width / 12;
    const rowStep = 166; // 152px min-height + 14px gap
    const rawCol = Math.floor(relX / Math.max(1, colWidth));
    const rawRow = Math.max(0, Math.floor(relY / rowStep));
    const w = dragged.w ?? 4;
    const h = dragged.h ?? 1;
    const x = Math.max(0, Math.min(12 - w, rawCol - Math.floor(w / 2)));
    setDropIntent({ mode: 'cell', x, y: rawRow, w, h });
  };

  const handleGridDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!dragWidgetId || !dropIntent) {
      clearDragState();
      return;
    }
    if (dropIntent.mode === 'line') {
      insertWidgetBetween(dragWidgetId, dropIntent.targetId, dropIntent.side);
    } else {
      moveWidgetTo(dragWidgetId, dropIntent.x, dropIntent.y);
    }
    clearDragState();
  };

  const isConnected = connectionState === 'connected';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {!isPopout && <OnboardingTour onStartSimulatorLive={handleTogglePolling} />}
      {/* Active Alerts Strip */}
      {recentAlerts.length > 0 && (
        <div
          role="alert"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            padding: '8px 12px',
            borderRadius: 'var(--radius-sm)',
            background: 'var(--error-soft)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
          }}
        >
          {recentAlerts.map((a) => (
            <button
              key={`${a.ruleId}-${a.timestamp}`}
              type="button"
              onClick={() => dismissAlert(a.ruleId, a.timestamp)}
              className="btn-danger-cream"
              style={{ minHeight: 26, padding: '2px 10px', fontSize: 12 }}
            >
              <AlertTriangle size={13} strokeWidth={1.5} />
              {a.signalName}: {a.value.toFixed(1)} ({a.operator} {a.threshold}) ×
            </button>
          ))}
        </div>
      )}

      {/* Compact Top Toolbar */}
      {!isPopout && (
        <div className="dash-toolbar">
          <div className="dash-toolbar-group">
            <button
              type="button"
              className={isPolling ? 'btn-danger-cream' : 'btn-primary-cream'}
              disabled={!isConnected && !isPolling}
              onClick={handleTogglePolling}
              title={!isConnected && !isPolling ? 'Connect an adapter or simulator first' : undefined}
            >
              {isPolling ? <Square size={13} strokeWidth={1.5} /> : <Play size={13} strokeWidth={1.5} />}
              {isPolling ? 'Stop Live' : 'Start Live'}
            </button>

            <div className="dash-toolbar-divider" />

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--muted)' }}>
              Rate
              <input
                type="number"
                min={1}
                max={60}
                value={pollingRateHz}
                onChange={(e) => void setPollingRateHz(Number(e.target.value))}
                className="styled-input mono"
                style={{ width: 52, minHeight: 28, height: 28, padding: '2px 6px' }}
              />
              <span>Hz</span>
            </label>

            {isPolling && (
              <span
                className="mono tabular-nums"
                style={{ fontSize: 11.5, color: 'var(--success)', whiteSpace: 'nowrap', flexShrink: 0 }}
              >
                {actualRateHz.toFixed(1)} Hz
              </span>
            )}

            <div className="dash-toolbar-divider" />

            <select
              aria-label="Dashboard layout"
              value={activeLayout.id}
              onChange={(e) => setActiveLayout(e.target.value)}
              className="styled-select"
              style={{ minHeight: 28, height: 28, padding: '2px 8px', fontSize: 12 }}
            >
              {layouts.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          <div className="dash-toolbar-group" ref={moreRef} style={{ position: 'relative' }}>
            <button
              type="button"
              className={editLayoutMode ? 'btn-primary-cream' : 'btn-secondary-cream'}
              style={{ minHeight: 28, padding: '3px 10px', fontSize: 12 }}
              onClick={() => setEditLayoutMode(!editLayoutMode)}
            >
              <SlidersHorizontal size={13} strokeWidth={1.5} />
              {editLayoutMode ? 'Done' : 'Edit'}
            </button>

            {editLayoutMode && (
              <>
                <button
                  type="button"
                  className="btn-secondary-cream"
                  style={{ minHeight: 28, padding: '3px 9px', fontSize: 12 }}
                  onClick={() => setAddOpen(true)}
                >
                  <Plus size={13} strokeWidth={1.5} /> Widget
                </button>
                <button
                  type="button"
                  className="btn-secondary-cream"
                  style={{ minHeight: 28, padding: '3px 9px', fontSize: 12 }}
                  onClick={() => {
                    organizeLayout();
                    pushToast('Organized layout to remove empty space', 'success');
                  }}
                  title="Condense widgets into a neat grid"
                >
                  <LayoutGrid size={13} strokeWidth={1.5} /> Organize
                </button>
                <button
                  type="button"
                  className="btn-secondary-cream"
                  style={{ minHeight: 28, padding: '3px 7px' }}
                  disabled={pastLayouts.length === 0}
                  onClick={undoLayout}
                  title="Undo (Ctrl+Z)"
                >
                  <Undo2 size={13} strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  className="btn-secondary-cream"
                  style={{ minHeight: 28, padding: '3px 7px' }}
                  disabled={futureLayouts.length === 0}
                  onClick={redoLayout}
                  title="Redo (Ctrl+Y)"
                >
                  <Redo2 size={13} strokeWidth={1.5} />
                </button>
              </>
            )}

            {loggerStatus.isRecording ? (
              <button
                type="button"
                className="btn-danger-cream"
                style={{ minHeight: 28, padding: '3px 10px', fontSize: 12 }}
                onClick={() => void stopRecording()}
              >
                <Square size={12} strokeWidth={1.5} /> Stop ({loggerStatus.sampleCount})
              </button>
            ) : (
              <button
                type="button"
                className="btn-secondary-cream"
                style={{ minHeight: 28, padding: '3px 10px', fontSize: 12 }}
                onClick={() => void startRecording({ format: 'csv' })}
              >
                <CircleDot size={13} strokeWidth={1.5} /> Record
              </button>
            )}

            <button
              type="button"
              className="btn-secondary-cream"
              style={{ minHeight: 28, padding: '3px 8px' }}
              onClick={() => setMoreOpen((o) => !o)}
              aria-label="More dashboard actions"
              aria-expanded={moreOpen}
            >
              <MoreHorizontal size={15} strokeWidth={1.5} />
            </button>

            {moreOpen && (
              <div
                style={{
                  position: 'fixed',
                  top: 102,
                  right: 24,
                  width: 220,
                  padding: 8,
                  background: 'var(--card)',
                  border: '1px solid var(--border-strong)',
                  borderRadius: 'var(--radius-sm)',
                  zIndex: 300,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <button
                  type="button"
                  className="btn-secondary-cream"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    setAddOpen(true);
                    setMoreOpen(false);
                  }}
                >
                  <Plus size={13} strokeWidth={1.5} /> Add Widget
                </button>
                <button
                  type="button"
                  className="btn-secondary-cream"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    addLayout(`Layout ${layouts.length + 1}`);
                    setMoreOpen(false);
                  }}
                >
                  New Layout
                </button>
                <button
                  type="button"
                  className="btn-secondary-cream"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    duplicateLayout(activeLayout.id);
                    setMoreOpen(false);
                  }}
                >
                  Duplicate Layout
                </button>
                <button
                  type="button"
                  className="btn-secondary-cream"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    const next = window.prompt('Rename layout:', activeLayout.name);
                    if (next) renameLayout(activeLayout.id, next);
                    setMoreOpen(false);
                  }}
                >
                  Rename Layout
                </button>
                {layouts.length > 1 && (
                  <button
                    type="button"
                    className="btn-danger-cream"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      deleteLayout(activeLayout.id);
                      setMoreOpen(false);
                    }}
                  >
                    Delete Layout
                  </button>
                )}
                <div style={{ height: 1, background: 'var(--border)', margin: '2px 0' }} />
                <button
                  type="button"
                  className="btn-secondary-cream"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    handleExportJson();
                    setMoreOpen(false);
                  }}
                >
                  Export Layouts JSON
                </button>
                <label
                  className="btn-secondary-cream"
                  style={{ justifyContent: 'flex-start', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '5px 11px' }}
                >
                  Import Layouts JSON
                  <input type="file" accept=".json" hidden onChange={(e) => void handleImportJson(e)} />
                </label>
                <div style={{ height: 1, background: 'var(--border)', margin: '2px 0' }} />
                <button
                  type="button"
                  className="btn-secondary-cream"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    setUnitSystem(unitSystem === 'metric' ? 'imperial' : 'metric');
                    setMoreOpen(false);
                  }}
                >
                  Units: {unitSystem === 'metric' ? 'Metric → Imperial' : 'Imperial → Metric'}
                </button>
                <button
                  type="button"
                  className="btn-secondary-cream"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    void openLogsFolder();
                    setMoreOpen(false);
                  }}
                >
                  Open Logs Folder
                </button>
                <button
                  type="button"
                  className="btn-secondary-cream"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    void window.canopy?.openPopoutWindow(activeLayout.id);
                    setMoreOpen(false);
                  }}
                >
                  <ExternalLink size={13} strokeWidth={1.5} /> Pop-out Layout
                </button>
                <button
                  type="button"
                  className="btn-secondary-cream"
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => {
                    setFullscreenDash(!isFullscreenDash);
                    setMoreOpen(false);
                  }}
                >
                  {isFullscreenDash ? <Minimize2 size={13} strokeWidth={1.5} /> : <Maximize2 size={13} strokeWidth={1.5} />}
                  {isFullscreenDash ? 'Exit Fullscreen' : 'Fullscreen (F11)'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 12-Column Grid */}
      {visibleWidgets.length === 0 ? (
        <div className="empty-state-box">
          <h3>No widgets in &ldquo;{activeLayout.name}&rdquo;</h3>
          <p style={{ fontSize: 13 }}>
            Add a gauge, number, sparkline, or chart to start building this layout.
          </p>
          <button
            type="button"
            className="btn-primary-cream"
            onClick={() => setAddOpen(true)}
          >
            <Plus size={14} strokeWidth={1.5} /> Add First Widget
          </button>
        </div>
      ) : (
        <div
          ref={gridRef}
          onDragOver={handleGridDragOver}
          onDrop={handleGridDrop}
          style={{
            position: 'relative',
            display: 'grid',
            gridTemplateColumns: 'repeat(12, minmax(0, 1fr))',
            gridAutoRows: 'minmax(152px, auto)',
            gap: 'var(--grid-gap)',
          }}
        >
          {/* Grid Box Landing Preview */}
          {dragWidgetId && dropIntent?.mode === 'cell' && (
            <div
              aria-hidden="true"
              style={{
                gridColumn: `${dropIntent.x + 1} / span ${dropIntent.w}`,
                gridRow: `${dropIntent.y + 1} / span ${dropIntent.h}`,
                borderRadius: 'var(--radius)',
                border: '2px dashed var(--accent)',
                background: 'var(--accent-soft)',
                boxShadow: '0 0 0 2px rgba(217, 165, 91, 0.22)',
                pointerEvents: 'none',
                zIndex: 5,
                minHeight: 152,
              }}
            />
          )}

          {/* Between-Widgets Insertion Line */}
          {dragWidgetId && dropIntent?.mode === 'line' && (
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: dropIntent.left,
                top: dropIntent.top,
                height: dropIntent.height,
                width: 4,
                borderRadius: 999,
                background: 'var(--accent)',
                boxShadow: '0 0 10px rgba(217, 165, 91, 0.75)',
                pointerEvents: 'none',
                zIndex: 20,
              }}
            />
          )}

          {visibleWidgets.map((widget) => {
            const isDragging = dragWidgetId === widget.id;
            return (
            <article
              key={widget.id}
              data-widget-id={widget.id}
              className={`connection-card dashboard-widget-card ${editLayoutMode ? 'edit-mode' : ''} ${isDragging ? 'is-dragging' : ''}`}
              draggable={!isPopout && (editLayoutMode || armedDragId === widget.id)}
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', widget.id);
                setDragWidgetId(widget.id);
              }}
              onDragEnd={clearDragState}
              onDoubleClick={() => {
                if (!isPopout) openWidgetEditor(widget.id);
              }}
              style={{
                gridColumn: `${(widget.x ?? 0) + 1} / span ${widget.w ?? 4}`,
                gridRow: `${(widget.y ?? 0) + 1} / span ${widget.h ?? 1}`,
                position: 'relative',
                cursor: editLayoutMode ? 'grab' : 'default',
                borderColor: editLayoutMode && !isDragging ? 'var(--border-strong)' : undefined,
              }}
            >
              {/* Hover drag handle outside Edit mode so users can rearrange directly on homescreen */}
              {!editLayoutMode && !isPopout && (
                <button
                  type="button"
                  className="widget-drag-handle"
                  title="Drag to rearrange widget"
                  aria-label={`Drag to rearrange ${widget.title || widget.signalId}`}
                  onMouseEnter={() => setArmedDragId(widget.id)}
                  onMouseLeave={() => {
                    if (!dragWidgetId) setArmedDragId(null);
                  }}
                  style={{ position: 'absolute', bottom: 8, right: 8, zIndex: 8 }}
                >
                  <GripVertical size={13} strokeWidth={1.75} />
                </button>
              )}

              {/* Edit-mode-only floating controls (clean outside edit mode) */}
              {editLayoutMode && !isPopout && (
                <div
                  style={{
                    position: 'absolute',
                    top: 10,
                    right: 10,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                    zIndex: 10,
                    background: 'var(--surface-elevated)',
                    padding: 3,
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border-strong)',
                  }}
                >
                  <span
                    title="Drag card to rearrange"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      color: 'var(--muted)',
                      padding: '0 3px',
                      cursor: 'grab',
                    }}
                  >
                    <GripVertical size={13} strokeWidth={1.75} />
                  </span>
                  <button
                    type="button"
                    style={{ minHeight: 22, padding: '1px 6px', fontSize: 11 }}
                    title="Narrower (-2 cols)"
                    onClick={() => resizeWidgetGrid(widget.id, Math.max(2, (widget.w ?? 4) - 2), widget.h ?? 1)}
                  >
                    −W
                  </button>
                  <button
                    type="button"
                    style={{ minHeight: 22, padding: '1px 6px', fontSize: 11 }}
                    title="Wider (+2 cols)"
                    onClick={() => resizeWidgetGrid(widget.id, Math.min(12, (widget.w ?? 4) + 2), widget.h ?? 1)}
                  >
                    +W
                  </button>
                  <button
                    type="button"
                    style={{ minHeight: 22, padding: '1px 6px', fontSize: 11 }}
                    title="Toggle height (1–2 rows)"
                    onClick={() => resizeWidgetGrid(widget.id, widget.w ?? 4, (widget.h ?? 1) === 1 ? 2 : 1)}
                  >
                    {(widget.h ?? 1)}R
                  </button>
                  <button
                    type="button"
                    style={{ minHeight: 22, padding: '2px 5px' }}
                    title="Pop-out widget"
                    onClick={() =>
                      void window.canopy?.openPopoutWindow(
                        `${activeLayout.id}&widget=${encodeURIComponent(widget.id)}`
                      )
                    }
                  >
                    <ExternalLink size={12} strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    style={{ minHeight: 22, padding: '2px 5px' }}
                    title="Edit widget"
                    onClick={() => openWidgetEditor(widget.id)}
                  >
                    <Pencil size={12} strokeWidth={1.5} />
                  </button>
                  <button
                    type="button"
                    className="btn-danger-cream"
                    style={{ minHeight: 22, padding: '2px 5px' }}
                    title="Remove widget"
                    onClick={() => removeWidget(widget.id)}
                  >
                    <Trash2 size={12} strokeWidth={1.5} />
                  </button>
                </div>
              )}

              <WidgetRenderer
                widget={widget}
                resolveSignal={resolveSignal}
                allSignals={signalDefs}
                values={values}
                history={history}
                unitSystem={unitSystem}
                customCategoryUnits={customCategoryUnits}
                signalUnitOverrides={signalUnitOverrides}
                isPolling={isPolling}
                onUpdateWindow={(winSec) => updateWidgetWindow(widget.id, winSec)}
              />
            </article>
            );
          })}
        </div>
      )}

      {!isPopout && (
        <>
          <AddWidgetModal
            open={addOpen}
            onClose={() => setAddOpen(false)}
            signals={signalDefs}
            onAdd={handleAddWidget}
          />
          <WidgetEditorDrawer
            allSignals={signalDefs}
            resolveSignal={resolveSignal}
            values={values}
            history={history}
            unitSystem={unitSystem}
            customCategoryUnits={customCategoryUnits}
            signalUnitOverrides={signalUnitOverrides}
            isPolling={isPolling}
          />
        </>
      )}
    </div>
  );
};
