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

describe('phone database paging: 500 is what one page shows, not how big the database can be', () => {
  /** A fake op-sqlite handle over 1,234 rows that runs the wrapped page and count queries the way SQLite would. */
  const fakeDb = () => {
    const all = Array.from({ length: 1234 }, (_, i) => ({ n: i }));
    const calls: string[] = [];
    return {
      calls,
      close: () => undefined,
      executeSync: (sql: string, params?: unknown[]) => {
        calls.push(sql);
        if (/^SELECT COUNT\(\*\) AS n FROM \(/.test(sql)) return { rows: [{ n: all.length }] };
        const m = /^SELECT \* FROM \(([\s\S]+)\) LIMIT \? OFFSET \?$/.exec(sql);
        if (m) { const [limit, offset] = params as number[]; return { rows: all.slice(offset, offset + limit) }; }
        if (/^explain/i.test(sql)) return { rows: [{ detail: 'SCAN big' }, { detail: 'USE INDEX' }] };
        return { rows: all };
      },
    };
  };

  it('reads only the page asked for, with the total of every row', () => {
    const { pageRows } = require('../../../src/database/phoneDbHost') as typeof import('../../../src/database/phoneDbHost');
    const db = fakeDb();
    const first = pageRows(db, 'SELECT n FROM big');
    expect(first.rows).toHaveLength(MAX_ROWS);
    expect(first.truncated).toBe(true);
    expect(first.total).toBe(1234);
    const last = pageRows(db, 'SELECT n FROM big', { offset: 1000 });
    expect(last.rows).toHaveLength(234);
    expect(last.rows[0][0]).toBe(1000);
    expect(last.truncated).toBe(false);
    expect(db.calls.every((s) => s !== 'SELECT n FROM big')).toBe(true);
  });

  it('reads EXPLAIN without wrapping it, and caps a page at MAX_PAGE', () => {
    const { pageRows, pageOf, MAX_PAGE } = require('../../../src/database/phoneDbHost') as typeof import('../../../src/database/phoneDbHost');
    const plan = pageRows(fakeDb(), 'EXPLAIN QUERY PLAN SELECT n FROM big');
    expect(plan.rows).toHaveLength(2);
    expect(plan.total).toBeNull();
    expect(pageOf({ limit: 10 ** 9 }).limit).toBe(MAX_PAGE);
    expect(pageOf({ offset: -5 }).offset).toBe(0);
  });
});
