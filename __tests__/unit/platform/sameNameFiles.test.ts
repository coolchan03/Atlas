/**
 * The phone bundler looks for name.js, then name.json, before name.ts, while the tests look for name.ts first. So a data
 * file that shares its name with a code file passes every test and crashes the app on the phone, as Music Studio did.
 */
import { readdirSync } from 'fs';
import { join, relative } from 'path';

const root = join(__dirname, '../../../src');

function clashes(folder: string): string[] {
  const entries = readdirSync(folder, { withFileTypes: true });
  const names = new Set(entries.filter((e) => e.isFile()).map((e) => e.name));
  const here = [...names]
    .filter((name) => /\.tsx?$/.test(name))
    .flatMap((name) => ['.js', '.jsx', '.json'].map((ext) => name.replace(/\.tsx?$/, ext)).filter((other) => names.has(other)).map((other) => relative(root, join(folder, other))));
  return here.concat(entries.filter((e) => e.isDirectory()).flatMap((e) => clashes(join(folder, e.name))));
}

it('has no data or script file that shares its name with a code file', () => {
  expect(clashes(root)).toEqual([]);
});
