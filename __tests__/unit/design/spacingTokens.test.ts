/**
 * Spacing-token guard (audit DS-11).
 *
 * The Home screen styles and the floating add button use only SPACING tokens. Other legacy files still carry raw
 * spacing numbers; the ratchet below stops the count from growing until they are migrated screen by screen with a
 * visual check. Lower the baseline as files move to tokens.
 */
import fs from 'node:fs';
import path from 'node:path';
import { SPACING } from '../../../src/design/tokens';

const root = path.join(__dirname, '..', '..', '..');
const RAW_SPACING = /\b(padding|paddingTop|paddingBottom|paddingLeft|paddingRight|paddingHorizontal|paddingVertical|margin|marginTop|marginBottom|marginLeft|marginRight|marginHorizontal|marginVertical|gap|rowGap|columnGap)\s*:\s*(\d+)\b/g;
const MIGRATED_FILES = [
  'src/screens/HomeScreen/styles.ts',
  'src/screens/HomeScreen/widgetStyles.ts',
  'src/screens/HomeScreen/HomeStartersSeeAll.tsx',
  'src/screens/HomeScreen/HomeShortcutsCard.tsx',
  'src/screens/HomeScreen/QuickHome.tsx',
  'src/components/FloatingAddButton.tsx',
];
/** Raw spacing matches left in legacy files on 2026-12-31. Do not let this grow. */
const LEGACY_RAW_SPACING_BASELINE = 1652;

function rawSpacing(text: string): string[] {
  return [...text.matchAll(RAW_SPACING)].map((match) => `${match[1]}: ${match[2]}`);
}

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, out);
    else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) out.push(full);
  }
  return out;
}

describe('spacing tokens', () => {
  it('keeps the spacing scale on a 2-pixel rhythm', () => {
    expect(SPACING).toEqual({ xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 });
  });

  it('uses only spacing tokens in the migrated Home styles and floating add button', () => {
    for (const file of MIGRATED_FILES) {
      const found = rawSpacing(fs.readFileSync(path.join(root, file), 'utf8'));
      expect([file, found]).toEqual([file, []]);
    }
  });

  it('does not add raw spacing while legacy files wait for their visual migration', () => {
    let count = 0;
    for (const file of sourceFiles(path.join(root, 'src'))) {
      count += rawSpacing(fs.readFileSync(file, 'utf8')).length;
    }
    expect(count).toBeLessThanOrEqual(LEGACY_RAW_SPACING_BASELINE);
  });
});
