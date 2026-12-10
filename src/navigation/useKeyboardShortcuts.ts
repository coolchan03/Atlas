import { useEffect } from 'react';
import { navigationRef } from '../utils/navigationRef';
import { resolveShortcut, type ShortcutAction } from './keyboardShortcuts';

/** Navigation for the actions that have a screen today. Unbound actions are ignored (see keyboardShortcuts.ts). */
const HANDLERS: Partial<Record<ShortcutAction, () => void>> = {
  newChat: () => navigationRef.navigate('Chat'),
  searchChats: () => navigationRef.navigate('Search'),
  openSettings: () => navigationRef.navigate('Main', { screen: 'SettingsTab' }),
};

/**
 * Listens for keyboard shortcuts on hosts that expose a DOM key event target (the web build, desktop
 * wrappers). Native phones have no global key listener, so this is a no-op there.
 */
interface KeyDownEvent {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  preventDefault: () => void;
}

export function useKeyboardShortcuts(enabled: boolean): void {
  useEffect(() => {
    const target = globalThis as unknown as {
      addEventListener?: (type: 'keydown', listener: (e: KeyDownEvent) => void) => void;
      removeEventListener?: (type: 'keydown', listener: (e: KeyDownEvent) => void) => void;
    };
    if (!enabled || typeof target.addEventListener !== 'function' || typeof target.removeEventListener !== 'function') return;
    const onKeyDown = (e: KeyDownEvent) => {
      const action = resolveShortcut({ key: e.key, metaOrCtrl: e.metaKey || e.ctrlKey, shift: e.shiftKey, alt: e.altKey });
      const handler = action ? HANDLERS[action] : undefined;
      if (!handler || !navigationRef.isReady()) return;
      e.preventDefault();
      handler();
    };
    target.addEventListener('keydown', onKeyDown);
    return () => target.removeEventListener?.('keydown', onKeyDown);
  }, [enabled]);
}
