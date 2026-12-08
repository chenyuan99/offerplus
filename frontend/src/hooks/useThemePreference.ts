import { useEffect, useState, useSyncExternalStore } from 'react';

export type ThemePreference = 'system' | 'light' | 'dark';
type ResolvedTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'offerplus.theme';
const COLOR_SCHEME = '(prefers-color-scheme: dark)';

export function parseThemePreference(value: string | null): ThemePreference {
  return value === 'dark' || value === 'light' ? value : 'system';
}

function readPreference(): ThemePreference {
  try {
    return parseThemePreference(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return 'system';
  }
}

function systemScheme(): MediaQueryList | undefined {
  return typeof window.matchMedia === 'function' ? window.matchMedia(COLOR_SCHEME) : undefined;
}

export function resolveTheme(preference: ThemePreference, systemDark: boolean): ResolvedTheme {
  if (preference === 'system') return systemDark ? 'dark' : 'light';
  return preference;
}

function applyTheme(preference: ThemePreference, systemDark = Boolean(systemScheme()?.matches)) {
  document.documentElement.dataset.theme = resolveTheme(preference, systemDark);
}

//= openspec/changes/add-dark-mode/specs/theme-preferences/spec.md#requirement-theme-selection-and-persistence
//# The system SHALL expose a theme selector with System, Light and Dark options in the common navigation and persist the selected preference locally.
export function useThemePreference() {
  const [preference, setPreference] = useState(readPreference);

  //= openspec/changes/add-dark-mode/specs/theme-preferences/spec.md#requirement-system-preference-and-first-paint
  //# The system SHALL resolve the stored theme or the operating system color scheme before the application first renders and react to system changes only in System mode.
  useEffect(() => {
    const media = systemScheme();
    applyTheme(preference, Boolean(media?.matches));
    if (preference !== 'system' || !media) return;
    const onChange = (event: MediaQueryListEvent) => applyTheme('system', event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [preference]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) {
        setPreference(parseThemePreference(event.newValue));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  function selectTheme(value: ThemePreference) {
    applyTheme(value);
    setPreference(value);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, value);
    } catch {
      // Appearance continues to work for this session when storage is blocked.
    }
  }

  return { preference, selectTheme };
}


// Other UI integrations (such as Supabase's themed auth form) can subscribe to
// the same resolved root value without duplicating preference state.
function subscribeToResolvedTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

function readResolvedTheme(): ResolvedTheme {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function useResolvedTheme(): ResolvedTheme {
  return useSyncExternalStore(subscribeToResolvedTheme, readResolvedTheme, () => 'light');
}
