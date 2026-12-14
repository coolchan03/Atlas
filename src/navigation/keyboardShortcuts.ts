/**
 * Keyboard shortcuts: one map from a key combination to an action id. The combination is normalised ('mod+k', 'shift+/'), so the
 * lookup does not depend on the order of modifiers. `mod` is Cmd on macOS-style keyboards and Ctrl elsewhere; the caller decides
 * which key counts as `mod` and passes it in as `metaOrCtrl`. Pure, so it is tested without a device.
 */

export type ShortcutAction =
  | 'openCommandPalette'
  | 'newChat'
  | 'newCodingChat'
  | 'searchChats'
  | 'openSettings'
  | 'showShortcuts'
  | 'goHome'
  | 'goChats'
  | 'goWorkspace'
  | 'goModels'
  | 'openDatabase'
  | 'openGitHub'
  | 'goBack';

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
  'mod+shift+n': 'newCodingChat',
  'mod+f': 'searchChats',
  'mod+,': 'openSettings',
  'mod+/': 'showShortcuts',
  'mod+1': 'goHome',
  'mod+2': 'goChats',
  'mod+3': 'goWorkspace',
  'mod+4': 'goModels',
  'mod+shift+d': 'openDatabase',
  'mod+shift+g': 'openGitHub',
  'alt+arrowleft': 'goBack',
};

/** What each shortcut does, in the words the shortcuts list shows. */
export const SHORTCUT_LABELS: Readonly<Record<ShortcutAction, string>> = {
  openCommandPalette: 'Open the command list',
  newChat: 'New chat',
  newCodingChat: 'New coding chat',
  searchChats: 'Search everything',
  openSettings: 'Settings',
  showShortcuts: 'Show these shortcuts',
  goHome: 'Go to Home',
  goChats: 'Go to Chats',
  goWorkspace: 'Go to Workspace',
  goModels: 'Go to Models',
  openDatabase: 'Open Database',
  openGitHub: 'Open GitHub',
  goBack: 'Go back',
};

/** Keys that work only on one screen. Listed in the shortcuts list; each screen handles its own. */
export const SCREEN_SHORTCUTS: ReadonlyArray<{ screen: string; combo: string; label: string }> = [
  { screen: 'Chat', combo: 'enter', label: 'Send the message' },
  { screen: 'Chat', combo: 'shift+enter', label: 'New line in the message' },
  { screen: 'Chat', combo: 'mod+enter', label: 'Also sends the message' },
  { screen: 'Database', combo: 'mod+shift+a', label: 'Switch between SQL and Ask AI' },
  { screen: 'Database', combo: 'mod+enter', label: 'Run the query' },
  { screen: 'Anywhere', combo: 'escape', label: 'Close a list or window' },
];

/** A combo written for people: 'mod+shift+a' becomes 'Ctrl+Shift+A' (Cmd on a Mac keyboard). */
export function describeCombo(combo: string, mac = false): string {
  const names: Record<string, string> = { mod: mac ? 'Cmd' : 'Ctrl', alt: 'Alt', shift: 'Shift', enter: 'Enter', escape: 'Esc', arrowleft: 'Left arrow' };
  return combo.split('+').map((p) => names[p] ?? p.toUpperCase()).join('+');
}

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
