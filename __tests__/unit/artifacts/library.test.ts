import { editorFor, foldersOf, searchLibrary } from '../../../src/artifacts/library';
import { cleanFolder, hydrateArtifacts, type Artifact } from '../../../src/artifacts/model';

const art = (id: string, title: string, format: Artifact['format'], text: string, at: number, folder?: string): Artifact =>
  ({ id, title, format, folder, revisions: [{ id: `${id}-r`, text, createdAt: at }] });

const lib = [
  art('a', 'Budget 2027', 'csv', 'Rent,1200', 3, 'Home/Money'),
  art('b', 'Letter to landlord', 'markdown', 'About the boiler repair', 1, 'Home'),
  art('c', 'cart.ts', 'code', 'export const total = 1', 2),
];

describe('artifact library', () => {
  it('opens each format in the right editor', () => {
    expect(editorFor('csv')).toBe('sheet');
    expect(editorFor('code')).toBe('code');
    expect(['markdown', 'text', 'html'].map((f) => editorFor(f as never))).toEqual(['document', 'document', 'document']);
  });

  it('searches titles and contents, with a snippet for content matches', () => {
    expect(searchLibrary(lib, { query: 'budget' }).map((e) => e.artifact.id)).toEqual(['a']);
    const hit = searchLibrary(lib, { query: 'boiler' });
    expect(hit.map((e) => e.artifact.id)).toEqual(['b']);
    expect(hit[0].snippet).toContain('boiler');
  });

  it('filters by kind and folder and sorts', () => {
    expect(searchLibrary(lib, { kind: 'code' }).map((e) => e.artifact.id)).toEqual(['c']);
    expect(searchLibrary(lib, { folder: 'Home' }).map((e) => e.artifact.id)).toEqual(['b']);
    expect(searchLibrary(lib, { folder: '' }).map((e) => e.artifact.id)).toEqual(['c']);
    expect(searchLibrary(lib).map((e) => e.artifact.id)).toEqual(['a', 'c', 'b']);
    expect(searchLibrary(lib, { sort: 'name' }).map((e) => e.artifact.id)).toEqual(['a', 'c', 'b']);
  });

  it('lists folders with their parents', () => {
    expect(foldersOf(lib)).toEqual(['Home', 'Home/Money']);
  });

  it('keeps only safe folder names, also from saved data', () => {
    expect(cleanFolder(' Clients / Acme ')).toBe('Clients/Acme');
    expect(cleanFolder('a/b/c/d')).toBeUndefined();
    expect(cleanFolder('../x')).toBeUndefined();
    expect(hydrateArtifacts([{ ...lib[0], folder: 'Home/Money' }, { ...lib[1], folder: 'a/../b' }]).map((a) => a.folder)).toEqual(['Home/Money', undefined]);
  });
});
