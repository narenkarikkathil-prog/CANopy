import type { ConnectionState, DiscoveredDevice, TransportError, TransportKind } from '../../shared/types';

export type DataListener = (chunk: string) => void;
export type StateListener = (state: ConnectionState) => void;
export type ErrorListener = (err: TransportError) => void;

export interface Transport {
  readonly kind: TransportKind;
  connect(device: DiscoveredDevice): Promise<void>;
  disconnect(): Promise<void>;
  write(data: string | Uint8Array): Promise<void>;
  flush(): void;
  isConnected(): boolean;
  getDevice(): DiscoveredDevice | null;
  getBaudRate?(): number | undefined;
  setBaudRate?(baudRate: number): Promise<void>;
  onData(cb: DataListener): () => void;
  onState(cb: StateListener): () => void;
  onError(cb: ErrorListener): () => void;
}

export class BaseTransport implements Transport {
  public readonly kind: TransportKind;
  protected connected = false;
  protected currentDevice: DiscoveredDevice | null = null;
  private dataListeners = new Set<DataListener>();
  private stateListeners = new Set<StateListener>();
  private errorListeners = new Set<ErrorListener>();

  constructor(kind: TransportKind) {
    this.kind = kind;
  }

  public async connect(_device: DiscoveredDevice): Promise<void> {
    throw new Error('Not implemented');
  }

  public async disconnect(): Promise<void> {
    this.connected = false;
    this.currentDevice = null;
    this.emitState('disconnected');
  }

  public async write(_data: string | Uint8Array): Promise<void> {
    throw new Error('Not implemented');
  }

  public flush(): void {
    // Subclasses override if they maintain an input buffer
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public getDevice(): DiscoveredDevice | null {
    return this.currentDevice;
  }

  public onData(cb: DataListener): () => void {
    this.dataListeners.add(cb);
    return () => this.dataListeners.delete(cb);
  }

  public onState(cb: StateListener): () => void {
    this.stateListeners.add(cb);
    return () => this.stateListeners.delete(cb);
  }

  public onError(cb: ErrorListener): () => void {
    this.errorListeners.add(cb);
    return () => this.errorListeners.delete(cb);
  }

  protected emitData(chunk: string): void {
    for (const cb of this.dataListeners) {
      cb(chunk);
    }
  }

  protected emitState(state: ConnectionState): void {
    for (const cb of this.stateListeners) {
      cb(state);
    }
  }

  protected emitError(err: TransportError): void {
    for (const cb of this.errorListeners) {
      cb(err);
    }
  }
}
