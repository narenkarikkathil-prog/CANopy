import React, { useEffect, useRef } from 'react';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import type { HistoryPoint } from '../../stores/useTelemetryStore';

interface UPlotChartProps {
  points: HistoryPoint[];
  label: string;
  unit: string;
  color?: string;
  height?: number;
  windowSec?: number;
}

function downsamplePoints(points: HistoryPoint[], maxPoints = 500): [number[], number[]] {
  if (points.length <= maxPoints) {
    return [points.map((p) => p.t), points.map((p) => p.v)];
  }
  const stride = Math.ceil(points.length / maxPoints);
  const ts: number[] = [];
  const vs: number[] = [];
  for (let i = 0; i < points.length; i += stride) {
    ts.push(points[i].t);
    vs.push(points[i].v);
  }
  const last = points[points.length - 1];
  if (ts[ts.length - 1] !== last.t) {
    ts.push(last.t);
    vs.push(last.v);
  }
  return [ts, vs];
}

export const UPlotChart: React.FC<UPlotChartProps> = ({
  points,
  label,
  unit,
  color = '#BC9A70',
  height = 190,
  windowSec = 30,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const plotRef = useRef<uPlot | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const width = Math.max(260, el.clientWidth);
    const opts: uPlot.Options = {
      width,
      height,
      legend: { show: false },
      cursor: { drag: { x: false, y: false } },
      scales: {
        x: {
          time: true,
          range: (_u, min, max) => {
            const end = max || Date.now() / 1000;
            return [Math.min(min, end - windowSec), end];
          },
        },
      },
      axes: [
        {
          stroke: '#8A8580',
          grid: { stroke: 'rgba(138,133,128,0.14)' },
          font: '11px DM Sans, sans-serif',
        },
        {
          stroke: '#8A8580',
          grid: { stroke: 'rgba(138,133,128,0.14)' },
          font: '11px DM Sans, sans-serif',
          size: 52,
        },
      ],
      series: [
        {},
        {
          label: `${label} (${unit})`,
          stroke: color,
          width: 2,
          fill: `${color}22`,
        },
      ],
    };

    const plot = new uPlot(opts, [[], []], el);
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
  }, [color, height, label, unit, windowSec]);

  useEffect(() => {
    if (!plotRef.current) return;
    const nowSec = Date.now() / 1000;
    const cutoff = nowSec - windowSec;
    const filtered = points.filter((p) => p.t >= cutoff);
    const data = downsamplePoints(filtered, 500);
    plotRef.current.setData(data);
  }, [points, windowSec]);

  return <div ref={containerRef} style={{ width: '100%', minHeight: height }} />;
};
