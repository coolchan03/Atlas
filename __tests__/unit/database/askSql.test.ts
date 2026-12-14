import { extractSql, schemaLines, sqlSystemPrompt, writeSql } from '../../../src/database/askSql';

const tables = [{ name: 'orders', type: 'table', columns: [{ name: 'id', type: 'INTEGER', primaryKey: true }, { name: 'total', type: 'REAL', primaryKey: false }] }];

describe('Ask AI for SQL', () => {
  it('lists the tables for the model', () => {
    expect(schemaLines(tables)).toBe('orders(id INTEGER key, total REAL)');
  });

  it('takes the statement out of a reply, with or without a code block', () => {
    expect(extractSql('```sql\nSELECT SUM(total) FROM orders;\n```')).toBe('SELECT SUM(total) FROM orders');
    expect(extractSql('Here you go: SELECT id FROM orders WHERE total > 5')).toBe('SELECT id FROM orders WHERE total > 5');
    expect(extractSql('SELECT 1; DROP TABLE orders')).toBe('SELECT 1');
    expect(extractSql('I cannot help with that.')).toBe('');
  });

  it('asks for a SELECT only in read only mode', () => {
    expect(sqlSystemPrompt(false)).toContain('SELECT only');
    expect(sqlSystemPrompt(true)).toContain('INSERT, UPDATE, DELETE');
  });

  it('writes the SQL, and says so plainly when the model gave none', async () => {
    const ask = jest.fn(async (_system: string, _user: string) => '```sql\nSELECT COUNT(*) FROM orders\n```');
    expect(await writeSql('how many orders', { tables, editMode: false, ask })).toBe('SELECT COUNT(*) FROM orders');
    expect(ask.mock.calls[0][1]).toContain('Question: how many orders');
    await expect(writeSql('hello', { tables, editMode: false, ask: async () => 'Hi there' })).rejects.toThrow('did not write a query');
    await expect(writeSql('  ', { tables, editMode: false, ask })).rejects.toThrow('Write a question first');
  });
});
