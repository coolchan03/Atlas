const files: Record<string, string> = {};
jest.mock('react-native-fs', () => ({
  exists: jest.fn(async (p: string) => p in files),
  readFile: jest.fn(async (p: string) => { if (!(p in files)) throw new Error('missing'); return files[p]; }),
  writeFile: jest.fn(async (p: string, text: string) => { files[p] = text; }),
  unlink: jest.fn(async (p: string) => { delete files[p]; }),
  TemporaryDirectoryPath: '/tmp',
  CachesDirectoryPath: '/cache',
}));

import { bookPageCount } from '../../../src/knowledge/bookPages';

describe('book page sidecar', () => {
  beforeEach(() => { for (const k of Object.keys(files)) delete files[k]; });

  it('rebuilds a sidecar that was cut short instead of failing to open the book', async () => {
    files['/books/a.txt'] = 'A sentence about the sea. '.repeat(400);
    files['/books/a.txt.pages.json'] = '["A sentence about';
    const count = await bookPageCount('/books/a.txt', 'text');
    expect(count).toBeGreaterThan(0);
    expect(() => JSON.parse(files['/books/a.txt.pages.json'])).not.toThrow();
  });

  it('uses a good sidecar as it is', async () => {
    files['/books/b.txt'] = 'ignored';
    files['/books/b.txt.pages.json'] = JSON.stringify(['one', 'two', 'three']);
    expect(await bookPageCount('/books/b.txt', 'text')).toBe(3);
  });
});
