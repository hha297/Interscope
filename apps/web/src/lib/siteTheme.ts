'use client';

import { useCallback, useEffect, useState } from 'react';

export type SiteTheme = 'light' | 'dark';

export const SITE_THEME_KEY = 'interscope.siteTheme.v1';
const THEME_EVENT = 'interscope:site-theme-change';

/**
 * Read the persisted app-wide theme preference synchronously on the client.
 * Falls back to `'light'` on SSR or when storage is unavailable.
 */
export function readStoredSiteTheme(): SiteTheme {
  if (typeof window === 'undefined') return 'light';
  const attr = document.documentElement.dataset.siteTheme;
  if (attr === 'dark' || attr === 'light') return attr;
  try {
    const saved = window.localStorage.getItem(SITE_THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // Ignore storage access errors
  }
  return 'light';
}

/**
 * Persist the app-wide theme, mirror it on `<html>` immediately for instant visual
 * feedback with zero route-transition flash, and notify other listeners in the same tab.
 * Never call this inside a React state updater function.
 */
export function writeStoredSiteTheme(theme: SiteTheme): void {
  if (typeof window === 'undefined') return;
  document.documentElement.dataset.siteTheme = theme;
  document.documentElement.style.colorScheme = theme;
  try {
    window.localStorage.setItem(SITE_THEME_KEY, theme);
  } catch {
    // Ignore storage access errors
  }
  window.dispatchEvent(new CustomEvent<SiteTheme>(THEME_EVENT, { detail: theme }));
}

/**
 * Subscribe to the unified app-wide theme across all routes and browser tabs.
 */
export function subscribeSiteTheme(onChange: (theme: SiteTheme) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handleCustom = (e: Event) => {
    const detail = (e as CustomEvent<SiteTheme>).detail;
    if (detail === 'dark' || detail === 'light') onChange(detail);
  };
  const handleStorage = (e: StorageEvent) => {
    if (e.key === SITE_THEME_KEY && (e.newValue === 'dark' || e.newValue === 'light')) {
      document.documentElement.dataset.siteTheme = e.newValue;
      document.documentElement.style.colorScheme = e.newValue;
      onChange(e.newValue);
    }
  };
  window.addEventListener(THEME_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(THEME_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
  };
}

/**
 * Shared React hook for consistent light/dark theme across every Next.js route.
 * Initializes to `'light'` during SSR to avoid hydration mismatch, then syncs on mount.
 * Updates DOM and broadcasts OUTSIDE React's state updater to avoid Strict Mode double-flips.
 */
export function useSiteTheme(): {
  siteTheme: SiteTheme;
  setSiteTheme: (theme: SiteTheme) => void;
  toggleSiteTheme: () => void;
} {
  const [siteTheme, setSiteThemeState] = useState<SiteTheme>('light');

  useEffect(() => {
    const initial = readStoredSiteTheme();
    document.documentElement.dataset.siteTheme = initial;
    document.documentElement.style.colorScheme = initial;
    setSiteThemeState(initial);
    return subscribeSiteTheme((next) => {
      setSiteThemeState((prev) => (prev === next ? prev : next));
    });
  }, []);

  const setSiteTheme = useCallback((next: SiteTheme) => {
    if (readStoredSiteTheme() === next) {
      setSiteThemeState((prev) => (prev === next ? prev : next));
      return;
    }
    writeStoredSiteTheme(next);
  }, []);

  const toggleSiteTheme = useCallback(() => {
    const current = readStoredSiteTheme();
    const next: SiteTheme = current === 'light' ? 'dark' : 'light';
    writeStoredSiteTheme(next);
  }, []);

  return { siteTheme, setSiteTheme, toggleSiteTheme };
}
