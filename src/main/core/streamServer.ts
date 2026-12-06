import dgram from 'node:dgram';
import { WebSocketServer, WebSocket } from 'ws';
import type { StreamConfig, TelemetryBatch } from '../../shared/types';

export class StreamServer {
  private config: StreamConfig = {
    wsEnabled: false,
    wsPort: 8765,
    udpEnabled: false,
    udpHost: '127.0.0.1',
    udpPort: 9876,
  };

  private wss: WebSocketServer | null = null;
  private udpSocket: dgram.Socket | null = null;

  public getConfig(): StreamConfig {
    return { ...this.config };
  }

  public configure(next: StreamConfig): StreamConfig {
    this.stop();
    this.config = { ...next };

    if (this.config.wsEnabled) {
      this.wss = new WebSocketServer({
        host: '127.0.0.1',
        port: this.config.wsPort,
      });
      this.wss.on('error', () => {
        // Ignore bind errors in background stream
      });
    }

    if (this.config.udpEnabled) {
      this.udpSocket = dgram.createSocket('udp4');
    }

    return this.getConfig();
  }

  public publish(batch: TelemetryBatch): void {
    if (!this.wss && !this.udpSocket) return;
    const payload = JSON.stringify(batch);

    if (this.wss) {
      for (const client of this.wss.clients) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(payload);
        }
      }
    }

    if (this.udpSocket) {
      const buf = Buffer.from(payload, 'utf8');
      this.udpSocket.send(buf, this.config.udpPort, this.config.udpHost, () => {});
    }
  }

  public stop(): void {
    if (this.wss) {
      this.wss.close();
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
  }
}
