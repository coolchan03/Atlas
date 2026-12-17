import { getTheme } from '../../../src/theme/useTheme';
import { PALETTES, ACCENTS, SKINS, DEFAULT_PALETTE, DEFAULT_ACCENT } from '../../../src/theme/appearance';
import { splitAppearance, withLayer, resolveAppearance } from '../../../src/theme/appearanceLayers';
import { contrastRatio } from '../../../src/design/tokens';
import { isMotionReduced } from '../../../src/design/motion';

describe('Atlantis default theme', () => {
  it('a person who never chose a look gets the Atlantis palette and the tide accent', () => {
    const p = PALETTES.find((x) => x.id === DEFAULT_PALETTE)!;
    const a = ACCENTS.find((x) => x.id === DEFAULT_ACCENT)!;
    expect(getTheme('light').colors.background).toBe(p.light!.background);
    expect(getTheme('dark').colors.primary).toBe(a.dark.primary);
  });
  it('choices win over the default: palette, accent, a skin and imported themes', () => {
    expect(getTheme('dark', { palette: 'terminal' }).colors.background).toBe(PALETTES.find((x) => x.id === 'terminal')!.dark!.background);
    expect(getTheme('light', { accent: 'amber' }).colors.primary).toBe('#A34E06');
    const quiet = getTheme('light', { palette: 'classic', accent: 'amber' });
    expect(quiet.colors.background).toBe('#F6F5F1');
    expect(getTheme('light', { custom: { name: 'x', light: { background: '#123456' } } }).colors.background).toBe('#123456');
  });
  it('Multicolor keeps its own colours', () => {
    expect(getTheme('light', { layoutMode: 'colorful' }).colors.background).toBe('#F3F6FF');
  });
  it('the terminal and iMessage looks are still offered', () => {
    expect(SKINS.find((s) => s.id === 'terminal')).toBeTruthy();
    expect(SKINS.find((s) => s.id === 'atlantis')?.look.palette).toBe('atlantis');
  });
  it('text and accent meet WCAG AA contrast on the Atlantis surfaces', () => {
    for (const mode of ['light', 'dark'] as const) {
      const c = getTheme(mode).colors;
      expect(contrastRatio(c.text, c.background)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c.text, c.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c.textSecondary, c.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c.primary, c.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c.textMuted, c.surface)).toBeGreaterThanOrEqual(3);
    }
  });
  it('effects off flattens every shadow', () => {
    const t = getTheme('light', { effects: false });
    expect(t.shape.shadow).toBe('none');
    expect(t.shadows.medium.boxShadow).toMatch(/rgba\(0,0,0,0\)/);
  });
});

describe('appearance layers', () => {
  const look = { palette: 'terminal' as const, font: 'pixel' as const, chatLayout: 'imessage' as const, layoutMode: 'compact' as const, density: 'compact' as const };
  it('splits a look into theme, conversation and workspace', () => {
    const s = splitAppearance(look);
    expect(s.theme).toEqual({ palette: 'terminal', font: 'pixel' });
    expect(s.conversation).toEqual({ chatLayout: 'imessage' });
    expect(s.workspace).toEqual({ layoutMode: 'compact', density: 'compact' });
  });
  it('changing one layer leaves the others alone (terminal theme with iMessage chat)', () => {
    const next = withLayer(look, 'theme', { palette: 'ocean', font: 'sans' });
    expect(next).toMatchObject({ palette: 'ocean', font: 'sans', chatLayout: 'imessage', layoutMode: 'compact' });
    expect(withLayer(look, 'conversation', { chatLayout: 'bubbles', palette: 'neon' } as any)).toMatchObject({ chatLayout: 'bubbles', palette: 'terminal' });
  });
  it('a project override changes only what it sets', () => {
    expect(resolveAppearance(look, { accent: 'teal' })).toMatchObject({ ...look, accent: 'teal' });
    expect(resolveAppearance(look, {})).toBe(look);
  });
  it('motion: the setting wins over the system', () => {
    expect(isMotionReduced('system', true)).toBe(true);
    expect(isMotionReduced('full', true)).toBe(false);
    expect(isMotionReduced('reduced', false)).toBe(true);
  });
});
