import type { UnitSystem } from '../shared/types';

export interface ConvertedValue {
  value: number;
  unit: string;
}

export function convertUnit(value: number, sourceUnit: string, system: UnitSystem): ConvertedValue {
  const u = sourceUnit.trim();
  const lower = u.toLowerCase();

  if (system === 'imperial') {
    if (lower === 'km/h' || lower === 'kph') return { value: value * 0.621371, unit: 'mph' };
    if (lower === '°c' || lower === 'c' || lower === 'celsius') {
      return { value: (value * 9) / 5 + 32, unit: '°F' };
    }
    if (lower === 'kpa') return { value: value * 0.145038, unit: 'psi' };
    if (lower === 'bar') return { value: value * 14.5038, unit: 'psi' };
    if (lower === 'l/h') return { value: value * 0.264172, unit: 'gal/h' };
    if (lower === 'nm') return { value: value * 0.737562, unit: 'lb-ft' };
    if (lower === 'km') return { value: value * 0.621371, unit: 'mi' };
  } else {
    if (lower === 'mph') return { value: value * 1.60934, unit: 'km/h' };
    if (lower === '°f' || lower === 'f' || lower === 'fahrenheit') {
      return { value: ((value - 32) * 5) / 9, unit: '°C' };
    }
    if (lower === 'psi') return { value: value * 6.89476, unit: 'kPa' };
  }

  return { value, unit: u };
}
