export type RuntimePlatform = 'electron' | 'web';

export function isElectronApp(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(window.canopy) || /Electron\//i.test(navigator.userAgent);
}

export function isCapacitorIOS(): boolean {
  return false;
}

export function getRuntimePlatform(): RuntimePlatform {
  return isElectronApp() ? 'electron' : 'web';
}

export function applyPlatformClass(): RuntimePlatform {
  const platform = getRuntimePlatform();
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.remove('platform-ios', 'platform-electron', 'platform-web');
    root.classList.add(platform === 'electron' ? 'platform-electron' : 'platform-web');
  }
  return platform;
}
