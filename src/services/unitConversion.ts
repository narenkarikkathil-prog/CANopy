export type AppearanceMode = 'system' | 'light' | 'dark';
export type UnitPreference = 'metric' | 'imperial';
export type LayoutMode = 'auto' | 'mobile' | 'desktop';

export function resolveTargetUnit(
  sourceUnit: string,
  overrideUnit?: string | null,
  preference: UnitPreference = 'metric'
): string {
  if (overrideUnit && overrideUnit.trim().length > 0) {
    return overrideUnit.trim();
  }
  const orig = (sourceUnit || '').trim();
  const s = orig.toLowerCase();

  if (preference === 'metric') {
    switch (s) {
      case 'mph':
        return 'km/h';
      case '°f':
      case 'f':
      case 'fahrenheit':
        return '°C';
      case 'psi':
        return 'kPa';
      case 'hp':
        return 'kW';
      case 'lb-ft':
      case 'lbft':
      case 'ft-lb':
        return 'Nm';
      case 'mi':
        return 'km';
      case 'in':
        return 'mm';
      case 'gal':
        return 'L';
      case 'gal/h':
        return 'L/h';
      case 'lb/min':
        return 'g/s';
      case 'lb/h':
        return 'kg/h';
      case 'ft/s²':
      case 'ft/s2':
        return 'm/s²';
      default:
        return orig;
    }
  } else {
    switch (s) {
      case 'km/h':
      case 'kph':
      case 'kmh':
        return 'mph';
      case '°c':
      case 'c':
      case 'celsius':
        return '°F';
      case 'kpa':
      case 'bar':
        return 'psi';
      case 'kw':
      case 'w':
        return 'hp';
      case 'nm':
        return 'lb-ft';
      case 'km':
        return 'mi';
      case 'mm':
        return 'in';
      case 'l':
        return 'gal';
      case 'l/h':
        return 'gal/h';
      case 'g/s':
        return 'lb/min';
      case 'kg/h':
        return 'lb/h';
      case 'm/s²':
      case 'm/s2':
        return 'ft/s²';
      default:
        return orig;
    }
  }
}

export function convertUnitValue(
  value: number | null | undefined,
  sourceUnit?: string | null,
  overrideUnit?: string | null,
  preference: UnitPreference = 'metric'
): { value: number | null; unit: string } {
  const orig = (sourceUnit ?? '').trim();
  const target = resolveTargetUnit(orig, overrideUnit, preference);

  if (value === null || value === undefined || Number.isNaN(value)) {
    return { value: null, unit: target };
  }
  if (!target || target.toLowerCase() === orig.toLowerCase()) {
    return { value, unit: orig };
  }

  const s = orig.toLowerCase();
  const t = target.toLowerCase();

  // Speed
  if ((s === 'km/h' || s === 'kph' || s === 'kmh') && t === 'mph') {
    return { value: value * 0.621371, unit: target };
  }
  if (s === 'mph' && (t === 'km/h' || t === 'kph' || t === 'kmh')) {
    return { value: value * 1.60934, unit: target };
  }

  // Temperature
  if ((s === '°c' || s === 'c' || s === 'celsius') && (t === '°f' || t === 'f')) {
    return { value: (value * 9.0) / 5.0 + 32.0, unit: target };
  }
  if ((s === '°f' || s === 'f' || s === 'fahrenheit') && (t === '°c' || t === 'c')) {
    return { value: ((value - 32.0) * 5.0) / 9.0, unit: target };
  }

  // Pressure
  if (s === 'kpa' && t === 'psi') return { value: value * 0.145038, unit: target };
  if (s === 'kpa' && t === 'bar') return { value: value / 100.0, unit: target };
  if (s === 'bar' && t === 'psi') return { value: value * 14.5038, unit: target };
  if (s === 'bar' && t === 'kpa') return { value: value * 100.0, unit: target };
  if (s === 'psi' && t === 'kpa') return { value: value / 0.145038, unit: target };
  if (s === 'psi' && t === 'bar') return { value: value / 14.5038, unit: target };

  // Power
  if (s === 'kw' && t === 'hp') return { value: value * 1.34102, unit: target };
  if (s === 'hp' && t === 'kw') return { value: value / 1.34102, unit: target };
  if (s === 'w' && t === 'hp') return { value: value * 0.00134102, unit: target };
  if (s === 'hp' && t === 'w') return { value: value / 0.00134102, unit: target };

  // Torque
  if (s === 'nm' && t === 'lb-ft') return { value: value * 0.737562, unit: target };
  if ((s === 'lb-ft' || s === 'lbft' || s === 'ft-lb') && t === 'nm') {
    return { value: value / 0.737562, unit: target };
  }

  // Distance & Length
  if (s === 'km' && t === 'mi') return { value: value * 0.621371, unit: target };
  if (s === 'mi' && t === 'km') return { value: value * 1.60934, unit: target };
  if (s === 'mm' && t === 'in') return { value: value * 0.0393701, unit: target };
  if (s === 'in' && t === 'mm') return { value: value / 0.0393701, unit: target };

  // Volume & Flow
  if (s === 'l' && t === 'gal') return { value: value * 0.264172, unit: target };
  if (s === 'gal' && t === 'l') return { value: value / 0.264172, unit: target };
  if (s === 'l/h' && t === 'gal/h') return { value: value * 0.264172, unit: target };
  if (s === 'gal/h' && t === 'l/h') return { value: value / 0.264172, unit: target };

  // Mass Flow & Acceleration
  if (s === 'g/s' && t === 'lb/min') return { value: value * 0.132277, unit: target };
  if (s === 'lb/min' && t === 'g/s') return { value: value / 0.132277, unit: target };
  if (s === 'kg/h' && t === 'lb/h') return { value: value * 2.20462, unit: target };
  if (s === 'lb/h' && t === 'kg/h') return { value: value / 2.20462, unit: target };
  if ((s === 'm/s²' || s === 'm/s2') && (t === 'ft/s²' || t === 'ft/s2')) {
    return { value: value * 3.28084, unit: target };
  }
  if ((s === 'ft/s²' || s === 'ft/s2') && (t === 'm/s²' || t === 'm/s2')) {
    return { value: value / 3.28084, unit: target };
  }

  return { value, unit: target };
}

export function availableUnitOptions(sourceUnit?: string | null): string[] | null {
  if (!sourceUnit) return null;
  switch (sourceUnit.trim().toLowerCase()) {
    case 'km/h':
    case 'kph':
    case 'kmh':
    case 'mph':
      return ['km/h', 'mph'];
    case '°c':
    case 'c':
    case 'celsius':
    case '°f':
    case 'f':
    case 'fahrenheit':
      return ['°C', '°F'];
    case 'kpa':
    case 'psi':
    case 'bar':
      return ['kPa', 'psi', 'bar'];
    case 'kw':
    case 'hp':
      return ['kW', 'hp'];
    case 'w':
      return ['W', 'hp'];
    case 'nm':
    case 'lb-ft':
    case 'lbft':
    case 'ft-lb':
      return ['Nm', 'lb-ft'];
    case 'km':
    case 'mi':
      return ['km', 'mi'];
    case 'mm':
    case 'in':
      return ['mm', 'in'];
    case 'l':
    case 'gal':
      return ['L', 'gal'];
    case 'l/h':
    case 'gal/h':
      return ['L/h', 'gal/h'];
    case 'g/s':
    case 'lb/min':
      return ['g/s', 'lb/min'];
    case 'kg/h':
    case 'lb/h':
      return ['kg/h', 'lb/h'];
    case 'm/s²':
    case 'm/s2':
    case 'ft/s²':
    case 'ft/s2':
      return ['m/s²', 'ft/s²'];
    default:
      return null;
  }
}
