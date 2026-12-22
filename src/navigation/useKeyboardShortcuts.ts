import { useEffect } from 'react';
import { navigationRef } from '../utils/navigationRef';
import { resolveShortcut } from './keyboardShortcuts';
import { ACTION_HANDLERS } from './shortcutActions';

interface KeyDownEvent {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  preventDefault: () => void;
  target?: ShortcutTarget | null;
}

export interface ShortcutTarget {
  tagName?: string;
  type?: string;
  isContentEditable?: boolean;
}

const NON_TEXT_INPUTS = new Set(['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file', 'image']);

/** True when a key press is going into a text box (where Alt+Left moves by word, not Back). */
export function isTextEntryTarget(target?: ShortcutTarget | null): boolean {
  if (!target) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName?.toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') return !NON_TEXT_INPUTS.has((target.type ?? '').toLowerCase());
  return false;
}

/** Shortcuts that must leave the key to the text box: Alt+Left is word-left while typing. */
export function shouldSkipShortcut(action: string | null, target?: ShortcutTarget | null): boolean {
  return action === 'goBack' && isTextEntryTarget(target);
}

/**
 * Listens for keyboard shortcuts on hosts that expose a DOM key event target (the web build, desktop
 * wrappers). Native phones have no global key listener, so this is a no-op there.
 */
export function useKeyboardShortcuts(enabled: boolean): void {
  useEffect(() => {
    const target = globalThis as unknown as {
      addEventListener?: (type: 'keydown', listener: (e: KeyDownEvent) => void) => void;
      removeEventListener?: (type: 'keydown', listener: (e: KeyDownEvent) => void) => void;
    };
    if (!enabled || typeof target.addEventListener !== 'function' || typeof target.removeEventListener !== 'function') return;
    const onKeyDown = (e: KeyDownEvent) => {
      const action = resolveShortcut({ key: e.key, metaOrCtrl: e.metaKey || e.ctrlKey, shift: e.shiftKey, alt: e.altKey });
      if (shouldSkipShortcut(action, e.target)) return;
      const handler = action ? ACTION_HANDLERS[action] : undefined;
      if (!handler || !navigationRef.isReady()) return;
      e.preventDefault();
      handler();
    };
    target.addEventListener('keydown', onKeyDown);
    return () => target.removeEventListener?.('keydown', onKeyDown);
  }, [enabled]);
}
