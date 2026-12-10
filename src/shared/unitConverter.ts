import type { UnitSystem } from './types';

export interface ConvertedValue {
  value: number;
  unit: string;
}

export type UnitCategory =
  | 'pressure'
  | 'speed'
  | 'temperature'
  | 'current'
  | 'voltage'
  | 'power'
  | 'energy'
  | 'torque'
  | 'distance'
  | 'time'
  | 'angle'
  | 'volume'
  | 'flow'
  | 'percent';

export interface UnitDefinition {
  symbol: string;
  label: string;
  category: UnitCategory;
  toBase: (v: number) => number;
  fromBase: (base: number) => number;
}

const LINEAR = (factor: number) => ({
  toBase: (v: number) => v * factor,
  fromBase: (base: number) => base / factor,
});

export const UNIT_DEFINITIONS: UnitDefinition[] = [
  // Pressure (base: kPa)
  { symbol: 'kPa', label: 'kPa', category: 'pressure', ...LINEAR(1) },
  { symbol: 'psi', label: 'psi', category: 'pressure', ...LINEAR(6.8947572932) },
  { symbol: 'bar', label: 'bar', category: 'pressure', ...LINEAR(100) },
  { symbol: 'inHg', label: 'inHg', category: 'pressure', ...LINEAR(3.386389) },
  { symbol: 'MPa', label: 'MPa', category: 'pressure', ...LINEAR(1000) },

  // Speed (base: km/h)
  { symbol: 'km/h', label: 'km/h', category: 'speed', ...LINEAR(1) },
  { symbol: 'mph', label: 'mph', category: 'speed', ...LINEAR(1.609344) },
  { symbol: 'm/s', label: 'm/s', category: 'speed', ...LINEAR(3.6) },
  { symbol: 'kn', label: 'kn', category: 'speed', ...LINEAR(1.852) },

  // Temperature (base: °C)
  {
    symbol: '°C',
    label: '°C',
    category: 'temperature',
    toBase: (v) => v,
    fromBase: (b) => b,
  },
  {
    symbol: '°F',
    label: '°F',
    category: 'temperature',
    toBase: (v) => ((v - 32) * 5) / 9,
    fromBase: (b) => (b * 9) / 5 + 32,
  },
  {
    symbol: 'K',
    label: 'K',
    category: 'temperature',
    toBase: (v) => v - 273.15,
    fromBase: (b) => b + 273.15,
  },

  // Current (base: A)
  { symbol: 'A', label: 'A', category: 'current', ...LINEAR(1) },
  { symbol: 'mA', label: 'mA', category: 'current', ...LINEAR(0.001) },

  // Voltage (base: V)
  { symbol: 'V', label: 'V', category: 'voltage', ...LINEAR(1) },
  { symbol: 'mV', label: 'mV', category: 'voltage', ...LINEAR(0.001) },
  { symbol: 'kV', label: 'kV', category: 'voltage', ...LINEAR(1000) },

  // Power (base: W)
  { symbol: 'W', label: 'W', category: 'power', ...LINEAR(1) },
  { symbol: 'kW', label: 'kW', category: 'power', ...LINEAR(1000) },
  { symbol: 'hp', label: 'hp', category: 'power', ...LINEAR(745.699872) },

  // Energy (base: kWh)
  { symbol: 'kWh', label: 'kWh', category: 'energy', ...LINEAR(1) },
  { symbol: 'Wh', label: 'Wh', category: 'energy', ...LINEAR(0.001) },
  { symbol: 'MJ', label: 'MJ', category: 'energy', ...LINEAR(1 / 3.6) },

  // Torque (base: Nm)
  { symbol: 'Nm', label: 'Nm', category: 'torque', ...LINEAR(1) },
  { symbol: 'lb-ft', label: 'lb-ft', category: 'torque', ...LINEAR(1.3558179483) },

  // Distance (base: km)
  { symbol: 'km', label: 'km', category: 'distance', ...LINEAR(1) },
  { symbol: 'm', label: 'm', category: 'distance', ...LINEAR(0.001) },
  { symbol: 'mi', label: 'mi', category: 'distance', ...LINEAR(1.609344) },
  { symbol: 'ft', label: 'ft', category: 'distance', ...LINEAR(0.0003048) },

  // Time (base: s)
  { symbol: 's', label: 's', category: 'time', ...LINEAR(1) },
  { symbol: 'min', label: 'min', category: 'time', ...LINEAR(60) },
  { symbol: 'h', label: 'h', category: 'time', ...LINEAR(3600) },
  { symbol: 'days', label: 'days', category: 'time', ...LINEAR(86400) },

  // Angle (base: deg)
  { symbol: 'deg', label: 'deg', category: 'angle', ...LINEAR(1) },
  { symbol: 'rad', label: 'rad', category: 'angle', ...LINEAR(180 / Math.PI) },

  // Volume (base: L)
  { symbol: 'L', label: 'L', category: 'volume', ...LINEAR(1) },
  { symbol: 'gal', label: 'gal', category: 'volume', ...LINEAR(3.785411784) },

  // Flow (base: L/h)
  { symbol: 'L/h', label: 'L/h', category: 'flow', ...LINEAR(1) },
  { symbol: 'gal/h', label: 'gal/h', category: 'flow', ...LINEAR(3.785411784) },

  // Percent (base: %)
  { symbol: '%', label: '%', category: 'percent', ...LINEAR(1) },
  { symbol: 'fraction', label: '0–1', category: 'percent', ...LINEAR(100) },
];

const UNIT_ALIASES: Record<string, string> = {
  kpa: 'kPa',
  psi: 'psi',
  bar: 'bar',
  inhg: 'inHg',
  mpa: 'MPa',
  'km/h': 'km/h',
  kph: 'km/h',
  kilometersperhour: 'km/h',
  mph: 'mph',
  'm/s': 'm/s',
  kn: 'kn',
  knots: 'kn',
  '°c': '°C',
  c: '°C',
  celsius: '°C',
  '°f': '°F',
  f: '°F',
  fahrenheit: '°F',
  k: 'K',
  kelvin: 'K',
  a: 'A',
  amp: 'A',
  amps: 'A',
  ma: 'mA',
  v: 'V',
  volt: 'V',
  volts: 'V',
  mv: 'mV',
  kv: 'kV',
  w: 'W',
  watt: 'W',
  watts: 'W',
  kw: 'kW',
  kilowatt: 'kW',
  kilowatts: 'kW',
  hp: 'hp',
  kwh: 'kWh',
  kilowatthours: 'kWh',
  wh: 'Wh',
  mj: 'MJ',
  nm: 'Nm',
  'lb-ft': 'lb-ft',
  km: 'km',
  kilometer: 'km',
  kilometers: 'km',
  m: 'm',
  meter: 'm',
  meters: 'm',
  mi: 'mi',
  mile: 'mi',
  miles: 'mi',
  ft: 'ft',
  feet: 'ft',
  s: 's',
  sec: 's',
  second: 's',
  seconds: 's',
  min: 'min',
  minute: 'min',
  minutes: 'min',
  h: 'h',
  hr: 'h',
  hrs: 'h',
  hour: 'h',
  hours: 'h',
  d: 'days',
  day: 'days',
  days: 'days',
  deg: 'deg',
  '°': 'deg',
  degree: 'deg',
  degrees: 'deg',
  rad: 'rad',
  radian: 'rad',
  radians: 'rad',
  l: 'L',
  liter: 'L',
  liters: 'L',
  gal: 'gal',
  gallon: 'gal',
  gallons: 'gal',
  'l/h': 'L/h',
  'gal/h': 'gal/h',
  '%': '%',
  percent: '%',
  pct: '%',
  fraction: 'fraction',
};

const DEF_MAP = new Map<string, UnitDefinition>(
  UNIT_DEFINITIONS.map((d) => [d.symbol, d])
);

export function normalizeUnitSymbol(rawUnit: string): string {
  const trimmed = (rawUnit || '').trim();
  if (!trimmed) return '';
  if (DEF_MAP.has(trimmed)) return trimmed;
  return UNIT_ALIASES[trimmed.toLowerCase()] ?? trimmed;
}

export function getUnitDefinition(rawUnit: string): UnitDefinition | undefined {
  const sym = normalizeUnitSymbol(rawUnit);
  return DEF_MAP.get(sym);
}

export function getUnitCategory(rawUnit: string): UnitCategory | undefined {
  return getUnitDefinition(rawUnit)?.category;
}

export function getCompatibleUnits(rawUnit: string): UnitDefinition[] {
  const cat = getUnitCategory(rawUnit);
  if (!cat) return [];
  return UNIT_DEFINITIONS.filter((d) => d.category === cat);
}

export function convertBetweenUnits(
  value: number,
  fromRawUnit: string,
  toRawUnit: string
): ConvertedValue {
  const fromDef = getUnitDefinition(fromRawUnit);
  const toDef = getUnitDefinition(toRawUnit);
  if (!fromDef || !toDef || fromDef.category !== toDef.category) {
    return { value, unit: toRawUnit || fromRawUnit };
  }
  if (fromDef.symbol === toDef.symbol) {
    return { value, unit: toDef.symbol };
  }
  const base = fromDef.toBase(value);
  return { value: toDef.fromBase(base), unit: toDef.symbol };
}

const IMPERIAL_DEFAULTS: Partial<Record<UnitCategory, string>> = {
  pressure: 'psi',
  speed: 'mph',
  temperature: '°F',
  torque: 'lb-ft',
  distance: 'mi',
  volume: 'gal',
  flow: 'gal/h',
  power: 'hp',
};

const METRIC_DEFAULTS: Partial<Record<UnitCategory, string>> = {
  pressure: 'kPa',
  speed: 'km/h',
  temperature: '°C',
  torque: 'Nm',
  distance: 'km',
  volume: 'L',
  flow: 'L/h',
};

export function resolveTargetUnit(
  sourceUnit: string,
  system: UnitSystem,
  options?: {
    widgetOverride?: string;
    signalOverride?: string;
    customCategoryUnits?: Partial<Record<UnitCategory, string>>;
  }
): string {
  const normSource = normalizeUnitSymbol(sourceUnit);
  const cat = getUnitCategory(normSource);

  if (options?.widgetOverride && options.widgetOverride !== 'follow') {
    return normalizeUnitSymbol(options.widgetOverride);
  }
  if (options?.signalOverride && options.signalOverride !== 'follow') {
    return normalizeUnitSymbol(options.signalOverride);
  }
  if (cat && options?.customCategoryUnits?.[cat]) {
    return normalizeUnitSymbol(options.customCategoryUnits[cat]!);
  }
  if (cat) {
    const table = system === 'imperial' ? IMPERIAL_DEFAULTS : METRIC_DEFAULTS;
    if (table[cat]) return table[cat]!;
  }
  return normSource || sourceUnit;
}

export function convertUnit(
  value: number,
  sourceUnit: string,
  system: UnitSystem,
  options?: {
    widgetOverride?: string;
    signalOverride?: string;
    customCategoryUnits?: Partial<Record<UnitCategory, string>>;
  }
): ConvertedValue {
  const target = resolveTargetUnit(sourceUnit, system, options);
  return convertBetweenUnits(value, sourceUnit, target);
}

export interface PrecisionSpec {
  mode: 'auto' | 'fixed' | 'sigfig' | 'scientific';
  decimals?: number; // 0..6
  sigFigs?: number; // 1..8
  thousandsSeparator?: boolean;
  trimTrailingZeros?: boolean;
  signDisplay?: 'auto' | 'always' | 'never';
}

function normalizeNegZero(n: number): number {
  return Object.is(n, -0) || n === 0 ? 0 : n;
}

function applyThousandsSeparator(numStr: string): string {
  const [intPart, fracPart] = numStr.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fracPart !== undefined ? `${formattedInt}.${fracPart}` : formattedInt;
}

export function formatPrecision(rawVal: number, spec?: PrecisionSpec): string {
  if (!Number.isFinite(rawVal)) return '—';
  const mode = spec?.mode ?? 'auto';
  const val = normalizeNegZero(rawVal);
  const signDisplay = spec?.signDisplay ?? 'auto';

  let absStr: string;
  const isNeg = val < 0;
  const absVal = Math.abs(val);

  if (mode === 'scientific') {
    const dec = Math.max(0, Math.min(6, spec?.decimals ?? 2));
    absStr = absVal.toExponential(dec);
  } else if (mode === 'sigfig') {
    const sf = Math.max(1, Math.min(8, spec?.sigFigs ?? 3));
    if (absVal === 0) {
      absStr = sf === 1 ? '0' : `0.${'0'.repeat(sf - 1)}`;
    } else if (absVal >= 1e6 || absVal < 1e-4) {
      absStr = absVal.toExponential(sf - 1);
    } else {
      absStr = Number(absVal.toPrecision(sf)).toString();
      // Preserve significant trailing zeros if trimTrailingZeros is false
      if (!spec?.trimTrailingZeros) {
        const expStr = absVal.toPrecision(sf);
        if (!expStr.includes('e')) {
          absStr = expStr;
        }
      }
    }
  } else if (mode === 'fixed') {
    const dec = Math.max(0, Math.min(6, spec?.decimals ?? 1));
    absStr = absVal.toFixed(dec);
    if (spec?.trimTrailingZeros && absStr.includes('.')) {
      absStr = absStr.replace(/\.?0+$/, '');
    }
  } else {
    // Auto mode
    absStr = absVal >= 1000 ? absVal.toFixed(0) : absVal.toFixed(1);
    if (spec?.trimTrailingZeros && absStr.includes('.')) {
      absStr = absStr.replace(/\.?0+$/, '');
    }
  }

  // Normalize negative zero after rounding (e.g. -0.0001 -> "0.0")
  const numericAfterRound = Number(absStr);
  const zeroAfterRound = numericAfterRound === 0;

  if (spec?.thousandsSeparator && !absStr.includes('e') && !absStr.includes('E')) {
    absStr = applyThousandsSeparator(absStr);
  }

  if (zeroAfterRound) {
    return signDisplay === 'always' ? `+${absStr}` : absStr;
  }
  if (isNeg) {
    return signDisplay === 'never' ? absStr : `-${absStr}`;
  }
  return signDisplay === 'always' ? `+${absStr}` : absStr;
}
