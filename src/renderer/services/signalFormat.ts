import type { SignalDefinition } from '../../shared/types';
import type { OBDCommand } from '../types/telemetry';

export type SignalValueType = 'numeric' | 'boolean' | 'enum' | 'bitfield';

export function getSignalValueType(
  sig?: Pick<SignalDefinition | OBDCommand, 'commandName' | 'units' | 'minVal' | 'maxVal' | 'obdbFmt'>
): SignalValueType {
  if (!sig) return 'numeric';
  const unit = (sig.units || '').toLowerCase().trim();
  const name = (sig.commandName || '').toLowerCase();

  if (unit === 'offon' || unit === 'bool' || unit === 'boolean') return 'boolean';
  if (sig.obdbFmt?.map && Object.keys(sig.obdbFmt.map).length > 0) return 'enum';
  if (unit === 'enum') return 'enum';
  if (/bitfield|bitmap|bitmask/.test(name)) return 'bitfield';
  if (sig.obdbFmt?.len === 1 && sig.maxVal === 1 && sig.minVal === 0) return 'boolean';
  return 'numeric';
}

export function formatHumanDurationHours(hours: number): string {
  if (!Number.isFinite(hours) || hours < 0) return '—';
  if (hours < 48) return `${hours.toFixed(1)} h`;
  const totalDays = Math.floor(hours / 24);
  const years = Math.floor(totalDays / 365);
  const days = totalDays % 365;
  if (years > 0) return `${years}y ${days}d`;
  return `${totalDays}d ${Math.round(hours % 24)}h`;
}
