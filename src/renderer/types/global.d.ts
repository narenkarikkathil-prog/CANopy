import type { CanopyBridgeAPI } from '../../shared/types';

declare global {
  interface Window {
    canopy?: CanopyBridgeAPI;
  }
}

export {};
