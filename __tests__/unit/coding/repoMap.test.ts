import { buildRepoMap, declaredNames, REPO_MAP_CHARS } from '../../../src/coding/repoMap';

describe('declaredNames', () => {
  it('finds exported and top-level names in TypeScript, Python and Kotlin', () => {
    expect(declaredNames('export function run() {}\nexport const TOKEN = 1;\nexport class Store {}')).toEqual(['run', 'Store', 'TOKEN']);
    expect(declaredNames('def load(path):\n    pass\nclass Model:\n    pass')).toEqual(['load', 'Model']);
    expect(declaredNames('private fun secret() {}\nobject Config {}')).toEqual(['secret', 'Config']);
  });

  it('keeps no repeats and caps the names per file', () => {
    const many = Array.from({ length: 20 }, (_, i) => `export function f${i}() {}`).join('\n');
    expect(declaredNames(many)).toHaveLength(12);
    expect(declaredNames('export function a() {}\nexport function a() {}')).toEqual(['a']);
  });
});

describe('buildRepoMap', () => {
  it('lists each file with its names, sorted by path', () => {
    const map = buildRepoMap([
      { path: 'src/b.ts', text: 'export function two() {}' },
      { path: 'src/a.ts', text: 'export const one = 1;' },
    ]);
    expect(map).toBe('src/a.ts: one\nsrc/b.ts: two');
  });

  it('says when a file has no top-level names', () => {
    expect(buildRepoMap([{ path: 'notes.ts', text: '// nothing here' }])).toBe('notes.ts: (no top-level names)');
  });

  it('stays within the budget and says how many files were left out', () => {
    const files = Array.from({ length: 300 }, (_, i) => ({ path: `src/file${String(i).padStart(3, '0')}.ts`, text: 'export function x() {}' }));
    const map = buildRepoMap(files);
    const listed = map.split('\n').filter(l => l.startsWith('src/'));
    expect(map.length).toBeLessThanOrEqual(REPO_MAP_CHARS + 60);
    expect(map).toMatch(/\.\.\.and \d+ more files\./);
    expect(listed.length).toBeLessThan(300);
  });
});
