import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { GaugeAccent, OBDCommand, WidgetConfig, WidgetType } from '../types/telemetry';
import { useVehicle } from './VehicleContext';

export const MAX_WIDGETS = 8;

interface WidgetContextType {
  widgets: WidgetConfig[];
  maxWidgets: number;
  addWidget: (config: Omit<WidgetConfig, 'id'>) => Promise<void>;
  addWidgetForCommand: (command: OBDCommand, type?: WidgetType) => Promise<void>;
  updateWidget: (id: string, updates: Partial<WidgetConfig>) => Promise<void>;
  removeWidget: (id: string) => Promise<void>;
  moveWidget: (fromId: string, toId: string) => Promise<void>;
  reorderSlots: (reordered: WidgetConfig[]) => Promise<void>;
  clearAllUnitOverrides: () => Promise<void>;
}

const WidgetContext = createContext<WidgetContextType | null>(null);

function storageKeyForVehicle(vehicleName: string): string {
  const safe = vehicleName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `canopy_widgets_${safe || 'default'}`;
}

function normalizeWidget(w: WidgetConfig, idx: number): WidgetConfig {
  const rawType = w.type as string;
  const type: WidgetType = rawType === 'gauge' ? 'gauge' : 'lineGraph';
  const rawAccent = w.accentColor as string | undefined;
  const accentColor: GaugeAccent =
    rawAccent === 'neon-green' || rawAccent === 'green'
      ? 'green'
      : rawAccent === 'amber' || rawAccent === 'red' || rawAccent === 'cyan' || rawAccent === 'blue' || rawAccent === 'tan'
        ? rawAccent
        : 'tan';

  return {
    ...w,
    slotIndex: idx,
    type,
    accentColor,
    precision: w.precision || 'auto',
    scalingMode: w.scalingMode || 'auto',
    xAxisWindow: w.xAxisWindow || 60,
  };
}

function buildDefaultWidgets(commands: OBDCommand[]): WidgetConfig[] {
  if (!commands.length) return [];
  const preferredPids = ['010C', '010D', '0105', '0104', '0111', '0142', '224801', '22480D'];
  const chosen: OBDCommand[] = [];

  for (const pid of preferredPids) {
    const match = commands.find(
      (cmd) => cmd.modePid.toUpperCase() === pid && !chosen.some((c) => c.id === cmd.id)
    );
    if (match) chosen.push(match);
    if (chosen.length >= 6) break;
  }

  if (chosen.length < 6) {
    for (const cmd of commands) {
      if (!chosen.some((c) => c.id === cmd.id)) {
        chosen.push(cmd);
        if (chosen.length >= 6) break;
      }
    }
  }

  return chosen.map((cmd, idx) => ({
    id: `widget_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
    slotIndex: idx,
    type: idx < 2 ? 'gauge' : 'lineGraph',
    signalSourceId: cmd.id,
    precision: 'auto',
    accentColor: idx === 1 ? 'green' : 'tan',
    scalingMode: 'auto',
    xAxisWindow: 60,
  }));
}

export const WidgetProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { activeVehicleName, availableCommands } = useVehicle();
  const [widgets, setWidgets] = useState<WidgetConfig[]>([]);
  const [loadedVehicle, setLoadedVehicle] = useState<string | null>(null);

  const persist = useCallback(
    (vehicleName: string, next: WidgetConfig[]) => {
      try {
        localStorage.setItem(storageKeyForVehicle(vehicleName), JSON.stringify(next));
      } catch {}
    },
    []
  );

  useEffect(() => {
    if (!activeVehicleName || availableCommands.length === 0) return;

    const validIds = new Set(availableCommands.map((c) => c.id));
    let next: WidgetConfig[] | null = null;

    try {
      const raw = localStorage.getItem(storageKeyForVehicle(activeVehicleName));
      if (raw) {
        const parsed = JSON.parse(raw) as WidgetConfig[];
        if (Array.isArray(parsed) && parsed.some((w) => validIds.has(w.signalSourceId))) {
          next = parsed.slice(0, MAX_WIDGETS).map((w, idx) => normalizeWidget(w, idx));
        }
      }
    } catch {}

    if (!next) {
      next = buildDefaultWidgets(availableCommands);
      persist(activeVehicleName, next);
    }

    setWidgets(next);
    setLoadedVehicle(activeVehicleName);
  }, [activeVehicleName, availableCommands, persist]);

  const addWidget = async (config: Omit<WidgetConfig, 'id'>) => {
    if (widgets.length >= MAX_WIDGETS) {
      throw new Error(`Maximum of ${MAX_WIDGETS} widgets allowed`);
    }
    const id = `widget_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const next = [...widgets, normalizeWidget({ ...config, id }, widgets.length)];
    setWidgets(next);
    persist(activeVehicleName, next);
  };

  const addWidgetForCommand = async (command: OBDCommand, type: WidgetType = 'lineGraph') => {
    if (widgets.length >= MAX_WIDGETS) return;
    await addWidget({
      slotIndex: widgets.length,
      type,
      signalSourceId: command.id,
      precision: 'auto',
      accentColor: 'tan',
      scalingMode: 'auto',
      xAxisWindow: 60,
    });
  };

  const updateWidget = async (id: string, updates: Partial<WidgetConfig>) => {
    const next = widgets.map((w, idx) =>
      w.id === id ? normalizeWidget({ ...w, ...updates }, idx) : w
    );
    setWidgets(next);
    persist(activeVehicleName, next);
  };

  const removeWidget = async (id: string) => {
    const next = widgets
      .filter((w) => w.id !== id)
      .map((w, idx) => ({ ...w, slotIndex: idx }));
    setWidgets(next);
    persist(activeVehicleName, next);
  };

  const moveWidget = async (fromId: string, toId: string) => {
    const fromIdx = widgets.findIndex((w) => w.id === fromId);
    const toIdx = widgets.findIndex((w) => w.id === toId);
    if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return;
    const copy = [...widgets];
    const [moved] = copy.splice(fromIdx, 1);
    copy.splice(toIdx, 0, moved);
    const next = copy.map((w, idx) => ({ ...w, slotIndex: idx }));
    setWidgets(next);
    persist(activeVehicleName, next);
  };

  const reorderSlots = async (reordered: WidgetConfig[]) => {
    const next = reordered.map((w, idx) => ({ ...w, slotIndex: idx }));
    setWidgets(next);
    persist(activeVehicleName, next);
  };

  const clearAllUnitOverrides = async () => {
    let changed = false;
    const next = widgets.map((w) => {
      if (w.unitOverride) {
        changed = true;
        return { ...w, unitOverride: null };
      }
      return w;
    });
    if (changed) {
      setWidgets(next);
      persist(activeVehicleName, next);
    }
  };

  return (
    <WidgetContext.Provider
      value={{
        widgets,
        maxWidgets: MAX_WIDGETS,
        addWidget,
        addWidgetForCommand,
        updateWidget,
        removeWidget,
        moveWidget,
        reorderSlots,
        clearAllUnitOverrides,
      }}
    >
      {loadedVehicle ? children : null}
    </WidgetContext.Provider>
  );
};

export function useWidgets(): WidgetContextType {
  const context = useContext(WidgetContext);
  if (!context) {
    throw new Error('useWidgets must be used within a WidgetProvider');
  }
  return context;
}
