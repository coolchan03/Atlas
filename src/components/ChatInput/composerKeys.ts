import { currentTarget } from '../../platform/featureSupport';

export interface ComposerKey {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  isComposing?: boolean;
}

/**
 * The keyboard layout the app is running on. The web build's Platform.OS shim reports 'android' so native modules keep
 * their Android paths; a real browser or the Windows shell is found from the document or the desktop bridge instead.
 */
function keyboardTarget(): string {
  if (currentTarget() === 'windows') return 'windows';
  return typeof (globalThis as { document?: unknown }).document !== 'undefined' ? 'web' : 'android';
}

/**
 * On a keyboard (the Windows app or a browser): Enter or Ctrl+Enter sends, Shift+Enter starts a new line. Phones keep
 * Enter as a new line, because their send button is the way to send. Typing with an input method (isComposing) never sends.
 */
export function sendsOnKey(e: ComposerKey, os: string = keyboardTarget()): boolean {
  if ((os !== 'web' && os !== 'windows') || e.key !== 'Enter' || e.isComposing) return false;
  return !e.shiftKey && !e.altKey;
}

/**
 * The composer's key handler: sends on Enter where `sendsOnKey` says so, and stops the new line being typed. On a keyboard,
 * Up recalls the last message (the caller decides whether the box is empty enough for that), and Tab finishes a "/command".
 */
export const composerKeyHandler = (send: () => void, recall?: () => void, complete?: () => boolean) => (e: { nativeEvent: unknown; preventDefault?: () => void }): void => {
  const key = e.nativeEvent as ComposerKey;
  if (recall && key.key === 'ArrowUp' && keyboardTarget() !== 'android') recall();
  if (key.key === 'Tab' && !key.shiftKey && keyboardTarget() !== 'android' && complete?.()) {
    e.preventDefault?.();
    (e.nativeEvent as { preventDefault?: () => void }).preventDefault?.();
    return;
  }
  if (!sendsOnKey(key)) return;
  // The browser's own key event is what inserts the new line, so it is stopped too; the wrapper's call alone does not stop it.
  e.preventDefault?.();
  (e.nativeEvent as { preventDefault?: () => void }).preventDefault?.();
  send();
};
