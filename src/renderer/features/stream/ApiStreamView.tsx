import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  IconArrowDown,
  IconArrowUp,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconCopy,
  IconGripVertical,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlus,
  IconSearch,
  IconSend,
  IconX,
} from '@tabler/icons-react';
import type {
  StreamChannelMeta,
  StreamConfig,
  StreamMetricsSnapshot,
  UdpPayloadFormat,
} from '../../../shared/types';
import { useVehicle } from '../../context/VehicleContext';
import { useWorkspaceStore } from '../../stores/useWorkspaceStore';

type SnippetTab = 'py_udp_bin' | 'py_udp_json' | 'py_ws_rest' | 'simulink';

export const ApiStreamView: React.FC = () => {
  const { activeVehicleName, availableCommands: activeCommands } = useVehicle();
  const pushToast = useWorkspaceStore((s) => s.pushToast);
  const layouts = useWorkspaceStore((s) => s.layouts);
  const activeLayoutId = useWorkspaceStore((s) => s.activeLayoutId);

  const [config, setConfig] = useState<StreamConfig>({
    wsEnabled: false,
    wsPort: 8765,
    udpEnabled: false,
    udpHost: '127.0.0.1',
    udpPort: 5000,
    udpFormat: 'binary_f64',
    udpRateHz: 20,
    httpEnabled: false,
    httpPort: 8080,
    vehicleName: activeVehicleName,
    channelIds: [],
    channelMeta: [],
  });

  const [metrics, setMetrics] = useState<StreamMetricsSnapshot>({
    packetsPerSec: 0,
    throughputKBps: 0,
    activeClients: 0,
    errors: 0,
    lastPacketAt: null,
    lastPayloadPreview: '',
  });

  const [previewOpen, setPreviewOpen] = useState(true);
  const [snippetTab, setSnippetTab] = useState<SnippetTab>('py_udp_bin');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [signalSearch, setSignalSearch] = useState('');
  const [pickerTab, setPickerTab] = useState<'library' | 'custom'>('library');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const lastConnectedIpRef = useRef<string>('192.168.1.100');

  const trimmedUdpHost = config.udpHost.trim().toLowerCase();
  const udpMode: 'local' | 'connected' =
    trimmedUdpHost === '127.0.0.1' || trimmedUdpHost === 'localhost' ? 'local' : 'connected';

  // Load initial config from main process and seed from active dashboard signals when empty
  useEffect(() => {
    let mounted = true;
    const loadAndSeed = async () => {
      let base = config;
      try {
        const cfg = await window.canopy?.getStreamConfig();
        if (!mounted) return;
        if (cfg) {
          base = { ...base, ...cfg, vehicleName: activeVehicleName };
        }
      } catch {
        // ignore outside Electron
      }

      if (activeCommands.length > 0) {
        const validIds = new Set(activeCommands.map((c) => c.id));
        const kept = base.channelIds.filter((id) => validIds.has(id));

        if (kept.length === 0) {
          // Prefer signals already on the active dashboard layout
          const activeLayout = layouts.find((l) => l.id === activeLayoutId) ?? layouts[0];
          const dashIds: string[] = [];
          const seen = new Set<string>();
          for (const w of activeLayout?.widgets ?? []) {
            if (w.signalId && validIds.has(w.signalId) && !seen.has(w.signalId)) {
              seen.add(w.signalId);
              dashIds.push(w.signalId);
            }
          }
          const byId = new Map(activeCommands.map((c) => [c.id, c]));
          const defaults =
            dashIds.length > 0
              ? dashIds.slice(0, 8).map((id) => byId.get(id)!).filter(Boolean)
              : activeCommands.slice(0, 6);

          base = {
            ...base,
            vehicleName: activeVehicleName,
            channelIds: defaults.map((c) => c.id),
            channelMeta: defaults.map((c) => ({
              id: c.id,
              name: c.commandName,
              units: c.units || '',
            })),
          };
          void window.canopy?.setStreamConfig(base);
        }
      }

      if (mounted) {
        setConfig(base);
      }
    };

    void loadAndSeed();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeVehicleName, activeCommands]);

  // Poll live metrics at 4 Hz
  useEffect(() => {
    let mounted = true;
    const poll = async () => {
      try {
        const snap = await window.canopy?.getStreamMetrics();
        if (mounted && snap) setMetrics(snap);
      } catch {
        // ignore
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 250);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  const persistConfig = useCallback(
    async (next: StreamConfig, notify?: string) => {
      setConfig(next);
      try {
        const saved = await window.canopy?.setStreamConfig(next);
        if (saved) setConfig(saved);
        if (notify) pushToast(notify, 'success');
      } catch (err) {
        pushToast(
          `Stream config error: ${err instanceof Error ? err.message : String(err)}`,
          'error'
        );
      }
    },
    [pushToast]
  );

  const selectedChannels: StreamChannelMeta[] = useMemo(() => {
    const byId = new Map(activeCommands.map((c) => [c.id, c]));
    return config.channelIds.map((id) => {
      const cmd = byId.get(id);
      return {
        id,
        name: cmd?.commandName ?? id,
        units: cmd?.units ?? '',
      };
    });
  }, [config.channelIds, activeCommands]);

  const toggleChannel = (id: string) => {
    const exists = config.channelIds.includes(id);
    const nextIds = exists
      ? config.channelIds.filter((x) => x !== id)
      : [...config.channelIds, id];
    const byId = new Map(activeCommands.map((c) => [c.id, c]));
    const nextMeta = nextIds.map((cid) => {
      const cmd = byId.get(cid);
      return { id: cid, name: cmd?.commandName ?? cid, units: cmd?.units ?? '' };
    });
    void persistConfig({ ...config, channelIds: nextIds, channelMeta: nextMeta });
  };

  const moveChannel = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= config.channelIds.length) return;
    const copy = [...config.channelIds];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    const byId = new Map(activeCommands.map((c) => [c.id, c]));
    const nextMeta = copy.map((cid) => {
      const cmd = byId.get(cid);
      return { id: cid, name: cmd?.commandName ?? cid, units: cmd?.units ?? '' };
    });
    void persistConfig({ ...config, channelIds: copy, channelMeta: nextMeta });
  };

  const handleDrop = (dropIndex: number) => {
    if (dragIdx === null || dragIdx === dropIndex) {
      setDragIdx(null);
      return;
    }
    const copy = [...config.channelIds];
    const [item] = copy.splice(dragIdx, 1);
    copy.splice(dropIndex, 0, item);
    setDragIdx(null);
    const byId = new Map(activeCommands.map((c) => [c.id, c]));
    const nextMeta = copy.map((cid) => {
      const cmd = byId.get(cid);
      return { id: cid, name: cmd?.commandName ?? cid, units: cmd?.units ?? '' };
    });
    void persistConfig({ ...config, channelIds: copy, channelMeta: nextMeta });
  };

  const handleTestPacket = async () => {
    try {
      const snap = await window.canopy?.sendTestPacket();
      if (snap) setMetrics(snap);
      pushToast('Sent test telemetry packet', 'info');
    } catch (err) {
      pushToast(`Test packet failed: ${String(err)}`, 'error');
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      pushToast('Clipboard copy failed', 'error');
    }
  };

  const isF64 = config.udpFormat === 'binary_f64';
  const elemBytes = isF64 ? 8 : 4;
  const totalFloats = 1 + selectedChannels.length;
  const totalBytes = totalFloats * elemBytes;
  const structFmt = `<${totalFloats}${isF64 ? 'd' : 'f'}`;

  const snippets = useMemo(() => {
    const namesList = selectedChannels.map((c) => `"${c.name}"`).join(', ');
    const unpackVars = ['timestamp_s', ...selectedChannels.map((_, i) => `ch${i + 1}`)].join(', ');
    const printMap = selectedChannels
      .map((c, i) => `        "${c.name}": round(ch${i + 1}, 3),`)
      .join('\n');

    const listenHost = udpMode === 'connected' ? '0.0.0.0' : config.udpHost;
    const pyUdpBin = `import socket, struct

UDP_IP = "${listenHost}"  # Target set in CANopy: ${config.udpHost}
UDP_PORT = ${config.udpPort}
FMT = "${structFmt}"  # ${totalFloats} little-endian ${isF64 ? 'float64' : 'float32'} (${totalBytes} bytes)

sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
sock.bind((UDP_IP, UDP_PORT))
print(f"Listening for CANopy binary UDP on {UDP_IP}:{UDP_PORT}...")

while True:
    data, _ = sock.recvfrom(${Math.max(1024, totalBytes * 2)})
    if len(data) != ${totalBytes}:
        continue
    ${unpackVars} = struct.unpack(FMT, data)
    print(f"[{timestamp_s:.3f}s]", {
${printMap || '        # Select channels in CANopy'}
    })`;

    const pyUdpJson = `import json, socket

sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
sock.bind(("${listenHost}", ${config.udpPort}))  # Target set in CANopy: ${config.udpHost}
print("Listening for CANopy JSON UDP on ${listenHost}:${config.udpPort}...")

while True:
    data, _ = sock.recvfrom(65535)
    pkt = json.loads(data.decode("utf-8"))
    print(pkt["timestamp"], pkt["vehicle"], pkt["signals"])`;

    const pyWsRest = `# Option A: Low-latency WebSocket stream (pip install websockets)
import asyncio, json, websockets

async def listen():
    async with websockets.connect("ws://127.0.0.1:${config.wsPort}") as ws:
        async for msg in ws:
            pkt = json.loads(msg)
            print(pkt["timestamp"], pkt["signals"])

# Option B: Simple REST polling (pip install requests)
import requests
latest = requests.get("http://127.0.0.1:${config.httpPort}/api/v1/latest").json()
print(latest["namedValues"])

if __name__ == "__main__":
    asyncio.run(listen())`;

    const portMappings = [
      `  Port 1 (Index 0): Timestamp [s, relative]`,
      ...selectedChannels.map(
        (c, idx) => `  Port ${idx + 2} (Index ${idx + 1}): ${c.name}${c.units ? ` [${c.units}]` : ''}`
      ),
    ].join('\n');

    const simulink = `MATLAB / Simulink Real-Time UDP Configuration
==================================================
1. Block: Instrument Control Toolbox -> UDP Receive
   - Local IP Port:        ${config.udpPort}
   - Remote IP Address:    ${config.udpHost}
   - Data Type:            uint8
   - Data Size:            [${totalBytes} 1]
   - Sample Time:          ${(1 / Math.max(1, config.udpRateHz)).toFixed(4)}  (${config.udpRateHz} Hz)
   - Enable Blocking Mode: Off (for real-time)

2. Block: Simulink Real-Time / Embedded Coder -> Byte Unpack
   - Output Data Types:    { ${Array(totalFloats).fill(isF64 ? "'double'" : "'single'").join(', ')} }
   - Output Dimensions:    { ${Array(totalFloats).fill('[1]').join(', ')} }
   - Byte Alignment:       1 (Packed Little-Endian)

3. Output Port Mapping (${totalFloats} channels, ${totalBytes} bytes total):
${portMappings}

MATLAB Command-Line Quick Test:
  u = udpport("datagram", "IPV4", "LocalPort", ${config.udpPort});
  d = read(u, 1, "uint8");
  vals = typecast(uint8(d.Data), "${isF64 ? 'double' : 'single'}"); % [${namesList}]`;

    return { pyUdpBin, pyUdpJson, pyWsRest, simulink };
  }, [config, isF64, selectedChannels, structFmt, totalBytes, totalFloats]);

  const activeSnippet =
    snippetTab === 'py_udp_bin'
      ? snippets.pyUdpBin
      : snippetTab === 'py_udp_json'
        ? snippets.pyUdpJson
        : snippetTab === 'py_ws_rest'
          ? snippets.pyWsRest
          : snippets.simulink;

  const isAnythingStreaming =
    config.udpEnabled || config.wsEnabled || config.httpEnabled || Boolean(metrics.lastPayloadPreview);

  const customCommands = useMemo(
    () => activeCommands.filter((c) => c.isCustom),
    [activeCommands]
  );

  const standardCommands = useMemo(
    () => activeCommands.filter((c) => !c.isCustom),
    [activeCommands]
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const cmd of standardCommands) {
      if (cmd.category && cmd.category !== 'Custom / CSV') set.add(cmd.category);
    }
    return ['All', ...Array.from(set).sort()];
  }, [standardCommands]);

  const filteredLibrary = useMemo(() => {
    const q = signalSearch.trim().toLowerCase();
    const base = pickerTab === 'custom' ? customCommands : standardCommands;
    return base.filter((c) => {
      if (pickerTab === 'library' && selectedCategory !== 'All' && c.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        c.commandName.toLowerCase().includes(q) ||
        c.modePid.toLowerCase().includes(q) ||
        (c.category && c.category.toLowerCase().includes(q)) ||
        (c.units && c.units.toLowerCase().includes(q))
      );
    });
  }, [pickerTab, customCommands, standardCommands, selectedCategory, signalSearch]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* Live Stream Diagnostics Strip */}
      <div
        className="connection-card"
        style={{
          padding: '10px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, flexWrap: 'wrap' }}>
          <MetricItem label="Packets / sec" value={`${metrics.packetsPerSec} Hz`} />
          <MetricItem label="Throughput" value={`${metrics.throughputKBps.toFixed(2)} KB/s`} />
          <MetricItem label="WS Clients" value={String(metrics.activeClients)} />
          <MetricItem
            label="Errors"
            value={String(metrics.errors)}
            tone={metrics.errors > 0 ? 'var(--error)' : undefined}
          />
          <MetricItem
            label="Last TX"
            value={
              metrics.lastPacketAt
                ? new Date(metrics.lastPacketAt).toLocaleTimeString()
                : '—'
            }
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            className="btn-secondary-cream"
            onClick={() => void handleTestPacket()}
          >
            <IconSend size={14} /> Send Test Packet
          </button>
          <button
            type="button"
            className="btn-secondary-cream"
            onClick={() => setPreviewOpen((o) => !o)}
          >
            {previewOpen ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
            Payload Preview
          </button>
        </div>
      </div>

      {isAnythingStreaming && previewOpen && (
        <div className="connection-card" style={{ padding: '10px 14px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 6,
            }}
          >
            <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Live Payload Inspector
            </span>
            <span className="mono" style={{ fontSize: 11, color: 'var(--muted)' }}>
              {config.udpFormat === 'json'
                ? 'UTF-8 JSON'
                : `${totalBytes} B (${totalFloats} × ${isF64 ? 'float64' : 'float32'} LE)`}
            </span>
          </div>
          <pre
            className="mono"
            style={{
              margin: 0,
              padding: '8px 10px',
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-sm)',
              fontSize: 11.5,
              color: 'var(--text)',
              overflowX: 'auto',
              whiteSpace: 'pre-wrap',
              wordBreak: 'break-all',
            }}
          >
            {metrics.lastPayloadPreview ||
              'No packets transmitted yet. Start a protocol above or click "Send Test Packet".'}
          </pre>
          {metrics.lastBinaryFloats && metrics.lastBinaryFloats.length > 0 && (
            <div
              className="mono"
              style={{
                marginTop: 6,
                fontSize: 11,
                color: 'var(--muted)',
                display: 'flex',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              {metrics.lastBinaryFloats.map((v, i) => (
                <span key={i}>
                  [{i}]: <strong style={{ color: 'var(--text)' }}>{v.toFixed(3)}</strong>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Three Real-Time Output Protocols — Compact Unified List */}
      <div className="connection-card" style={{ padding: 0, overflow: 'hidden' }}>
        {/* 1. UDP */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            padding: '12px 16px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <div style={{ minWidth: 200 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <span className={`status-dot ${config.udpEnabled ? 'live' : 'off'}`} />
              <strong style={{ fontSize: 13.5 }}>UDP Real-Time Stream</strong>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              Simulink UDP Receive &amp; Python struct.unpack
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, color: 'var(--muted)' }}>
              <span>Mode</span>
              <select
                className="styled-select"
                style={{ width: 'auto', flex: 'none' }}
                value={udpMode}
                onChange={(e) => {
                  const nextMode = e.target.value as 'local' | 'connected';
                  if (nextMode === 'local') {
                    if (udpMode === 'connected' && config.udpHost.trim()) {
                      lastConnectedIpRef.current = config.udpHost.trim();
                    }
                    void persistConfig({ ...config, udpHost: '127.0.0.1' });
                  } else {
                    void persistConfig({
                      ...config,
                      udpHost: lastConnectedIpRef.current || '192.168.1.100',
                    });
                  }
                }}
                aria-label="UDP Connection Mode"
              >
                <option value="local">Local (Same Laptop)</option>
                <option value="connected">Connected (Ethernet / Wi-Fi)</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, color: 'var(--muted)' }}>
              <span>{udpMode === 'local' ? 'Target IP (Local)' : 'Target IP (Remote)'}</span>
              <input
                type="text"
                className="styled-input mono"
                style={{ width: 132, flex: 'none' }}
                value={config.udpHost}
                placeholder={udpMode === 'local' ? '127.0.0.1' : '192.168.1.100'}
                onChange={(e) => {
                  const nextHost = e.target.value;
                  const norm = nextHost.trim().toLowerCase();
                  if (norm && norm !== '127.0.0.1' && norm !== 'localhost') {
                    lastConnectedIpRef.current = nextHost.trim();
                  }
                  void persistConfig({ ...config, udpHost: nextHost });
                }}
                aria-label="UDP Target IP"
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, color: 'var(--muted)' }}>
              <span>Port</span>
              <input
                type="number"
                className="styled-input mono"
                style={{ width: 92, flex: 'none' }}
                value={config.udpPort}
                onChange={(e) =>
                  void persistConfig({ ...config, udpPort: Number(e.target.value) || 5000 })
                }
                aria-label="UDP Port"
              />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, color: 'var(--muted)' }}>
              <span>Format</span>
              <select
                className="styled-select"
                style={{ width: 'auto', flex: 'none' }}
                value={config.udpFormat}
                onChange={(e) =>
                  void persistConfig({ ...config, udpFormat: e.target.value as UdpPayloadFormat })
                }
                aria-label="UDP Payload Format"
              >
                <option value="binary_f64">Binary f64 LE</option>
                <option value="binary_f32">Binary f32 LE</option>
                <option value="json">JSON UTF-8</option>
              </select>
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 3, fontSize: 11, color: 'var(--muted)' }}>
              <span>Rate (Hz)</span>
              <input
                type="number"
                min={1}
                max={60}
                className="styled-input mono"
                style={{ width: 74, flex: 'none' }}
                value={config.udpRateHz}
                onChange={(e) =>
                  void persistConfig({
                    ...config,
                    udpRateHz: Math.max(1, Math.min(60, Number(e.target.value) || 20)),
                  })
                }
                aria-label="UDP Rate Hz"
              />
            </label>
            <button
              type="button"
              className={config.udpEnabled ? 'btn-danger-cream' : 'btn-primary-cream'}
              onClick={() =>
                void persistConfig(
                  { ...config, udpEnabled: !config.udpEnabled },
                  config.udpEnabled ? 'UDP stream stopped' : `UDP streaming to ${config.udpHost}:${config.udpPort}`
                )
              }
            >
              {config.udpEnabled ? <IconPlayerStop size={14} /> : <IconPlayerPlay size={14} />}
              {config.udpEnabled ? 'Stop' : 'Start'}
            </button>
          </div>
        </div>

        {/* 2. WebSocket */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            padding: '12px 16px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <div style={{ minWidth: 200 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <span className={`status-dot ${config.wsEnabled ? 'live' : 'off'}`} />
              <strong style={{ fontSize: 13.5 }}>Local WebSocket Server</strong>
            </div>
            <div className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              ws://127.0.0.1:{config.wsPort} · {metrics.activeClients} clients
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="number"
              className="styled-input mono"
              style={{ width: 86 }}
              value={config.wsPort}
              onChange={(e) =>
                void persistConfig({ ...config, wsPort: Number(e.target.value) || 8765 })
              }
              aria-label="WebSocket Port"
            />
            <button
              type="button"
              className={config.wsEnabled ? 'btn-danger-cream' : 'btn-primary-cream'}
              onClick={() =>
                void persistConfig(
                  { ...config, wsEnabled: !config.wsEnabled },
                  config.wsEnabled ? 'WebSocket stopped' : `WebSocket listening on ws://127.0.0.1:${config.wsPort}`
                )
              }
            >
              {config.wsEnabled ? <IconPlayerStop size={14} /> : <IconPlayerPlay size={14} />}
              {config.wsEnabled ? 'Stop' : 'Start'}
            </button>
          </div>
        </div>

        {/* 3. REST HTTP API */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            padding: '12px 16px',
          }}
        >
          <div style={{ minWidth: 200 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <span className={`status-dot ${config.httpEnabled ? 'live' : 'off'}`} />
              <strong style={{ fontSize: 13.5 }}>Local REST HTTP API</strong>
            </div>
            <div className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              http://127.0.0.1:{config.httpPort}/api/v1/latest
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="number"
              className="styled-input mono"
              style={{ width: 86 }}
              value={config.httpPort}
              onChange={(e) =>
                void persistConfig({ ...config, httpPort: Number(e.target.value) || 8080 })
              }
              aria-label="HTTP Port"
            />
            <button
              type="button"
              className={config.httpEnabled ? 'btn-danger-cream' : 'btn-primary-cream'}
              onClick={() =>
                void persistConfig(
                  { ...config, httpEnabled: !config.httpEnabled },
                  config.httpEnabled ? 'REST API stopped' : `REST API listening on http://127.0.0.1:${config.httpPort}`
                )
              }
            >
              {config.httpEnabled ? <IconPlayerStop size={14} /> : <IconPlayerPlay size={14} />}
              {config.httpEnabled ? 'Stop' : 'Start'}
            </button>
          </div>
        </div>
      </div>

      {/* Channel Mapper + Dynamic Snippets */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))',
          gap: 12,
          minWidth: 0,
        }}
      >
        {/* Stream Channel Mapper */}
        <div className="connection-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ minWidth: 0 }}>
              <strong style={{ fontSize: 14 }}>Stream Channel Mapper</strong>
              <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                Drag or reorder channels to lock Simulink Byte Unpack indices ({totalBytes} B packet)
              </div>
            </div>
            <span className="mono" style={{ fontSize: 11.5, color: 'var(--accent)', whiteSpace: 'nowrap', flexShrink: 0 }}>
              {selectedChannels.length} channels
            </span>
          </div>

          {/* Ordered Channel Index Table */}
          <div
            style={{
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-sm)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '56px 1fr 70px 64px',
                padding: '6px 10px',
                background: 'var(--surface-elevated)',
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--muted)',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <span>Index</span>
              <span>Signal</span>
              <span>Type</span>
              <span style={{ textAlign: 'right' }}>Order</span>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '56px 1fr 70px 64px',
                padding: '6px 10px',
                fontSize: 12,
                background: 'var(--bg)',
                borderBottom: '1px solid var(--border)',
                color: 'var(--muted)',
              }}
            >
              <span className="mono">[0]</span>
              <span>Timestamp (relative s)</span>
              <span className="mono">{isF64 ? 'f64' : 'f32'}</span>
              <span style={{ textAlign: 'right', fontSize: 11 }}>Fixed</span>
            </div>

            {selectedChannels.map((ch, idx) => (
              <div
                key={ch.id}
                draggable
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDrop(idx)}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '56px 1fr 70px 64px',
                  alignItems: 'center',
                  padding: '6px 10px',
                  fontSize: 12,
                  background: dragIdx === idx ? 'var(--accent-soft)' : 'var(--card)',
                  borderBottom: idx < selectedChannels.length - 1 ? '1px solid var(--border)' : 'none',
                  cursor: 'grab',
                }}
              >
                <span className="mono" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <IconGripVertical size={13} style={{ color: 'var(--muted)' }} />
                  [{idx + 1}]
                </span>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {ch.name}{' '}
                  {ch.units && <span style={{ color: 'var(--muted)', fontSize: 11 }}>({ch.units})</span>}
                </span>
                <span className="mono" style={{ color: 'var(--muted)', fontSize: 11.5 }}>
                  {isF64 ? 'f64' : 'f32'}
                </span>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 2 }}>
                  <button
                    type="button"
                    style={{ minHeight: 22, padding: '2px 4px' }}
                    onClick={() => moveChannel(idx, -1)}
                    disabled={idx === 0}
                    title="Move up"
                  >
                    <IconArrowUp size={12} />
                  </button>
                  <button
                    type="button"
                    style={{ minHeight: 22, padding: '2px 4px' }}
                    onClick={() => moveChannel(idx, 1)}
                    disabled={idx === selectedChannels.length - 1}
                    title="Move down"
                  >
                    <IconArrowDown size={12} />
                  </button>
                  <button
                    type="button"
                    style={{ minHeight: 22, padding: '2px 4px', color: 'var(--muted)' }}
                    onClick={() => toggleChannel(ch.id)}
                    title={`Remove ${ch.name} from stream`}
                    aria-label={`Remove ${ch.name}`}
                  >
                    <IconX size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Signal Picker — Mirrors Signal Library UI with Library & Custom Commands tabs */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 4 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div className="segmented-control" role="tablist" aria-label="Stream signal source">
                <button
                  type="button"
                  role="tab"
                  aria-selected={pickerTab === 'library'}
                  className={pickerTab === 'library' ? 'active' : ''}
                  onClick={() => setPickerTab('library')}
                >
                  Signal Library ({standardCommands.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={pickerTab === 'custom'}
                  className={pickerTab === 'custom' ? 'active' : ''}
                  onClick={() => setPickerTab('custom')}
                >
                  Custom Commands ({customCommands.length})
                </button>
              </div>
              <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                {filteredLibrary.length} shown
              </span>
            </div>

            <div style={{ position: 'relative' }}>
              <IconSearch
                size={14}
                style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--muted)' }}
              />
              <input
                type="text"
                className="styled-input"
                style={{ width: '100%', paddingLeft: 32 }}
                placeholder={
                  pickerTab === 'custom'
                    ? `Search ${activeVehicleName} custom commands…`
                    : `Search ${activeVehicleName} signals by name, PID, category, or unit…`
                }
                value={signalSearch}
                onChange={(e) => setSignalSearch(e.target.value)}
              />
            </div>

            {pickerTab === 'library' && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="tablist" aria-label="Filter stream signals by category">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`transport-pill ${selectedCategory === cat ? 'active' : ''}`}
                    style={{ minHeight: 26, padding: '2px 10px', fontSize: 11.5, whiteSpace: 'nowrap' }}
                    onClick={() => setSelectedCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}

            <div
              style={{
                maxHeight: 240,
                overflowY: 'auto',
                overflowX: 'auto',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-sm)',
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead style={{ position: 'sticky', top: 0, background: 'var(--surface-elevated)', zIndex: 5 }}>
                  <tr style={{ textAlign: 'left', color: 'var(--muted)', borderBottom: '1px solid var(--border)' }}>
                    <th style={{ padding: '7px 10px', fontWeight: 500 }}>Signal</th>
                    <th style={{ padding: '7px 10px', fontWeight: 500 }}>Category</th>
                    <th style={{ padding: '7px 10px', fontWeight: 500 }}>PID / Unit</th>
                    <th style={{ padding: '7px 10px', fontWeight: 500, textAlign: 'right' }}>Stream</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLibrary.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ padding: 20, textAlign: 'center', color: 'var(--muted)' }}>
                        {pickerTab === 'custom' && customCommands.length === 0
                          ? `No custom commands yet for ${activeVehicleName}. Create one in Signals → Custom Builder.`
                          : 'No signals matched your search.'}
                      </td>
                    </tr>
                  ) : (
                    filteredLibrary.map((cmd) => {
                      const active = config.channelIds.includes(cmd.id);
                      return (
                        <tr
                          key={cmd.id}
                          onClick={() => toggleChannel(cmd.id)}
                          style={{
                            borderBottom: '1px solid var(--border)',
                            background: active ? 'var(--accent-soft)' : 'transparent',
                            cursor: 'pointer',
                          }}
                        >
                          <td style={{ padding: '6px 10px', fontWeight: 500 }}>
                            {cmd.commandName}
                          </td>
                          <td style={{ padding: '6px 10px' }}>
                            <span className="badge-pill" style={{ padding: '2px 7px', fontSize: 11 }}>
                              {cmd.isCustom ? 'Custom' : cmd.category || 'General'}
                            </span>
                          </td>
                          <td className="mono" style={{ padding: '6px 10px', fontSize: 11.5, color: 'var(--muted)' }}>
                            {cmd.modePid}{cmd.units ? ` · ${cmd.units}` : ''}
                          </td>
                          <td style={{ padding: '6px 10px', textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className={active ? 'btn-primary-cream' : 'btn-secondary-cream'}
                              style={{ minHeight: 24, padding: '2px 9px', fontSize: 11.5 }}
                              onClick={() => toggleChannel(cmd.id)}
                            >
                              {active ? (
                                <>
                                  <IconCheck size={12} /> In Stream
                                </>
                              ) : (
                                <>
                                  <IconPlus size={12} /> Add
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Dynamic Copy-Paste Integration Snippets */}
        <div className="connection-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <strong style={{ fontSize: 14 }}>Integration Code &amp; Simulink Guide</strong>
            <button
              type="button"
              className="btn-secondary-cream"
              onClick={() => void copyText(snippetTab, activeSnippet)}
            >
              {copiedKey === snippetTab ? <IconCheck size={14} /> : <IconCopy size={14} />}
              {copiedKey === snippetTab ? 'Copied' : 'Copy'}
            </button>
          </div>

          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {(
              [
                ['py_udp_bin', 'Python (UDP Binary)'],
                ['py_udp_json', 'Python (UDP JSON)'],
                ['py_ws_rest', 'Python (WS / REST)'],
                ['simulink', 'MATLAB / Simulink'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={snippetTab === id ? 'btn-primary-cream' : 'btn-secondary-cream'}
                style={{ minHeight: 28, padding: '4px 10px', fontSize: 12 }}
                onClick={() => setSnippetTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          <pre
            className="mono"
            style={{
              margin: 0,
              padding: 12,
              background: 'var(--bg)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-sm)',
              fontSize: 11.5,
              lineHeight: 1.5,
              color: 'var(--text)',
              overflow: 'auto',
              flex: 1,
              minHeight: 320,
              maxHeight: 440,
            }}
          >
            {activeSnippet}
          </pre>
        </div>
      </div>
    </div>
  );
};

const MetricItem: React.FC<{ label: string; value: string; tone?: string }> = ({
  label,
  value,
  tone,
}) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
    <span style={{ fontSize: 11, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
      {label}
    </span>
    <span className="mono tabular-nums" style={{ fontSize: 14, fontWeight: 600, color: tone ?? 'var(--text)' }}>
      {value}
    </span>
  </div>
);
