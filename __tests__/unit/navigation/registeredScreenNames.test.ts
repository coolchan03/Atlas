import * as fs from 'fs';
import * as path from 'path';

/** A screen added with registerScreen must not share a name with a screen in AppNavigator: the navigator crashes on duplicate names. */
it('keeps registered screen names apart from the built-in ones', () => {
  const root = path.join(__dirname, '../../../src');
  const builtIn = new Set([...fs.readFileSync(path.join(root, 'navigation/AppNavigator.tsx'), 'utf8').matchAll(/name="([A-Za-z]+)"/g)].map((m) => m[1]));
  const registered = [...fs.readFileSync(path.join(root, 'extraScreens.ts'), 'utf8').matchAll(/registerScreen\(\{ name: '([A-Za-z]+)'/g)].map((m) => m[1]);
  expect(builtIn.size).toBeGreaterThan(50);
  expect(registered.length).toBeGreaterThan(5);
  expect(registered.filter((n) => builtIn.has(n))).toEqual([]);
  expect(new Set(registered).size).toBe(registered.length);
});
