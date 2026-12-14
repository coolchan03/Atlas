/**
 * On Android every font choice except Atlas classic (the system serif look kept from before Dec 2026) uses a font file shipped inside Atlas, so it
 * looks the same on every phone (system font names like "casual" or "serif" are replaced by
 * the system font on Motorola and Samsung phones, and every choice looked the same there).
 */
import fs from 'fs';
import path from 'path';

it('points every Android font choice at a font file bundled with the app, with its licence', () => {
  let choices: Array<{ id: string; heading: string; body: string }> = [];
  jest.isolateModules(() => {
    require('react-native').Platform.OS = 'android';
    choices = require('../../../src/theme/appearance').FONT_CHOICES;
  });
  const dir = path.join(__dirname, '../../../android/app/src/main/assets/fonts');
  const files = fs.readdirSync(dir);
  for (const c of choices.filter((x) => x.id !== 'classic')) {
    for (const family of [c.heading, c.body]) {
      expect(family).toMatch(/^Atlas/);
      expect(files.some((f) => f === `${family}.ttf` || f === `${family}.otf`)).toBe(true);
    }
  }
  expect(files.filter((f) => f.startsWith('OFL-')).length).toBeGreaterThanOrEqual(5);
});

it('keeps the look from before Dec 2026 one tap away, as a skin with its palette and font', () => {
  const { SKINS, PALETTES, FONT_CHOICES } = require('../../../src/theme/appearance');
  const classic = SKINS.find((s: { id: string }) => s.id === 'classic');
  expect(classic.look).toEqual({ palette: 'atlas-classic', accent: 'classic-amber', font: 'classic' });
  expect(PALETTES.find((p: { id: string }) => p.id === 'atlas-classic').dark.background).toBe('#0D1321');
  expect(FONT_CHOICES.find((f: { id: string }) => f.id === 'classic').heading).toBe('serif');
});
