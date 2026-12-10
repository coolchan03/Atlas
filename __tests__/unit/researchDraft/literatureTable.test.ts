import { buildLiteratureTable } from '../../../src/researchDraft/literatureTable';

describe('buildLiteratureTable', () => {
  it('marks a claim contradicting when two sources take opposite positions', () => {
    const table = buildLiteratureTable([
      { sourceId: 'doi:10.1/a', claimKey: 'Sleep recall', claim: 'Sleep helps recall', value: 'positive', quote: 'p. 4 "sleep helps"' },
      { sourceId: 'doi:10.1/b', claimKey: 'sleep  recall', claim: 'No effect of sleep', value: 'no effect' },
      { sourceId: 'doi:10.1/a', claimKey: 'Sleep recall', claim: 'Sleep helps recall', value: 'positive', quote: 'p. 4 "sleep helps"' },
    ]);
    expect(table.sources).toEqual(['doi:10.1/a', 'doi:10.1/b']);
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0].status).toBe('contradict');
    expect(table.rows[0].positions).toHaveLength(2);
    expect(table.rows[0].positions[0].quotes).toEqual(['p. 4 "sleep helps"']);
  });
});
