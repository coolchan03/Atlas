/**
 * Ctrl+Enter (Cmd+Enter on a Mac keyboard) in a box runs what the box is for. A touch keyboard sends no modifier, so nothing
 * changes on a phone. The handler belongs to the box, so it never runs a screen that is only sitting underneath.
 */
export const runKeyHandler = (run: () => void) => (e: { nativeEvent: unknown; preventDefault?: () => void }): void => {
  const key = e.nativeEvent as { key?: string; ctrlKey?: boolean; metaKey?: boolean; preventDefault?: () => void };
  if (key.key !== 'Enter' || !(key.ctrlKey || key.metaKey)) return;
  e.preventDefault?.();
  key.preventDefault?.();
  run();
};
