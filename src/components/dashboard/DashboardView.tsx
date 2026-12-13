import React, { useMemo, useState } from 'react';
import {
  IconCheck,
  IconChevronDown,
  IconGauge,
  IconPlus,
  IconWifiOff,
  IconCalendar,
  IconCar,
} from '@tabler/icons-react';
import { useVehicle } from '../../context/VehicleContext';
import { useWidgets } from '../../context/WidgetContext';
import { useBLE } from '../../context/BLEContext';
import { useSettings } from '../../context/SettingsContext';
import { VEHICLE_DEFINITIONS } from '../../data/defaultVehicles';
import type { WidgetConfig, WidgetType } from '../../types/telemetry';
import { ConnectionStatusPill } from '../shared/ConnectionStatusPill';
import { WidgetTileView } from './WidgetTileView';
import { TIRE_CORNERS, TiresWidgetView, type TireCorner, type TireEntry } from './TiresWidgetView';
import { WidgetDetailSheet } from './WidgetDetailSheet';

interface DashboardViewProps {
  onOpenConnection: () => void;
  onOpenCommands: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onOpenConnection,
  onOpenCommands,
}) => {
  const {
    activeVehicleName,
    setActiveVehicleName,
    availableCommands,
    selectedYear,
    setSelectedYear,
    availableYears,
  } = useVehicle();
  const { widgets, maxWidgets, updateWidget, removeWidget, moveWidget } = useWidgets();
  const {
    status,
    isSimulated,
    actualRateHz,
    liveValues,
    historyBuffers,
    lastUpdatedAt,
    connect,
  } = useBLE();
  const { isDesktopLayout, groupTiresWidget, setGroupTiresWidget } = useSettings();

  const [selectedWidget, setSelectedWidget] = useState<WidgetConfig | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [showVehicleMenu, setShowVehicleMenu] = useState(false);
  const [showYearSheet, setShowYearSheet] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    widget: WidgetConfig;
    x: number;
    y: number;
  } | null>(null);

  const tireMetricsSet = useMemo(() => new Set<string>(TIRE_CORNERS.map((t) => t.metric)), []);

  const allFourTireWidgetIds = useMemo(() => {
    const matchedCorners = new Set<string>();
    const ids = new Set<string>();
    for (const w of widgets) {
      const cmd = availableCommands.find((c) => c.id === w.signalSourceId);
      if (cmd?.suggestedMetric && tireMetricsSet.has(cmd.suggestedMetric)) {
        matchedCorners.add(cmd.suggestedMetric);
        ids.add(w.id);
      }
    }
    return matchedCorners.size === TIRE_CORNERS.length ? ids : new Set<string>();
  }, [widgets, availableCommands, tireMetricsSet]);

  const tireWidgetIds = groupTiresWidget ? allFourTireWidgetIds : new Set<string>();

  const tireEntries: TireEntry[] = useMemo(() => {
    const entries: TireEntry[] = [];
    for (const w of widgets) {
      if (!tireWidgetIds.has(w.id)) continue;
      const cmd = availableCommands.find((c) => c.id === w.signalSourceId);
      if (cmd?.suggestedMetric && tireMetricsSet.has(cmd.suggestedMetric)) {
        entries.push({
          corner: cmd.suggestedMetric as TireCorner,
          widget: w,
          command: cmd,
        });
      }
    }
    return entries;
  }, [widgets, tireWidgetIds, availableCommands, tireMetricsSet]);

  const gridWidgets = useMemo(
    () => widgets.filter((w) => !tireWidgetIds.has(w.id)),
    [widgets, tireWidgetIds]
  );

  const hasLiveValues = Object.keys(liveValues).length > 0;
  const activeDef = VEHICLE_DEFINITIONS.find((v) => v.name === activeVehicleName);
  const hasYears = (activeDef?.years.filter((y) => y !== 'all').length ?? 0) > 0;

  return (
    <div onClick={() => setContextMenu(null)}>
      {/* Sticky iOS Navigation Bar */}
      <header className="canopy-navbar">
        <div className="canopy-navbar-inner">
          <ConnectionStatusPill
            status={status}
            isSimulated={isSimulated}
            actualRateHz={actualRateHz}
            onClick={onOpenConnection}
          />

          {/* Center Vehicle Title Menu */}
          <div style={{ position: 'relative' }}>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setShowVehicleMenu((prev) => !prev);
              }}
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--text-primary)',
                fontSize: 15,
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                cursor: 'pointer',
                padding: '6px 8px',
                borderRadius: 8,
                maxWidth: isDesktopLayout ? 340 : 170,
              }}
            >
              <span
                style={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {activeVehicleName}
              </span>
              <IconChevronDown size={14} color="var(--text-muted)" style={{ flexShrink: 0 }} />
            </button>

            {showVehicleMenu && (
              <>
                <div
                  style={{ position: 'fixed', inset: 0, zIndex: 45 }}
                  onClick={() => setShowVehicleMenu(false)}
                />
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 6px)',
                    left: '50%',
                    transform: 'translateX(-50%)',
                    width: 260,
                    backgroundColor: 'var(--card)',
                    border: '1px solid var(--border-strong)',
                    borderRadius: 14,
                    boxShadow: 'var(--shadow-sheet)',
                    zIndex: 50,
                    overflow: 'hidden',
                    padding: '6px 0',
                  }}
                >
                  <div
                    style={{
                      padding: '6px 14px',
                      fontSize: 11,
                      fontWeight: 600,
                      textTransform: 'uppercase',
                      color: 'var(--text-muted)',
                    }}
                  >
                    Vehicle Profile
                  </div>
                  {VEHICLE_DEFINITIONS.map((def) => {
                    const selected = def.name === activeVehicleName;
                    return (
                      <button
                        key={def.name}
                        onClick={() => {
                          setActiveVehicleName(def.name);
                          setShowVehicleMenu(false);
                        }}
                        style={menuItemStyle}
                      >
                        <span style={{ flex: 1, textAlign: 'left' }}>{def.name}</span>
                        {selected && <IconCheck size={16} color="var(--accent)" />}
                      </button>
                    );
                  })}

                  {hasYears && (
                    <>
                      <div style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />
                      <button
                        onClick={() => {
                          setShowVehicleMenu(false);
                          setShowYearSheet(true);
                        }}
                        style={menuItemStyle}
                      >
                        <IconCalendar size={16} color="var(--text-muted)" />
                        <span style={{ flex: 1, textAlign: 'left' }}>
                          {selectedYear === 'all'
                            ? 'Choose Model Year…'
                            : `Model Year: ${selectedYear}`}
                        </span>
                      </button>
                    </>
                  )}

                  {(tireWidgetIds.size > 0 || !groupTiresWidget) && (
                    <>
                      <div style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />
                      <button
                        onClick={() => {
                          setGroupTiresWidget(!groupTiresWidget);
                          setShowVehicleMenu(false);
                        }}
                        style={menuItemStyle}
                      >
                        <IconCar size={16} color="var(--text-muted)" />
                        <span style={{ flex: 1, textAlign: 'left' }}>
                          {groupTiresWidget ? 'Show Tire Tiles Separately' : 'Group Tires Widget'}
                        </span>
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>

          {/* Right Toolbar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            {widgets.length > 0 && (
              <button
                onClick={() => setIsEditing((e) => !e)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--accent)',
                  fontSize: 15,
                  fontWeight: 500,
                  minWidth: 44,
                  minHeight: 36,
                  cursor: 'pointer',
                }}
              >
                {isEditing ? 'Done' : 'Edit'}
              </button>
            )}
            <button
              onClick={onOpenCommands}
              aria-label="Add signal to dashboard"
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
              <IconPlus size={22} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Scroll Content */}
      <div className="canopy-page" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {/* Offline Banner */}
        {status === 'disconnected' && !hasLiveValues && (
          <div
            style={{
              backgroundColor: 'var(--card)',
              borderRadius: 16,
              padding: 16,
              border: '1px solid var(--border)',
              boxShadow: 'var(--shadow-card)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <IconWifiOff size={18} color="var(--offline)" />
              <span style={{ fontSize: 14, fontWeight: 600 }}>Adapter offline</span>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.4 }}>
              Connect an OBD-II adapter or try demo mode to stream live vehicle signals.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 2 }}>
              <button
                onClick={onOpenConnection}
                style={{
                  border: 'none',
                  backgroundColor: 'var(--accent)',
                  color: 'var(--accent-fg)',
                  fontSize: 14,
                  fontWeight: 600,
                  padding: '9px 16px',
                  borderRadius: 999,
                  cursor: 'pointer',
                }}
              >
                Connect
              </button>
              <button
                onClick={() => connect('simulated')}
                style={{
                  border: 'none',
                  backgroundColor: 'var(--accent-soft)',
                  color: 'var(--accent)',
                  fontSize: 14,
                  fontWeight: 500,
                  padding: '9px 16px',
                  borderRadius: 999,
                  cursor: 'pointer',
                }}
              >
                Try demo mode
              </button>
            </div>
          </div>
        )}

        {/* Empty State */}
        {widgets.length === 0 ? (
          <div
            style={{
              backgroundColor: 'var(--card)',
              borderRadius: 20,
              padding: 32,
              border: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: 12,
            }}
          >
            <IconGauge size={40} color="var(--text-muted)" />
            <div style={{ fontSize: 17, fontWeight: 600 }}>No signals on dashboard</div>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--text-muted)' }}>
              Pick signals from Commands to monitor live telemetry.
            </p>
            <button
              onClick={onOpenCommands}
              style={{
                border: 'none',
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
                fontSize: 14,
                fontWeight: 600,
                padding: '10px 18px',
                borderRadius: 999,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
                marginTop: 4,
              }}
            >
              <IconPlus size={16} />
              Add Signal
            </button>
          </div>
        ) : (
          <>
            {/* Grouped Tires Widget */}
            {tireEntries.length > 0 && (
              <TiresWidgetView
                items={tireEntries}
                liveValues={liveValues}
                onTapCorner={(w) => setSelectedWidget(w)}
                onSplitIndividual={() => setGroupTiresWidget(false)}
              />
            )}

            {/* 2-col Mobile / Responsive Desktop Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isDesktopLayout
                  ? 'repeat(auto-fill, minmax(220px, 1fr))'
                  : 'repeat(2, minmax(0, 1fr))',
                gap: 16,
              }}
            >
              {gridWidgets.map((w) => {
                const cmd = availableCommands.find((c) => c.id === w.signalSourceId);
                return (
                  <WidgetTileView
                    key={w.id}
                    widget={w}
                    command={cmd}
                    rawValue={liveValues[w.signalSourceId]}
                    rawHistory={historyBuffers[w.signalSourceId] || []}
                    isLive={status === 'connected'}
                    lastUpdatedAt={lastUpdatedAt}
                    isEditing={isEditing}
                    onTap={() => setSelectedWidget(w)}
                    onRemove={() => removeWidget(w.id)}
                    onDragStart={() => setDraggedId(w.id)}
                    onDrop={() => {
                      if (draggedId && draggedId !== w.id) {
                        moveWidget(draggedId, w.id);
                      }
                      setDraggedId(null);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setContextMenu({ widget: w, x: e.clientX, y: e.clientY });
                    }}
                  />
                );
              })}

              {widgets.length < maxWidgets && (
                <button
                  onClick={onOpenCommands}
                  aria-label="Add signal to dashboard"
                  style={{
                    minHeight: 152,
                    borderRadius: 16,
                    border: '1px dashed var(--border-strong)',
                    backgroundColor: 'var(--elevated)',
                    color: 'var(--accent)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    cursor: 'pointer',
                  }}
                >
                  <IconPlus size={22} />
                  <span style={{ fontSize: 12, fontWeight: 500 }}>Add Signal</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>

      {/* Right-click Context Menu */}
      {contextMenu && (
        <div
          style={{
            position: 'fixed',
            top: Math.min(contextMenu.y, window.innerHeight - 180),
            left: Math.min(contextMenu.x, window.innerWidth - 200),
            width: 190,
            backgroundColor: 'var(--card)',
            border: '1px solid var(--border-strong)',
            borderRadius: 12,
            boxShadow: 'var(--shadow-sheet)',
            zIndex: 70,
            padding: '4px 0',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {(['lineGraph', 'gauge'] as WidgetType[]).map((t) => (
            <button
              key={t}
              onClick={() => {
                updateWidget(contextMenu.widget.id, { type: t });
                setContextMenu(null);
              }}
              style={menuItemStyle}
            >
              <span style={{ flex: 1, textAlign: 'left' }}>
                {t === 'lineGraph' ? 'Line Graph' : 'Gauge'}
              </span>
              {contextMenu.widget.type === t && <IconCheck size={15} color="var(--accent)" />}
            </button>
          ))}
          {allFourTireWidgetIds.has(contextMenu.widget.id) && !groupTiresWidget && (
            <button
              onClick={() => {
                setGroupTiresWidget(true);
                setContextMenu(null);
              }}
              style={menuItemStyle}
            >
              <span style={{ flex: 1, textAlign: 'left' }}>Group into Tires</span>
            </button>
          )}
          <div style={{ height: 1, background: 'var(--border)', margin: '4px 0' }} />
          <button
            onClick={() => {
              removeWidget(contextMenu.widget.id);
              setContextMenu(null);
            }}
            style={{ ...menuItemStyle, color: 'var(--critical)' }}
          >
            Remove
          </button>
        </div>
      )}

      {/* Widget Detail Sheet */}
      {selectedWidget && (
        <WidgetDetailSheet
          widget={selectedWidget}
          command={availableCommands.find((c) => c.id === selectedWidget.signalSourceId)}
          liveValue={liveValues[selectedWidget.signalSourceId]}
          history={historyBuffers[selectedWidget.signalSourceId] || []}
          onSave={(updated) => updateWidget(updated.id, updated)}
          onDelete={() => removeWidget(selectedWidget.id)}
          onClose={() => setSelectedWidget(null)}
        />
      )}

      {/* Model Year Picker Sheet */}
      {showYearSheet && (
        <div className="ios-sheet-backdrop" onClick={() => setShowYearSheet(false)}>
          <div className="ios-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="ios-sheet-header">
              <span style={{ width: 48 }} />
              <span style={{ fontSize: 16, fontWeight: 600 }}>Model Year</span>
              <button
                onClick={() => setShowYearSheet(false)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: 'var(--accent)',
                  fontSize: 15,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Done
              </button>
            </div>
            <div className="ios-sheet-body">
              <div className="ios-card-group">
                {availableYears.map((yr) => (
                  <button
                    key={String(yr)}
                    onClick={() => {
                      setSelectedYear(yr);
                      setShowYearSheet(false);
                    }}
                    className="ios-row"
                    style={{
                      width: '100%',
                      borderLeft: 'none',
                      borderRight: 'none',
                      borderTop: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <span style={{ fontSize: 15 }}>
                      {yr === 'all' ? 'All Years' : String(yr)}
                    </span>
                    {selectedYear === yr && <IconCheck size={18} color="var(--accent)" />}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const menuItemStyle: React.CSSProperties = {
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '10px 14px',
  border: 'none',
  background: 'transparent',
  color: 'var(--text-primary)',
  fontSize: 14,
  cursor: 'pointer',
};
