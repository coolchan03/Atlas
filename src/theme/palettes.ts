// Light and dark color palettes + shadow definitions

export type ThemeColors = typeof COLORS_LIGHT;

interface ShadowStyle {
  boxShadow: string;
}

export type ThemeShadows = {
  small: ShadowStyle;
  medium: ShadowStyle;
  large: ShadowStyle;
  glow: ShadowStyle;
};

// ── Light palette ──────────────────────────────────────────────────
// "Quiet instrument": a warm paper ground, white cards, ink text and one amber accent.
export const COLORS_LIGHT = {
  // Primary accent
  primary: '#A34E06',
  primaryDark: '#823E05',
  primaryLight: '#C9722A',
  /** Text and icons drawn on a primary fill. getTheme() picks white or black for the best contrast. */
  onPrimary: '#FFFFFF',

  // Backgrounds
  background: '#F6F5F1',
  surface: '#FFFFFF',
  surfaceLight: '#ECEAE4',
  surfaceHover: '#E3E0D8',

  // Text hierarchy
  text: '#16181D',
  textSecondary: '#4A4F5A',
  textMuted: '#5D6270',
  textDisabled: '#B9BCC4',

  // Borders
  border: '#DEDBD3',
  borderLight: '#CFCBC1',
  borderFocus: '#A34E06',

  // Semantic colors
  success: '#4D7C0F',
  warning: '#16181D',
  error: '#C21818',
  trending: '#9A4A06',
  errorBackground: 'rgba(220, 38, 38, 0.10)',
  info: '#4A4F5A',

  // Special
  overlay: 'rgba(0, 0, 0, 0.4)',
  divider: '#ECEAE4',
};

// ── Dark palette ───────────────────────────────────────────────────
// "Quiet instrument" at night: graphite ink, raised panels a step lighter, and the same amber, brighter.
export const COLORS_DARK = {
  // Primary accent
  primary: '#F0A53A',
  primaryDark: '#D48C22',
  primaryLight: '#F6C474',
  /** Text and icons drawn on a primary fill. getTheme() picks white or black for the best contrast. */
  onPrimary: '#000000',

  // Backgrounds
  background: '#0F131A',
  surface: '#171C25',
  surfaceLight: '#202734',
  surfaceHover: '#283041',

  // Text hierarchy
  text: '#EDEBE6',
  textSecondary: '#B4B7BF',
  textMuted: '#9AA0AD',
  textDisabled: '#464C59',

  // Borders
  border: '#262D3A',
  borderLight: '#313949',
  borderFocus: '#F0A53A',

  // Semantic colors
  success: '#A3C76B',
  warning: '#EDEBE6',
  error: '#F27B7B',
  trending: '#F59E0B',
  errorBackground: 'rgba(239, 68, 68, 0.15)',
  info: '#B4B7BF',

  // Special
  overlay: 'rgba(5, 8, 12, 0.75)',
  divider: '#1E2430',
};

/** Relative luminance of a hex colour, or null when it is not a 6-digit hex colour. */
function hexLuminance(hex: string): number | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const parts = [0, 2, 4].map((i) => parseInt(match[1].slice(i, i + 2), 16) / 255);
  const linear = parts.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

/** Contrast ratio between two hex colours, or 1 when either is not a 6-digit hex colour. */
function hexContrast(a: string, b: string): number {
  const la = hexLuminance(a);
  const lb = hexLuminance(b);
  if (la === null || lb === null) return 1;
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Text colour for a primary fill: white or black, whichever has the higher contrast. */
export function bestOnPrimary(primary: string): string {
  const white = hexContrast('#FFFFFF', primary);
  const black = hexContrast('#000000', primary);
  return white >= black ? '#FFFFFF' : '#000000';
}

// ── Light shadows ────────────────────────────────────────────────────
// Uses CSS boxShadow (RN 0.76+ with New Architecture) for cross-platform
// shadow rendering. Works identically on iOS and Android.
export const SHADOWS_LIGHT: ThemeShadows = {
  small: {
    boxShadow: '0px 1px 8px 0px rgba(0,0,0,0.18)',
  },
  medium: {
    boxShadow: '0px 2px 10px 0px rgba(0,0,0,0.22)',
  },
  large: {
    boxShadow: '0px 4px 18px 0px rgba(0,0,0,0.35)',
  },
  glow: {
    boxShadow: '0px 0px 12px 0px rgba(163,78,6,0.25)',
  },
};

// ── Dark shadows (crisp white glow for depth) ───────────────────────
export const SHADOWS_DARK: ThemeShadows = {
  small: {
    boxShadow: '0px 0px 6px 0px rgba(255,255,255,0.18)',
  },
  medium: {
    boxShadow: '0px 0px 6px 0px rgba(255,255,255,0.20)',
  },
  large: {
    boxShadow: '0px 0px 10px 0px rgba(255,255,255,0.25)',
  },
  glow: {
    boxShadow: '0px 0px 8px 0px rgba(240,165,58,0.30)',
  },
};

// ── Elevation factory ──────────────────────────────────────────────
export function createElevation(colors: ThemeColors, isDark = colors.background === '#0F131A') {
  return {
    level0: {
      backgroundColor: colors.background,
      borderWidth: 0,
      borderColor: 'transparent',
    },
    level1: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    level2: {
      backgroundColor: colors.surfaceLight,
      borderWidth: 1,
      borderColor: colors.borderLight,
    },
    level3: {
      backgroundColor: `${colors.surface}F2`,
      borderTopWidth: 1,
      borderColor: colors.borderLight,
      borderRadius: 16,
      blur: {
        ios: { blurAmount: 10, blurType: isDark ? 'dark' : 'light' },
        android: { overlayColor: colors.overlay },
      },
    },
    level4: {
      backgroundColor: `${colors.surface}FA`,
      borderTopWidth: 1,
      borderColor: colors.primary,
      borderRadius: 16,
      blur: {
        ios: { blurAmount: 15, blurType: isDark ? 'dark' : 'light' },
        android: { overlayColor: colors.overlay },
      },
    },
    handle: {
      width: 40,
      height: 4,
      backgroundColor: colors.textMuted,
      borderRadius: 2,
      alignSelf: 'center' as const,
    },
  } as const;
}
