/**
 * Smart follow for the roundtable transcript. Auto-scroll runs only while the reader is near the bottom
 * (within FOLLOW_THRESHOLD px) or after they choose Follow latest. Scrolling up pauses it, keeps their place
 * while new turns arrive, and counts the unseen turns for the Jump to latest button.
 * Pure state transitions so the rules are tested without a device.
 */
export const FOLLOW_THRESHOLD = 80;

export interface FollowState {
  following: boolean;
  pendingTurns: number;
  seenTurns: number;
  offsetY: number;
  contentHeight: number;
  viewportHeight: number;
}

export interface ScrollMetrics {
  offsetY: number;
  contentHeight: number;
  viewportHeight: number;
  turnCount: number;
}

export interface ContentMetrics {
  contentHeight: number;
  viewportHeight: number;
  turnCount: number;
}

export const initialFollowState = (): FollowState => ({
  following: true,
  pendingTurns: 0,
  seenTurns: 0,
  offsetY: 0,
  contentHeight: 0,
  viewportHeight: 0,
});

/** True when the visible window reaches the end, or is within FOLLOW_THRESHOLD of it. */
export function isNearBottom(offsetY: number, contentHeight: number, viewportHeight: number): boolean {
  if (contentHeight <= viewportHeight) return true;
  return contentHeight - (offsetY + viewportHeight) <= FOLLOW_THRESHOLD;
}

/** A scroll event: near the bottom resumes following; scrolling up pauses and marks current turns as seen. */
export function followOnScroll(state: FollowState, metrics: ScrollMetrics): FollowState {
  const near = isNearBottom(metrics.offsetY, metrics.contentHeight, metrics.viewportHeight);
  const base: FollowState = { ...state, offsetY: metrics.offsetY, contentHeight: metrics.contentHeight, viewportHeight: metrics.viewportHeight };
  if (near) return { ...base, following: true, pendingTurns: 0, seenTurns: metrics.turnCount };
  if (state.following) return { ...base, following: false, pendingTurns: 0, seenTurns: metrics.turnCount };
  return base;
}

/**
 * Content size changed. When following, scroll to the end. When paused, keep the reader's position and count
 * new turns; image loading at the same turn count does not add to the count.
 */
export function followOnContentSize(state: FollowState, metrics: ContentMetrics): { state: FollowState; scrollToEnd: boolean } {
  const base: FollowState = { ...state, contentHeight: metrics.contentHeight, viewportHeight: metrics.viewportHeight };
  if (state.following) {
    return { state: { ...base, pendingTurns: 0, seenTurns: metrics.turnCount }, scrollToEnd: true };
  }
  const pending = Math.max(0, metrics.turnCount - state.seenTurns);
  return { state: { ...base, pendingTurns: pending }, scrollToEnd: false };
}

/** Viewport size changed (rotation, fold or keyboard). Following keeps the end in view; paused keeps the place. */
export function followOnLayout(state: FollowState, viewportHeight: number): { state: FollowState; scrollToEnd: boolean } {
  return { state: { ...state, viewportHeight }, scrollToEnd: state.following };
}

/** Explicit choice: pay attention again to new turns, starting from the current turn count. */
export function jumpToLatest(state: FollowState, turnCount: number): FollowState {
  return { ...state, following: true, pendingTurns: 0, seenTurns: turnCount };
}

/** Explicit choice: stop following new turns at the current position. */
export function pauseFollow(state: FollowState, turnCount: number): FollowState {
  return { ...state, following: false, pendingTurns: 0, seenTurns: turnCount };
}

/** Label for the Jump to latest button, with the unseen turn count when there is one. */
export function jumpToLatestLabel(pendingTurns: number): string {
  if (pendingTurns <= 0) return 'Jump to latest';
  return pendingTurns === 1 ? 'Jump to latest (1 new)' : `Jump to latest (${pendingTurns} new)`;
}
