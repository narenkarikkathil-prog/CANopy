import { create } from 'zustand';
import type { PrecisionSpec } from '../../shared/unitConverter';
import type { OBDCommand } from '../types/telemetry';

export type DesktopWidgetType =
  | 'numeric'
  | 'gauge'
  | 'bar'
  | 'sparkline'
  | 'lineGraph'
  | 'status'
  | 'tires'
  | 'stats'
  | 'table'
  | 'socRing';

export type ThemeMode = 'light' | 'dark' | 'system' | 'high-contrast';
export type DensityMode = 'comfortable' | 'compact';

export interface ToastMessage {
  id: string;
  kind: 'info' | 'success' | 'error';
  message: string;
}

export interface WidgetThreshold {
  id: string;
  op: '<' | '>' | '<=' | '>=' | 'between';
  min?: number;
  max?: number;
  color: 'green' | 'amber' | 'red';
}

export interface WidgetSmoothing {
  mode: 'none' | 'sma' | 'ema';
  window?: number; // SMA N samples
  alpha?: number; // EMA alpha 0..1
}

export interface WidgetChartOptions {
  windowSec: number; // 0 = session
  showGrid: boolean;
  showMinMax: boolean;
  fillArea: boolean;
  interpolation: 'linear' | 'smooth';
  yAxisAuto: boolean;
  yMin?: number;
  yMax?: number;
}

export interface WidgetDisplayOptions {
  showLabel: boolean;
  showUnit: boolean;
  showSparkline: boolean;
  showLastUpdated: boolean;
  staleAfterSec: number;
}

export interface DesktopWidget {
  id: string;
  type: DesktopWidgetType;
  signalId: string;
  extraSignalIds?: string[];
  tireSignals?: { fl?: string; fr?: string; rl?: string; rr?: string };
  title?: string;
  description?: string;

  // 12-col grid geometry
  x: number; // 0..11
  y: number; // 0..N
  w: number; // 2..12
  h: number; // 1..3
  colSpan?: 1 | 2 | 3;

  accentColor?: string; // 'auto' or hex
  unitOverride?: string; // 'follow' or unit symbol
  precision?: PrecisionSpec;
  range?: { auto: boolean; min?: number; max?: number; clamp?: boolean };
  min?: number;
  max?: number;
  thresholds?: WidgetThreshold[];
  smoothing?: WidgetSmoothing;
  chart?: WidgetChartOptions;
  windowSec?: number;
  display?: WidgetDisplayOptions;
  valueMap?: Record<string, string>;
}

export interface DashboardLayout {
  id: string;
  name: string;
  widgets: DesktopWidget[];
}

interface VehicleLayoutState {
  layouts: DashboardLayout[];
  activeLayoutId: string;
}

function findCmd(commands: OBDCommand[], ...patterns: RegExp[]): OBDCommand | undefined {
  for (const re of patterns) {
    const found = commands.find((c) => re.test(`${c.id} ${c.commandName} ${c.modePid}`));
    if (found) return found;
  }
  return undefined;
}

function rectsOverlap(a: DesktopWidget, b: DesktopWidget): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function resolveGridCollisions(
  widgets: DesktopWidget[],
  priorityId?: string
): DesktopWidget[] {
  const normalized = widgets.map((w) => {
    const ww = Math.max(2, Math.min(12, w.w || (w.colSpan ? w.colSpan * 4 : 4)));
    const hh = Math.max(1, Math.min(3, w.h || (w.type === 'lineGraph' ? 2 : 1)));
    const xx = Math.max(0, Math.min(12 - ww, w.x ?? 0));
    const yy = Math.max(0, w.y ?? 0);
    return { ...w, x: xx, y: yy, w: ww, h: hh };
  });

  const sorted = [...normalized].sort((a, b) => {
    if (priorityId && a.id === priorityId) return -1;
    if (priorityId && b.id === priorityId) return 1;
    return a.y !== b.y ? a.y - b.y : a.x - b.x;
  });

  const placed: DesktopWidget[] = [];
  for (const item of sorted) {
    let cur = { ...item };
    let guard = 0;
    while (placed.some((p) => rectsOverlap(cur, p)) && guard < 100) {
      cur = { ...cur, y: cur.y + 1 };
      guard += 1;
    }
    placed.push(cur);
  }
  return placed.sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
}

function nextFreeSlot(widgets: DesktopWidget[], w: number, h: number): { x: number; y: number } {
  for (let y = 0; y < 50; y += 1) {
    for (let x = 0; x <= 12 - w; x += 1) {
      const probe: DesktopWidget = {
        id: '__probe',
        type: 'numeric',
        signalId: '',
        x,
        y,
        w,
        h,
      };
      if (!widgets.some((existing) => rectsOverlap(probe, existing))) {
        return { x, y };
      }
    }
  }
  return { x: 0, y: widgets.length };
}

export function packWidgets(widgets: DesktopWidget[]): DesktopWidget[] {
  const sorted = [...widgets].sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
  const placed: DesktopWidget[] = [];
  for (const w of sorted) {
    const ww = Math.max(2, Math.min(12, w.w || (w.colSpan ? w.colSpan * 4 : 4)));
    const hh = Math.max(1, Math.min(3, w.h || (w.type === 'lineGraph' ? 2 : 1)));
    const slot = nextFreeSlot(placed, ww, hh);
    placed.push({ ...w, x: slot.x, y: slot.y, w: ww, h: hh });
  }
  return placed;
}

function deduplicateWidgets(widgets: DesktopWidget[]): DesktopWidget[] {
  const seen = new Set<string>();
  const out: DesktopWidget[] = [];
  for (const w of widgets) {
    if (w.type === 'tires') continue;
    const key = w.type === 'table' ? w.type : `${w.type}:${w.signalId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(w);
  }
  return packWidgets(out);
}

export function buildDefaultLayoutsForVehicle(
  vehicleType: 'ev' | 'hybrid' | 'ice' | undefined,
  commands: OBDCommand[]
): DashboardLayout[] {
  if (vehicleType === 'ev') {
    const soc = findCmd(commands, /HVBAT_SOC\b/i, /HV battery charge$/i, /state of charge/i);
    const hvVolt = findCmd(commands, /HVBAT_V\b/i, /HV battery voltage/i);
    const hvCurr = findCmd(commands, /HVBAT_A\b/i, /HV battery current$/i);
    const speed = findCmd(commands, /VSS_HD/i, /Vehicle speed/i);
    const dcMaxC = findCmd(commands, /HVDC_CHG_MAX_C/i, /HV DC charger maximum current/i);
    const hvTemp = findCmd(commands, /HVBAT_T\b/i, /HV battery temperature$/i);
    const aux12v = findCmd(commands, /12V_V\b/i, /Aux 12V battery voltage/i);

    const overview: DesktopWidget[] = [];
    if (soc) {
      overview.push({
        id: 'w-ev-soc',
        type: 'socRing',
        signalId: soc.id,
        title: soc.commandName,
        x: 0,
        y: 0,
        w: 4,
        h: 1,
        range: { auto: false, min: 0, max: 100, clamp: true },
      });
    }
    if (hvVolt) {
      overview.push({
        id: 'w-ev-volt',
        type: 'numeric',
        signalId: hvVolt.id,
        title: hvVolt.commandName,
        x: 4,
        y: 0,
        w: 4,
        h: 1,
      });
    }
    if (hvCurr) {
      overview.push({
        id: 'w-ev-curr',
        type: 'sparkline',
        signalId: hvCurr.id,
        title: hvCurr.commandName,
        x: 8,
        y: 0,
        w: 4,
        h: 1,
      });
    }
    if (speed) {
      overview.push({
        id: 'w-ev-speed',
        type: 'gauge',
        signalId: speed.id,
        title: speed.commandName,
        x: 0,
        y: 1,
        w: 4,
        h: 1,
        range: { auto: false, min: 0, max: 220 },
      });
    }
    if (hvTemp) {
      overview.push({
        id: 'w-ev-temp',
        type: 'bar',
        signalId: hvTemp.id,
        title: hvTemp.commandName,
        x: 4,
        y: 1,
        w: 4,
        h: 1,
        range: { auto: false, min: -10, max: 65 },
      });
    }
    if (aux12v) {
      overview.push({
        id: 'w-ev-12v',
        type: 'numeric',
        signalId: aux12v.id,
        title: aux12v.commandName,
        x: 8,
        y: 1,
        w: 4,
        h: 1,
      });
    }
    if (soc) {
      overview.push({
        id: 'w-ev-chart',
        type: 'lineGraph',
        signalId: soc.id,
        extraSignalIds: hvVolt ? [hvVolt.id] : undefined,
        title: `${soc.commandName} Trend`,
        x: 0,
        y: 2,
        w: 8,
        h: 2,
        chart: {
          windowSec: 30,
          showGrid: true,
          showMinMax: true,
          fillArea: true,
          interpolation: 'linear',
          yAxisAuto: true,
        },
      });
    }
    overview.push({
      id: 'w-ev-table',
      type: 'table',
      signalId: 'multi-ev',
      extraSignalIds: [soc?.id, hvVolt?.id, hvCurr?.id, speed?.id, hvTemp?.id].filter(
        (x): x is string => Boolean(x)
      ),
      title: 'Live EV Channels',
      x: 8,
      y: 2,
      w: 4,
      h: 2,
    });

    const chargingLayout: DesktopWidget[] = [
      ...(soc ? [{ id: 'w-chg-soc', type: 'socRing' as const, signalId: soc.id, title: soc.commandName, x: 0, y: 0, w: 4, h: 1 }] : []),
      ...(dcMaxC ? [{ id: 'w-chg-max', type: 'bar' as const, signalId: dcMaxC.id, title: dcMaxC.commandName, x: 4, y: 0, w: 4, h: 1 }] : []),
      ...(aux12v ? [{ id: 'w-chg-12v', type: 'numeric' as const, signalId: aux12v.id, title: aux12v.commandName, x: 8, y: 0, w: 4, h: 1 }] : []),
      ...(hvVolt ? [{ id: 'w-chg-chart', type: 'lineGraph' as const, signalId: hvVolt.id, title: hvVolt.commandName, x: 0, y: 1, w: 12, h: 2 }] : []),
    ];

    const minimalLayout: DesktopWidget[] = [
      ...(soc ? [{ id: 'w-min-soc', type: 'socRing' as const, signalId: soc.id, title: soc.commandName, x: 0, y: 0, w: 6, h: 1 }] : []),
      ...(speed ? [{ id: 'w-min-spd', type: 'numeric' as const, signalId: speed.id, title: speed.commandName, x: 6, y: 0, w: 6, h: 1 }] : []),
    ];

    return [
      { id: 'ev-overview', name: 'EV Telemetry', widgets: deduplicateWidgets(overview) },
      { id: 'ev-charging', name: 'Charging', widgets: deduplicateWidgets(chargingLayout) },
      { id: 'ev-minimal', name: 'Minimal', widgets: deduplicateWidgets(minimalLayout) },
    ];
  }

  // ICE / Hybrid presets
  const rpm = findCmd(commands, /010C/i, /engine rpm/i);
  const spd = findCmd(commands, /010D/i, /vehicle speed/i);
  const cool = findCmd(commands, /0105/i, /coolant/i);
  const thr = findCmd(commands, /0111/i, /throttle/i);
  const volt = findCmd(commands, /0142/i, /module voltage/i);

  const street: DesktopWidget[] = [
    { id: 'w-rpm', type: 'gauge', signalId: rpm?.id ?? 'std-010c', title: rpm?.commandName ?? 'Engine RPM', x: 0, y: 0, w: 4, h: 1, range: { auto: false, min: 0, max: 7000 } },
    { id: 'w-speed', type: 'numeric', signalId: spd?.id ?? 'std-010d', title: spd?.commandName ?? 'Vehicle Speed', x: 4, y: 0, w: 4, h: 1 },
    { id: 'w-coolant', type: 'bar', signalId: cool?.id ?? 'std-0105', title: cool?.commandName ?? 'Coolant Temp', x: 8, y: 0, w: 4, h: 1, range: { auto: false, min: -20, max: 130 } },
    { id: 'w-chart', type: 'lineGraph', signalId: thr?.id ?? rpm?.id ?? 'std-0111', title: thr?.commandName ?? 'Throttle Position', x: 0, y: 1, w: 8, h: 2 },
    { id: 'w-table', type: 'table', signalId: 'multi-ice', extraSignalIds: [rpm?.id, spd?.id, cool?.id, volt?.id].filter((x): x is string => Boolean(x)), title: 'Live Channels', x: 8, y: 1, w: 4, h: 2 },
  ];

  const track: DesktopWidget[] = [
    { id: 'w-t-rpm', type: 'lineGraph', signalId: rpm?.id ?? 'std-010c', title: rpm?.commandName ?? 'Engine RPM', x: 0, y: 0, w: 8, h: 2 },
    { id: 'w-t-thr', type: 'bar', signalId: thr?.id ?? 'std-0111', title: thr?.commandName ?? 'Throttle Position', x: 8, y: 0, w: 4, h: 1 },
    { id: 'w-t-spd', type: 'stats', signalId: spd?.id ?? 'std-010d', title: spd?.commandName ?? 'Vehicle Speed', x: 8, y: 1, w: 4, h: 1 },
  ];

  const minimal: DesktopWidget[] = [
    { id: 'w-m-rpm', type: 'gauge', signalId: rpm?.id ?? 'std-010c', title: rpm?.commandName ?? 'Engine RPM', x: 0, y: 0, w: 6, h: 1 },
    { id: 'w-m-spd', type: 'numeric', signalId: spd?.id ?? 'std-010d', title: spd?.commandName ?? 'Vehicle Speed', x: 6, y: 0, w: 6, h: 1 },
  ];

  return [
    { id: 'default-street', name: 'Street / Daily', widgets: deduplicateWidgets(street) },
    { id: 'track-analysis', name: 'Track / Dyno', widgets: deduplicateWidgets(track) },
    { id: 'ice-minimal', name: 'Minimal', widgets: deduplicateWidgets(minimal) },
  ];
}

const STORAGE_KEY = 'canopy_desktop_layouts_v5';

function loadAllVehicleLayouts(): Record<string, VehicleLayoutState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, VehicleLayoutState>;
      if (parsed && typeof parsed === 'object') return parsed;
    }
    // Migrate from v4 / v3 if present
    for (const legacyKey of ['canopy_desktop_layouts_v4', 'canopy_desktop_layouts_v3']) {
      const legacyRaw = localStorage.getItem(legacyKey);
      if (legacyRaw) {
        const parsed = JSON.parse(legacyRaw) as Record<string, VehicleLayoutState>;
        if (parsed && typeof parsed === 'object') {
          const migrated: Record<string, VehicleLayoutState> = {};
          for (const [veh, st] of Object.entries(parsed)) {
            migrated[veh] = {
              activeLayoutId: st.activeLayoutId,
              layouts: (st.layouts ?? []).map((l) => ({
                ...l,
                widgets: resolveGridCollisions(l.widgets ?? []),
              })),
            };
          }
          localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
          return migrated;
        }
      }
    }
  } catch {
    // ignore
  }
  return {};
}

function saveVehicleLayouts(vehicleName: string, state: VehicleLayoutState): void {
  try {
    const all = loadAllVehicleLayouts();
    all[vehicleName] = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
}

const FALLBACK_LAYOUTS = buildDefaultLayoutsForVehicle('ice', []);

interface WorkspaceStoreState {
  activeVehicleKey: string;
  layouts: DashboardLayout[];
  activeLayoutId: string;
  pastLayouts: DashboardLayout[][];
  futureLayouts: DashboardLayout[][];

  theme: ThemeMode;
  density: DensityMode;
  isFullscreenDash: boolean;
  editLayoutMode: boolean;
  editingWidgetId: string | null;
  commandPaletteOpen: boolean;
  consoleDrawerOpen: boolean;
  sidebarPinned: boolean;
  toasts: ToastMessage[];

  syncLayoutForVehicle: (
    vehicleName: string,
    vehicleType: 'ev' | 'hybrid' | 'ice' | undefined,
    commands: OBDCommand[]
  ) => void;
  setActiveLayout: (id: string) => void;
  addLayout: (name: string) => void;
  duplicateLayout: (id: string) => void;
  renameLayout: (id: string, name: string) => void;
  deleteLayout: (id: string) => void;
  exportLayoutsJson: () => string;
  importLayoutsJson: (jsonText: string) => boolean;

  addWidget: (widget: Partial<DesktopWidget> & Pick<DesktopWidget, 'id' | 'type' | 'signalId'>) => boolean;
  updateWidget: (widgetId: string, patch: Partial<DesktopWidget>) => void;
  duplicateWidget: (widgetId: string) => void;
  removeWidget: (widgetId: string) => void;
  removeWidgetsBySignal: (signalId: string) => void;
  moveWidgetTo: (widgetId: string, x: number, y: number) => void;
  insertWidgetBetween: (dragId: string, targetId: string, side: 'left' | 'right') => void;
  organizeLayout: () => void;
  swapWidgets: (idA: string, idB: string) => void;
  resizeWidgetGrid: (widgetId: string, w: number, h: number) => void;
  moveWidget: (widgetId: string, direction: -1 | 1) => void;
  resizeWidget: (widgetId: string, colSpan: 1 | 2 | 3) => void;
  updateWidgetWindow: (widgetId: string, windowSec: number) => void;
  resetWidgetDefaults: (widgetId: string) => void;

  undoLayout: () => void;
  redoLayout: () => void;

  openWidgetEditor: (widgetId: string) => void;
  closeWidgetEditor: () => void;

  setTheme: (theme: ThemeMode) => void;
  setDensity: (density: DensityMode) => void;
  setFullscreenDash: (fullscreen: boolean) => void;
  setEditLayoutMode: (editing: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setConsoleDrawerOpen: (open: boolean) => void;
  toggleConsoleDrawer: () => void;
  toggleSidebarPinned: () => void;
  pushToast: (message: string, kind?: ToastMessage['kind']) => void;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

function commitLayouts(
  get: () => WorkspaceStoreState,
  set: (partial: Partial<WorkspaceStoreState>) => void,
  nextLayouts: DashboardLayout[],
  nextActiveId?: string
) {
  const { activeVehicleKey, activeLayoutId, layouts, pastLayouts } = get();
  const targetId = nextActiveId ?? activeLayoutId;
  saveVehicleLayouts(activeVehicleKey, { layouts: nextLayouts, activeLayoutId: targetId });
  set({
    pastLayouts: [...pastLayouts.slice(-24), layouts],
    futureLayouts: [],
    layouts: nextLayouts,
    activeLayoutId: targetId,
  });
}

export const useWorkspaceStore = create<WorkspaceStoreState>((set, get) => ({
  activeVehicleKey: 'Ford Mustang Mach-E',
  layouts: FALLBACK_LAYOUTS,
  activeLayoutId: FALLBACK_LAYOUTS[0].id,
  pastLayouts: [],
  futureLayouts: [],

  theme: (localStorage.getItem('canopy_theme') as ThemeMode) || 'dark',
  density: (localStorage.getItem('canopy_density') as DensityMode) || 'comfortable',
  isFullscreenDash: false,
  editLayoutMode: false,
  editingWidgetId: null,
  commandPaletteOpen: false,
  consoleDrawerOpen: false,
  sidebarPinned: localStorage.getItem('canopy_sidebar_pinned') === '1',
  toasts: [],

  syncLayoutForVehicle: (vehicleName, vehicleType, commands) => {
    const all = loadAllVehicleLayouts();
    const existing = all[vehicleName];
    if (existing && existing.layouts.length > 0) {
      const deduped = existing.layouts.map((l) => ({
        ...l,
        widgets: deduplicateWidgets(l.widgets),
      }));
      set({
        activeVehicleKey: vehicleName,
        layouts: deduped,
        activeLayoutId: deduped.some((l) => l.id === existing.activeLayoutId)
          ? existing.activeLayoutId
          : deduped[0].id,
        pastLayouts: [],
        futureLayouts: [],
      });
      return;
    }

    const generated = buildDefaultLayoutsForVehicle(vehicleType, commands);
    saveVehicleLayouts(vehicleName, {
      layouts: generated,
      activeLayoutId: generated[0].id,
    });
    set({
      activeVehicleKey: vehicleName,
      layouts: generated,
      activeLayoutId: generated[0].id,
      pastLayouts: [],
      futureLayouts: [],
    });
  },

  setActiveLayout: (id) => {
    const { activeVehicleKey, layouts } = get();
    saveVehicleLayouts(activeVehicleKey, { layouts, activeLayoutId: id });
    set({ activeLayoutId: id });
  },

  addLayout: (name) => {
    const id = `layout-${Date.now()}`;
    const next = [...get().layouts, { id, name: name.trim() || 'Custom Layout', widgets: [] }];
    commitLayouts(get, set, next, id);
  },

  duplicateLayout: (id) => {
    const src = get().layouts.find((l) => l.id === id);
    if (!src) return;
    const newId = `layout-${Date.now()}`;
    const copy: DashboardLayout = {
      id: newId,
      name: `${src.name} (Copy)`,
      widgets: src.widgets.map((w) => ({ ...w, id: `w-${crypto.randomUUID().slice(0, 8)}` })),
    };
    commitLayouts(get, set, [...get().layouts, copy], newId);
  },

  renameLayout: (id, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const next = get().layouts.map((l) => (l.id === id ? { ...l, name: trimmed } : l));
    commitLayouts(get, set, next);
  },

  deleteLayout: (id) => {
    const { layouts, activeLayoutId } = get();
    if (layouts.length <= 1) return;
    const next = layouts.filter((l) => l.id !== id);
    const nextActive = activeLayoutId === id ? next[0].id : activeLayoutId;
    commitLayouts(get, set, next, nextActive);
  },

  exportLayoutsJson: () => JSON.stringify(get().layouts, null, 2),

  importLayoutsJson: (jsonText) => {
    try {
      const parsed = JSON.parse(jsonText) as DashboardLayout[];
      if (!Array.isArray(parsed) || parsed.length === 0) return false;
      const normalized = parsed.map((l, i) => ({
        id: l.id || `imported-${Date.now()}-${i}`,
        name: l.name || `Imported ${i + 1}`,
        widgets: resolveGridCollisions(Array.isArray(l.widgets) ? l.widgets : []),
      }));
      commitLayouts(get, set, normalized, normalized[0].id);
      return true;
    } catch {
      return false;
    }
  },

  addWidget: (partial) => {
    const { activeLayoutId, layouts } = get();
    const currentLayout = layouts.find((l) => l.id === activeLayoutId);
    const existing = currentLayout?.widgets ?? [];
    const duplicate = existing.some((w) =>
      partial.type === 'tires' || partial.type === 'table'
        ? w.type === partial.type
        : w.type === partial.type && w.signalId === partial.signalId
    );
    if (duplicate) return false;

    const w = partial.w ?? (partial.colSpan ? partial.colSpan * 4 : partial.type === 'lineGraph' ? 8 : 4);
    const h = partial.h ?? (partial.type === 'lineGraph' || partial.type === 'table' ? 2 : 1);
    const slot = nextFreeSlot(existing, w, h);

    const fullWidget: DesktopWidget = {
      ...partial,
      x: partial.x ?? slot.x,
      y: partial.y ?? slot.y,
      w,
      h,
    };

    const next = layouts.map((l) =>
      l.id === activeLayoutId
        ? { ...l, widgets: resolveGridCollisions([...l.widgets, fullWidget], fullWidget.id) }
        : l
    );
    commitLayouts(get, set, next);
    return true;
  },

  updateWidget: (widgetId, patch) => {
    const { activeLayoutId, layouts } = get();
    const next = layouts.map((l) =>
      l.id === activeLayoutId
        ? {
            ...l,
            widgets: resolveGridCollisions(
              l.widgets.map((w) => (w.id === widgetId ? { ...w, ...patch } : w)),
              widgetId
            ),
          }
        : l
    );
    commitLayouts(get, set, next);
  },

  duplicateWidget: (widgetId) => {
    const { activeLayoutId, layouts } = get();
    const layout = layouts.find((l) => l.id === activeLayoutId);
    const src = layout?.widgets.find((w) => w.id === widgetId);
    if (!layout || !src) return;
    const slot = nextFreeSlot(layout.widgets, src.w, src.h);
    const copy: DesktopWidget = {
      ...src,
      id: `w-${crypto.randomUUID().slice(0, 8)}`,
      title: src.title ? `${src.title} (Copy)` : undefined,
      x: slot.x,
      y: slot.y,
    };
    const next = layouts.map((l) =>
      l.id === activeLayoutId
        ? { ...l, widgets: resolveGridCollisions([...l.widgets, copy], copy.id) }
        : l
    );
    commitLayouts(get, set, next);
  },

  removeWidget: (widgetId) => {
    const { activeLayoutId, layouts } = get();
    const next = layouts.map((l) =>
      l.id === activeLayoutId
        ? { ...l, widgets: l.widgets.filter((w) => w.id !== widgetId) }
        : l
    );
    commitLayouts(get, set, next);
  },

  removeWidgetsBySignal: (signalId) => {
    const { activeLayoutId, layouts } = get();
    const next = layouts.map((l) =>
      l.id === activeLayoutId
        ? { ...l, widgets: l.widgets.filter((w) => w.signalId !== signalId) }
        : l
    );
    commitLayouts(get, set, next);
  },

  moveWidgetTo: (widgetId, x, y) => {
    const { activeLayoutId, layouts } = get();
    const next = layouts.map((l) =>
      l.id === activeLayoutId
        ? {
            ...l,
            widgets: resolveGridCollisions(
              l.widgets.map((w) =>
                w.id === widgetId ? { ...w, x: Math.max(0, Math.min(12 - w.w, x)), y: Math.max(0, y) } : w
              ),
              widgetId
            ),
          }
        : l
    );
    commitLayouts(get, set, next);
  },

  insertWidgetBetween: (dragId, targetId, side) => {
    if (dragId === targetId) return;
    const { activeLayoutId, layouts } = get();
    const next = layouts.map((l) => {
      if (l.id !== activeLayoutId) return l;
      const ordered = [...l.widgets].sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
      const dragged = ordered.find((w) => w.id === dragId);
      if (!dragged) return l;
      const without = ordered.filter((w) => w.id !== dragId);
      const targetIdx = without.findIndex((w) => w.id === targetId);
      if (targetIdx === -1) return l;
      const insertAt = side === 'left' ? targetIdx : targetIdx + 1;
      without.splice(insertAt, 0, dragged);
      const placed: DesktopWidget[] = [];
      for (const w of without) {
        const ww = Math.max(2, Math.min(12, w.w || 4));
        const hh = Math.max(1, Math.min(3, w.h || 1));
        const slot = nextFreeSlot(placed, ww, hh);
        placed.push({ ...w, x: slot.x, y: slot.y, w: ww, h: hh });
      }
      return { ...l, widgets: placed };
    });
    commitLayouts(get, set, next);
  },

  organizeLayout: () => {
    const { activeLayoutId, layouts } = get();
    const next = layouts.map((l) =>
      l.id === activeLayoutId ? { ...l, widgets: packWidgets(l.widgets) } : l
    );
    commitLayouts(get, set, next);
  },

  swapWidgets: (idA, idB) => {
    const { activeLayoutId, layouts } = get();
    const next = layouts.map((l) => {
      if (l.id !== activeLayoutId) return l;
      const a = l.widgets.find((w) => w.id === idA);
      const b = l.widgets.find((w) => w.id === idB);
      if (!a || !b) return l;
      const swapped = l.widgets.map((w) => {
        if (w.id === idA) return { ...w, x: Math.min(12 - w.w, b.x), y: b.y };
        if (w.id === idB) return { ...w, x: Math.min(12 - w.w, a.x), y: a.y };
        return w;
      });
      return { ...l, widgets: resolveGridCollisions(swapped, idA) };
    });
    commitLayouts(get, set, next);
  },

  resizeWidgetGrid: (widgetId, w, h) => {
    const { activeLayoutId, layouts } = get();
    const next = layouts.map((l) =>
      l.id === activeLayoutId
        ? {
            ...l,
            widgets: resolveGridCollisions(
              l.widgets.map((item) =>
                item.id === widgetId
                  ? {
                      ...item,
                      w: Math.max(2, Math.min(12, w)),
                      h: Math.max(1, Math.min(3, h)),
                      x: Math.min(item.x, 12 - Math.max(2, Math.min(12, w))),
                    }
                  : item
              ),
              widgetId
            ),
          }
        : l
    );
    commitLayouts(get, set, next);
  },

  moveWidget: (widgetId, direction) => {
    const { activeLayoutId, layouts } = get();
    const next = layouts.map((l) => {
      if (l.id !== activeLayoutId) return l;
      const idx = l.widgets.findIndex((w) => w.id === widgetId);
      const target = idx + direction;
      if (idx === -1 || target < 0 || target >= l.widgets.length) return l;
      const copy = [...l.widgets];
      const a = copy[idx];
      const b = copy[target];
      copy[idx] = { ...a, x: b.x, y: b.y };
      copy[target] = { ...b, x: a.x, y: a.y };
      return { ...l, widgets: resolveGridCollisions(copy) };
    });
    commitLayouts(get, set, next);
  },

  resizeWidget: (widgetId, colSpan) => {
    get().resizeWidgetGrid(widgetId, colSpan * 4, colSpan >= 2 ? 2 : 1);
  },

  updateWidgetWindow: (widgetId, windowSec) => {
    const { activeLayoutId, layouts } = get();
    const next = layouts.map((l) =>
      l.id === activeLayoutId
        ? {
            ...l,
            widgets: l.widgets.map((w) =>
              w.id === widgetId
                ? {
                    ...w,
                    windowSec,
                    chart: {
                      showGrid: w.chart?.showGrid ?? true,
                      showMinMax: w.chart?.showMinMax ?? true,
                      fillArea: w.chart?.fillArea ?? true,
                      interpolation: w.chart?.interpolation ?? 'linear',
                      yAxisAuto: w.chart?.yAxisAuto ?? true,
                      yMin: w.chart?.yMin,
                      yMax: w.chart?.yMax,
                      windowSec,
                    },
                  }
                : w
            ),
          }
        : l
    );
    commitLayouts(get, set, next);
  },

  resetWidgetDefaults: (widgetId) => {
    get().updateWidget(widgetId, {
      title: undefined,
      description: undefined,
      accentColor: 'auto',
      unitOverride: 'follow',
      precision: { mode: 'auto' },
      range: { auto: true, clamp: false },
      thresholds: [],
      smoothing: { mode: 'none' },
      display: {
        showLabel: true,
        showUnit: true,
        showSparkline: true,
        showLastUpdated: false,
        staleAfterSec: 0,
      },
      valueMap: undefined,
    });
  },

  undoLayout: () => {
    const { pastLayouts, layouts, futureLayouts, activeVehicleKey, activeLayoutId } = get();
    if (pastLayouts.length === 0) return;
    const prev = pastLayouts[pastLayouts.length - 1];
    const nextPast = pastLayouts.slice(0, -1);
    const nextActive = prev.some((l) => l.id === activeLayoutId) ? activeLayoutId : prev[0]?.id ?? activeLayoutId;
    saveVehicleLayouts(activeVehicleKey, { layouts: prev, activeLayoutId: nextActive });
    set({
      layouts: prev,
      activeLayoutId: nextActive,
      pastLayouts: nextPast,
      futureLayouts: [layouts, ...futureLayouts.slice(0, 24)],
    });
  },

  redoLayout: () => {
    const { pastLayouts, layouts, futureLayouts, activeVehicleKey, activeLayoutId } = get();
    if (futureLayouts.length === 0) return;
    const next = futureLayouts[0];
    const nextFuture = futureLayouts.slice(1);
    const nextActive = next.some((l) => l.id === activeLayoutId) ? activeLayoutId : next[0]?.id ?? activeLayoutId;
    saveVehicleLayouts(activeVehicleKey, { layouts: next, activeLayoutId: nextActive });
    set({
      layouts: next,
      activeLayoutId: nextActive,
      pastLayouts: [...pastLayouts.slice(-24), layouts],
      futureLayouts: nextFuture,
    });
  },

  openWidgetEditor: (editingWidgetId) => set({ editingWidgetId }),
  closeWidgetEditor: () => set({ editingWidgetId: null }),

  setTheme: (theme) => {
    localStorage.setItem('canopy_theme', theme);
    set({ theme });
  },

  setDensity: (density) => {
    localStorage.setItem('canopy_density', density);
    set({ density });
  },

  setFullscreenDash: (isFullscreenDash) => set({ isFullscreenDash }),
  setEditLayoutMode: (editLayoutMode) => set({ editLayoutMode }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setConsoleDrawerOpen: (consoleDrawerOpen) => set({ consoleDrawerOpen }),
  toggleConsoleDrawer: () => set((s) => ({ consoleDrawerOpen: !s.consoleDrawerOpen })),
  toggleSidebarPinned: () =>
    set((s) => {
      const next = !s.sidebarPinned;
      try {
        localStorage.setItem('canopy_sidebar_pinned', next ? '1' : '0');
      } catch {
        // ignore
      }
      return { sidebarPinned: next };
    }),

  pushToast: (message, kind = 'info') => {
    const id = crypto.randomUUID().slice(0, 8);
    set((prev) => ({ toasts: [...prev.toasts, { id, kind, message }].slice(-4) }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 3000);
  },

  dismissToast: (id) =>
    set((prev) => ({ toasts: prev.toasts.filter((t) => t.id !== id) })),

  clearToasts: () => set({ toasts: [] }),
}));
