import { applyExactEdits } from '../../../src/coding/exactEdit';
import { withEdits, parseCodingDraft } from '../../../src/coding/codingTool';

const SOURCE = 'const a = 1;\nconst b = 2;\nexport { a, b };\n';

describe('applyExactEdits', () => {
  it('replaces one matching piece of text and leaves the rest alone', () => {
    expect(applyExactEdits(SOURCE, [{ old: 'const b = 2;', new: 'const b = 3;' }])).toEqual({ ok: true, text: 'const a = 1;\nconst b = 3;\nexport { a, b };\n' });
  });

  it('refuses text that is not in the file', () => {
    const r = applyExactEdits(SOURCE, [{ old: 'const c = 9;', new: 'x' }]);
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.reason).toContain('did not match');
  });

  it('refuses text that matches more than once, so the wrong place is never changed', () => {
    const r = applyExactEdits('x = 1;\nx = 1;\n', [{ old: 'x = 1;', new: 'x = 2;' }]);
    expect(r.ok === false && r.reason).toContain('more than once');
  });

  it('refuses an empty match and a no-op edit', () => {
    expect(applyExactEdits(SOURCE, [{ old: '', new: 'x' }]).ok).toBe(false);
    expect(applyExactEdits(SOURCE, [{ old: 'const a = 1;', new: 'const a = 1;' }]).ok).toBe(false);
  });

  it('applies several edits in order, each seeing the result of the one before', () => {
    const r = applyExactEdits(SOURCE, [
      { old: 'const a = 1;', new: 'const a = 10;' },
      { old: 'const a = 10;', new: 'const a = 100;' },
    ]);
    expect(r.ok && r.text.startsWith('const a = 100;')).toBe(true);
  });

  it('refuses when there are no edits', () => {
    expect(applyExactEdits(SOURCE, []).ok).toBe(false);
  });
});

describe('edits in a coding draft', () => {
  it('reads a file given as edits and turns it into full text from the current file', async () => {
    const draft = parseCodingDraft(JSON.stringify({ files: [{ path: 'src/a.ts', edits: [{ old: 'const a = 1;', new: 'const a = 5;' }], summary: 'bump a' }] }));
    const full = await withEdits(draft, async () => SOURCE);
    expect(full.files).toEqual([{ path: 'src/a.ts', content: 'const a = 5;\nconst b = 2;\nexport { a, b };\n', summary: 'bump a' }]);
  });

  it('stops the whole draft when an edit does not apply, and names the file', async () => {
    const draft = parseCodingDraft(JSON.stringify({ files: [{ path: 'src/a.ts', edits: [{ old: 'nope', new: 'x' }] }] }));
    await expect(withEdits(draft, async () => SOURCE)).rejects.toThrow('Could not edit src/a.ts');
  });

  it('refuses an edit to a file that does not exist', async () => {
    const draft = parseCodingDraft(JSON.stringify({ files: [{ path: 'new.ts', edits: [{ old: 'a', new: 'b' }] }] }));
    await expect(withEdits(draft, async () => null)).rejects.toThrow('does not exist');
  });

  it('leaves whole-file content exactly as before', async () => {
    const draft = parseCodingDraft(JSON.stringify({ files: [{ path: 'x.ts', content: 'export {};', summary: 's' }] }));
    const same = await withEdits(draft, async () => { throw new Error('should not be read'); });
    expect(same.files[0]).toEqual({ path: 'x.ts', content: 'export {};', summary: 's' });
  });
});
