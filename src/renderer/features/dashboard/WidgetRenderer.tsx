import React, { useMemo } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { SignalDefinition } from '../../../shared/types';
import { convertUnit, formatPrecision, type UnitCategory } from '../../../shared/unitConverter';
import { formatHumanDurationHours, getSignalValueType } from '../../services/signalFormat';
import type { HistoryPoint } from '../../stores/useTelemetryStore';
import type { DesktopWidget, WidgetSmoothing, WidgetThreshold } from '../../stores/useWorkspaceStore';
import { UPlotChart, type ExtraSeriesData } from './UPlotChart';

interface WidgetRendererProps {
  widget: DesktopWidget;
  resolveSignal: (signalId: string) => SignalDefinition | undefined;
  allSignals: SignalDefinition[];
  values: Record<string, number>;
  history: Record<string, HistoryPoint[]>;
  unitSystem: 'metric' | 'imperial';
  customCategoryUnits: Partial<Record<UnitCategory, string>>;
  signalUnitOverrides: Record<string, string>;
  isPolling: boolean;
  onUpdateWindow?: (windowSec: number) => void;
}

export function applySmoothing(points: HistoryPoint[], smoothing?: WidgetSmoothing): HistoryPoint[] {
  if (!smoothing || smoothing.mode === 'none' || points.length < 2) return points;
  if (smoothing.mode === 'sma') {
    const win = Math.max(2, Math.min(30, smoothing.window ?? 5));
    return points.map((p, idx) => {
      const start = Math.max(0, idx - win + 1);
      let sum = 0;
      for (let i = start; i <= idx; i++) sum += points[i].v;
      return { t: p.t, v: sum / (idx - start + 1) };
    });
  }
  const alpha = Math.max(0.05, Math.min(0.95, smoothing.alpha ?? 0.3));
  const out: HistoryPoint[] = [];
  let ema = points[0].v;
  for (const p of points) {
    ema = alpha * p.v + (1 - alpha) * ema;
    out.push({ t: p.t, v: ema });
  }
  return out;
}

function evaluateThresholds(
  val: number | null,
  thresholds?: WidgetThreshold[]
): 'green' | 'amber' | 'red' | null {
  if (val === null || !thresholds || thresholds.length === 0) return null;
  for (const t of thresholds) {
    const min = t.min ?? 0;
    const max = t.max ?? 0;
    let hit = false;
    if (t.op === '<') hit = val < min;
    else if (t.op === '<=') hit = val <= min;
    else if (t.op === '>') hit = val > min;
    else if (t.op === '>=') hit = val >= min;
    else if (t.op === 'between') hit = val >= Math.min(min, max) && val <= Math.max(min, max);
    if (hit) return t.color;
  }
  return null;
}

function zoneToCss(zone: 'green' | 'amber' | 'red' | null, accentColor?: string): string {
  if (zone === 'red') return 'var(--error)';
  if (zone === 'amber') return 'var(--warning)';
  if (zone === 'green') return 'var(--success)';
  if (accentColor && accentColor !== 'auto') return accentColor;
  return 'var(--accent)';
}

const MiniSparkline: React.FC<{ points: HistoryPoint[]; color: string; height?: number }> = ({
  points,
  color,
  height = 36,
}) => {
  const slice = points.slice(-40);
  if (slice.length < 2) return null;
  let min = Infinity;
  let max = -Infinity;
  for (const p of slice) {
    if (p.v < min) min = p.v;
    if (p.v > max) max = p.v;
  }
  const span = max - min || 1;
  const w = 220;
  const coords = slice
    .map((p, i) => {
      const x = (i / (slice.length - 1)) * w;
      const y = height - 3 - ((p.v - min) / span) * (height - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${height}`} style={{ width: '100%', height, overflow: 'visible' }}>
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={coords}
      />
    </svg>
  );
};

export const WidgetRenderer: React.FC<WidgetRendererProps> = ({
  widget,
  resolveSignal,
  allSignals,
  values,
  history,
  unitSystem,
  customCategoryUnits,
  signalUnitOverrides,
  isPolling,
  onUpdateWindow,
}) => {
  const isMulti = widget.type === 'table';
  const sig = isMulti ? undefined : resolveSignal(widget.signalId);
  const valType = getSignalValueType(sig);

  const rawPoints = useMemo(() => (sig ? history[sig.id] ?? [] : []), [sig, history]);
  const smoothedPoints = useMemo(
    () => applySmoothing(rawPoints, widget.smoothing),
    [rawPoints, widget.smoothing]
  );

  const rawLatest =
    widget.smoothing && widget.smoothing.mode !== 'none' && smoothedPoints.length > 0
      ? smoothedPoints[smoothedPoints.length - 1].v
      : sig
        ? values[sig.id]
        : undefined;

  const converted = useMemo(() => {
    if (!sig) return { value: null as number | null, unit: '' };
    const unitOpts = {
      widgetOverride: widget.unitOverride,
      signalOverride: signalUnitOverrides[sig.id],
      customCategoryUnits,
    };
    if (rawLatest === undefined) {
      const emptyConv = convertUnit(0, sig.units, unitSystem, unitOpts);
      return { value: null as number | null, unit: emptyConv.unit };
    }
    return convertUnit(rawLatest, sig.units, unitSystem, unitOpts);
  }, [sig, rawLatest, unitSystem, widget.unitOverride, signalUnitOverrides, customCategoryUnits]);

  const rangeMin = widget.range && !widget.range.auto && widget.range.min !== undefined
    ? widget.range.min
    : widget.min ?? sig?.minVal ?? 0;
  const rangeMax = widget.range && !widget.range.auto && widget.range.max !== undefined
    ? widget.range.max
    : widget.max ?? sig?.maxVal ?? 100;

  let displayNum = converted.value;
  if (displayNum !== null && widget.range?.clamp && rangeMax > rangeMin) {
    displayNum = Math.max(rangeMin, Math.min(rangeMax, displayNum));
  }

  const pct =
    displayNum !== null && rangeMax > rangeMin
      ? Math.max(0, Math.min(100, ((displayNum - rangeMin) / (rangeMax - rangeMin)) * 100))
      : 0;

  const zone = evaluateThresholds(displayNum, widget.thresholds);
  const activeColor = zoneToCss(zone, widget.accentColor);
  const isWarningZone = zone === 'amber' || zone === 'red';

  const lastPointTs = rawPoints.length > 0 ? rawPoints[rawPoints.length - 1].t : null;
  const staleAfter = widget.display?.staleAfterSec ?? 0;
  const [nowSec, setNowSec] = React.useState<number>(0);

  React.useEffect(() => {
    if (staleAfter <= 0 || lastPointTs === null) return;
    const tick = () => setNowSec(Date.now() / 1000);
    const t0 = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(t0);
      clearInterval(id);
    };
  }, [staleAfter, lastPointTs]);

  const isStale =
    staleAfter > 0 && lastPointTs !== null && nowSec > 0 && nowSec - lastPointTs > staleAfter;

  const showLabel = widget.display?.showLabel ?? true;
  const showUnit = widget.display?.showUnit ?? true;
  const showSpark = widget.display?.showSparkline ?? false;
  const showLastUpdated = widget.display?.showLastUpdated ?? false;

  const formattedNumber =
    displayNum !== null ? formatPrecision(displayNum, widget.precision) : '—';

  const isHoursDuration =
    (converted.unit === 'h' || converted.unit.toLowerCase() === 'hours') &&
    displayNum !== null &&
    displayNum >= 48;

  const effectiveType =
    widget.type !== 'lineGraph' &&
    widget.type !== 'tires' &&
    widget.type !== 'table' &&
    (valType === 'boolean' || valType === 'enum')
      ? 'status'
      : widget.type;

  const convertedHistory = useMemo(() => {
    if (!sig) return [];
    const unitOpts = {
      widgetOverride: widget.unitOverride,
      signalOverride: signalUnitOverrides[sig.id],
      customCategoryUnits,
    };
    return smoothedPoints.map((p) => ({
      t: p.t,
      v: convertUnit(p.v, sig.units, unitSystem, unitOpts).value,
    }));
  }, [sig, smoothedPoints, unitSystem, widget.unitOverride, signalUnitOverrides, customCategoryUnits]);

  const extraSeries: ExtraSeriesData[] = useMemo(() => {
    if (effectiveType !== 'lineGraph' || !widget.extraSignalIds?.length) return [];
    const palette = ['#34D399', '#A78BFA', '#F59E0B', '#F472B6'];
    return widget.extraSignalIds
      .map((id, i) => {
        const s = resolveSignal(id);
        if (!s) return null;
        const pts = (history[s.id] ?? []).map((p) => ({
          t: p.t,
          v: convertUnit(p.v, s.units, unitSystem, { customCategoryUnits }).value,
        }));
        return {
          label: s.commandName,
          unit: convertUnit(0, s.units, unitSystem, { customCategoryUnits }).unit,
          color: palette[i % palette.length],
          points: pts,
        };
      })
      .filter((x): x is ExtraSeriesData => Boolean(x));
  }, [effectiveType, widget.extraSignalIds, resolveSignal, history, unitSystem, customCategoryUnits]);

  const statsSummary = useMemo(() => {
    if (convertedHistory.length === 0) return null;
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    for (const p of convertedHistory) {
      if (p.v < min) min = p.v;
      if (p.v > max) max = p.v;
      sum += p.v;
    }
    return {
      min: formatPrecision(min, widget.precision),
      avg: formatPrecision(sum / convertedHistory.length, widget.precision),
      max: formatPrecision(max, widget.precision),
    };
  }, [convertedHistory, widget.precision]);

  const windowSec = widget.chart?.windowSec ?? widget.windowSec ?? 30;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        height: '100%',
        gap: 10,
        opacity: isStale ? 0.5 : 1,
        transition: 'opacity var(--transition)',
      }}
    >
      {/* Header */}
      {showLabel && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {isWarningZone && (
                <AlertTriangle size={14} strokeWidth={1.75} style={{ color: activeColor, flexShrink: 0 }} />
              )}
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 500,
                  color: 'var(--text)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {isMulti
                  ? widget.title || 'Live Channels'
                  : widget.title || sig?.commandName || widget.signalId}
              </span>
            </div>
            {widget.title && sig && !isMulti && widget.title !== sig.commandName ? (
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 1 }}>
                {sig.commandName}
                {showUnit && converted.unit ? ` · ${converted.unit}` : ''}
              </div>
            ) : !isMulti && sig?.modePid ? (
              <div className="mono" style={{ fontSize: 11, color: 'var(--muted)', marginTop: 1 }}>
                {sig.modePid}
                {showUnit && converted.unit ? ` · ${converted.unit}` : ''}
              </div>
            ) : isMulti ? (
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 1 }}>Multi-channel</div>
            ) : null}
          </div>

          {effectiveType === 'lineGraph' && onUpdateWindow && (
            <select
              aria-label="Chart time window"
              value={windowSec}
              onChange={(e) => onUpdateWindow(Number(e.target.value))}
              className="styled-select mono"
              style={{
                width: 'auto',
                flex: 'none',
                flexShrink: 0,
                minHeight: 24,
                height: 24,
                padding: '1px 6px',
                fontSize: 11,
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <option value={10}>10s</option>
              <option value={30}>30s</option>
              <option value={60}>1m</option>
              <option value={300}>5m</option>
              <option value={0}>Session</option>
            </select>
          )}
        </div>
      )}

      {/* Body by Widget Type */}
      {effectiveType === 'numeric' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {displayNum !== null ? (
            isHoursDuration ? (
              <div>
                <div className="mono tabular-nums" style={{ fontSize: 30, color: zone ? activeColor : 'var(--text)' }}>
                  {formatHumanDurationHours(displayNum)}
                </div>
                <div className="mono tabular-nums" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                  {Math.round(displayNum).toLocaleString()} h
                </div>
              </div>
            ) : (
              <div className="mono tabular-nums" style={{ fontSize: 34, color: zone ? activeColor : 'var(--text)', lineHeight: 1.1 }}>
                {formattedNumber}
                {showUnit && converted.unit && (
                  <span style={{ fontSize: 13, color: 'var(--muted)', marginLeft: 6, fontWeight: 400 }}>
                    {converted.unit}
                  </span>
                )}
              </div>
            )
          ) : (
            <WaitingState isPolling={isPolling} />
          )}
          {showSpark && <MiniSparkline points={convertedHistory} color={activeColor} />}
        </div>
      )}

      {effectiveType === 'sparkline' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {displayNum !== null ? (
            <div className="mono tabular-nums" style={{ fontSize: 28, color: zone ? activeColor : 'var(--text)', lineHeight: 1.1 }}>
              {formattedNumber}
              {showUnit && converted.unit && (
                <span style={{ fontSize: 12.5, color: 'var(--muted)', marginLeft: 6, fontWeight: 400 }}>
                  {converted.unit}
                </span>
              )}
            </div>
          ) : (
            <WaitingState isPolling={isPolling} />
          )}
          <MiniSparkline points={convertedHistory} color={activeColor} height={42} />
        </div>
      )}

      {effectiveType === 'gauge' && (
        <ArcGauge
          value={displayNum}
          formatted={formattedNumber}
          unit={showUnit ? converted.unit : ''}
          pct={pct}
          min={rangeMin}
          max={rangeMax}
          color={activeColor}
          isPolling={isPolling}
        />
      )}

      {effectiveType === 'socRing' && (
        <SocRingGauge
          value={displayNum}
          formatted={formattedNumber}
          unit={showUnit ? converted.unit : '%'}
          pct={pct}
          color={activeColor}
          isPolling={isPolling}
        />
      )}

      {effectiveType === 'bar' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {displayNum !== null ? (
            <div className="mono tabular-nums" style={{ fontSize: 28, color: zone ? activeColor : 'var(--text)' }}>
              {formattedNumber}
              {showUnit && converted.unit && (
                <span style={{ fontSize: 13, color: 'var(--muted)', marginLeft: 6, fontWeight: 400 }}>
                  {converted.unit}
                </span>
              )}
            </div>
          ) : (
            <WaitingState isPolling={isPolling} />
          )}
          <div style={{ height: 10, borderRadius: 999, background: 'var(--track)', overflow: 'hidden' }}>
            <div
              style={{
                width: `${pct}%`,
                height: '100%',
                background: activeColor,
                transition: 'width var(--transition)',
              }}
            />
          </div>
          <div className="mono tabular-nums" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--muted)' }}>
            <span>{rangeMin}</span>
            <span>{rangeMax}</span>
          </div>
        </div>
      )}

      {effectiveType === 'status' && (
        displayNum !== null ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '6px 12px',
                borderRadius: 'var(--radius-sm)',
                fontSize: 13.5,
                fontWeight: 500,
                background: displayNum >= 0.5 ? 'var(--success-soft)' : 'var(--surface-elevated)',
                color: displayNum >= 0.5 ? 'var(--success)' : 'var(--muted)',
                border: `1px solid ${displayNum >= 0.5 ? 'rgba(52, 211, 153, 0.3)' : 'var(--border)'}`,
              }}
            >
              <span className={`status-dot ${displayNum >= 0.5 ? 'live' : 'off'}`} />
              {widget.valueMap?.[String(Math.round(displayNum))] ??
                sig?.obdbFmt?.map?.[String(Math.round(displayNum))] ??
                (displayNum >= 0.5 ? 'Active' : 'Inactive')}
            </span>
            <span className="mono tabular-nums" style={{ fontSize: 12, color: 'var(--muted)' }}>
              {Math.round(displayNum)}
            </span>
          </div>
        ) : (
          <WaitingState isPolling={isPolling} />
        )
      )}

      {effectiveType === 'stats' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {displayNum !== null ? (
            <div className="mono tabular-nums" style={{ fontSize: 28, color: zone ? activeColor : 'var(--text)' }}>
              {formattedNumber}
              {showUnit && converted.unit && (
                <span style={{ fontSize: 13, color: 'var(--muted)', marginLeft: 6, fontWeight: 400 }}>
                  {converted.unit}
                </span>
              )}
            </div>
          ) : (
            <WaitingState isPolling={isPolling} />
          )}
          <div
            className="mono tabular-nums"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 8,
              padding: '8px 10px',
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-sm)',
              fontSize: 11.5,
            }}
          >
            <div>
              <div style={{ color: 'var(--muted)', fontSize: 10.5 }}>Min</div>
              <div>{statsSummary?.min ?? '—'}</div>
            </div>
            <div>
              <div style={{ color: 'var(--muted)', fontSize: 10.5 }}>Avg</div>
              <div>{statsSummary?.avg ?? '—'}</div>
            </div>
            <div>
              <div style={{ color: 'var(--muted)', fontSize: 10.5 }}>Max</div>
              <div>{statsSummary?.max ?? '—'}</div>
            </div>
          </div>
        </div>
      )}

      {effectiveType === 'lineGraph' && (
        sig ? (
          convertedHistory.length > 0 ? (
            <UPlotChart
              points={convertedHistory}
              label={sig.commandName}
              unit={converted.unit}
              color={activeColor.startsWith('var(') ? '#D9A55B' : activeColor}
              windowSec={windowSec}
              extraSeries={extraSeries}
              showGrid={widget.chart?.showGrid ?? true}
              fillArea={widget.chart?.fillArea ?? true}
              yAxisAuto={widget.chart?.yAxisAuto ?? true}
              yMin={widget.chart?.yMin}
              yMax={widget.chart?.yMax}
            />
          ) : (
            <div
              style={{
                height: 140,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                borderRadius: 'var(--radius-sm)',
                border: '1px dashed var(--border)',
                color: 'var(--muted)',
                fontSize: 12,
              }}
            >
              <span className={`status-dot ${isPolling ? 'warn' : 'off'}`} />
              <span>{isPolling ? 'Waiting for samples…' : 'Start Live to plot trend'}</span>
            </div>
          )
        ) : (
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>No signal bound</div>
        )
      )}

      {effectiveType === 'tires' && (
        <TireDiagram
          tireSignals={widget.tireSignals}
          resolveSignal={resolveSignal}
          values={values}
          unitSystem={unitSystem}
          customCategoryUnits={customCategoryUnits}
          unitOverride={widget.unitOverride}
          precision={widget.precision}
          thresholds={widget.thresholds}
        />
      )}

      {effectiveType === 'table' && (
        <table style={{ width: '100%', fontSize: 12.5, borderCollapse: 'collapse' }}>
          <tbody>
            {(widget.extraSignalIds?.length
              ? widget.extraSignalIds.map((id) => resolveSignal(id)).filter((x): x is SignalDefinition => Boolean(x))
              : allSignals.slice(0, 5)
            ).map((s) => {
              const v = values[s.id];
              const conv =
                v !== undefined
                  ? convertUnit(v, s.units, unitSystem, {
                      signalOverride: signalUnitOverrides[s.id],
                      customCategoryUnits,
                    })
                  : null;
              return (
                <tr key={s.id} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={{ padding: '5px 0', color: 'var(--muted)' }}>{s.commandName}</td>
                  <td className="mono tabular-nums" style={{ textAlign: 'right', fontWeight: 500 }}>
                    {conv ? `${formatPrecision(conv.value, widget.precision)} ${conv.unit}` : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {showLastUpdated && lastPointTs !== null && (
        <div className="mono" style={{ fontSize: 10.5, color: 'var(--muted)', textAlign: 'right' }}>
          Updated {new Date(lastPointTs * 1000).toLocaleTimeString()}
        </div>
      )}
    </div>
  );
};

const WaitingState: React.FC<{ isPolling: boolean }> = ({ isPolling }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, color: 'var(--muted)' }}>
    <span className={`status-dot ${isPolling ? 'warn' : 'off'}`} />
    <span>{isPolling ? 'Waiting…' : 'No signal'}</span>
  </div>
);

const ArcGauge: React.FC<{
  value: number | null;
  formatted: string;
  unit: string;
  pct: number;
  min: number;
  max: number;
  color: string;
  isPolling: boolean;
}> = ({ value, formatted, unit, pct, min, max, color, isPolling }) => {
  const r = 44;
  const cx = 60;
  const cy = 54;
  const startAngle = Math.PI * 0.8;
  const endAngle = Math.PI * 2.2;
  const sweep = endAngle - startAngle;
  const activeEnd = startAngle + sweep * (pct / 100);

  const polar = (ang: number) => ({
    x: cx + r * Math.cos(ang),
    y: cy + r * Math.sin(ang),
  });

  const arcPath = (a1: number, a2: number) => {
    const p1 = polar(a1);
    const p2 = polar(a2);
    const large = a2 - a1 > Math.PI ? 1 : 0;
    return `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} A ${r} ${r} 0 ${large} 1 ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <svg width="120" height="96" viewBox="0 0 120 96">
        <path d={arcPath(startAngle, endAngle)} fill="none" stroke="var(--track)" strokeWidth="8" strokeLinecap="round" />
        {value !== null && pct > 0 && (
          <path
            d={arcPath(startAngle, activeEnd)}
            fill="none"
            stroke={color}
            strokeWidth="8"
            strokeLinecap="round"
            style={{ transition: 'all var(--transition)' }}
          />
        )}
        <text x={cx} y={cy + 3} textAnchor="middle" fill="var(--text)" className="mono tabular-nums" fontSize="18" fontWeight="400">
          {value !== null ? formatted : '—'}
        </text>
        <text x={cx} y={cy + 18} textAnchor="middle" fill="var(--muted)" fontSize="10">
          {unit}
        </text>
      </svg>
      <div className="mono tabular-nums" style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: 'var(--muted)' }}>
        <div>Max: {max}</div>
        <div>Min: {min}</div>
        {value === null && <WaitingState isPolling={isPolling} />}
      </div>
    </div>
  );
};

const SocRingGauge: React.FC<{
  value: number | null;
  formatted: string;
  unit: string;
  pct: number;
  color: string;
  isPolling: boolean;
}> = ({ value, formatted, unit, pct, color, isPolling }) => {
  const r = 36;
  const c = 2 * Math.PI * r;
  const arcLen = c * 0.7;
  const dash = arcLen * (Math.max(0, Math.min(100, pct)) / 100);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
      <div style={{ position: 'relative', width: 92, height: 92, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <svg width="92" height="92" viewBox="0 0 92 92" style={{ transform: 'rotate(144deg)' }}>
          <circle
            cx="46"
            cy="46"
            r={r}
            fill="none"
            stroke="var(--track)"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${arcLen} ${c}`}
          />
          {value !== null && (
            <circle
              cx="46"
              cy="46"
              r={r}
              fill="none"
              stroke={color}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${dash} ${c}`}
              style={{ transition: 'stroke-dasharray 0.18s cubic-bezier(0.22, 1, 0.36, 1)' }}
            />
          )}
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            paddingTop: 4,
          }}
        >
          <span className="mono tabular-nums" style={{ fontSize: 18, fontWeight: 600, color: 'var(--text)', lineHeight: 1.1 }}>
            {value !== null ? formatted : '—'}
          </span>
          {value !== null && unit && (
            <span style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2 }}>{unit}</span>
          )}
        </div>
      </div>
      {value === null && <WaitingState isPolling={isPolling} />}
    </div>
  );
};

const TireDiagram: React.FC<{
  tireSignals?: { fl?: string; fr?: string; rl?: string; rr?: string };
  resolveSignal: (id: string) => SignalDefinition | undefined;
  values: Record<string, number>;
  unitSystem: 'metric' | 'imperial';
  customCategoryUnits: Partial<Record<UnitCategory, string>>;
  unitOverride?: string;
  precision?: DesktopWidget['precision'];
  thresholds?: WidgetThreshold[];
}> = ({
  tireSignals,
  resolveSignal,
  values,
  unitSystem,
  customCategoryUnits,
  unitOverride,
  precision,
  thresholds,
}) => {
  const renderCorner = (corner: 'fl' | 'fr' | 'rl' | 'rr') => {
    const cId = tireSignals?.[corner];
    const cSig = cId ? resolveSignal(cId) : undefined;
    const raw = cSig ? values[cSig.id] : undefined;
    const conv =
      raw !== undefined && cSig
        ? convertUnit(raw, cSig.units, unitSystem, {
            widgetOverride: unitOverride,
            customCategoryUnits,
          })
        : null;
    const zone = evaluateThresholds(conv?.value ?? null, thresholds);
    const kpa = raw !== undefined && cSig ? convertUnit(raw, cSig.units, 'metric').value : null;
    const color = zone
      ? zoneToCss(zone)
      : kpa === null
        ? 'var(--muted)'
        : kpa < 180
          ? 'var(--error)'
          : kpa < 210 || kpa > 330
            ? 'var(--warning)'
            : 'var(--success)';

    return (
      <div
        key={corner}
        style={{
          padding: '7px 10px',
          borderRadius: 'var(--radius-sm)',
          background: 'var(--bg)',
          border: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <span style={{ fontSize: 11, fontWeight: 600, color }}>{corner.toUpperCase()}</span>
        <span className="mono tabular-nums" style={{ fontSize: 12.5 }}>
          {conv ? `${formatPrecision(conv.value, precision)} ${conv.unit}` : '—'}
        </span>
      </div>
    );
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 48px 1fr', alignItems: 'center', gap: 8 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {renderCorner('fl')}
        {renderCorner('rl')}
      </div>
      <svg viewBox="0 0 48 96" style={{ width: 44, height: 86, margin: '0 auto', opacity: 0.45 }}>
        <rect x="8" y="8" width="32" height="80" rx="12" fill="none" stroke="var(--text)" strokeWidth="2" />
        <rect x="13" y="20" width="22" height="18" rx="4" fill="none" stroke="var(--text)" strokeWidth="1.5" />
        <rect x="13" y="54" width="22" height="20" rx="4" fill="none" stroke="var(--text)" strokeWidth="1.5" />
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {renderCorner('fr')}
        {renderCorner('rr')}
      </div>
    </div>
  );
};
