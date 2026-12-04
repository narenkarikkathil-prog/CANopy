import { Capacitor } from '@capacitor/core';

export type RuntimePlatform = 'ios-capacitor' | 'electron' | 'web';

export function isElectronApp(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean((window as any).canopyElectron?.isElectron) ||
    /Electron\//i.test(navigator.userAgent);
}

export function isCapacitorIOS(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'ios';
}

export function getRuntimePlatform(): RuntimePlatform {
  if (isCapacitorIOS()) return 'ios-capacitor';
  if (isElectronApp()) return 'electron';
  return 'web';
}

/**
 * Applies a platform CSS class (`platform-ios`, `platform-electron`, or `platform-web`)
 * on `<html>` so platform-specific UX rules activate automatically.
 */
export function applyPlatformClass(): RuntimePlatform {
  const platform = getRuntimePlatform();
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.remove('platform-ios', 'platform-electron', 'platform-web');
    if (platform === 'ios-capacitor') {
      root.classList.add('platform-ios');
    } else if (platform === 'electron') {
      root.classList.add('platform-electron');
    } else {
      root.classList.add('platform-web');
    }
  }
  return platform;
}
