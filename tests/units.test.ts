import { describe, expect, it } from 'vitest';
import {
  convertBetweenUnits,
  convertUnit,
  formatPrecision,
  getCompatibleUnits,
  resolveTargetUnit,
} from '../src/shared/unitConverter';

describe('Central SI Units & Precision Architecture', () => {
  it('converts pressure units with accurate round-trips', () => {
    const psi = convertBetweenUnits(240, 'kPa', 'psi');
    expect(psi.unit).toBe('psi');
    expect(psi.value).toBeCloseTo(34.809, 2);
    const back = convertBetweenUnits(psi.value, 'psi', 'kPa');
    expect(back.value).toBeCloseTo(240, 4);

    expect(convertBetweenUnits(1, 'bar', 'kPa').value).toBeCloseTo(100, 5);
    expect(convertBetweenUnits(1, 'MPa', 'kPa').value).toBeCloseTo(1000, 5);
    expect(convertBetweenUnits(29.92, 'inHg', 'kPa').value).toBeCloseTo(101.32, 1);
  });

  it('converts temperature with offset support (°C <-> °F <-> K)', () => {
    expect(convertBetweenUnits(0, '°C', '°F').value).toBeCloseTo(32, 5);
    expect(convertBetweenUnits(100, '°C', '°F').value).toBeCloseTo(212, 5);
    expect(convertBetweenUnits(-40, '°C', '°F').value).toBeCloseTo(-40, 5);
    expect(convertBetweenUnits(0, '°C', 'K').value).toBeCloseTo(273.15, 5);
    expect(convertBetweenUnits(273.15, 'K', '°F').value).toBeCloseTo(32, 5);
  });

  it('converts speed, current, voltage, power, energy, torque, distance, time, angle, volume, percent', () => {
    expect(convertBetweenUnits(100, 'km/h', 'mph').value).toBeCloseTo(62.1371, 3);
    expect(convertBetweenUnits(36, 'km/h', 'm/s').value).toBeCloseTo(10, 5);
    expect(convertBetweenUnits(1.852, 'km/h', 'kn').value).toBeCloseTo(1, 4);

    expect(convertBetweenUnits(2.5, 'A', 'mA').value).toBeCloseTo(2500, 5);
    expect(convertBetweenUnits(400, 'V', 'kV').value).toBeCloseTo(0.4, 5);
    expect(convertBetweenUnits(100, 'kW', 'hp').value).toBeCloseTo(134.102, 2);
    expect(convertBetweenUnits(75, 'kWh', 'MJ').value).toBeCloseTo(270, 3);
    expect(convertBetweenUnits(100, 'Nm', 'lb-ft').value).toBeCloseTo(73.7562, 3);
    expect(convertBetweenUnits(10, 'km', 'mi').value).toBeCloseTo(6.2137, 3);
    expect(convertBetweenUnits(2, 'h', 'min').value).toBeCloseTo(120, 5);
    expect(convertBetweenUnits(180, 'deg', 'rad').value).toBeCloseTo(Math.PI, 5);
    expect(convertBetweenUnits(3.785411784, 'L', 'gal').value).toBeCloseTo(1, 5);
    expect(convertBetweenUnits(75, '%', 'fraction').value).toBeCloseTo(0.75, 5);
  });

  it('resolves unit precedence: widgetOverride > signalOverride > globalSystem / custom', () => {
    expect(
      resolveTargetUnit('kPa', 'imperial', {
        customCategoryUnits: { pressure: 'bar' },
        signalOverride: 'inHg',
        widgetOverride: 'MPa',
      })
    ).toBe('MPa');

    expect(
      resolveTargetUnit('kPa', 'imperial', {
        customCategoryUnits: { pressure: 'bar' },
        signalOverride: 'inHg',
      })
    ).toBe('inHg');

    expect(
      resolveTargetUnit('kPa', 'imperial', {
        customCategoryUnits: { pressure: 'bar' },
      })
    ).toBe('bar');

    expect(convertUnit(100, 'kPa', 'imperial').unit).toBe('psi');
    expect(getCompatibleUnits('celsius').map((u) => u.symbol)).toEqual(['°C', '°F', 'K']);
  });

  it('formats precision with sig-figs, 1e6 scientific, and negative-zero edge cases', () => {
    expect(formatPrecision(0.0999, { mode: 'sigfig', sigFigs: 3 })).toBe('0.0999');
    expect(formatPrecision(1_000_000, { mode: 'sigfig', sigFigs: 3 })).toBe('1.00e+6');
    expect(formatPrecision(-0, { mode: 'fixed', decimals: 1 })).toBe('0.0');
    expect(formatPrecision(-0.0001, { mode: 'fixed', decimals: 1 })).toBe('0.0');
    expect(formatPrecision(12345.67, { mode: 'fixed', decimals: 2, thousandsSeparator: true })).toBe('12,345.67');
    expect(formatPrecision(12.5, { mode: 'fixed', decimals: 2, trimTrailingZeros: true, signDisplay: 'always' })).toBe('+12.5');
  });
});
