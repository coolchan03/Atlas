import { MAX_FILE_LINES, reviewDiff } from '../../../src/coding/reviewChecklist';

describe('review checklist', () => {
  it('fails the size item for a file over the line limit and passes a small file with a test', async () => {
    const noFile = async () => null;
    const bigFile = Array.from({ length: MAX_FILE_LINES + 1 }, (_, i) => `const x${i} = ${i};`).join('\n');

    const failing = await reviewDiff(
      { files: [{ path: 'src/big.ts', content: bigFile, summary: 'big' }, { path: '__tests__/unit/big.test.ts', content: 'it("x", () => {});', summary: 'test' }] },
      noFile,
    );
    expect(failing).toEqual({
      verdict: 'fail',
      failing: [{ id: 'file_size', detail: `src/big.ts is ${MAX_FILE_LINES + 1} lines (limit ${MAX_FILE_LINES})` }],
    });

    const passing = await reviewDiff(
      { files: [{ path: 'src/small.ts', content: 'export const a = 1;\n', summary: 'small' }, { path: '__tests__/unit/small.test.ts', content: 'it("a", () => {});', summary: 'test' }] },
      noFile,
    );
    expect(passing).toEqual({ verdict: 'pass' });
  });
});
