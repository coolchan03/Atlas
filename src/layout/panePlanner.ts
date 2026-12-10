/**
 * Two or three panes: plans how a window of a given size shows one, two or three panes. Wide windows put the panes side by side,
 * tall windows stack them. A pane never gets less than `minPaneSize` (in dp); when the window is too small for the requested count,
 * the planner drops panes instead of squeezing them. Pure, so it is tested without a device.
 */

export type PaneCount = 1 | 2 | 3;
export type PaneAxis = 'row' | 'column';

export interface PanePlan {
  axis: PaneAxis;
  /** Panes actually shown (may be fewer than requested). */
  count: PaneCount;
  /** Size of each shown pane in dp along the axis; they sum to the window size. */
  sizes: number[];
}

export const DEFAULT_MIN_PANE_SIZE = 320;

export function planPanes(width: number, height: number, requested: PaneCount): PanePlan {
  const axis: PaneAxis = width >= height ? 'row' : 'column';
  const length = Math.max(0, axis === 'row' ? width : height);
  const fits = Math.max(1, Math.floor(length / DEFAULT_MIN_PANE_SIZE));
  const count = Math.min(requested, fits, 3) as PaneCount;
  const base = Math.floor(length / count);
  const sizes = Array.from({ length: count }, (_, i) => (i === count - 1 ? length - base * (count - 1) : base));
  return { axis, count, sizes };
}
