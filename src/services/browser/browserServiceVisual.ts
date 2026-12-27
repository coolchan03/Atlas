/** One-shot screenshot fallback click: consent, tap, and a truthful inconclusive result. */
import type { BrowserBridge, Confirm, PressReview } from './browserServiceShared';
import { blockedByHandoffMessage } from './browserServiceHandoff';
import type { PageElement } from './pageSnapshot';
import { VISUAL_UNAVAILABLE, type VisualPoint } from './browserVisual';

export interface VisualClickInput {
  bridge: BrowserBridge | null;
  el: PageElement;
  point: VisualPoint;
  name: string;
  currentUrl: string;
  /** True when this exact control and point were already tapped on this page. */
  alreadyTapped: boolean;
  review: (press: PressReview, confirm: Confirm) => Promise<boolean>;
  markTapped: () => void;
}

/** Always asks the person, taps once, and never claims that the tap was verified. */
export async function performVisualClick(input: VisualClickInput, confirm: Confirm): Promise<string> {
  const { bridge, el, point, name, currentUrl, alreadyTapped, review, markTapped } = input;
  if (!bridge) throw new Error('The browser is not open. Use browse_open with a web address to open it.');
  if (typeof bridge.tapAt !== 'function') throw new Error(VISUAL_UNAVAILABLE);
  const blocked = blockedByHandoffMessage();
  if (blocked) return blocked;
  if (alreadyTapped) {
    return 'This screenshot control was already tapped once. Read the page again with browse_read before trying another action.';
  }
  const reviewPress: PressReview = {
    id: el.id, el, action: 'click', sensitive: true, neverAuto: true,
    risk: `press ${name} at ${Math.round(point.x)},${Math.round(point.y)} using the screenshot fallback`,
  };
  if (!(await review(reviewPress, confirm))) return 'The person did not allow it. Nothing was pressed.';
  await bridge.tapAt(point.x, point.y);
  markTapped();
  return `Tapped ${name} using the screenshot fallback at (${Math.round(point.x)}, ${Math.round(point.y)}) on ${currentUrl || 'the page'}. The tap is not proof that the action worked. Call browse_read to check the page.`;
}
