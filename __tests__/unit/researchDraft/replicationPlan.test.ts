import { buildReplicationPlan } from '../../../src/researchDraft/replicationPlan';

describe('buildReplicationPlan', () => {
  it('lists each reported number with its source table and runs nothing', () => {
    const plan = buildReplicationPlan({
      title: 'Sparse attention for long documents',
      codeUrl: 'https://example.org/sparse-attn',
      reportedNumbers: [
        { id: 'n1', label: 'perplexity, WikiText-103', value: '18.2', sourceTable: 'Table 2', sourcePage: 6 },
        { id: 'n2', label: 'speedup, 8k tokens', value: '3.1x' },
      ],
    });
    expect(plan.executed).toBe(false);
    expect(plan.comparisons.map((c) => [c.label, c.source])).toEqual([
      ['perplexity, WikiText-103', 'Table 2, p. 6'],
      ['speedup, 8k tokens', 'no source table given'],
    ]);
    expect(plan.comparisons[1].status).toBe('missing-source');
    expect(plan.steps.length).toBeGreaterThan(0);
  });
});
