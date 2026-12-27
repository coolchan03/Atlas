/**
 * The phone top bar on every main page (spec part 4): the Atlantis mark, the active agent and the emergency shortcut,
 * one tap away wherever the person is. The tab navigator puts it above each page on a phone, so no page has to remember
 * it. More draws its own bar, and Tools gets the bar titled Tools, because neither has a heading of its own; the other
 * pages keep their own heading and actions below the bar, so the bar shows Atlantis and nothing is said twice.
 */
import React from 'react';
import type { NavItemId } from '../utils/navBar';
import { ShellTopBar } from '../shell/ShellTopBar';

/** Pages that draw the top bar themselves: More, and the main pages whose header puts Atlantis, the page name and its actions on one row. */
export const PAGES_WITH_OWN_TOP_BAR: ReadonlySet<NavItemId> = new Set<NavItemId>(['more', 'home', 'chats', 'workspace']);

const header = () => <ShellTopBar />;
const toolsHeader = () => <ShellTopBar title="Tools" />;

/** Tab options that show the top bar above a page on a phone; nothing on a rail or sidebar, where the shell has its own. */
export function phoneTopBarOptions(id: NavItemId, phone: boolean): { headerShown?: boolean; header?: () => React.ReactNode } {
  if (!phone || PAGES_WITH_OWN_TOP_BAR.has(id)) return {};
  return { headerShown: true, header: id === 'tools' ? toolsHeader : header };
}
