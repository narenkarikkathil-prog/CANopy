import React, { useEffect, useRef } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import type { HistoryPoint } from '../../stores/useTelemetryStore';

export interface ExtraSeriesData {
  label: string;
  unit: string;
  color: string;
  points: HistoryPoint[];
}

interface UPlotChartProps {
  points: HistoryPoint[];
  label: string;
  unit: string;
  color?: string;
  height?: number;
  windowSec?: number; // 0 = full session
  extraSeries?: ExtraSeriesData[];
  showGrid?: boolean;
  fillArea?: boolean;
  yAxisAuto?: boolean;
  yMin?: number;
  yMax?: number;
}

function formatRelTime(offsetSec: number, subSecond = false): string {
  if (Math.abs(offsetSec) < 0.05) return 'now';
  if (subSecond && Math.abs(offsetSec) < 10) {
    return `-${Math.abs(offsetSec).toFixed(1)}s`;
  }
  const abs = Math.abs(Math.round(offsetSec));
  if (abs === 0) return 'now';
  if (abs < 60) return `-${abs}s`;
  const mins = Math.floor(abs / 60);
  const rem = abs % 60;
  return rem === 0 ? `-${mins}m` : `-${mins}m${rem}s`;
}

function alignMultiSeries(
  primary: HistoryPoint[],
  extras: ExtraSeriesData[]
): number[][] {
  if (primary.length === 0) {
    return [[], [], ...extras.map(() => [])];
  }
  const stride = Math.max(1, Math.ceil(primary.length / 400));
  const sampled: HistoryPoint[] = [];
  for (let i = 0; i < primary.length; i += stride) sampled.push(primary[i]);
  const last = primary[primary.length - 1];
  if (sampled[sampled.length - 1]?.t !== last.t) sampled.push(last);

  const xs = sampled.map((p) => p.t);
  const ys = sampled.map((p) => p.v);

  const extraYs = extras.map((ex) => {
    if (ex.points.length === 0) return xs.map(() => NaN);
    let idx = 0;
    return xs.map((t) => {
      while (idx + 1 < ex.points.length && ex.points[idx + 1].t <= t) {
        idx += 1;
      }
      return ex.points[idx]?.v ?? NaN;
    });
  });

  return [xs, ys, ...extraYs];
}

export const UPlotChart: React.FC<UPlotChartProps> = ({
  points,
  label,
  unit,
  color = '#D9A55B',
  height = 170,
  windowSec = 30,
  extraSeries = [],
  showGrid = true,
  fillArea = true,
  yAxisAuto = true,
  yMin,
  yMax,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);
  const latestEndRef = useRef<number>(0);
  const latestDataRef = useRef<number[][]>([]);

  const extraKey = extraSeries.map((e) => `${e.label}:${e.color}`).join('|');

  useEffect(() => {
    latestEndRef.current = Date.now() / 1000;
    const el = containerRef.current;
    if (!el) return;

    const width = Math.max(240, el.clientWidth);
    const gridColor = showGrid ? 'rgba(158, 152, 144, 0.14)' : 'transparent';

    const opts: uPlot.Options = {
      width,
      height,
      legend: { show: extraSeries.length > 0 },
      cursor: { drag: { x: false, y: false } },
      scales: {
        x: {
          time: false,
          range: (_u, dataMin, dataMax) => {
            const end = Number.isFinite(dataMax) ? dataMax : latestEndRef.current;
            latestEndRef.current = end;
            if (windowSec <= 0) {
              const start = Number.isFinite(dataMin) ? dataMin : end - 30;
              return [start, Math.max(end, start + 1)];
            }
            return [end - windowSec, end];
          },
        },
        y: {
          auto: yAxisAuto,
          range: (_u, min, max) => {
            if (!yAxisAuto && yMin !== undefined && yMax !== undefined && yMax > yMin) {
              return [yMin, yMax];
            }
            if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
            if (min === max) {
              const pad = Math.max(0.5, Math.abs(min) * 0.04);
              return [min - pad, max + pad];
            }
            const pad = (max - min) * 0.14;
            return [min - pad, max + pad];
          },
        },
      },
      axes: [
        {
          stroke: '#9E9890',
          grid: { stroke: gridColor },
          font: '11px ui-monospace, SFMono-Regular, Menlo, monospace',
          values: (u, splits) => {
            const span = (u.scales.x.max ?? 0) - (u.scales.x.min ?? 0);
            return splits.map((s) => formatRelTime(s - latestEndRef.current, span > 0 && span < 10));
          },
        },
        {
          stroke: '#9E9890',
          grid: { stroke: gridColor },
          font: '11px ui-monospace, SFMono-Regular, Menlo, monospace',
          size: 54,
        },
      ],
      series: [
        {
          label: 'Time',
          value: (_u, v) => (v == null ? 'Latest' : formatRelTime(v - latestEndRef.current)),
        },
        {
          label: unit ? `${label} (${unit})` : label,
          stroke: color,
          width: 2,
          fill: fillArea ? `${color}22` : undefined,
          value: (_u, rawValue) => {
            const val = rawValue ?? latestDataRef.current[1]?.at(-1);
            return val != null && Number.isFinite(val)
              ? unit
                ? `${val.toFixed(1)} ${unit}`
                : val.toFixed(1)
              : '--';
          },
        },
        ...extraSeries.map((ex, idx) => ({
          label: ex.unit ? `${ex.label} (${ex.unit})` : ex.label,
          stroke: ex.color,
          width: 1.75,
          value: (_u: uPlot, rawValue: number) => {
            const val = rawValue ?? latestDataRef.current[idx + 2]?.at(-1);
            return val != null && Number.isFinite(val)
              ? ex.unit
                ? `${val.toFixed(1)} ${ex.unit}`
                : val.toFixed(1)
              : '--';
          },
        })),
      ],
    };

    const plot = new uPlot(opts, [[], [], ...extraSeries.map(() => [])], el);
    plotRef.current = plot;

    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 50) {
        plot.setSize({ width: Math.floor(rect.width), height });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      plot.destroy();
      plotRef.current = null;
    };
  }, [color, fillArea, height, label, showGrid, unit, windowSec, yAxisAuto, yMin, yMax, extraKey]);

  useEffect(() => {
    if (!plotRef.current) return;
    const end = points.length > 0 ? points[points.length - 1].t : Date.now() / 1000;
    latestEndRef.current = end;
    const filtered = windowSec > 0 ? points.filter((p) => p.t >= end - windowSec) : points;
    const data = alignMultiSeries(filtered, extraSeries);
    latestDataRef.current = data;
    plotRef.current.setData(data as uPlot.AlignedData);
  }, [points, windowSec, extraSeries]);

  return <div ref={containerRef} style={{ width: '100%', minHeight: height }} />;
};
