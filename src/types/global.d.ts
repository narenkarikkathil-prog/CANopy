import type { CanopyBridgeAPI } from '../../electron/shared/types';

declare global {
  interface Window {
    canopy?: CanopyBridgeAPI;
  }
}

export {};
