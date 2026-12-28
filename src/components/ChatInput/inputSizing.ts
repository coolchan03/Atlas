/** One-line to scrollable composer height: grows with the content, then stops at the max and scrolls. */
export const MIN_COMPOSER_INPUT_HEIGHT = 36;
export const MAX_COMPOSER_INPUT_HEIGHT = 150;

export function composerInputHeight(contentHeight: number): number {
  if (!Number.isFinite(contentHeight) || contentHeight <= 0) return MIN_COMPOSER_INPUT_HEIGHT;
  return Math.max(MIN_COMPOSER_INPUT_HEIGHT, Math.min(MAX_COMPOSER_INPUT_HEIGHT, Math.round(contentHeight)));
}
