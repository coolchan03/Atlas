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

/** Windows at least this wide (dp) may show a second pane beside the chat or the document. Phones stay single-pane. */
export const TWO_PANE_MIN_WIDTH = 960;

/**
 * `trailingRatio` (two panes only) sizes the last pane as a share of the window, clamped so both panes keep
 * `DEFAULT_MIN_PANE_SIZE`. Without it the panes split evenly.
 */
export interface PaneRequest {
  /** Panes the screen would like to show. */
  count: PaneCount;
  /** Share of the window for the last pane when two panes are shown. */
  trailingRatio?: number;
}

export function planPanes(width: number, height: number, request: PaneRequest): PanePlan {
  const { count: requested, trailingRatio } = request;
  const axis: PaneAxis = width >= height ? 'row' : 'column';
  const length = Math.max(0, axis === 'row' ? width : height);
  const fits = Math.max(1, Math.floor(length / DEFAULT_MIN_PANE_SIZE));
  const count = Math.min(requested, fits, 3) as PaneCount;
  if (count === 2 && trailingRatio !== undefined) {
    const trailing = Math.round(Math.min(length - DEFAULT_MIN_PANE_SIZE, Math.max(DEFAULT_MIN_PANE_SIZE, length * trailingRatio)));
    return { axis, count, sizes: [length - trailing, trailing] };
  }
  const base = Math.floor(length / count);
  const sizes = Array.from({ length: count }, (_, i) => (i === count - 1 ? length - base * (count - 1) : base));
  return { axis, count, sizes };
}
