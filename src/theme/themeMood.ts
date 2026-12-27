/**
 * Which decorative theme a look gets. Every palette has its own edge motif: the Atlantis sea motifs by default,
 * glass and bubbles on Aero, pixel art on Retro desktop, Classic Mac, Green terminal and the 8-bit font, and a
 * fitting drawing for each other palette (ocean, forest, sakura, paper, mocha, neon, soft looks and more).
 * Imported themes, Multicolor and the other plain looks stay clean. Pure, so every mapping is testable.
 */
import type { Appearance, PaletteId } from './appearance';
import { SKINS } from './appearance';
import type { ThemeColors } from './palettes';

export type ThemeMood =
  | 'atlantis' | 'quiet' | 'classic' | 'black' | 'forest' | 'ocean' | 'dusk' | 'paper' | 'mocha' | 'mint'
  | 'sakura' | 'graphite' | 'sunset' | 'contrast' | 'lavender' | 'peach' | 'navy' | 'terminal' | 'midnight'
  | 'dune' | 'rosewater' | 'aero' | 'retro' | 'soft' | 'mac' | 'xp' | 'material' | 'neon' | 'pixel' | 'plain';

const MOODS: Partial<Record<PaletteId, ThemeMood>> = {
  atlantis: 'atlantis',
  classic: 'quiet',
  'atlas-classic': 'classic',
  black: 'black',
  forest: 'forest',
  ocean: 'ocean',
  dusk: 'dusk',
  paper: 'paper',
  mocha: 'mocha',
  mint: 'mint',
  sakura: 'sakura',
  graphite: 'graphite',
  sunset: 'sunset',
  contrast: 'contrast',
  lavender: 'lavender',
  peach: 'peach',
  navy: 'navy',
  terminal: 'terminal',
  midnight: 'midnight',
  dune: 'dune',
  rosewater: 'rosewater',
  aero: 'aero',
  win95: 'retro',
  ios: 'soft',
  mac: 'mac',
  xp: 'xp',
  material: 'material',
  neon: 'neon',
};

/** Looks that already draw square pixels keep their own motif when the 8-bit font is chosen. */
const PIXEL_MOODS: ThemeMood[] = ['terminal', 'retro', 'mac', 'pixel'];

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
  const mood = (palette && MOODS[palette]) || 'plain';
  if (mood !== 'plain' && appearance?.font === 'pixel' && !PIXEL_MOODS.includes(mood)) return 'pixel';
  return mood;
}

/** On Aero glass, bars are see-through and blur what is behind them (the blur itself is CSS on web and desktop). */
export function aeroGlass(colors: ThemeColors, mood: ThemeMood): { style?: { backgroundColor: string }; dataSet?: Record<string, string> } {
  if (mood !== 'aero') return {};
  return { style: { backgroundColor: `${colors.surface}CC` }, dataSet: { aeroGlass: 'true' } };
}
