import { lineChanges } from '../../../src/utils/lineChanges';
import { compareRevisions } from '../../../src/artifacts/compare';
import { diffLines } from '../../../src/coding/lineDiff';

const any = () => true;

describe('lineChanges (the shared line diff)', () => {
  it('skips the shared head and tail and lists removed before added in each run', () => {
    expect(lineChanges(['x', 'p'], ['q', 'r', 'p', 's'], any).changes).toEqual([
      { kind: 'removed', line: 'x' }, { kind: 'added', line: 'q' }, { kind: 'added', line: 'r' }, { kind: 'added', line: 's' },
    ]);
  });

  it('reports a replaced block when the middle is too large to match', () => {
    const diff = lineChanges(['a', 'b'], ['c'], () => false);
    expect(diff).toEqual({ exact: false, changes: [{ kind: 'removed', line: 'a' }, { kind: 'removed', line: 'b' }, { kind: 'added', line: 'c' }] });
  });

  it('gives the artifact comparison and the coding summary the same answer', () => {
    const before = 'import a\nconst x = 1\nconst y = 2\nexport { x }';
    const after = 'import a\nconst x = 3\nconst y = 2\nexport { x, y }';
    const fromArtifacts = compareRevisions(before, after).changes.map((c) => `${c.kind === 'added' ? '+' : '-'} ${c.line}`);
    expect(diffLines(before, after).lines).toEqual(fromArtifacts);
  });
});
