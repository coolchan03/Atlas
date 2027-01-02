/** Every link that carries work from one screen to another, or from search, leads to a screen the app registers. */
import fs from 'node:fs';
import path from 'node:path';

const registered = (() => {
  const names = new Set<string>();
  const walk = (dir: string) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full);
    else if (/\.tsx?$/.test(e.name)) for (const m of fs.readFileSync(full, 'utf8').matchAll(/(?:\.Screen\b[^>]*?\bname=["'{]+|registerScreen\(\{\s*name:\s*["'])(\w+)/g)) names.add(m[1]);
  });
  walk(path.join(__dirname, '../../src'));
  walk(path.join(__dirname, '../../App.tsx', '..', 'src'));
  return names;
})();

it('every screen-to-screen link leads to a registered screen', () => {
  const { AREAS } = require('../../src/connect/screenLinks');
  const links: Array<[string, string]> = AREAS.flatMap(([routes, area]: [string[], { related: Array<[string, string]> }]) => routes.flatMap((from) => area.related.map(([to]) => [from, to] as [string, string])));
  process.stdout.write(`${links.length} screen links\n`);
  expect(links.filter(([, to]) => !registered.has(to))).toEqual([]);
});

it('every search result leads to a registered screen', () => {
  const { listDestinations, listSettings } = require('../../src/search/searchIndex');
  const routes: string[] = ['android', 'windows', 'web'].flatMap((target) => [...listDestinations(target), ...listSettings(target)].map((e: { route: string }) => e.route));
  process.stdout.write(`${routes.length} search entries\n`);
  expect(routes.length).toBeGreaterThan(0);
  expect([...new Set(routes.filter((r) => !registered.has(r)))]).toEqual([]);
});
