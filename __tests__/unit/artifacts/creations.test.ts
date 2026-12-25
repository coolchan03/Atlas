import { buildCreationRows, imageTitle, visibleBooks, visibleImages } from '../../../src/artifacts/creations';
import { searchLibrary, type LibraryEntry } from '../../../src/artifacts/library';
import type { GeneratedImage } from '../../../src/types';
import type { BookRun } from '../../../src/book/bookRun';

const art = (id: string, title: string, at: number): LibraryEntry => ({
  artifact: { id, title, format: 'markdown', revisions: [{ id: `${id}-r`, text: 'Body', createdAt: at }] },
});

const image = (id: string, prompt: string, createdAt: string, conversationId?: string): GeneratedImage => ({
  id, prompt, imagePath: `/tmp/${id}.png`, width: 512, height: 512, steps: 10, seed: 1, modelId: 'sd', createdAt, conversationId,
});

const book = (id: string, title: string, projectId: string, createdAt: number, status: BookRun['status'] = 'running'): BookRun => ({
  id, projectId, title, premise: `About ${title}`, status, stage: 0, unit: 0, chapters: ['One', 'Two'], texts: {}, createdAt,
});

const projects = [
  { id: 'novel', name: 'Novel' },
  { id: 'secret', name: 'Secret', pinVerifier: 'hash' },
];

describe('library creations', () => {
  it('uses the prompt as the image title and falls back for an empty prompt', () => {
    expect(imageTitle(image('i1', '  A red boat  ', '100'))).toBe('A red boat');
    expect(imageTitle(image('i2', '   ', '100'))).toBe('Untitled image');
  });

  it('merges files, images and books into one recent list', () => {
    const rows = buildCreationRows({
      entries: [art('a', 'Plan', 300)],
      images: [image('i1', 'A red boat', '200')],
      books: [book('b1', 'The Sea', 'novel', 100)],
      projects,
    });
    expect(rows.map((r) => r.key)).toEqual(['artifact-a', 'image-i1', 'book-b1']);
    expect(rows[2].meta).toContain('Book');
    expect(rows[2].meta).toContain('Novel');
    expect(rows[2].meta).toContain('Writing');
    expect(rows[2].meta).toContain('2 chapters');
  });

  it('filters by kind, search words and folder, and sorts by name or kind', () => {
    const input = {
      entries: [art('a', 'Plan', 300)],
      images: [image('i1', 'A red boat', '200'), image('i2', 'A blue cat', '150')],
      books: [book('b1', 'The Sea', 'novel', 100)],
      projects,
    };
    const file = [art('a', 'Plan', 300).artifact];
    expect(buildCreationRows({ ...input, kind: 'image' }).map((r) => r.key)).toEqual(['image-i1', 'image-i2']);
    expect(buildCreationRows({ ...input, kind: 'book' }).map((r) => r.key)).toEqual(['book-b1']);
    // The caller passes file entries already searched, so files follow the same words as images and books.
    expect(buildCreationRows({ ...input, entries: searchLibrary(file, { query: 'red boat' }), query: 'red boat' }).map((r) => r.key)).toEqual(['image-i1']);
    expect(buildCreationRows({ ...input, entries: searchLibrary(file, { query: 'Novel' }), query: 'Novel' }).map((r) => r.key)).toEqual(['book-b1']);
    expect(buildCreationRows({ ...input, entries: searchLibrary(file, { query: 'Body' }), query: 'Body' }).map((r) => r.key)).toEqual(['artifact-a']);
    expect(buildCreationRows({ ...input, entries: searchLibrary(file, { folder: '' }), folder: '' }).map((r) => r.key)).toEqual(['artifact-a']);
    expect(buildCreationRows({ ...input, entries: searchLibrary(file, { sort: 'name' }), sort: 'name' }).map((r) => r.title)).toEqual(['A blue cat', 'A red boat', 'Plan', 'The Sea']);
    expect(buildCreationRows({ ...input, entries: searchLibrary(file, { sort: 'kind' }), sort: 'kind' }).map((r) => r.kind)).toEqual(['artifact', 'image', 'image', 'book']);
  });

  it('leaves out books from protected projects outside their own project', () => {
    const runs = [book('b1', 'Open book', 'novel', 1), book('b2', 'Locked book', 'secret', 2)];
    expect(visibleBooks(runs, projects).map((b) => b.id)).toEqual(['b1']);
    expect(visibleBooks(runs, projects, 'secret').map((b) => b.id)).toEqual(['b2']); // its own project only (the vault is open)
    expect(visibleBooks(runs, projects, 'novel').map((b) => b.id)).toEqual(['b1']);
  });

  it('keeps images scoped to their project and outside protected projects', () => {
    const images = [image('i1', 'Novel art', '1', 'c1'), image('i2', 'Secret art', '2', 'c2'), image('i3', 'Loose art', '3')];
    const chats = [{ id: 'c1', projectId: 'novel' }, { id: 'c2', projectId: 'secret' }];
    expect(visibleImages({ images, chats, projects }).map((i) => i.id)).toEqual(['i1', 'i3']);
    expect(visibleImages({ images, chats, projects, projectId: 'novel' }).map((i) => i.id)).toEqual(['i1']);
    expect(visibleImages({ images, chats, projects, projectId: 'secret' }).map((i) => i.id)).toEqual(['i2']);
  });
});
