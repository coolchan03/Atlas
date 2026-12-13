import { cell, queryProblem, toRows, MAX_ROWS } from '../../../src/database/phoneDbHost';

describe('phone database browser rules', () => {
  it('runs only one read query', () => {
    expect(queryProblem('select * from t;')).toBeNull();
    expect(queryProblem('DELETE FROM t')).toContain('Only SELECT');
    expect(queryProblem('select 1; drop table t')).toBe('Run one query at a time.');
    expect(queryProblem('  ')).toBe('Write a query first.');
  });

  it('caps rows and cuts long cells', () => {
    const all = Array.from({ length: MAX_ROWS + 2 }, (_, i) => ({ id: i, note: i === 0 ? 'x'.repeat(2500) : null }));
    const r = toRows(all);
    expect(r.columns).toEqual(['id', 'note']);
    expect(r.rows).toHaveLength(MAX_ROWS);
    expect(r.truncated).toBe(true);
    expect(String(r.rows[0][1]).endsWith('...')).toBe(true);
    expect(cell(BigInt(5))).toBe('5');
  });
});
