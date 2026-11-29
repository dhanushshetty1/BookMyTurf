import { useSyncExternalStore } from 'react';
import { Appearance } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as SystemUI from 'expo-system-ui';
import { applyScheme, colors, currentScheme, subscribeScheme, type Scheme } from './theme';

/** What the player picked in Profile: follow the phone, or always light / dark. */
export type ThemePreference = 'system' | 'light' | 'dark';

const KEY = 'turfarena.theme';
const PREFERENCES: ThemePreference[] = ['system', 'light', 'dark'];

const readPreference = (): ThemePreference => {
  try {
    const saved = SecureStore.getItem(KEY);
    return PREFERENCES.includes(saved as ThemePreference) ? (saved as ThemePreference) : 'system';
  } catch {
    return 'system';
  }
};

let preference: ThemePreference = readPreference();
const preferenceListeners = new Set<() => void>();

// The phone's own setting. A choice other than "system" is also handed to the OS
// (Appearance.setColorScheme) so alerts, pickers and the keyboard match the app.
let systemScheme: Scheme = Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
const effective = (): Scheme => (preference === 'system' ? systemScheme : preference);

Appearance.addChangeListener(({ colorScheme }) => {
  // While a manual choice is handed to the OS, this reports that choice, not the phone's.
  if (preference !== 'system') return;
  systemScheme = colorScheme === 'light' ? 'light' : 'dark';
  applyScheme(effective());
});

const syncNative = () => {
  try { Appearance.setColorScheme(preference === 'system' ? 'auto' : preference); } catch { /* older runtimes */ }
};

// The native root view shows behind screen transitions and the keyboard: keep it on the page colour.
const paintRoot = () => { SystemUI.setBackgroundColorAsync(colors.bg).catch(() => undefined); };
subscribeScheme(paintRoot);

// Paint the right theme before the first frame.
if (preference !== 'system') syncNative();
applyScheme(effective());
paintRoot();

/** Save and apply a theme choice. */
export function setThemePreference(next: ThemePreference): void {
  if (next === preference) return;
  if (next === 'system') {
    // Drop the override first so the OS reports the phone's own setting again.
    preference = next;
    syncNative();
    systemScheme = Appearance.getColorScheme() === 'light' ? 'light' : 'dark';
  } else {
    preference = next;
    syncNative();
  }
  applyScheme(effective());
  preferenceListeners.forEach((notify) => notify());
  SecureStore.setItemAsync(KEY, next).catch(() => undefined);
}

const subscribePreference = (notify: () => void) => {
  preferenceListeners.add(notify);
  return () => { preferenceListeners.delete(notify); };
};

/** The player's saved theme choice. */
export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribePreference, () => preference, () => preference);
}

/**
 * The current scheme. Call it in every component that paints with the theme (`colors`,
 * `type`, `createStyles` sheets) so the component redraws when the theme switches.
 */
export function useTheme() {
  const scheme = useSyncExternalStore(subscribeScheme, currentScheme, currentScheme);
  return { scheme, isDark: scheme === 'dark', colors };
}
