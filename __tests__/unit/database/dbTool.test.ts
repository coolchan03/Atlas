import { runDatabaseTool } from '../../../src/database/dbTool';
import { DATABASE_TOOL_SPECS } from '../../../src/database/dbTool';
import { toolOfferedHere } from '../../../src/services/tools/shellTool';

const g = globalThis as { atlasHost?: unknown };
afterEach(() => { delete g.atlasHost; });

const host = () => ({ db: {
  pick: async () => null,
  schema: async () => ({ ok: true, tables: [{ name: 'people', type: 'table', columns: [{ name: 'id', type: 'INTEGER', primaryKey: true }, { name: 'name', type: 'TEXT', primaryKey: false }] }] }),
  preview: async () => ({ ok: true, columns: ['id', 'name'], rows: [[1, 'Ada']], truncated: false }),
  query: async (_f: string, sql: string) => (/^select/i.test(sql)
    ? { ok: true, columns: ['n'], rows: [[2]], truncated: false }
    : { ok: false, error: 'Only SELECT queries run here. This browser does not change the database.' }),
} });

describe('query_database tool', () => {
  it('lists tables, shows rows, runs a select, and passes on a refusal', async () => {
    g.atlasHost = host();
    expect(await runDatabaseTool({ file: 'a.db' })).toBe('people: id INTEGER (key), name TEXT');
    expect(await runDatabaseTool({ file: 'a.db', table: 'people' })).toBe('id | name\n1 | Ada');
    expect(await runDatabaseTool({ file: 'a.db', sql: 'SELECT COUNT(*) AS n FROM people' })).toBe('n\n2');
    await expect(runDatabaseTool({ file: 'a.db', sql: 'DROP TABLE people' })).rejects.toThrow('Only SELECT');
    await expect(runDatabaseTool({})).rejects.toThrow('Missing required parameter: file');
  });

  it('is not offered outside the Windows app', () => {
    expect(toolOfferedHere(DATABASE_TOOL_SPECS[0])).toBe(false);
    g.atlasHost = { shell: { run: async () => ({}) } };
    expect(toolOfferedHere(DATABASE_TOOL_SPECS[0])).toBe(true);
  });
});
