import { useEffect, useState } from 'react';

const THEME_COLORS = {
  light: '#F7F8F5',
  dark: '#0B111B',
  nell: '#251C2A',
};
export type SiteTheme = 'system' | keyof typeof THEME_COLORS;
const KEY = 'xframe-downloader.site-theme.v1';

function isExplicitTheme(value: string | null): value is keyof typeof THEME_COLORS {
  return value !== null && Object.hasOwn(THEME_COLORS, value);
}

export function readSiteTheme(): SiteTheme {
  try {
    const saved = localStorage.getItem(KEY);
    if (isExplicitTheme(saved)) return saved;
  } catch { /* Theme remains usable when storage is unavailable. */ }
  return 'system';
}
export function applySiteTheme(preference: SiteTheme) {
  const theme = preference === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : preference;
  document.documentElement.dataset.siteTheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLORS[theme]);
}
export function useSiteTheme() {
  const [theme, setTheme] = useState<SiteTheme>(readSiteTheme);
  useEffect(() => {
    applySiteTheme(theme);
    try { localStorage.setItem(KEY, theme); } catch { /* Optional preference persistence. */ }
    const query = matchMedia('(prefers-color-scheme: dark)');
    const update = () => { if (theme === 'system') applySiteTheme(theme); };
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, [theme]);
  return [theme, setTheme] as const;
}
