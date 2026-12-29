/**
 * Shared visual-system rules for desktop and phone surfaces (Street Advisory release, section 1).
 *
 * 8-point rhythm: screen margins, sections, cards, panels and standard controls use multiples of 8
 * (SPACE.x1 = 8, x2 = 16, x3 = 24, x4 = 32, x5 = 40). Intentional exceptions, kept small and local:
 * - dense rows, tab strips and icon/text gaps may use 4 px to stay compact;
 * - minimum control height comes from SIZES.pointerTarget (32 px) or SIZES.touchTarget (48 px);
 * - a 1 px border or divider line is not part of the rhythm.
 *
 * Numbers that line up in columns or change in place (counts, dates, money, percentages, timers) use
 * TABULAR_NUMS so the digits keep the same width. Short headings and compact labels can use a small
 * negative letterSpacing from TYPOGRAPHY; body copy keeps its normal spacing.
 */
import { BREAKPOINTS, SIZES } from './tokens';

/** 8-point spacing scale for desktop shells and shared surfaces. */
export const SPACE = { x1: 8, x2: 16, x3: 24, x4: 32, x5: 40 } as const;

/** Tabular numerals for aligned metrics, counts, dates and money. */
export const TABULAR_NUMS = { fontVariant: ['tabular-nums'] as ('tabular-nums')[] };

/** Compact controls and dense rows may use this 4 px gap without breaking the 8-point rhythm. */
export const DENSE_GAP = 4;

/** Number of bento columns for the desktop dashboard at a window width. Phone stays single-column. */
export function desktopBentoColumns(width: number): 1 | 2 | 3 {
  if (width >= BREAKPOINTS.extraLarge) return 3;
  if (width >= BREAKPOINTS.large) return 2;
  return 1;
}

/** Width style for one bento cell in a flex-wrap grid with 16 px gaps. */
export function bentoCellBasis(columns: 1 | 2 | 3): { flexGrow: number; flexBasis: '100%' | '46%' | '30%' } {
  if (columns === 3) return { flexGrow: 1, flexBasis: '30%' };
  if (columns === 2) return { flexGrow: 1, flexBasis: '46%' };
  return { flexGrow: 1, flexBasis: '100%' };
}

/** Keyboard resize step (multiple of 8) for a pane divider. */
export const DIVIDER_KEY_STEP = SPACE.x2;

/** New pane width after a keyboard step. `direction` is -1 (left/up) or 1 (right/down). */
export function stepPaneWidth(width: number, direction: -1 | 1, invert = false): number {
  return Math.round(width + (invert ? -direction : direction) * DIVIDER_KEY_STEP);
}

/** Minimum row height for dense desktop list rows and controls. */
export const DENSE_ROW_MIN_HEIGHT = SIZES.pointerTarget;
