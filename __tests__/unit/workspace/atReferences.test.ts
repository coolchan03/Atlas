/** @ references: parsing rules, reading with limits, and the injected text block. */
import {
  expandAtReferences, MAX_AT_CHARS_PER_FILE, MAX_AT_FILES, parseAtReferences, referencedPaths,
  type ExpandOptions,
} from '../../../src/workspace/atReferences';

function fakeEnv(files: Record<string, string>): ExpandOptions {
  return {
    resolve: async (path: string) => `/w/${path.replace(/^\.\//, '')}`,
    exists: async (path: string) => Object.prototype.hasOwnProperty.call(files, path),
    size: async (path: string) => Buffer.byteLength(files[path] ?? ''),
    read: async (path: string) => files[path],
  };
}

describe('parseAtReferences', () => {
  it('finds plain and quoted paths, in order, without repeats', () => {
    const refs = parseAtReferences('Read @notes.txt and @"my long file.md", then @src/app.ts and @notes.txt.');
    expect(refs.map((r) => r.path)).toEqual(['notes.txt', 'my long file.md', 'src/app.ts']);
    expect(refs[0].index).toBe(5);
    expect(referencedPaths('@a.txt, @b.txt')).toEqual(['a.txt', 'b.txt']);
  });

  it('ignores emails, user names, links and code', () => {
    const text = [
      'Mail me at person@example.com, ping @alice, see https://example.com/@someone.',
      'Use `@inline.txt` in code:',
      '```',
      'const x = @fenced.txt;',
      '```',
      'But read @real.txt.',
    ].join('\n');
    expect(parseAtReferences(text).map((r) => r.path)).toEqual(['real.txt']);
  });

  it('ignores words after @ that do not look like a path', () => {
    expect(parseAtReferences('hello @world and @user_name')).toEqual([]);
    expect(parseAtReferences('compare @a@b.com')).toEqual([]);
    expect(parseAtReferences('no references here')).toEqual([]);
  });
});

describe('expandAtReferences', () => {
  it('reads each referenced file and builds the context block', async () => {
    const result = await expandAtReferences('See @notes.txt and @src/app.ts.', fakeEnv({
      '/w/notes.txt': 'The note text.',
      '/w/src/app.ts': 'export const value = 1;',
    }));
    expect(result.refs).toEqual([
      { path: 'notes.txt', status: 'loaded', chars: 14 },
      { path: 'src/app.ts', status: 'loaded', chars: 23 },
    ]);
    expect(result.text).toContain('Files the person referenced with @');
    expect(result.text).toContain('### notes.txt\nThe note text.');
    expect(result.text).toContain('### src/app.ts\nexport const value = 1;');
    expect(result.chars).toBe(37);
  });

  it('lists files that are missing, binary, unsafe or unreadable without throwing', async () => {
    const env = fakeEnv({ '/w/photo.png': 'binary', '/w/broken.txt': 'x' });
    env.read = async (path: string) => { if (path.endsWith('broken.txt')) throw new Error('cannot read'); return 'binary'; };
    const result = await expandAtReferences('@missing.txt @photo.png @../secret.txt @broken.txt @"bad\u0007.txt"', env);
    expect(result.refs.map((r) => r.status)).toEqual(['missing', 'skipped', 'skipped', 'unreadable', 'skipped']);
    expect(result.text).toContain('Files referenced with @ that could not be loaded');
    expect(result.text).toContain('- missing.txt: File not found.');
    expect(result.text).toContain('cannot be read as text');
    expect(result.text).toContain('- broken.txt: cannot read');
  });

  it('cuts a long file to the per-file cap and stops at the total cap', async () => {
    const big = 'a'.repeat(MAX_AT_CHARS_PER_FILE + 50);
    const one = await expandAtReferences('@big.txt', fakeEnv({ '/w/big.txt': big }));
    expect(one.refs[0].status).toBe('loaded');
    expect(one.refs[0].chars).toBe(MAX_AT_CHARS_PER_FILE);
    expect(one.refs[0].note).toMatch(/Cut to the first/);
    expect(one.text).not.toContain('a'.repeat(MAX_AT_CHARS_PER_FILE + 1));

    const two = await expandAtReferences('@a.txt @b.txt', { ...fakeEnv({ '/w/a.txt': 'aaaa', '/w/b.txt': 'bbbb' }), maxTotalChars: 4 });
    expect(two.refs[0]).toMatchObject({ status: 'loaded', chars: 4 });
    expect(two.refs[1]).toMatchObject({ status: 'skipped', chars: 0 });
    expect(two.refs[1].note).toMatch(/total @ reference text/);
  });

  it('pulls in at most the file limit and returns nothing for a message with no references', async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < MAX_AT_FILES + 2; i++) files[`/w/f${i}.txt`] = `text ${i}`;
    const text = Array.from({ length: MAX_AT_FILES + 2 }, (_, i) => `@f${i}.txt`).join(' ');
    const result = await expandAtReferences(text, fakeEnv(files));
    expect(result.refs).toHaveLength(MAX_AT_FILES + 2);
    expect(result.refs.filter((r) => r.status === 'loaded')).toHaveLength(MAX_AT_FILES);
    expect(result.refs[MAX_AT_FILES]).toMatchObject({ status: 'skipped' });
    expect(await expandAtReferences('just a message', fakeEnv(files))).toEqual({ text: '', refs: [], chars: 0 });
  });
});
