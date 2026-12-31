/**
 * Named colours for the places that need a fixed hue instead of a theme colour (spec addendum part 13): tool tiles,
 * chart series, game pieces, the night-vision red of the field tools and text on a coloured fill. Screens import these
 * names, never a hex value, so every colour in the app is defined in src/theme or here. scripts/tokens/no-raw-colors.cjs
 * keeps it that way.
 */
/** Fixed white text on fixed dark hues. For text on a theme primary fill, use `colors.onPrimary` from useTheme(). */
export const ON_COLOR = '#FFFFFF';

/** Fixed hues by family and weight (Tailwind-style weights so a designer can read them). */
export const HUE = {
  black: '#000000',
  gray900: '#111111', gray800: '#333333', gray700: '#4B5563', slate600: '#475569', gray650: '#6B6B6B', gray500: '#6B7280',
  gray450: '#777777', gray400: '#888888', gray350: '#9A9A9A', gray300: '#CCCCCC', slate300: '#CBD5E1', gray200: '#E5E7EB',
  slate900: '#0F172A', ash: '#55555580',
  red400: '#F87171', red600: '#DC2626', red700: '#B91C1C', red600Soft: '#DC262633',
  orange600: '#EA580C', orange700: '#C2410C', orange800: '#9A3412',
  amber400: '#FBBF24', amber500: '#F59E0B', amber600: '#D97706', amber700: '#B45309', amber800: '#92400E',
  yellow600: '#CA8A04', yellow600Soft: '#CA8A0433', gold: '#D4A017', brass: '#B78A26',
  lime600: '#65A30D', lime700: '#4D7C0F', lime800: '#3F6212',
  green500: '#22C55E', green500Soft: '#22C55E44', green600: '#16A34A', green600Soft: '#16A34A33', green700: '#15803D',
  fern: '#16834B', leaf: '#299662', moss: '#3A9D5D',
  emerald200: '#A7F3D0', emerald400: '#34D399', emerald500: '#10B981', emerald600: '#059669', emerald700: '#047857', emerald800: '#065F46',
  teal600: '#0D9488', teal700: '#0F766E', cyan600: '#0891B2', cyan700: '#0E7490', sky700: '#0369A1',
  blue600: '#2563EB', blue700: '#1D4ED8', blue900: '#1E3A8A',
  indigo500: '#6366F1', indigo700: '#4338CA', violet500: '#8B5CF6', violet600: '#7C3AED', violet700: '#6D28D9', pink600: '#DB2777',
  cyan400: '#22D3EE', violet400: '#A78BFA', slate500: '#64748B', violet500Soft: '#8B5CF620', amberSoft: '#FF990025', indigo500Soft: '#6366F140',
  white: '#FFFFFF',
} as const;

/**
 * Chart series, in a fixed order, checked for colour-blind readers in both modes: blue, orange, aqua, yellow, magenta, green,
 * violet, red. Light marks that sit low against white are always labelled with their value.
 */
export const CHART_SERIES = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
};

/** The night-vision red used by the field tools when Night mode is on: no blue or green light, so eyes stay dark-adapted. */
export const NIGHT = {
  background: '#1A0000', deep: '#1E0202', bar: '#2A0000', panel: '#3A0A0A', raised: '#5A0E0E',
  accent: '#FF3B3B', text: '#FFB4B4', textMuted: '#E89A9A', wash: 'rgba(120,0,0,0.45)',
} as const;

/** The Atlantis brand navy and silver, for the few places drawn outside the theme (the mark, the splash). */
export const BRAND_HUES = { navy: '#0C1B32', navyLight: '#1E3A5F', silver: '#E6ECF2' } as const;

/** Frutiger Aero decorative hues for the glassy weather motifs drawn at the screen edges. */
export const AERO_HUES = {
  sky: '#7CC9FF', ice: '#A9DEFF', blue: '#3A9BFF', deepBlue: '#2A6FD6', pink: '#FFD6F0', teal: '#6BE0E8',
} as const;

/** A black scrim over content (modal backdrops, image captions), by opacity. */
export function scrim(opacity: number): string {
  return `rgba(0,0,0,${opacity})`;
}

/** A white glaze over a coloured fill, by opacity. */
export function glaze(opacity: number): string {
  return `rgba(255,255,255,${opacity})`;
}

/** A green tint (success panels), by opacity. */
export function greenWash(opacity: number): string {
  return `rgba(22,163,74,${opacity})`;
}
