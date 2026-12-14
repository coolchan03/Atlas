/** When the Windows app shows its chat list, and when chat first is on. Kept apart from the layout so any screen can ask. */
import { useWindowDimensions } from 'react-native';
import { currentTarget } from '../platform/featureSupport';
import { useDesktopLayout } from './desktopLayout';

/** A window at least this wide has room for the chat list beside the tab rail and the screen. */
export const DESKTOP_SIDEBAR_MIN_WIDTH = 1100;

/** The chat list shows only in the Windows app, and only when the window is wide enough. */
export const showsDesktopSidebar = (target: string, width: number): boolean =>
  target === 'windows' && width >= DESKTOP_SIDEBAR_MIN_WIDTH;

/** The tab rail's style when the chat list is the navigation. */
export const HIDDEN_BAR = { display: 'none' as const };

/** The Windows app on a wide window with chat first on: it opens on a chat and the chat list replaces the tab rail. */
export function useChatFirstDesktop(): boolean {
  const { width } = useWindowDimensions();
  const chatFirst = useDesktopLayout((s) => s.chatFirst);
  return chatFirst && showsDesktopSidebar(currentTarget(), width);
}
