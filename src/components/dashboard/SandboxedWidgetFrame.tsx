import React, { useEffect, useRef } from 'react';
import type { LoadedExtension } from '../../../electron/shared/types';
import { useTelemetryStore } from '../../stores/useTelemetryStore';

interface SandboxedWidgetFrameProps {
  extension: LoadedExtension;
  height?: number;
}

export const SandboxedWidgetFrame: React.FC<SandboxedWidgetFrameProps> = ({
  extension,
  height = 200,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const values = useTelemetryStore((s) => s.values);
  const unitSystem = useTelemetryStore((s) => s.unitSystem);

  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;

    const allowed = extension.manifest.permissions?.signals;
    const filteredValues: Record<string, number> = {};
    for (const [k, v] of Object.entries(values)) {
      if (!allowed || allowed.includes(k)) {
        filteredValues[k] = v;
      }
    }

    win.postMessage(
      {
        apiVersion: 1,
        type: 'telemetry',
        timestamp: Date.now(),
        unitSystem,
        values: filteredValues,
      },
      '*'
    );
  }, [extension.manifest.permissions?.signals, unitSystem, values]);

  if (!extension.widgetHtml) {
    return (
      <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
        Extension has no widget HTML entry.
      </div>
    );
  }

  return (
    <iframe
      ref={iframeRef}
      title={extension.manifest.name}
      sandbox="allow-scripts"
      srcDoc={extension.widgetHtml}
      style={{
        width: '100%',
        height,
        border: 'none',
        borderRadius: 14,
        background: 'transparent',
      }}
    />
  );
};
