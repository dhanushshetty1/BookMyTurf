import type { ImageStyle, TextStyle, ViewStyle } from 'react-native';

/**
 * "Floodlight" design system, derived from the splash card
 * (design/launch-splash/Beams.dc.html): night-pitch background, chalk text,
 * neon-lime action colour, turf green for brand surfaces, blaze orange only
 * for live/urgent signals, and a consistent −12° slant on tags and buttons.
 *
 * Two palettes with the same keys: dark (the original night pitch) and light
 * (the design/…/light folders: paper and white cards). In light, lime stays a fill with dark
 * text on it and never becomes text, so lime used as text or an icon is `accent`
 * (lime in dark, deep turf green in light) while `primary` is the lime fill.
 */
const dark = {
  // Brand
  primary: '#C6FF3D', // neon lime fill: primary actions, selection, key bars
  primaryDark: '#A6DB22', // pressed lime
  accent: '#C6FF3D', // lime as text, icons and outlines
  green: '#1B8A4B', // turf green: brand surfaces, secondary tape
  deep: '#12372A', // glow / elevated brand surface
  blaze: '#FF5A1F', // LIVE and urgent only

  // Surfaces (night pitch)
  bg: '#06140E',
  surface: '#0C1F17',
  surfaceHigh: '#132A20',
  chrome: '#081A12', // tab bar / fixed footers
  border: '#1F3B2E',
  mint: 'rgba(198,255,61,0.09)', // lime-tinted surface for icons/highlights
  primaryLine: 'rgba(198,255,61,0.4)', // lime outline for selected / highlighted surfaces

  // Text
  ink: '#F4F7F2', // chalk
  inkSoft: '#C3D1C8',
  muted: '#7F9A8D',
  onAccent: '#06140E', // text on lime

  // Status
  danger: '#FF6B5A',
  dangerBg: 'rgba(255,107,90,0.13)',
  dangerLine: 'rgba(255,107,90,0.4)',
  dangerFill: '#FF6B5A', // coral fill with night text on it (wicket chips, OUT)
  warning: '#FFB547',
  warningBg: 'rgba(255,181,71,0.13)',
  info: '#7DB4FF',
  infoBg: 'rgba(125,180,255,0.13)',

  white: '#FFFFFF',
  overlay: 'rgba(2,8,5,0.72)',
  scrim: 'rgba(6,20,14,0.6)', // fades over photos (always night: chalk text sits on it)

  // Lines, fades and helpers
  outline: 'rgba(244,247,242,0.28)', // secondary button outline
  iconRing: 'rgba(244,247,242,0.16)', // icon button ring
  hairline: 'rgba(31,59,46,0.6)', // table rows, chart grid
  faint: 'rgba(244,247,242,0.3)', // quiet bar segments
  neutralBg: 'rgba(244,247,242,0.08)',
  placeholder: '#5F7A6E',
  inputFocusBg: '#15301F',
  warningLine: 'rgba(255,181,71,0.5)',
  infoLine: 'rgba(125,180,255,0.5)',
  surfaceFade: 'rgba(12,31,23,0.97)', // photo fading into a card
  bgFade: 'rgba(6,20,14,0.8)', // photo fading into the page
  heroEnd: '#06140E', // bottom of a full-width hero photo
  photoChip: 'rgba(6,20,14,0.75)', // chip sitting on a photo
  // Text on photos sits on a night scrim in both themes, so it is always chalk.
  onPhoto: '#F4F7F2',
  onPhotoSoft: 'rgba(244,247,242,0.8)',
  onPhotoAccent: '#C6FF3D',
  iconBg: 'rgba(6,20,14,0.6)', // icon buttons (also over photos)
  fieldBg: '#132A20', // text inputs
};

export type Palette = typeof dark;

/** Light: paper background, white cards, night ink; README in design/match-moments/light. */
const light: Palette = {
  primary: '#C6FF3D',
  primaryDark: '#B2EA2A',
  accent: '#0F6B3A', // deep turf green: readable on paper and white
  green: '#1B8A4B',
  deep: '#E3F7C4', // pale mint brand surface
  blaze: '#FF5A1F',

  bg: '#F4F7F2', // paper
  surface: '#FFFFFF', // card
  surfaceHigh: '#EFF3ED',
  chrome: '#FFFFFF',
  border: '#DCE4DE',
  mint: '#EEFFC2',
  primaryLine: 'rgba(27,138,75,0.45)',

  ink: '#06140E',
  inkSoft: '#33463D',
  muted: '#5C7066',
  onAccent: '#06140E',

  danger: '#D9412F', // coral darkened for text on white
  dangerBg: 'rgba(255,107,90,0.14)',
  dangerLine: 'rgba(217,65,47,0.4)',
  dangerFill: '#FF6B5A',
  warning: '#A8640A',
  warningBg: 'rgba(255,181,71,0.2)',
  info: '#2F6FD0',
  infoBg: 'rgba(47,111,208,0.1)',

  white: '#FFFFFF',
  overlay: 'rgba(6,20,14,0.45)',
  scrim: 'rgba(6,20,14,0.6)',

  outline: 'rgba(6,20,14,0.24)',
  iconRing: 'rgba(6,20,14,0.1)',
  hairline: 'rgba(6,20,14,0.07)',
  faint: 'rgba(6,20,14,0.16)',
  neutralBg: 'rgba(6,20,14,0.06)',
  placeholder: '#8A9A92',
  inputFocusBg: '#FFFFFF',
  warningLine: 'rgba(168,100,10,0.35)',
  infoLine: 'rgba(47,111,208,0.35)',
  surfaceFade: 'rgba(6,20,14,0.86)', // photos keep a night scrim in light too
  bgFade: 'rgba(6,20,14,0.62)', // light keeps a night scrim on photos
  heroEnd: 'rgba(6,20,14,0.86)',
  photoChip: 'rgba(6,20,14,0.7)',
  onPhoto: '#F4F7F2',
  onPhotoSoft: 'rgba(244,247,242,0.8)',
  onPhotoAccent: '#C6FF3D',
  iconBg: 'rgba(255,255,255,0.94)',
  fieldBg: '#FFFFFF',
};

export type Scheme = 'dark' | 'light';
export const palettes: Record<Scheme, Palette> = { dark, light };

/**
 * The current palette. It is one live object: switching the theme rewrites its values in
 * place, so read it while rendering (or inside `createStyles`), never copy a value into a
 * module-level constant. Components that paint with it call `useTheme()` so they redraw.
 */
export const colors: Palette = { ...dark };

export const SLANT = '-12deg';

/**
 * Text inside fixed-size boxes (keypads, ball chips, number columns) still grows with the
 * phone's font setting, but only this far, so it never spills out of its box.
 */
export const DENSE_FONT_SCALE = 1.3;

export const fonts = {
  display: 'Anton_400Regular',
  condensed: 'BarlowCondensed_700Bold',
  condensedItalic: 'BarlowCondensed_800ExtraBold_Italic',
  condensedBlack: 'BarlowCondensed_900Black_Italic',
  body: 'Barlow_400Regular',
  bodyMedium: 'Barlow_500Medium',
  bodySemi: 'Barlow_600SemiBold',
  bodyBold: 'Barlow_700Bold',
};

export const radius = { sm: 6, md: 10, lg: 16, xl: 22, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

type Shadow = { shadowColor: string; shadowOpacity: number; shadowRadius: number; shadowOffset: { width: number; height: number }; elevation: number };

/** Dark: a deep drop shadow. Light: a soft one, as on the light designs' cards. */
const SHADOWS: Record<Scheme, Shadow> = {
  dark: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 8 }, elevation: 4 },
  light: { shadowColor: '#06140E', shadowOpacity: 0.1, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
};
/** Soft lime halo for the one primary action on a screen; a quiet green lift in light. */
const GLOWS: Record<Scheme, Shadow> = {
  dark: { shadowColor: dark.primary, shadowOpacity: 0.28, shadowRadius: 12, shadowOffset: { width: 0, height: 0 }, elevation: 6 },
  light: { shadowColor: '#1B8A4B', shadowOpacity: 0.22, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
};
// Shadows are handed to components as style objects, which React Native freezes in
// development, so a theme switch swaps in new objects instead of editing these.
export let shadow: Shadow = { ...SHADOWS.dark };
export let glow: Shadow = { ...GLOWS.dark };

/**
 * Anton's natural line box is 1.505em (ascent 1.176 + descent 0.329) but its caps
 * are only 0.86em tall. Never give Anton a lineHeight below its natural box: iOS
 * slices the tops off the glyphs. To stack Anton lines tightly, keep the natural
 * line height and pull neighbours in with these negative outer margins instead.
 */
export const antonTrim = (size: number) => ({ marginTop: -0.24 * size, marginBottom: -0.26 * size });

/**
 * Anton set with a CSS line-height (designs use 0.86–0.95 for big headlines): React Native
 * lays the font out at its full 1.505 em line (ascent 1.176 + descent 0.329), so trim the
 * difference off both sides. Pair with `includeFontPadding: false` on Android.
 */
export const antonLine = (size: number, lineHeight: number) => {
  const trim = ((lineHeight - 1.505) / 2) * size;
  return { fontSize: size, marginTop: trim, marginBottom: trim };
};

const buildType = (c: Palette) => ({
  eyebrow: { fontFamily: fonts.condensed, fontSize: 13, letterSpacing: 2.6, textTransform: 'uppercase' as const, color: c.accent },
  display: { fontFamily: fonts.display, fontSize: 40, letterSpacing: 0.6, textTransform: 'uppercase' as const, color: c.ink },
  h1: { fontFamily: fonts.display, fontSize: 32, letterSpacing: 0.5, textTransform: 'uppercase' as const, color: c.ink },
  h2: { fontFamily: fonts.display, fontSize: 23, letterSpacing: 0.4, textTransform: 'uppercase' as const, color: c.ink },
  h3: { fontFamily: fonts.bodyBold, fontSize: 16, lineHeight: 21, color: c.ink },
  label: { fontFamily: fonts.condensed, fontSize: 13, letterSpacing: 1.4, textTransform: 'uppercase' as const, color: c.muted },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: c.inkSoft },
  small: { fontFamily: fonts.bodyMedium, fontSize: 13, lineHeight: 18, color: c.muted },
  number: { fontFamily: fonts.display, fontSize: 22, letterSpacing: 0.4, color: c.ink },
});

/** Text styles; live like `colors`. */
export const type = buildType(colors);

// ── Switching theme ─────────────────────────────────────────────────────────────

let scheme: Scheme = 'dark';
const listeners = new Set<() => void>();

export const currentScheme = (): Scheme => scheme;

/** Repaint the live palette, text styles and shadows for `next`, then tell `useTheme` users. */
export function applyScheme(next: Scheme): void {
  if (next === scheme) return;
  scheme = next;
  Object.assign(colors, palettes[next]);
  Object.assign(type, buildType(colors));
  shadow = { ...SHADOWS[next] };
  glow = { ...GLOWS[next] };
  listeners.forEach((notify) => notify());
}

export const subscribeScheme = (notify: () => void) => {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
};

/**
 * A lookup table built from the theme (ball colours, button variants…): `factory` runs once
 * per scheme, the first time the table is read in that scheme, so `TABLE[key]` always holds
 * the current colours. Read it while rendering.
 */
export function themed<T extends object>(factory: () => T): T {
  const tables: Partial<Record<Scheme, T>> = {};
  const table = () => (tables[scheme] ??= factory());
  return new Proxy({} as T, {
    get: (_, key) => table()[key as keyof T],
    has: (_, key) => key in table(),
    ownKeys: () => Reflect.ownKeys(table()),
    getOwnPropertyDescriptor: (_, key) => Reflect.getOwnPropertyDescriptor(table(), key),
  });
}

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

/**
 * A style sheet built from the theme, like `StyleSheet.create` but per scheme (see `themed`),
 * so `styles.row` always carries the current colours. Read styles while rendering.
 */
export const createStyles = <T extends NamedStyles<T>>(factory: () => T): T => themed(factory);
