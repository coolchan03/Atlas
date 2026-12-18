import { Platform } from 'react-native';

export interface ComposerKey {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  isComposing?: boolean;
}

/**
 * On a keyboard (the Windows app): Enter or Ctrl+Enter sends, Shift+Enter starts a new line. Phones keep Enter as a new line,
 * because their send button is the way to send. Typing with an input method (isComposing) never sends.
 */
export function sendsOnKey(e: ComposerKey, os: string = Platform.OS): boolean {
  if (os !== 'web' || e.key !== 'Enter' || e.isComposing) return false;
  return !e.shiftKey && !e.altKey;
}

/** The composer's key handler: sends on Enter where `sendsOnKey` says so, and stops the new line being typed. */
export const composerKeyHandler = (send: () => void) => (e: { nativeEvent: unknown; preventDefault?: () => void }): void => {
  if (!sendsOnKey(e.nativeEvent as ComposerKey)) return;
  // The browser's own key event is what inserts the new line, so it is stopped too; the wrapper's call alone does not stop it.
  e.preventDefault?.();
  (e.nativeEvent as { preventDefault?: () => void }).preventDefault?.();
  send();
};
