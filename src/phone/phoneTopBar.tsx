/**
 * The phone top bar on every main page (spec part 4): the Atlantis mark, the active agent and the emergency shortcut,
 * one tap away wherever the person is. The tab navigator puts it above each page on a phone, so no page has to remember
 * it. More draws its own bar, and Tools gets the bar titled Tools, because neither has a heading of its own; the other
 * pages keep their own heading and actions below the bar, so the bar shows Atlantis and nothing is said twice.
 */
import React, { createContext, useContext, type ComponentType } from 'react';
import type { Edge } from 'react-native-safe-area-context';
import type { NavItemId } from '../utils/navBar';
import { ShellTopBar } from '../shell/ShellTopBar';

/** Pages that draw the top bar themselves, with the page's name as its title. */
export const PAGES_WITH_OWN_TOP_BAR: ReadonlySet<NavItemId> = new Set<NavItemId>(['more']);

const header = () => <ShellTopBar />;
const toolsHeader = () => <ShellTopBar title="Tools" />;

/** Tab options that show the top bar above a page on a phone; nothing on a rail or sidebar, where the shell has its own. */
export function phoneTopBarOptions(id: NavItemId, phone: boolean): { headerShown?: boolean; header?: () => React.ReactNode } {
  if (!showsPhoneTopBar(id, phone)) return {};
  return { headerShown: true, header: id === 'tools' ? toolsHeader : header };
}

/** True when the tab navigator draws the top bar above this page. */
export function showsPhoneTopBar(id: NavItemId, phone: boolean): boolean {
  return phone && !PAGES_WITH_OWN_TOP_BAR.has(id);
}

const PhoneShell = createContext(false);
/** Set around the tab navigator: whether the shell is the phone one, with the top bar above each page. */
export const PhoneShellProvider = PhoneShell.Provider;
const UnderTopBar = createContext(false);

/**
 * The safe-area edges a main page keeps. Under the phone top bar the bar already sits below the status bar, so the page
 * keeps no top edge; otherwise the page would open with a second, empty status-bar gap above its title.
 */
export function usePageTopEdges(): Edge[] {
  return useContext(UnderTopBar) ? [] : ['top'];
}

/** A tab page that knows whether the phone top bar is above it. */
export function withPhoneTopBar<P extends object>(id: NavItemId, Page: ComponentType<P>): ComponentType<P> {
  const Wrapped = (props: P) => {
    const phone = useContext(PhoneShell);
    return <UnderTopBar.Provider value={showsPhoneTopBar(id, phone)}><Page {...props} /></UnderTopBar.Provider>;
  };
  Wrapped.displayName = `WithPhoneTopBar(${Page.displayName ?? Page.name ?? id})`;
  return Wrapped;
}
