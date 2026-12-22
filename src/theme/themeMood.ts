/**
 * Which decorative theme a look gets. The Atlantis default carries the sea motifs; Aero glass gets soft
 * blobs, bubbles and blurred glass; Retro, Terminal, Neon and the soft iOS/Material looks get small touches.
 * Imported themes, Multicolor and the other plain palettes stay clean. Pure, so every mapping is testable.
 */
import type { Appearance, PaletteId } from './appearance';
import { SKINS } from './appearance';
import type { ThemeColors } from './palettes';

export type ThemeMood = 'atlantis' | 'aero' | 'retro' | 'terminal' | 'neon' | 'soft' | 'plain';

const MOODS: Partial<Record<PaletteId, ThemeMood>> = {
  atlantis: 'atlantis',
  aero: 'aero',
  win95: 'retro',
  xp: 'retro',
  mac: 'retro',
  terminal: 'terminal',
  neon: 'neon',
  ios: 'soft',
  material: 'soft',
};

/** The palette in effect: a chosen palette, else the chosen skin's palette, else the Atlantis default. */
export function effectivePalette(appearance?: Appearance): PaletteId | undefined {
  if (!appearance) return 'atlantis';
  if (appearance.custom || appearance.layoutMode === 'colorful') return undefined;
  if (appearance.palette) return appearance.palette;
  if (appearance.skin) return SKINS.find((s) => s.id === appearance.skin)?.look.palette;
  return 'atlantis';
}

export function themeMood(appearance?: Appearance): ThemeMood {
  const palette = effectivePalette(appearance);
  return (palette && MOODS[palette]) || 'plain';
}

/** On Aero glass, bars are see-through and blur what is behind them (the blur itself is CSS on web and desktop). */
export function aeroGlass(colors: ThemeColors, mood: ThemeMood): { style?: { backgroundColor: string }; dataSet?: Record<string, string> } {
  if (mood !== 'aero') return {};
  return { style: { backgroundColor: `${colors.surface}CC` }, dataSet: { aeroGlass: 'true' } };
}
