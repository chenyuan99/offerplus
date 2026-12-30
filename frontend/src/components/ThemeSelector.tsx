import { Monitor, Moon, Sun } from 'lucide-react';
import type { useThemePreference } from '../hooks/useThemePreference';

const themes = [
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
  { value: 'system', label: 'System', Icon: Monitor },
] as const;

//= openspec/changes/add-dark-mode/specs/theme-preferences/spec.md#requirement-theme-selection-and-persistence
//# The system SHALL expose a theme selector with System, Light and Dark options in the common navigation and persist the selected preference locally.
export function ThemeSelector({ preference, selectTheme, inMenu = false }: Readonly<
  ReturnType<typeof useThemePreference> & { inMenu?: boolean }
>) {
  return (
    <div role="radiogroup" aria-label="Color theme" className={inMenu ? 'flex max-w-56 justify-between' : 'theme-switch'}>
      {themes.map(({ value, label, Icon }) => (
        <label key={value} className={inMenu ? 'flex min-h-11 items-center gap-1.5' : undefined}>
          <input
            type="radio"
            className={inMenu ? 'accent-[#861F41] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#861F41]' : undefined}
            name="color-theme"
            value={value}
            aria-label={label}
            checked={preference === value}
            onChange={() => selectTheme(value)}
          />
          {!inMenu && <Icon size={18} aria-hidden="true" />}
          <span aria-hidden="true">{label}</span>
        </label>
      ))}
    </div>
  );
}
