import { NAV_ITEMS, type NavItem } from '../utils/navBar';

/**
 * The tab the main navigator opens on.
 *
 * Saved preferences can be stale: the visible list may be empty, hold ids this build no longer offers, or hold only
 * shortcut tabs that have no page of their own. Pick the first visible tab (in the person's saved order) that has a
 * real page, then any tab with a page, so startup never lands on a blank shortcut page. The result is always a
 * registered tab route.
 */
export function initialMainTab(
  visible: readonly string[],
  hasPage: (id: string) => boolean,
  items: readonly NavItem[] = NAV_ITEMS,
): string {
  const byId = new Map<string, NavItem>(items.map((item) => [item.id, item]));
  const visibleItems = visible
    .map((id) => byId.get(id))
    .filter((item): item is NavItem => !!item);
  const pageVisible = visibleItems.find((item) => hasPage(item.id));
  const pageAny = items.find((item) => hasPage(item.id));
  return (pageVisible ?? pageAny ?? visibleItems[0] ?? items[0]).route;
}
