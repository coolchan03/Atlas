import { effectivePalette, themeMood, aeroGlass } from '../../../src/theme/themeMood';
import { getTheme } from '../../../src/theme/useTheme';
import { COLORS_LIGHT } from '../../../src/theme/palettes';

describe('theme mood', () => {
  it('gives the Atlantis sea motifs to the default look and light/dark variants', () => {
    expect(themeMood(undefined)).toBe('atlantis');
    expect(themeMood({})).toBe('atlantis');
    expect(themeMood({ skin: 'atlantis' })).toBe('atlantis');
    expect(getTheme('light').mood).toBe('atlantis');
    expect(getTheme('dark', { palette: 'atlantis', accent: 'tide' }).mood).toBe('atlantis');
  });

  it('maps Aero, Retro, Terminal, Neon and the soft looks to their own touches', () => {
    expect(themeMood({ palette: 'aero' })).toBe('aero');
    expect(themeMood({ skin: 'aero' })).toBe('aero');
    expect(themeMood({ palette: 'win95' })).toBe('retro');
    expect(themeMood({ palette: 'xp' })).toBe('retro');
    expect(themeMood({ palette: 'terminal' })).toBe('terminal');
    expect(themeMood({ palette: 'neon' })).toBe('neon');
    expect(themeMood({ palette: 'ios' })).toBe('soft');
    expect(themeMood({ palette: 'material' })).toBe('soft');
    expect(getTheme('dark', { palette: 'terminal' }).mood).toBe('terminal');
  });

  it('leaves imported themes, Multicolor and plain palettes clean', () => {
    expect(themeMood({ custom: { name: 'Mine', light: { background: '#fff8f0' } } })).toBe('plain');
    expect(themeMood({ palette: 'aero', layoutMode: 'colorful' })).toBe('plain');
    expect(themeMood({ palette: 'sakura' })).toBe('plain');
    expect(effectivePalette({ palette: 'ocean' })).toBe('ocean');
    expect(effectivePalette({ custom: { name: 'x' } })).toBeUndefined();
  });

  it('keeps effects off in the theme so decorative blur can be skipped', () => {
    expect(getTheme('light', { palette: 'aero', effects: false }).effects).toBe(false);
    expect(getTheme('light', { palette: 'aero' }).effects).toBe(true);
  });

  it('makes Aero bars see-through glass and leaves other themes alone', () => {
    expect(aeroGlass(COLORS_LIGHT, 'atlantis')).toEqual({});
    const glass = aeroGlass(COLORS_LIGHT, 'aero');
    expect(glass.style?.backgroundColor).toBe(`${COLORS_LIGHT.surface}CC`);
    expect(glass.dataSet).toEqual({ aeroGlass: 'true' });
  });
});
