/**
 * Responsive layout plan (audit H03): one pure function for narrow phones, half-open and unfolded foldables,
 * tablets, landscape, desktop windows, split-screen widths and the on-screen keyboard. It builds on the width
 * classes and the fold plan in tokens/shell instead of adding a second set of rules.
 */
import { BREAKPOINTS, SIZES, SPACING, widthClassFor, type WidthClass } from './tokens';
import { separatingFold, type FoldFeature } from './shell';

export interface ResponsiveInput {
  width: number;
  height: number;
  fold?: FoldFeature | null;
  keyboardVisible?: boolean;
  keyboardHeight?: number;
}

export type Posture = 'flat' | 'book' | 'tabletop';

export interface ResponsiveLayout {
  widthClass: WidthClass;
  posture: Posture;
  columns: 1 | 2 | 3;
  gutter: number;
  /** Width a single reading column should not pass, or null when the full pane may be used. */
  readableMax: number | null;
  /** Height taken by the on-screen keyboard, for scroll padding. */
  keyboardInset: number;
  /** True when the keyboard leaves too little height for side-by-side panes. */
  compactHeight: boolean;
}

function postureFor(fold: FoldFeature | undefined): Posture {
  if (fold?.state === 'halfOpened' && fold.orientation === 'horizontal') return 'tabletop';
  if (fold?.orientation === 'vertical' && fold.isSeparating) return 'book';
  return 'flat';
}

function columnsFor(width: number, posture: Posture, compactHeight: boolean): 1 | 2 | 3 {
  const widthClass = widthClassFor(width);
  if (posture === 'tabletop' || compactHeight) return 1;
  if (widthClass === 'extraLarge') return 3;
  if (widthClass === 'expanded' || widthClass === 'large') return 2;
  if (widthClass === 'medium' && posture === 'book' && width / 2 >= SIZES.minPane) return 2;
  return 1;
}

function gutterFor(compactHeight: boolean, widthClass: WidthClass): number {
  if (compactHeight) return SPACING.xs;
  return widthClass === 'compact' ? SPACING.md : SPACING.lg;
}

/** Plans columns and spacing for the current window, fold, and keyboard. Pure. */
export function planResponsiveLayout(input: ResponsiveInput): ResponsiveLayout {
  const width = Math.max(0, input.width);
  const widthClass = widthClassFor(width);
  const fold = separatingFold(input.fold ? [input.fold] : []);
  const posture = postureFor(fold);
  const keyboardInset = input.keyboardVisible ? Math.max(0, input.keyboardHeight ?? 0) : 0;
  const usableHeight = Math.max(0, input.height - keyboardInset);
  const compactHeight = input.keyboardVisible === true && usableHeight < 420;
  const columns = columnsFor(width, posture, compactHeight);
  const readableMax = columns === 1 && width > BREAKPOINTS.expanded ? SIZES.readableColumn : null;
  return { widthClass, posture, columns, gutter: gutterFor(compactHeight, widthClass), readableMax, keyboardInset, compactHeight };
}
