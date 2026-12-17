/**
 * Phone layout: true when the shell shows the bottom navigation (a compact touch window: a phone, or a foldable's cover
 * screen). Screens use it to change styles and which controls are shown, never to swap one screen for another, so a fold
 * or rotation keeps drafts and scroll positions (docs/design/ATLANTIS_DESIGN_SYSTEM.md).
 */
import { useMemo } from 'react';
import { useAppStore } from '../stores/appStore';
import { useShell } from '../design/useShell';
import { resolveShellNav, type NavItemId } from '../utils/navBar';

export function usePhone(): boolean {
  return useShell().nav === 'bottom';
}

/** The bottom bar items shown right now (the person's own arrangement when they made one). */
export function useBarItems(): NavItemId[] {
  const navBar = useAppStore((s) => s.settings?.navBar);
  const { destinations } = useShell();
  return useMemo(() => resolveShellNav(navBar, destinations).visible, [navBar, destinations]);
}
