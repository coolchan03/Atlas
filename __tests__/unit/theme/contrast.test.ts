/** Key theme colours meet WCAG AA on their main backgrounds, and primary fills always get readable text. */
import { ACCENTS } from '../../../src/theme/appearance';
import { bestOnPrimary, COLORS_DARK, COLORS_LIGHT, type ThemeColors } from '../../../src/theme/palettes';
import { getTheme } from '../../../src/theme/useTheme';
import { contrastRatio } from '../../../src/design/tokens';

const MAIN_BACKGROUNDS: Array<keyof Pick<ThemeColors, 'background' | 'surface' | 'surfaceLight'>> = ['background', 'surface', 'surfaceLight'];

function expectReadable(colors: ThemeColors) {
  for (const key of ['textMuted', 'error'] as const) {
    for (const background of MAIN_BACKGROUNDS) {
      const ratio = contrastRatio(colors[key], colors[background]);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    }
  }
}

describe('theme contrast', () => {
  it('base light and dark palettes have readable muted and error text on their main backgrounds', () => {
    expectReadable(COLORS_LIGHT);
    expectReadable(COLORS_DARK);
    for (const background of MAIN_BACKGROUNDS) {
      expect(contrastRatio(COLORS_LIGHT.trending, COLORS_LIGHT[background])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(COLORS_DARK.trending, COLORS_DARK[background])).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('the default Atlantis light and dark themes keep muted and error text readable', () => {
    expectReadable(getTheme('light').colors);
    expectReadable(getTheme('dark').colors);
  });

  it('picks dark ink on bright accents and white on dark accents', () => {
    expect(bestOnPrimary('#F0A53A')).toBe('#000000');
    expect(bestOnPrimary('#A34E06')).toBe('#FFFFFF');
    expect(contrastRatio(bestOnPrimary('#F0A53A'), '#F0A53A')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(bestOnPrimary('#A34E06'), '#A34E06')).toBeGreaterThanOrEqual(4.5);
  });

  it('every accent and mode gives readable onPrimary text', () => {
    for (const accent of ACCENTS) {
      for (const mode of ['light', 'dark'] as const) {
        const { colors } = getTheme(mode, { accent: accent.id });
        expect(contrastRatio(colors.onPrimary, colors.primary)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
