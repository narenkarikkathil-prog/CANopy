import { create } from 'zustand';
import type { DbcDatabase } from '../../shared/types';

export type DesktopWidgetType = 'gauge' | 'numeric' | 'lineGraph' | 'bar' | 'table' | 'tires';
export type ThemeMode = 'light' | 'dark' | 'system' | 'high-contrast';

export interface ToastMessage {
  id: string;
  kind: 'info' | 'success' | 'error';
  message: string;
}

export interface DesktopWidget {
  id: string;
  type: DesktopWidgetType;
  signalId: string;
  tireSignals?: { fl?: string; fr?: string; rl?: string; rr?: string };
  title?: string;
  colSpan: 1 | 2 | 3;
  min?: number;
  max?: number;
  windowSec?: number;
  accent?: string;
}

export interface DashboardLayout {
  id: string;
  name: string;
  widgets: DesktopWidget[];
}

const DEFAULT_LAYOUTS: DashboardLayout[] = [
  {
    id: 'default-street',
    name: 'Street / Daily',
    widgets: [
      { id: 'w-rpm', type: 'gauge', signalId: 'std-010c', title: 'Engine RPM', colSpan: 1, min: 0, max: 7000 },
      { id: 'w-speed', type: 'numeric', signalId: 'std-010d', title: 'Vehicle Speed', colSpan: 1, min: 0, max: 240 },
      { id: 'w-coolant', type: 'bar', signalId: 'std-0105', title: 'Coolant Temp', colSpan: 1, min: -20, max: 130 },
      { id: 'w-chart', type: 'lineGraph', signalId: 'std-0111', title: 'Throttle Position', colSpan: 2, windowSec: 30 },
      { id: 'w-table', type: 'table', signalId: 'std-0142', title: 'Live Channels', colSpan: 1 },
    ],
  },
  {
    id: 'track-analysis',
    name: 'Track / Dyno',
    widgets: [
      { id: 'w-t-rpm', type: 'lineGraph', signalId: 'std-010c', title: 'Engine RPM', colSpan: 2, windowSec: 45 },
      { id: 'w-t-thr', type: 'bar', signalId: 'std-0111', title: 'Throttle Position', colSpan: 1, min: 0, max: 100 },
      { id: 'w-t-spd', type: 'numeric', signalId: 'std-010d', title: 'Vehicle Speed', colSpan: 1, min: 0, max: 260 },
      { id: 'w-t-v', type: 'numeric', signalId: 'std-0142', title: 'Module Voltage', colSpan: 1, min: 10, max: 16 },
    ],
  },
];

interface WorkspaceStoreState {
  layouts: DashboardLayout[];
  activeLayoutId: string;
  theme: ThemeMode;
  isFullscreenDash: boolean;
  editLayoutMode: boolean;
  commandPaletteOpen: boolean;
  dbcDatabase: DbcDatabase | null;
  toasts: ToastMessage[];

  setActiveLayout: (id: string) => void;
  addLayout: (name: string) => void;
  addWidget: (widget: DesktopWidget) => void;
  removeWidget: (widgetId: string) => void;
  moveWidget: (widgetId: string, direction: -1 | 1) => void;
  resizeWidget: (widgetId: string, colSpan: 1 | 2 | 3) => void;

  setTheme: (theme: ThemeMode) => void;
  setFullscreenDash: (fullscreen: boolean) => void;
  setEditLayoutMode: (editing: boolean) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setDbcDatabase: (db: DbcDatabase | null) => Promise<void>;
  pushToast: (message: string, kind?: ToastMessage['kind']) => void;
  dismissToast: (id: string) => void;
}

function loadLayouts(): DashboardLayout[] {
  try {
    const raw = localStorage.getItem('canopy_desktop_layouts_v2');
    if (raw) {
      const parsed = JSON.parse(raw) as DashboardLayout[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return DEFAULT_LAYOUTS;
}

function persistLayouts(layouts: DashboardLayout[]): void {
  try {
    localStorage.setItem('canopy_desktop_layouts_v2', JSON.stringify(layouts));
  } catch {
    // ignore
  }
}

export const useWorkspaceStore = create<WorkspaceStoreState>((set, get) => ({
  layouts: loadLayouts(),
  activeLayoutId: loadLayouts()[0].id,
  theme: (localStorage.getItem('canopy_theme') as ThemeMode) || 'light',
  isFullscreenDash: false,
  editLayoutMode: false,
  commandPaletteOpen: false,
  dbcDatabase: null,
  toasts: [],

  setActiveLayout: (id) => set({ activeLayoutId: id }),

  addLayout: (name) => {
    const id = `layout-${Date.now()}`;
    const next = [...get().layouts, { id, name: name.trim() || 'Custom Layout', widgets: [] }];
    persistLayouts(next);
    set({ layouts: next, activeLayoutId: id });
  },

  addWidget: (widget) => {
    const activeId = get().activeLayoutId;
    const next = get().layouts.map((l) =>
      l.id === activeId ? { ...l, widgets: [...l.widgets, widget] } : l
    );
    persistLayouts(next);
    set({ layouts: next });
  },

  removeWidget: (widgetId) => {
    const activeId = get().activeLayoutId;
    const next = get().layouts.map((l) =>
      l.id === activeId
        ? { ...l, widgets: l.widgets.filter((w) => w.id !== widgetId) }
        : l
    );
    persistLayouts(next);
    set({ layouts: next });
  },

  moveWidget: (widgetId, direction) => {
    const activeId = get().activeLayoutId;
    const next = get().layouts.map((l) => {
      if (l.id !== activeId) return l;
      const idx = l.widgets.findIndex((w) => w.id === widgetId);
      const target = idx + direction;
      if (idx === -1 || target < 0 || target >= l.widgets.length) return l;
      const copy = [...l.widgets];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return { ...l, widgets: copy };
    });
    persistLayouts(next);
    set({ layouts: next });
  },

  resizeWidget: (widgetId, colSpan) => {
    const activeId = get().activeLayoutId;
    const next = get().layouts.map((l) =>
      l.id === activeId
        ? {
            ...l,
            widgets: l.widgets.map((w) => (w.id === widgetId ? { ...w, colSpan } : w)),
          }
        : l
    );
    persistLayouts(next);
    set({ layouts: next });
  },

  setTheme: (theme) => {
    localStorage.setItem('canopy_theme', theme);
    set({ theme });
  },

  setFullscreenDash: (isFullscreenDash) => set({ isFullscreenDash }),
  setEditLayoutMode: (editLayoutMode) => set({ editLayoutMode }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),

  setDbcDatabase: async (dbcDatabase) => {
    set({ dbcDatabase });
    await window.canopy?.setDbcDatabase(dbcDatabase);
  },

  pushToast: (message, kind = 'info') => {
    const id = crypto.randomUUID().slice(0, 8);
    set((prev) => ({ toasts: [...prev.toasts, { id, kind, message }].slice(-4) }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 3500);
  },

  dismissToast: (id) => {
    set((prev) => ({ toasts: prev.toasts.filter((t) => t.id !== id) }));
  },
}));
