import { Platform, useWindowDimensions } from 'react-native';

/**
 * Atlas window size classes (Material breakpoints, in dp). They follow the WINDOW, not
 * the device, so a phone in portrait stays compact, a Razr in landscape or a foldable's
 * inner screen becomes medium, and the 13.2" onn tablet is expanded in landscape (and in
 * portrait whenever its window is at least 840dp wide).
 */
export type LayoutClass = 'compact' | 'medium' | 'expanded';
const MEDIUM_MIN_WIDTH = 600;
const EXPANDED_MIN_WIDTH = 840;

export function layoutClassFor(width: number): LayoutClass {
  if (width >= EXPANDED_MIN_WIDTH) return 'expanded';
  if (width >= MEDIUM_MIN_WIDTH) return 'medium';
  return 'compact';
}

export type LayoutInfo = {
  layoutClass: LayoutClass;
  width: number;
  height: number;
  /** Side navigation rail instead of the bottom bar. */
  navigationRail: boolean;
  /** Room for two panes side by side (Projects | Agents, settings columns). */
  twoPane: boolean;
  /** A desktop-sized window in the browser or Windows app. */
  desktop: boolean;
};

/** The browser and Windows app on a big window: a wide, labelled sidebar and a wider content column, like a desktop website. Phones and tablets never get it. */
const DESKTOP_MIN_WIDTH = 1100;
// The web build reports Platform.OS as 'android' (the app is Android-first) and marks itself with the brand 'web'.
const isWebBuild = (): boolean => Platform.OS === 'web' || (Platform.constants as { Brand?: string } | undefined)?.Brand === 'web';
export const isDesktopWindow = (width: number): boolean => isWebBuild() && width >= DESKTOP_MIN_WIDTH;

export function layoutInfoFor(width: number, height: number): LayoutInfo {
  const layoutClass = layoutClassFor(width);
  return {
    layoutClass, width, height,
    navigationRail: layoutClass !== 'compact',
    twoPane: layoutClass === 'expanded',
    desktop: isDesktopWindow(width),
  };
}

export function useLayoutClass(): LayoutInfo {
  const { width, height } = useWindowDimensions();
  return layoutInfoFor(width, height);
}
