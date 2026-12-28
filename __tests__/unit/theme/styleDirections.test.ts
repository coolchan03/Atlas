import { SKINS } from '../../../src/theme/appearance';
import { STYLE_DIRECTIONS, styleDirectionFor } from '../../../src/theme/styleDirections';
import { getTheme } from '../../../src/theme/useTheme';

describe('Phase 3 style directions', () => {
  it('covers all eleven planned directions with a real skin each', () => {
    expect(STYLE_DIRECTIONS.map((d) => d.name)).toEqual([
      'Atlantis', '80s Terminal', 'Win95', 'Modern Windows', 'Material You', 'iMessage',
      'Minimalist / OLED', 'Paper', 'Glass', 'Cyberpunk', 'Professional',
    ]);
    const skinIds = new Set(SKINS.map((s) => s.id));
    for (const direction of STYLE_DIRECTIONS) {
      expect(skinIds.has(direction.skin)).toBe(true);
      expect(styleDirectionFor(direction.skin)).toBe(direction);
      expect(direction.traits.length).toBeGreaterThan(10);
    }
    expect(new Set(STYLE_DIRECTIONS.map((d) => d.skin)).size).toBe(STYLE_DIRECTIONS.length);
  });

  it('does not rely on colour alone: each direction has a different shape, type or effect mix', () => {
    const mixes = STYLE_DIRECTIONS.map((d) => `${d.geometry}|${d.type}|${d.effect}`);
    expect(new Set(mixes).size).toBe(STYLE_DIRECTIONS.length);
  });

  it('new skins carry the planned non-colour traits', () => {
    const skin = (id: string) => SKINS.find((s) => s.id === id)!;
    expect(skin('fluent')).toMatchObject({ name: 'Modern Windows', shape: { radius: 0.8, minBorder: 1, shadow: 'soft' }, look: { font: 'sans', density: 'compact' } });
    expect(skin('oled')).toMatchObject({ name: 'OLED black', shape: { radius: 0.2, minBorder: 1, shadow: 'none' }, look: { palette: 'black', font: 'sans' } });
    expect(skin('paper')).toMatchObject({ name: 'Paper', shape: { radius: 0.4, minBorder: 1, shadow: 'none' }, look: { font: 'serif', density: 'spacious' } });
    expect(skin('professional')).toMatchObject({ name: 'Professional', shape: { radius: 0.5, minBorder: 1, shadow: 'none' }, look: { font: 'sans', density: 'compact' } });
  });

  it('OLED uses true black backgrounds and Paper uses the book font', () => {
    const oled = getTheme('dark', SKINS.find((s) => s.id === 'oled')!.look);
    expect(oled.colors.background).toBe('#000000');
    const paper = getTheme('light', SKINS.find((s) => s.id === 'paper')!.look);
    expect(paper.typographyKey.startsWith('serif:')).toBe(true);
    expect(paper.densityScale).toBeGreaterThan(1);
  });
});
