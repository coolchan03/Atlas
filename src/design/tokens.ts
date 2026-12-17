/**
 * Atlantis design tokens: the one place for sizes, radii, elevation, motion, layers and breakpoints.
 *
 * Colour is NOT here: colours come from the active theme (useTheme().colors), so a person's palette, accent or imported
 * theme always wins and no component carries the Atlantis palette by hand. Spacing and the type scale already live in
 * constants (SPACING, TYPOGRAPHY) and are re-exported so screens import one module.
 *
 * Pure values, no React, so the rules are tested without a device.
 */
import { SPACING, TYPOGRAPHY } from '../constants';

export { SPACING, TYPOGRAPHY };

/**
 * Window width breakpoints in dp. They follow the WINDOW, never the device model: a phone in portrait is compact, a
 * foldable's inner screen or a phone in landscape is medium, a tablet is expanded, a desktop window is large.
 * compact and medium match useLayoutClass (Material window size classes) so both agree.
 */
export const BREAKPOINTS = {
  /** Below this: phone layout (bottom navigation, one pane). */
  medium: 600,
  /** Two panes side by side fit from here (tablet, unfolded foldable). */
  expanded: 840,
  /** Desktop-sized window: room for a sidebar, the workspace and an inspector. */
  large: 1200,
  /** A third contextual pane fits from here on a touch screen. */
  extraLarge: 1600,
} as const;

export type WidthClass = 'compact' | 'medium' | 'expanded' | 'large' | 'extraLarge';

export function widthClassFor(width: number): WidthClass {
  if (width >= BREAKPOINTS.extraLarge) return 'extraLarge';
  if (width >= BREAKPOINTS.large) return 'large';
  if (width >= BREAKPOINTS.expanded) return 'expanded';
  if (width >= BREAKPOINTS.medium) return 'medium';
  return 'compact';
}

/** Corner radii. Multiply by the skin's shape.radius (0 square, 1 as designed, 2 very round). */
export const RADII = {
  none: 0,
  xs: 4,
  sm: 6,
  md: 10,
  lg: 14,
  xl: 20,
  pill: 999,
} as const;

export const radius = (size: keyof typeof RADII, skinScale = 1): number =>
  size === 'pill' || size === 'none' ? RADII[size] : Math.round(RADII[size] * Math.max(0, skinScale));

/** Fixed component sizes in dp. */
export const SIZES = {
  /** Smallest touch target (WCAG 2.5.5 / Material 48dp; iOS 44pt). Touch screens use touchTarget, a mouse can use pointerTarget. */
  touchTarget: 48,
  pointerTarget: 32,
  icon: { sm: 16, md: 20, lg: 24, xl: 32 },
  /** Phone top bar and bottom navigation (without safe-area insets). */
  topBar: 56,
  bottomNav: 64,
  /** Navigation rail (icons with labels) and the expandable sidebar. */
  rail: 80,
  sidebar: { min: 180, default: 240, max: 480 },
  /** Inspector / third pane on the right. */
  inspector: { min: 280, default: 340, max: 560 },
  /** Desktop menu bar and tab strip. */
  menuBar: 30,
  tabStrip: 36,
  /** A pane never gets narrower than this; below it panes are dropped instead of squeezed. */
  minPane: 320,
  /** Longest comfortable line for reading: chat and documents centre in a column this wide. */
  readableColumn: 760,
  composer: { minHeight: 48, maxHeight: 220 },
  /** Divider handle you can drag. The visible line is 1dp, the hit area this wide. */
  dividerHit: 8,
} as const;

/**
 * Elevation levels: what each level is for. The surfaces themselves come from the theme (createElevation in theme/palettes),
 * so a skin can decide whether boxes cast shadows. Higher levels sit above lower ones.
 */
export const ELEVATION = {
  /** Screen background. */
  base: 0,
  /** Cards, list rows, panes. */
  raised: 1,
  /** Menus, popovers, tooltips, the composer when it floats. */
  overlay: 2,
  /** Bottom sheets and dialogs. */
  modal: 3,
  /** Toasts and the emergency shortcut. */
  top: 4,
} as const;

/** Stacking order for absolutely placed layers. */
export const Z = { base: 0, sticky: 10, dropdown: 100, sheet: 200, dialog: 300, toast: 400, emergency: 500 } as const;

/**
 * Motion. Durations are short; nothing in the app needs to animate for longer than `slow`. With reduced motion every
 * duration becomes 0 and movement becomes a cross-fade (see motionFor).
 */
export const MOTION = {
  duration: { instant: 0, fast: 120, normal: 200, slow: 300 },
  /** CSS cubic-bezier control points (standard Material curves). */
  easing: {
    standard: [0.2, 0, 0, 1] as const,
    enter: [0, 0, 0, 1] as const,
    exit: [0.3, 0, 1, 1] as const,
  },
  spring: { damping: 18, stiffness: 180 },
} as const;

export type MotionSpeed = keyof typeof MOTION.duration;

/** How long an animation runs given the person's reduced-motion choice. Reduced motion means no movement at all. */
export function motionFor(speed: MotionSpeed, reduced: boolean): number {
  return reduced ? 0 : MOTION.duration[speed];
}

/** Accessibility rules the components follow. Contrast numbers are WCAG 2.2 AA. */
export const A11Y = {
  minContrastText: 4.5,
  minContrastLargeText: 3,
  minContrastUi: 3,
  /** Text larger than this (or 14pt bold) counts as large for contrast. */
  largeTextSize: 18,
  /** The app must stay usable up to this font scale (Android lets people go to 2x). */
  maxFontScale: 2,
  focusRingWidth: 2,
} as const;

/** Relative luminance of a #rgb / #rrggbb colour (WCAG). */
export function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0;
  const h = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
