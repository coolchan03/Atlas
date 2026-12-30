/**
 * The theme model + hook. Lives in its own module (not the theme barrel) so sibling modules like
 * useThemedStyles can import useTheme WITHOUT importing the barrel — the barrel re-exports both, and
 * a submodule importing the barrel that re-exports it back is an import cycle. The barrel only
 * re-exports; it never defines a symbol a sibling imports.
 */
import { useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { useAppStore } from '../stores/appStore';
import {
  COLORS_LIGHT,
  COLORS_DARK,
  SHADOWS_LIGHT,
  SHADOWS_DARK,
  createElevation,
  bestOnPrimary,
} from './palettes';
import type { ThemeShadows } from './palettes';
import { applyAppearanceColors, applyTypography, shapeOf, type Appearance, type SkinShape } from './appearance';
import { sanitizeChanged } from './colorSafety';
import { themeMood, type ThemeMood } from './themeMood';


export interface Theme {
  colors: typeof COLORS_LIGHT;
  shadows: ThemeShadows;
  elevation: ReturnType<typeof createElevation>;
  isDark: boolean;
  /** Font + text size in effect; part of the theme so themed styles rebuild when it changes. */
  typographyKey: string;
  densityScale: number;
  /** How round, how bordered and how shadowed boxes are (the chosen skin). */
  shape: SkinShape;
  /** Set when the person chose a background picture: `solid` is the colour screens would have had. */
  backdrop?: { uri: string; dim: number; solid: string };
  /** Decorative family for the chosen look (sea motifs on Atlantis, glass and bubbles on Aero, and so on). */
  mood: ThemeMood;
  /** Visual effects are on (blur, glow, shadows). Off gives flat boxes and no decorative blur. */
  effects: boolean;
}

/** Get theme for a given mode (non-hook, for use outside components) */
function shapeWith(appearance?: Appearance): SkinShape {
  const base = shapeOf(appearance?.skin);
  const r = appearance?.cornerRadius ?? appearance?.custom?.cornerRadius;
  if (r === undefined && appearance?.shapePreset === 'extra-rounded') return { ...base, radius: 2, pill: true };
  return r === undefined ? base : { ...base, radius: r };
}

const NO_SHADOW = { boxShadow: '0px 0px 0px 0px rgba(0,0,0,0)' };
/** Effects off: no box casts a shadow or glow. */
const FLAT_SHADOWS: ThemeShadows = { small: NO_SHADOW, medium: NO_SHADOW, large: NO_SHADOW, glow: NO_SHADOW };

export function getTheme(mode: 'light' | 'dark', appearance?: Appearance): Theme {
  const isDark = mode === 'dark';
  const base = isDark ? COLORS_DARK : COLORS_LIGHT;
  // Whatever the appearance changed is checked: a colour that is not a usable hex colour never reaches a screen.
  const themed = sanitizeChanged(applyAppearanceColors(base, isDark, appearance), base);
  const bg = appearance?.backgroundImage;
  // A bright accent needs dark ink and a dark accent needs white ink, whatever theme or accent is active.
  const onPrimary = bestOnPrimary(themed.primary);
  const colors = bg ? { ...themed, onPrimary, background: 'transparent' } : { ...themed, onPrimary };
  const effects = appearance?.effects !== false;
  const cast = isDark ? SHADOWS_DARK : SHADOWS_LIGHT;
  // The default look draws boxes with a hairline rather than a shadow (DESIGN.md). Other skins keep their own depth.
  const hairline = !appearance?.skin || appearance.skin === 'atlantis';
  const line = { ...NO_SHADOW, borderWidth: 1, borderColor: colors.border };
  const shadows = !effects ? FLAT_SHADOWS : hairline ? { ...cast, small: line, medium: line, glow: NO_SHADOW } : cast;
  const elevation = createElevation(colors, isDark);
  const typographyKey = applyTypography(appearance);
  const density = appearance?.density ?? (appearance?.layoutMode === 'compact' ? 'compact' : appearance?.layoutMode === 'simple' ? 'spacious' : 'comfortable');
  const densityScale = density === 'compact' ? 0.8 : density === 'spacious' ? 1.15 : 1;
  return { colors, shadows, elevation, isDark, typographyKey, densityScale, mood: themeMood(appearance), effects, shape: effects ? shapeWith(appearance) : { ...shapeWith(appearance), shadow: 'none' }, ...(bg ? { backdrop: { uri: bg.uri, dim: Math.min(0.9, Math.max(0, bg.dim)), solid: themed.background } } : {}) };
}

/** Hook that returns the current theme based on appStore themeMode */
export function useTheme(): Theme {
  const themeMode = useAppStore((s) => s.themeMode);
  const appearance = useAppStore((s) => s.settings?.appearance);
  const systemScheme = useColorScheme();
  let resolvedMode: 'light' | 'dark';
  if (themeMode === 'system') {
    resolvedMode = systemScheme === 'dark' ? 'dark' : 'light';
  } else {
    resolvedMode = themeMode;
  }
  return useMemo(() => getTheme(resolvedMode, appearance), [resolvedMode, appearance]);
}
