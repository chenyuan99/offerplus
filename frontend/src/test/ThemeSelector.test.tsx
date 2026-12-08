import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ThemeSelector } from '../components/ThemeSelector';
import { parseThemePreference, resolveTheme, THEME_STORAGE_KEY, useResolvedTheme } from '../hooks/useThemePreference';

let systemDark: boolean;
let listeners: Set<(event: MediaQueryListEvent) => void>;
let storage: { getItem: ReturnType<typeof vi.fn>; setItem: ReturnType<typeof vi.fn> };

function changeSystem(dark: boolean) {
  systemDark = dark;
  act(() => listeners.forEach(listener => listener({ matches: dark } as MediaQueryListEvent)));
}

function ThemeConsumer() {
  return <output>{useResolvedTheme()}</output>;
}

beforeEach(() => {
  const saved = new Map<string, string>();
  storage = {
    getItem: vi.fn((key: string) => saved.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { saved.set(key, value); }),
  };
  vi.stubGlobal('localStorage', storage);
  document.documentElement.removeAttribute('data-theme');
  systemDark = false;
  listeners = new Set();
  vi.stubGlobal('matchMedia', () => ({
    get matches() { return systemDark; },
    addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => listeners.delete(listener),
  }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-theme');
});

describe('Theme preferences', () => {
  //= openspec/changes/add-dark-mode/specs/theme-preferences/spec.md#requirement-theme-selection-and-persistence
  //# The system SHALL expose a theme selector with System, Light and Dark options in the common navigation and persist the selected preference locally.
  it('persists an explicit dark mode, restores it after remount and keeps explicit light', () => {
    const view = render(<ThemeSelector />);
    const selector = screen.getByRole('combobox', { name: 'Color theme' });
    expect(selector).toHaveValue('system');
    fireEvent.change(selector, { target: { value: 'dark' } });
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    view.unmount();
    render(<ThemeSelector />);
    expect(screen.getByRole('combobox', { name: 'Color theme' })).toHaveValue('dark');
    changeSystem(true);
    fireEvent.change(screen.getByRole('combobox', { name: 'Color theme' }), { target: { value: 'light' } });
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  //= openspec/changes/add-dark-mode/specs/theme-preferences/spec.md#requirement-system-preference-and-first-paint
  //# The system SHALL resolve the stored theme or the operating system color scheme before the application first renders and react to system changes only in System mode.
  it('follows system changes only in System mode, including returning to System', () => {
    systemDark = true;
    render(<ThemeSelector />);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    changeSystem(false);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    const selector = screen.getByRole('combobox', { name: 'Color theme' });
    fireEvent.change(selector, { target: { value: 'dark' } });
    changeSystem(false);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    fireEvent.change(selector, { target: { value: 'system' } });
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(listeners.size).toBe(1);
  });

  it('updates another theme consumer and synchronizes settings across tabs', async () => {
    render(<><ThemeSelector /><ThemeConsumer /></>);
    const selector = screen.getByRole('combobox', { name: 'Color theme' });
    fireEvent.change(selector, { target: { value: 'dark' } });
    expect(await screen.findByText('dark', { selector: 'output' })).toBeInTheDocument();
    act(() => window.dispatchEvent(new StorageEvent('storage', { key: THEME_STORAGE_KEY, newValue: 'light' })));
    expect(selector).toHaveValue('light');
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(await screen.findByText('light', { selector: 'output' })).toBeInTheDocument();
  });

  it('supports current-session changes when storage is unavailable and falls back for invalid values', () => {
    storage.getItem.mockImplementation(() => { throw new Error('Storage blocked'); });
    storage.setItem.mockImplementation(() => { throw new Error('Storage blocked'); });
    render(<ThemeSelector />);
    const selector = screen.getByRole('combobox', { name: 'Color theme' });
    expect(selector).toHaveValue('system');
    fireEvent.change(selector, { target: { value: 'dark' } });
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(parseThemePreference('unknown')).toBe('system');
    expect(resolveTheme('system', true)).toBe('dark');
  });
});
