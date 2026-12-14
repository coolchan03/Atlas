import { databaseBrowserAvailable, loadSchema, rowsToCsv, runQuery } from '../../../src/database/dbClient';

type G = { atlasHost?: unknown };
const g = globalThis as G;

describe('database client', () => {
  afterEach(() => { delete g.atlasHost; });

  it('is not offered without the Windows shell and says why when called', async () => {
    expect(databaseBrowserAvailable()).toBe(false);
    await expect(loadSchema('a.db')).rejects.toThrow('runs in the Windows app and on Android');
  });

  it('returns the shell reply and turns an error reply into a thrown message', async () => {
    g.atlasHost = { db: {
      pick: async () => 'a.db',
      schema: async () => ({ ok: true, tables: [{ name: 'people', type: 'table', columns: [] }] }),
      preview: async () => ({ ok: false, error: 'That table is not in this database.' }),
      query: async () => ({ ok: false, error: 'Only SELECT queries run here. This browser does not change the database.' }),
    } };
    expect(databaseBrowserAvailable()).toBe(true);
    expect((await loadSchema('a.db'))[0].name).toBe('people');
    await expect(runQuery('a.db', 'DELETE FROM x')).rejects.toThrow('Only SELECT');
  });

  it('writes CSV with quoting for commas, quotes and line breaks', () => {
    const csv = rowsToCsv({ columns: ['id', 'note'], rows: [[1, 'a,b'], [2, 'say "hi"'], [3, null], [4, 'two\nlines']], truncated: false });
    expect(csv).toBe('id,note\r\n1,"a,b"\r\n2,"say ""hi"""\r\n3,\r\n4,"two\nlines"');
  });
});

describe('reading every row a page at a time', () => {
  afterEach(() => { delete g.atlasHost; });
  const pagedHost = (size: number) => {
    const all = Array.from({ length: size }, (_, i) => [i]);
    const query = jest.fn(async (_f: string, _sql: string, page?: { offset?: number; limit?: number }) => {
      const offset = page?.offset ?? 0;
      const limit = page?.limit ?? 500;
      return { ok: true, columns: ['n'], rows: all.slice(offset, offset + limit), truncated: offset + limit < size, offset, total: size };
    });
    g.atlasHost = { db: { pick: async () => 'a.db', schema: async () => ({ ok: true, tables: [] }), preview: query, query } };
    return query;
  };

  it('reads past 500 rows until the end', async () => {
    const { readAllRows } = require('../../../src/database/dbClient') as typeof import('../../../src/database/dbClient');
    const query = pagedHost(12_345);
    const all = await readAllRows('a.db', { sql: 'SELECT n FROM big' });
    expect(all.rows).toHaveLength(12_345);
    expect(all.rows[12_344]).toEqual([12_344]);
    expect(all.capped).toBe(false);
    expect(query).toHaveBeenCalledTimes(3);
  });

  it('stops at the cap and says so', async () => {
    const { readAllRows } = require('../../../src/database/dbClient') as typeof import('../../../src/database/dbClient');
    pagedHost(20_000);
    const all = await readAllRows('a.db', { table: 'big' }, 7000);
    expect(all.rows).toHaveLength(7000);
    expect(all.capped).toBe(true);
  });
});
