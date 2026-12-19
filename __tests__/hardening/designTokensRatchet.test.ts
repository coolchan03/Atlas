/**
 * Type sizes come from FONT_SIZE / TYPOGRAPHY tokens, and screens use named style sheets. The legacy generated
 * `literalStyles` blocks (s1..sN) and bare numeric fontSize values are gone; the ceiling is 0 so they cannot creep back.
 */
import * as fs from 'fs';
import * as path from 'path';

const CEILING = 0;
const LITERAL_SIZE = /fontSize:\s*\d+/g;
const LITERAL_STYLES = /literalStyles/g;
const GENERATED_KEY = /^\s+s\d+:\s*\{/gm;

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}

function count(files: string[], pattern: RegExp, skip?: (f: string) => boolean): number {
  return files.reduce((sum, f) => {
    if (skip?.(f)) return sum;
    return sum + (fs.readFileSync(f, 'utf8').match(pattern) ?? []).length;
  }, 0);
}

it('has no bare numeric font sizes outside the token file', () => {
  const root = path.join(__dirname, '../../src');
  const files = walk(root);
  // src/constants/index.ts holds the token definitions themselves (TYPOGRAPHY).
  const total = count(files, LITERAL_SIZE, (f) => path.relative(root, f) === 'constants/index.ts');
  expect({ total, hint: total > CEILING ? 'use FONT_SIZE.* from src/constants (or a TYPOGRAPHY token)' : undefined }).toEqual({ total, hint: undefined });
});

it('has no legacy literalStyles blocks or generated sN style keys', () => {
  const root = path.join(__dirname, '../../src');
  const files = walk(root);
  const literal = count(files, LITERAL_STYLES);
  const generated = count(files, GENERATED_KEY);
  expect({ literal, generated }).toEqual({ literal: 0, generated: 0 });
});
