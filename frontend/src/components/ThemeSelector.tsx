import { Monitor, Moon, Sun } from 'lucide-react';
import { parseThemePreference, useThemePreference } from '../hooks/useThemePreference';

//= openspec/changes/add-dark-mode/specs/theme-preferences/spec.md#requirement-theme-selection-and-persistence
//# The system SHALL expose a theme selector with System, Light and Dark options in the common navigation and persist the selected preference locally.
export function ThemeSelector() {
  const { preference, selectTheme } = useThemePreference();
  const icons = { system: Monitor, light: Sun, dark: Moon };
  const Icon = icons[preference];
  return (
    <label className="flex items-center gap-1.5 text-gray-600">
      <Icon className="h-4 w-4 shrink-0 hidden sm:block" aria-hidden="true" />
      <span className="sr-only">Color theme</span>
      <select
        className="rounded-md border border-gray-200 bg-white px-2 py-1.5 text-xs font-medium text-gray-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#861F41]"
        value={preference}
        onChange={event => selectTheme(parseThemePreference(event.target.value))}
      >
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
