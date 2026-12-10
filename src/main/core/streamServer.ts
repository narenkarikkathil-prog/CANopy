import dgram from 'node:dgram';
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  StreamConfig,
  StreamMetricsSnapshot,
  TelemetryBatch,
} from '../../shared/types';

export class StreamServer {
  private config: StreamConfig = {
    wsEnabled: false,
    wsPort: 8765,
    udpEnabled: false,
    udpHost: '127.0.0.1',
    udpPort: 5000,
    udpFormat: 'binary_f64',
    udpRateHz: 20,
    httpEnabled: false,
    httpPort: 8080,
    vehicleName: 'Ford Mustang Mach-E',
    channelIds: [],
    channelMeta: [],
  };

  private wss: WebSocketServer | null = null;
  private udpSocket: dgram.Socket | null = null;
  private httpServer: http.Server | null = null;

  private streamStartMs = Date.now();
  private lastUdpSentMs = 0;
  private connectionState = 'disconnected';
  private latestBatch: TelemetryBatch | null = null;

  // Rolling 1s metrics
  private packetTimestamps: number[] = [];
  private byteSamples: { ts: number; bytes: number }[] = [];
  private errorCount = 0;
  private lastPacketAt: number | null = null;
  private lastPayloadPreview = '';
  private lastBinaryFloats: number[] | undefined = undefined;

  public getConfig(): StreamConfig {
    return {
      ...this.config,
      channelIds: [...this.config.channelIds],
      channelMeta: this.config.channelMeta ? [...this.config.channelMeta] : [],
    };
  }

  public setConnectionState(state: string): void {
    this.connectionState = state;
  }

  public configure(next: StreamConfig): StreamConfig {
    const portsOrServersChanged =
      next.wsEnabled !== this.config.wsEnabled ||
      next.wsPort !== this.config.wsPort ||
      next.udpEnabled !== this.config.udpEnabled ||
      next.httpEnabled !== this.config.httpEnabled ||
      next.httpPort !== this.config.httpPort;

    this.config = {
      ...next,
      channelIds: [...(next.channelIds ?? [])],
      channelMeta: next.channelMeta ? [...next.channelMeta] : [],
    };

    if (!portsOrServersChanged) {
      return this.getConfig();
    }

    this.stopServers();
    this.streamStartMs = Date.now();

    if (this.config.wsEnabled) {
      try {
        this.wss = new WebSocketServer({
          host: '127.0.0.1',
          port: this.config.wsPort,
        });
        this.wss.on('error', () => {
          this.errorCount += 1;
        });
      } catch {
        this.errorCount += 1;
      }
    }

    if (this.config.udpEnabled) {
      try {
        this.udpSocket = dgram.createSocket('udp4');
        this.udpSocket.on('error', () => {
          this.errorCount += 1;
        });
      } catch {
        this.errorCount += 1;
      }
    }

    if (this.config.httpEnabled) {
      try {
        this.httpServer = http.createServer((req, res) => this.handleHttpRequest(req, res));
        this.httpServer.on('error', () => {
          this.errorCount += 1;
        });
        this.httpServer.listen(this.config.httpPort, '127.0.0.1');
      } catch {
        this.errorCount += 1;
      }
    }

    return this.getConfig();
  }

  private handleHttpRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');

    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const url = (req.url || '/').split('?')[0];

    if (url === '/api/v1/status') {
      res.end(
        JSON.stringify({
          ok: true,
          connectionState: this.connectionState,
          vehicle: this.config.vehicleName,
          pollingRateHz: this.latestBatch?.actualRateHz ?? 0,
          protocols: {
            udp: {
              enabled: this.config.udpEnabled,
              host: this.config.udpHost,
              port: this.config.udpPort,
              format: this.config.udpFormat,
              rateHz: this.config.udpRateHz,
            },
            websocket: {
              enabled: this.config.wsEnabled,
              port: this.config.wsPort,
              clients: this.wss?.clients.size ?? 0,
            },
            http: {
              enabled: this.config.httpEnabled,
              port: this.config.httpPort,
            },
          },
        })
      );
      return;
    }

    if (url === '/api/v1/signals') {
      const signals =
        this.config.channelMeta && this.config.channelMeta.length > 0
          ? this.config.channelMeta
          : this.config.channelIds.map((id) => ({ id, name: id, units: '' }));
      res.end(
        JSON.stringify({
          vehicle: this.config.vehicleName,
          count: signals.length,
          signals,
        })
      );
      return;
    }

    if (url === '/api/v1/latest') {
      const values = this.latestBatch?.values ?? {};
      const namedValues: Record<string, number> = {};
      const metaMap = new Map((this.config.channelMeta ?? []).map((m) => [m.id, m.name]));
      const ids =
        this.config.channelIds.length > 0 ? this.config.channelIds : Object.keys(values);
      for (const id of ids) {
        if (values[id] !== undefined) {
          namedValues[metaMap.get(id) ?? id] = values[id];
        }
      }
      res.end(
        JSON.stringify({
          timestamp: this.latestBatch?.timestamp ?? null,
          vehicle: this.config.vehicleName,
          actualRateHz: this.latestBatch?.actualRateHz ?? 0,
          values,
          namedValues,
        })
      );
      return;
    }

    res.statusCode = 404;
    res.end(
      JSON.stringify({
        error: 'Not found',
        endpoints: ['/api/v1/status', '/api/v1/signals', '/api/v1/latest'],
      })
    );
  }

  public publish(batch: TelemetryBatch): void {
    this.latestBatch = batch;
    if (!this.wss && !this.udpSocket) return;

    const now = Date.now();

    if (this.wss) {
      const wsPayload = JSON.stringify(this.buildJsonPacket(batch));
      const byteLen = Buffer.byteLength(wsPayload, 'utf8');
      for (const client of this.wss.clients) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(wsPayload);
          this.recordTx(now, byteLen);
        }
      }
      if (!this.udpSocket) {
        this.lastPayloadPreview = wsPayload;
        this.lastBinaryFloats = undefined;
      }
    }

    if (this.udpSocket) {
      const minInterval = 1000 / Math.max(1, Math.min(60, this.config.udpRateHz || 20));
      if (now - this.lastUdpSentMs >= minInterval - 2) {
        this.lastUdpSentMs = now;
        const { buf, preview, floats } = this.buildUdpBuffer(batch);
        this.lastPayloadPreview = preview;
        this.lastBinaryFloats = floats;
        this.udpSocket.send(buf, this.config.udpPort, this.config.udpHost, (err) => {
          if (err) {
            this.errorCount += 1;
          } else {
            this.recordTx(now, buf.length);
          }
        });
      }
    }
  }

  public sendTestPacket(): StreamMetricsSnapshot {
    const now = Date.now();
    const values: Record<string, number> = {};
    const ids =
      this.config.channelIds.length > 0
        ? this.config.channelIds
        : ['sim_soc', 'sim_speed', 'sim_pack_v'];
    ids.forEach((id, idx) => {
      values[id] = Number((42.5 + idx * 11.25 + Math.sin(now / 500 + idx) * 3).toFixed(2));
    });

    const testBatch: TelemetryBatch = {
      timestamp: now,
      values,
      actualRateHz: this.config.udpRateHz || 20,
      alerts: [],
    };
    this.latestBatch = testBatch;

    const { buf, preview, floats } = this.buildUdpBuffer(testBatch);
    this.lastPayloadPreview = preview;
    this.lastBinaryFloats = floats;

    if (this.udpSocket) {
      this.udpSocket.send(buf, this.config.udpPort, this.config.udpHost, (err) => {
        if (err) this.errorCount += 1;
        else this.recordTx(now, buf.length);
      });
    } else {
      const tempSock = dgram.createSocket('udp4');
      tempSock.send(buf, this.config.udpPort, this.config.udpHost, (err) => {
        if (err) this.errorCount += 1;
        else this.recordTx(now, buf.length);
        tempSock.close();
      });
    }

    if (this.wss) {
      const payload = JSON.stringify(this.buildJsonPacket(testBatch));
      for (const client of this.wss.clients) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(payload);
          this.recordTx(now, Buffer.byteLength(payload, 'utf8'));
        }
      }
    }

    return this.getMetrics();
  }

  private buildJsonPacket(batch: TelemetryBatch): {
    timestamp: number;
    vehicle: string;
    signals: Record<string, number>;
  } {
    const signals: Record<string, number> = {};
    const metaMap = new Map((this.config.channelMeta ?? []).map((m) => [m.id, m.name]));
    const ids =
      this.config.channelIds.length > 0
        ? this.config.channelIds
        : Object.keys(batch.values);
    for (const id of ids) {
      const val = batch.values[id];
      if (val !== undefined) {
        signals[metaMap.get(id) ?? id] = val;
      }
    }
    return {
      timestamp: Number((batch.timestamp / 1000).toFixed(4)),
      vehicle: this.config.vehicleName || 'Unknown',
      signals,
    };
  }

  private buildUdpBuffer(batch: TelemetryBatch): {
    buf: Buffer;
    preview: string;
    floats?: number[];
  } {
    if (this.config.udpFormat === 'json') {
      const json = JSON.stringify(this.buildJsonPacket(batch));
      return {
        buf: Buffer.from(json, 'utf8'),
        preview: json,
      };
    }

    const isF64 = this.config.udpFormat === 'binary_f64';
    const elemBytes = isF64 ? 8 : 4;
    const ids =
      this.config.channelIds.length > 0
        ? this.config.channelIds
        : Object.keys(batch.values);
    const relSec = (batch.timestamp - this.streamStartMs) / 1000;
    const floats: number[] = [relSec, ...ids.map((id) => batch.values[id] ?? 0)];
    const buf = Buffer.allocUnsafe(floats.length * elemBytes);

    for (let i = 0; i < floats.length; i += 1) {
      if (isF64) {
        buf.writeDoubleLE(floats[i], i * 8);
      } else {
        buf.writeFloatLE(floats[i], i * 4);
      }
    }

    const hexPreview = buf
      .subarray(0, 48)
      .toString('hex')
      .match(/.{1,2}/g)
      ?.join(' ') ?? '';
    const suffix = buf.length > 48 ? ` … (+${buf.length - 48}B)` : '';
    return {
      buf,
      preview: `${buf.length} bytes (${floats.length} × ${isF64 ? 'float64' : 'float32'} LE)\nHEX: ${hexPreview}${suffix}`,
      floats,
    };
  }

  private recordTx(now: number, bytes: number): void {
    this.lastPacketAt = now;
    this.packetTimestamps.push(now);
    this.byteSamples.push({ ts: now, bytes });
    this.pruneWindows(now);
  }

  private pruneWindows(now: number): void {
    const cutoff = now - 1000;
    while (this.packetTimestamps.length > 0 && this.packetTimestamps[0] < cutoff) {
      this.packetTimestamps.shift();
    }
    while (this.byteSamples.length > 0 && this.byteSamples[0].ts < cutoff) {
      this.byteSamples.shift();
    }
  }

  public getMetrics(): StreamMetricsSnapshot {
    const now = Date.now();
    this.pruneWindows(now);
    const totalBytes = this.byteSamples.reduce((acc, s) => acc + s.bytes, 0);
    return {
      packetsPerSec: this.packetTimestamps.length,
      throughputKBps: Number((totalBytes / 1024).toFixed(2)),
      activeClients: this.wss?.clients.size ?? 0,
      errors: this.errorCount,
      lastPacketAt: this.lastPacketAt,
      lastPayloadPreview: this.lastPayloadPreview,
      lastBinaryFloats: this.lastBinaryFloats,
    };
  }

  private stopServers(): void {
    if (this.wss) {
      try {
        this.wss.close();
      } catch {
        // ignore
      }
      this.wss = null;
    }
    if (this.udpSocket) {
      try {
        this.udpSocket.close();
      } catch {
        // ignore
      }
      this.udpSocket = null;
    }
    if (this.httpServer) {
      try {
        this.httpServer.close();
      } catch {
        // ignore
      }
      this.httpServer = null;
    }
  }

  public stop(): void {
    this.stopServers();
  }
}
