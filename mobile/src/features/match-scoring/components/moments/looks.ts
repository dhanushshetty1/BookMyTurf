// Colours and type for each match-moment card, from the designs (mobile/design/match-moments,
// and its light/ folder for the light theme). Dark text sits on every bright card in both.
import { currentScheme, themed } from '../../../../components/ui/theme';
import type { MomentKind } from '../../moments';

/** Design artboard of one card; the app scales it to the score card. */
export const CARD_W = 358;
export const CARD_H = 200;

const NIGHT = '#06140E';
const LIME = '#C6FF3D';
const CHALK = '#F4F7F2';
const TURF = '#1B8A4B';
const DEEP_TURF = '#0F6B3A'; // green text on light cards
const CORAL = '#FF6B5A';
const BLAZE = '#FF5A1F';

export interface Look {
  /** Card background; a pair is a 102° gradient. */
  bg: string | readonly [string, string];
  /** Hairline round a light card on the light page. */
  border?: string;
  kicker: string;
  headline: string;
  /** Lime halo behind the headline (century, dark only). */
  glow?: boolean;
  headlineSize: number;
  /** The two stacked words beside a milestone number. */
  beside: string;
  detail: string;
  /** FREE HIT tag and bottom strip: [background, text]. */
  tag: readonly [string, string];
  strip: readonly [string, string];
  /** Wickets shake as the headline lands. */
  shake: boolean;
}

/** Colours of the artwork behind the text (MomentArt). */
export interface ArtColors {
  night: string;
  /** FOUR frame: outline (and the outlined 4) and fill. */
  fourLine: string;
  fourFill: string;
  /** NO BALL chevrons. */
  chevron: string;
  /** Slanted stripes, in wipe order. */
  fifty: string;
  century: readonly [string, string];
  partnership: readonly [string, string];
  bigScore: string;
  /** CENTURY radial glow: [colour, opacity] from the centre out. */
  centuryGlow: readonly (readonly [string, number])[];
}

const ON_BRIGHT = { kicker: NIGHT, headline: NIGHT, beside: NIGHT, detail: NIGHT, tag: [NIGHT, LIME], strip: [NIGHT, LIME] } as const;
const ON_NIGHT = { tag: [LIME, NIGHT], strip: [LIME, NIGHT] } as const;
// Bright cards (six, wickets, hat-trick) are the same in both themes.
const BRIGHT = {
  six: { ...ON_BRIGHT, bg: LIME, headlineSize: 104, shake: false },
  wicket: { ...ON_BRIGHT, bg: CORAL, headlineSize: 104, shake: true },
  bowled: { ...ON_BRIGHT, bg: CORAL, headlineSize: 84, shake: true },
  hatTrick: { ...ON_BRIGHT, bg: BLAZE, headlineSize: 72, shake: true },
} as const;

const DARK: Record<MomentKind, Look> = {
  ...BRIGHT,
  four: { ...ON_NIGHT, bg: NIGHT, kicker: 'rgba(244,247,242,0.7)', headline: LIME, beside: CHALK, detail: CHALK, headlineSize: 100, shake: false },
  noBall: { ...ON_NIGHT, bg: NIGHT, kicker: LIME, headline: CHALK, beside: CHALK, detail: CHALK, headlineSize: 72, shake: false },
  fifty: { ...ON_BRIGHT, bg: [TURF, '#12372A'], kicker: 'rgba(244,247,242,0.75)', headline: LIME, beside: CHALK, detail: CHALK, headlineSize: 100, shake: false },
  century: { ...ON_NIGHT, bg: NIGHT, kicker: LIME, headline: LIME, glow: true, beside: CHALK, detail: CHALK, headlineSize: 100, shake: false },
  bigScore: { ...ON_NIGHT, bg: NIGHT, kicker: LIME, headline: NIGHT, beside: NIGHT, detail: CHALK, headlineSize: 96, shake: false },
  partnership: { ...ON_BRIGHT, bg: [TURF, '#12372A'], kicker: 'rgba(244,247,242,0.75)', headline: LIME, beside: CHALK, detail: CHALK, headlineSize: 100, shake: false },
};

// Light: night cards become white and turf-green cards a pale mint, both with a hairline;
// lime stays a fill and green text is the deep turf green.
const LIGHT_EDGE = 'rgba(6,20,14,0.10)';
const MINT: readonly [string, string] = ['#D9F5A6', '#F2F9E6'];
const LIGHT: Record<MomentKind, Look> = {
  ...BRIGHT,
  four: { ...ON_NIGHT, bg: '#FFFFFF', border: LIGHT_EDGE, kicker: 'rgba(6,20,14,0.62)', headline: DEEP_TURF, beside: NIGHT, detail: NIGHT, headlineSize: 100, shake: false },
  noBall: { ...ON_NIGHT, bg: '#FFFFFF', border: LIGHT_EDGE, kicker: DEEP_TURF, headline: DEEP_TURF, beside: NIGHT, detail: NIGHT, headlineSize: 72, shake: false },
  fifty: { ...ON_BRIGHT, bg: MINT, border: LIGHT_EDGE, kicker: DEEP_TURF, headline: DEEP_TURF, headlineSize: 100, shake: false },
  century: { ...ON_NIGHT, bg: '#FFFFFF', border: LIGHT_EDGE, kicker: DEEP_TURF, headline: DEEP_TURF, beside: NIGHT, detail: NIGHT, headlineSize: 100, shake: false },
  bigScore: { ...ON_NIGHT, bg: '#FFFFFF', border: LIGHT_EDGE, kicker: DEEP_TURF, headline: NIGHT, beside: NIGHT, detail: NIGHT, headlineSize: 96, shake: false },
  partnership: { ...ON_BRIGHT, bg: MINT, border: LIGHT_EDGE, kicker: DEEP_TURF, headline: DEEP_TURF, headlineSize: 100, shake: false },
};

const DARK_ART: ArtColors = {
  night: NIGHT,
  fourLine: LIME,
  fourFill: 'rgba(198,255,61,0.09)',
  chevron: LIME,
  fifty: LIME,
  century: [LIME, LIME],
  partnership: [LIME, CHALK],
  bigScore: 'rgba(198,255,61,0.35)',
  centuryGlow: [[LIME, 0.22], [TURF, 0.18], [NIGHT, 0]],
};
const LIGHT_ART: ArtColors = {
  night: NIGHT,
  fourLine: TURF,
  fourFill: 'rgba(198,255,61,0.30)',
  chevron: TURF,
  fifty: TURF,
  century: [TURF, LIME],
  partnership: [TURF, NIGHT],
  bigScore: TURF,
  centuryGlow: [[LIME, 0.45], [LIME, 0.12], ['#FFFFFF', 0]],
};

/** The card looks for the current theme. */
export const LOOKS = themed<Record<MomentKind, Look>>(() => ({ ...(currentScheme() === 'light' ? LIGHT : DARK) }));
/** The artwork colours for the current theme. */
export const ART = themed<ArtColors>(() => ({ ...(currentScheme() === 'light' ? LIGHT_ART : DARK_ART) }));
