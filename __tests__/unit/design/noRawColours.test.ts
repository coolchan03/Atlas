/**
 * Screens take their colours from the theme, so every look (and the Atlantis default) reaches every screen. A fixed colour
 * outside the palettes, the mark and the widget designer fails here; use a theme colour or a named hue from src/design.
 */
import fs from 'fs';
import path from 'path';
 
const { LITERAL, allowed, isComment } = require('../../../scripts/tokens/colorLiterals.cjs');

// Example text that shows a theme file's format, not a colour the app draws.
const EXAMPLES = [/AppearanceScreen\.tsx: .*Paste a theme file/];

function rawColours(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) rawColours(full, out);
    else if (/\.tsx?$/.test(name) && !allowed(full)) {
      fs.readFileSync(full, 'utf8').split('\n').forEach((line, i) => {
        LITERAL.lastIndex = 0;
        const hit = `${full}: ${line.trim()}`;
        if (!isComment(line) && LITERAL.test(line) && !EXAMPLES.some((re) => re.test(hit))) out.push(`${full}:${i + 1}`);
      });
    }
  }
  return out;
}

it('has no fixed colours outside the theme', () => {
  const cwd = process.cwd();
  process.chdir(path.join(__dirname, '../../..'));
  try { expect(rawColours('src')).toEqual([]); } finally { process.chdir(cwd); }
});
