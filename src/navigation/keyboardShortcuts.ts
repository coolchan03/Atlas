/**
 * Keyboard shortcuts: one map from a key combination to an action id. The combination is normalised ('mod+k', 'shift+/'), so the
 * lookup does not depend on the order of modifiers. `mod` is Cmd on macOS-style keyboards and Ctrl elsewhere; the caller decides
 * which key counts as `mod` and passes it in as `metaOrCtrl`. Pure, so it is tested without a device.
 */

export type ShortcutAction =
  | 'openCommandPalette'
  | 'newChat'
  | 'searchChats'
  | 'openSettings'
  | 'focusComposer'
  | 'closeSheet';

export interface KeyEventLike {
  key: string;
  metaOrCtrl: boolean;
  shift?: boolean;
  alt?: boolean;
}

/** Shortcut string to action. Written in the normalised form produced by `normaliseCombo`. */
export const SHORTCUTS: Readonly<Record<string, ShortcutAction>> = {
  'mod+k': 'openCommandPalette',
  'mod+n': 'newChat',
  'mod+f': 'searchChats',
  'mod+,': 'openSettings',
  'mod+l': 'focusComposer',
  escape: 'closeSheet',
};

/** Builds the normalised combo for an event: modifiers in a fixed order (mod, alt, shift), then the key in lower case. */
export function normaliseCombo(event: KeyEventLike): string {
  const parts: string[] = [];
  if (event.metaOrCtrl) parts.push('mod');
  if (event.alt) parts.push('alt');
  if (event.shift) parts.push('shift');
  parts.push(event.key.toLocaleLowerCase());
  return parts.join('+');
}

/** The action for an event, or `null` when no shortcut is bound to it. */
export function resolveShortcut(event: KeyEventLike, map: Readonly<Record<string, ShortcutAction>> = SHORTCUTS): ShortcutAction | null {
  return map[normaliseCombo(event)] ?? null;
}
