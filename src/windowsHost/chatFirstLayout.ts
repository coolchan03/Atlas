/** Whether the Windows app opens on a new chat. Kept apart from the layout so any screen can ask. */
import { currentTarget } from '../platform/featureSupport';
import { useDesktopLayout } from './desktopLayout';

/** The tab rail's style where the desktop sidebar is the navigation. */
export const HIDDEN_BAR = { display: 'none' as const };

/**
 * The Windows app with "Open on a new chat" on. Off by default: Atlantis opens on Home (or the tabs from last time), because tools,
 * documents and models work without a chat. The desktop sidebar is the navigation either way.
 */
export function useChatFirstDesktop(): boolean {
  const chatFirst = useDesktopLayout((s) => s.chatFirst);
  return chatFirst && currentTarget() === 'windows';
}
