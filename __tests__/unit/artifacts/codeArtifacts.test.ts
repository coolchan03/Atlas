import { artifactExtension, artifactFileName, cleanLanguage, findCodeArtifact, hydrateArtifacts, type Artifact } from '../../../src/artifacts/model';

const code = (over: Partial<Artifact> = {}): Artifact => ({
  id: 'a', title: 'src/cart.ts', format: 'code', language: 'typescript',
  source: { conversationId: 'c1', messageId: 'm1' }, revisions: [{ id: 'v1', text: 'x', createdAt: 1 }], ...over,
});

describe('code artifacts', () => {
  it('export with the file name extension, else the language, else txt', () => {
    expect(artifactExtension(code())).toBe('ts');
    expect(artifactExtension(code({ title: 'helper', language: 'python' }))).toBe('py');
    expect(artifactExtension(code({ title: 'run.exe', language: undefined }))).toBe('txt');
    expect(artifactExtension({ title: 'notes.ts', format: 'markdown' })).toBe('md');
    expect(artifactFileName('src/cart', { ext: 'ts' }, 'export-1')).toBe('src_cart-export-1.ts');
    expect(artifactFileName('cart', { ext: '../x' }, 'export-1')).toBe('cart-export-1.txt');
  });

  it('finds the saved artifact for the same file from the same chat only', () => {
    const list = [code(), code({ id: 'b', source: { conversationId: 'c2', messageId: 'm2' } }), code({ id: 'c', format: 'text' })];
    expect(findCodeArtifact(list, 'c1', ' src/cart.ts ')?.id).toBe('a');
    expect(findCodeArtifact(list, 'c2', 'src/cart.ts')?.id).toBe('b');
    expect(findCodeArtifact(list, 'c3', 'src/cart.ts')).toBeUndefined();
  });

  it('keeps a plain language name for code only when reading saved data', () => {
    expect(cleanLanguage('TypeScript')).toBe('typescript');
    expect(cleanLanguage('<script>')).toBeUndefined();
    const [kept, dropped, prose] = hydrateArtifacts([code(), code({ id: 'z', language: 'bad lang!' }), { ...code({ id: 'p', format: 'markdown' }) }]);
    expect(kept.language).toBe('typescript');
    expect(dropped.language).toBeUndefined();
    expect(prose.language).toBeUndefined();
  });
});
