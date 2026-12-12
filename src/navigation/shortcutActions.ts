import { navigationRef } from '../utils/navigationRef';
import { startCodingChat } from '../chats/startCodingChat';
import { useCommandPaletteOpen } from './commandPaletteOpen';
import type { ShortcutAction } from './keyboardShortcuts';
import type { PaletteItem } from './commandPalette';

/** One handler per action. Shared by keyboard shortcuts and the command palette, so each action has one definition. */
export const ACTION_HANDLERS: Partial<Record<ShortcutAction, () => void>> = {
  openCommandPalette: () => useCommandPaletteOpen.getState().setOpen(true),
  newChat: () => navigationRef.navigate('Chat'),
  newCodingChat: () => { const id = startCodingChat(); navigationRef.navigate('Chat', id ? { conversationId: id } : undefined); },
  searchChats: () => navigationRef.navigate('Search'),
  openSettings: () => navigationRef.navigate('Main', { screen: 'SettingsTab' }),
};

/** Palette entries for the actions that have a handler. Ids are action ids. */
export const PALETTE_ITEMS: PaletteItem[] = [
  { id: 'newChat', label: 'New chat', kind: 'action', keywords: ['chat', 'conversation'] },
  { id: 'newCodingChat', label: 'New coding chat', kind: 'action', keywords: ['code', 'programming', 'chat'] },
  { id: 'searchChats', label: 'Search chats', kind: 'action', keywords: ['find', 'history'] },
  { id: 'openSettings', label: 'Settings', kind: 'screen', keywords: ['preferences'] },
];

/** Runs the handler for a palette entry. Unknown ids do nothing. */
export function runPaletteItem(id: string): void {
  const handler = ACTION_HANDLERS[id as ShortcutAction];
  if (handler && navigationRef.isReady()) handler();
}
