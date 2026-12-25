/**
 * Atlantis design system additions (audit H04): semantic status tones, density levels and shared type roles.
 *
 * Colour names here are theme keys, never fixed colours: the active palette, accent and imported themes still decide
 * what a tone looks like. Components read `toneFor(tone)` and pass the result to `useTheme().colors[key]`.
 */
import { SPACING, TYPOGRAPHY } from './tokens';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'error' | 'accent';

/** Theme colour key for each tone. Every value exists on ThemeColors (src/theme/palettes.ts). */
export const STATUS_TONE_KEYS = {
  neutral: 'textSecondary',
  info: 'info',
  success: 'success',
  warning: 'warning',
  error: 'error',
  accent: 'primary',
} as const satisfies Record<StatusTone, string>;

export const toneColorKey = (tone: StatusTone): (typeof STATUS_TONE_KEYS)[StatusTone] => STATUS_TONE_KEYS[tone];

/** Density presets: how tight rows, cards and gaps sit. Compact suits long lists, spacious suits reading. */
export const DENSITY = {
  compact: { scale: 0.8, controlHeight: 36, rowGap: SPACING.xs, cardPadding: SPACING.sm },
  comfortable: { scale: 1, controlHeight: 44, rowGap: SPACING.sm, cardPadding: SPACING.md },
  spacious: { scale: 1.25, controlHeight: 52, rowGap: SPACING.md, cardPadding: SPACING.lg },
} as const;

export type DensityName = keyof typeof DENSITY;

/** Space for a step, adjusted for the chosen density. */
export function spacingFor(step: keyof typeof SPACING, density: DensityName = 'comfortable'): number {
  return Math.round(SPACING[step] * DENSITY[density].scale);
}

/** Named text roles, mapped to the existing type scale so screens share one vocabulary. */
export const TYPE_ROLES = {
  screenTitle: 'h1',
  sectionTitle: 'h2',
  cardTitle: 'h3',
  body: 'body',
  secondary: 'bodySmall',
  meta: 'meta',
  action: 'label',
  badge: 'labelSmall',
} as const satisfies Record<string, keyof typeof TYPOGRAPHY>;

export type TypeRole = keyof typeof TYPE_ROLES;
export const typeFor = (role: TypeRole) => TYPOGRAPHY[TYPE_ROLES[role]];

/** Restrained branding rules: the mark stays small and the accent colour is left to the person's theme. */
export const BRAND_RULES = {
  /** Largest size the Atlantis mark takes in a top bar or card header; About and onboarding may go larger. */
  maxHeaderMarkSize: 32,
  /** Only this many accent-coloured controls should appear in one row. */
  maxAccentControlsPerRow: 1,
  /** Decorative sea motifs are skipped when the person turns effects off or asks for reduced motion. */
  motifsNeedEffects: true,
} as const;
