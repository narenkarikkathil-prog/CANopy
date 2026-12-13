import React, { createContext, useContext, useEffect, useState } from 'react';
import type { AppearanceMode, LayoutMode, UnitPreference } from '../services/unitConversion';

interface SettingsContextType {
  appearanceMode: AppearanceMode;
  setAppearanceMode: (mode: AppearanceMode) => void;
  resolvedTheme: 'light' | 'dark';
  unitPreference: UnitPreference;
  setUnitPreference: (pref: UnitPreference) => void;
  layoutMode: LayoutMode;
  setLayoutMode: (mode: LayoutMode) => void;
  isDesktopLayout: boolean;
  isMacOS: boolean;
  groupTiresWidget: boolean;
  setGroupTiresWidget: (group: boolean) => void;
  hasCompletedOnboarding: boolean;
  setHasCompletedOnboarding: (done: boolean) => void;
}

const SettingsContext = createContext<SettingsContextType | null>(null);

function readBool(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    if (v === null) return fallback;
    return v === 'true';
  } catch {
    return fallback;
  }
}

function readString<T extends string>(key: string, fallback: T, allowed: readonly T[]): T {
  try {
    const v = localStorage.getItem(key) as T | null;
    if (v && allowed.includes(v)) return v;
    return fallback;
  } catch {
    return fallback;
  }
}

function detectMacOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const platform = (navigator as unknown as { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || '';
  const isTouchMac = platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  if (isTouchMac) return false; // iPadOS
  return /Macintosh|Mac OS X/i.test(ua) || /Mac/i.test(platform);
}

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [appearanceMode, setAppearanceModeState] = useState<AppearanceMode>(() =>
    readString('canopy_appearance_mode', 'system', ['system', 'light', 'dark'])
  );
  const [unitPreference, setUnitPreferenceState] = useState<UnitPreference>(() =>
    readString('canopy_unit_preference', 'metric', ['metric', 'imperial'])
  );
  const [layoutMode, setLayoutModeState] = useState<LayoutMode>(() =>
    readString('canopy_layout_mode', 'auto', ['auto', 'mobile', 'desktop'])
  );
  const [groupTiresWidget, setGroupTiresWidgetState] = useState<boolean>(() =>
    readBool('canopy_group_tires_widget', true)
  );
  const [hasCompletedOnboarding, setHasCompletedOnboardingState] = useState<boolean>(() =>
    readBool('canopy_has_completed_onboarding', false)
  );

  const [systemDark, setSystemDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const [viewportDesktop, setViewportDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth >= 768;
  });

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onResize = () => setViewportDesktop(window.innerWidth >= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    appearanceMode === 'system' ? (systemDark ? 'dark' : 'light') : appearanceMode;

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', resolvedTheme === 'dark' ? '#141210' : '#FAF9F6');
    }
  }, [resolvedTheme]);

  const isDesktopLayout =
    layoutMode === 'desktop' ? true : layoutMode === 'mobile' ? false : viewportDesktop;

  const setAppearanceMode = (mode: AppearanceMode) => {
    setAppearanceModeState(mode);
    try {
      localStorage.setItem('canopy_appearance_mode', mode);
    } catch {}
  };

  const setUnitPreference = (pref: UnitPreference) => {
    setUnitPreferenceState(pref);
    try {
      localStorage.setItem('canopy_unit_preference', pref);
    } catch {}
  };

  const setLayoutMode = (mode: LayoutMode) => {
    setLayoutModeState(mode);
    try {
      localStorage.setItem('canopy_layout_mode', mode);
    } catch {}
  };

  const setGroupTiresWidget = (group: boolean) => {
    setGroupTiresWidgetState(group);
    try {
      localStorage.setItem('canopy_group_tires_widget', String(group));
    } catch {}
  };

  const setHasCompletedOnboarding = (done: boolean) => {
    setHasCompletedOnboardingState(done);
    try {
      localStorage.setItem('canopy_has_completed_onboarding', String(done));
    } catch {}
  };

  return (
    <SettingsContext.Provider
      value={{
        appearanceMode,
        setAppearanceMode,
        resolvedTheme,
        unitPreference,
        setUnitPreference,
        layoutMode,
        setLayoutMode,
        isDesktopLayout,
        isMacOS: detectMacOS(),
        groupTiresWidget,
        setGroupTiresWidget,
        hasCompletedOnboarding,
        setHasCompletedOnboarding,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
};

export function useSettings(): SettingsContextType {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}
