/** The line diff shown in Agent activity, and the checks run on each file right after the coder writes it. */
import { changeCounts, changesText, diffLines } from '../../../src/coding/lineDiff';
import { checkFile, checkJsBrackets, editCheckReport } from '../../../src/coding/editChecks';

describe('diffLines', () => {
  it('shows only the lines that changed', () => {
    const d = diffLines('a\nb\nc\nd', 'a\nB\nc\nd\ne');
    expect(d).toEqual({ added: 2, removed: 1, lines: ['- b', '+ B', '+ e'] });
  });
  it('counts every line of a new file as added', () => {
    expect(diffLines(null, 'x\ny')).toMatchObject({ added: 2, removed: 0 });
  });
  it('shows nothing when the text is the same', () => {
    expect(changesText([{ path: 'a.ts', before: 'same', after: 'same' }])).toBe('');
  });
  it('cuts a long change and says how much is left out', () => {
    const after = Array.from({ length: 60 }, (_, i) => `line ${i}`).join('\n');
    const text = changesText([{ path: 'big.ts', before: null, after }], 10);
    expect(text).toContain('big.ts (new file): +60 -0');
    expect(text).toContain('(50 more changed lines not shown)');
  });
  it('gives one count line per file for the chat', () => {
    expect(changeCounts([
      { path: 'a.ts', before: 'x', after: 'y' },
      { path: 'b.ts', before: 'same', after: 'same' },
    ])).toBe('a.ts: +1 -1');
  });
});

describe('checks after an edit', () => {
  it('finds a bracket left open in TypeScript', () => {
    const issues = checkJsBrackets('function f() {\n  return [1, 2;\n}\n');
    expect(issues.length).toBeGreaterThan(0);
  });
  it('accepts apostrophes in JSX text, regexes and template strings', () => {
    const ok = [
      "const A = () => <Text>Don't stop</Text>;",
      'const r = /[(]/g;',
      'function f(s) { return /\\)/.test(s); }',
      'const t = `a ${f(`b ${x}`)} c`;',
    ].join('\n');
    expect(checkFile('ok.tsx', ok)).toEqual([]);
  });
  it('finds broken JSON and leaves tsconfig comments alone', () => {
    expect(checkFile('package.json', '{"a": 1,}').length).toBe(1);
    expect(checkFile('tsconfig.json', '{ // comment\n "a": 1 }')).toEqual([]);
  });
  it('reports path and line, and nothing when every file is fine', () => {
    expect(editCheckReport([{ path: 'a.ts', text: 'const x = 1;' }])).toBe('');
    expect(editCheckReport([{ path: 'b.ts', text: 'if (x) {\n' }])).toMatch(/^b\.ts:1: /);
  });
});
