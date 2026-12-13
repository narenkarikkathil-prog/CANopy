import type { OBDbSignalFmt } from '../services/obdbParser';

export type WidgetType = 'lineGraph' | 'gauge';

export type GaugeAccent = 'tan' | 'green' | 'amber' | 'red' | 'cyan' | 'blue';

export const GAUGE_ACCENT_COLORS: Record<
  GaugeAccent,
  { name: string; hex: string; darkHex?: string; varName: string }
> = {
  tan: { name: 'Tan', hex: '#7D4E12', darkHex: '#E0A958', varName: 'var(--accent)' },
  green: { name: 'Green', hex: '#38B87A', varName: 'var(--gauge-green)' },
  amber: { name: 'Amber', hex: '#D9A340', varName: 'var(--gauge-amber)' },
  red: { name: 'Red', hex: '#BF423B', varName: 'var(--gauge-red)' },
  cyan: { name: 'Cyan', hex: '#4F9C9C', varName: 'var(--gauge-cyan)' },
  blue: { name: 'Blue', hex: '#4A70A6', varName: 'var(--gauge-blue)' },
};

export interface OBDCommand {
  id: string;
  vehicleName: string;
  commandName: string;
  header: string; // e.g. "7E0", "7E4"
  modePid: string; // e.g. "010C", "224801"
  formula: string; // e.g. "((A*256)+B)/4"
  units: string; // e.g. "RPM", "%", "V", "°C"
  minVal: number;
  maxVal: number;
  isCustom?: boolean;
  sourceCsvId?: string;
  sourceCsvName?: string;
  category?: string;
  description?: string;
  suggestedMetric?: string;
  obdbFmt?: OBDbSignalFmt;
  serviceId?: string;
  pid?: string;
  eax?: string;
  rax?: string;
}

export interface UploadedCsvFile {
  id: string;
  fileName: string;
  uploadedAt: number;
  rowCount: number;
  commandCount: number;
  vehicleNames: string[];
}

export interface VehicleProfile {
  name: string;
  commands: OBDCommand[];
  isDefault?: boolean;
  protocol?: string;
}

export type PrecisionOption = 'auto' | 'sig2' | 'sig3' | 'sig4' | 'dec0' | 'dec1' | 'dec2';

export interface WidgetConfig {
  id: string;
  slotIndex: number; // 0 to 7 (max 8 widgets)
  type: WidgetType;
  signalSourceId: string; // OBDCommand.id
  precision?: PrecisionOption;
  unitOverride?: string | null;
  accentColor?: GaugeAccent;
  scaleMin?: number;
  scaleMax?: number;
  scalingMode?: 'auto' | 'manual';
  xAxisWindow?: number;
}

export interface TelemetryPoint {
  timestamp: number;
  value: number;
}

export type LiveTelemetryMap = Record<string, number | null>;
export type HistoryBufferMap = Record<string, TelemetryPoint[]>;
