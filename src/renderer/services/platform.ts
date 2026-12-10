import { isTauriRuntime } from './tauriBridge';

export type RuntimePlatform = 'electron' | 'tauri' | 'web';

export function isTauriApp(): boolean {
  return isTauriRuntime();
}

export function isElectronApp(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.canopy) || /Electron\//i.test(navigator.userAgent);
}

export function isCapacitorIOS(): boolean {
  return false;
}

export function getRuntimePlatform(): RuntimePlatform {
  if (isTauriApp()) return 'tauri';
  return isElectronApp() ? 'electron' : 'web';
}

export function applyPlatformClass(): RuntimePlatform {
  const platform = getRuntimePlatform();
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.remove('platform-ios', 'platform-electron', 'platform-tauri', 'platform-web');
    root.classList.add(
      platform === 'tauri'
        ? 'platform-tauri'
        : platform === 'electron'
          ? 'platform-electron'
          : 'platform-web'
    );
  }
  return platform;
}
